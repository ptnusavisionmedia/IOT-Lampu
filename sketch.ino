/*
  Smart Street Lighting - ESP32 (Wokwi)
  -------------------------------------
  Input : LDR (GPIO34, ADC), tombol PERBAIKI (GPIO18, hijau), tombol GANGGUAN (GPIO19, merah)
  Output: LED lampu jalan (GPIO23 lewat resistor 220 ohm)
  Komunikasi: Wi-Fi Wokwi-GUEST -> MQTT (JSON) -> Node-RED -> Telegram

  Catatan penting:
  - Nilai "adc" adalah ADC mentah (rata-rata 8 pembacaan), BUKAN lux.
  - Pada rangkaian Wokwi ini ADC TINGGI = GELAP, ADC RENDAH = TERANG.
    Jika arah di rangkaian Anda terbalik, ubah LDR_INVERTED menjadi true.
  - Ambang 2500 / 1800 hanya angka awal dan perlu dikalibrasi.
  - Kontrol lokal (LDR, tombol, LED) tetap jalan walau Wi-Fi/MQTT putus.
  - Serial Monitor (115200): ketik huruf 'd' untuk menguji MQTT putus ~20 detik.
*/

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// ======================= KONFIGURASI =======================
static const char *WIFI_SSID = "Wokwi-GUEST";
static const char *WIFI_PASS = "";
static const int WIFI_CHANNEL = 6;  // mempercepat koneksi di Wokwi

static const char *MQTT_HOST = "broker.hivemq.com";  // broker publik (demo)
static const uint16_t MQTT_PORT = 1883;

#define TOPIC_PREFIX "sekolah/siraj/streetlight/01"
static const char *T_TELEMETRY = TOPIC_PREFIX "/telemetry";
static const char *T_STATUS = TOPIC_PREFIX "/status";
static const char *T_CONFIG = TOPIC_PREFIX "/config";
static const char *T_EVENT = TOPIC_PREFIX "/event";
static const char *T_CMD_MODE = TOPIC_PREFIX "/cmd/mode";
static const char *T_CMD_THR = TOPIC_PREFIX "/cmd/threshold";
static const char *T_CMD_LIGHT = TOPIC_PREFIX "/cmd/light";
static const char *T_CMD_FIX = TOPIC_PREFIX "/cmd/fix";  // tombol Perbaiki di web/aplikasi
static const char *WILL_PAYLOAD = "{\"online\":false}";

// Pin
static const uint8_t PIN_LDR = 34;
static const uint8_t PIN_LED = 23;
static const uint8_t PIN_BTN_FIX = 18;
static const uint8_t PIN_BTN_FAULT = 19;

// Sensor dan kontrol
static const bool LDR_INVERTED = false;  // true jika ADC tinggi = terang
static const int ADC_MIN = 0;
static const int ADC_MAX = 4095;
static const int MIN_GAP = 100;  // jarak minimum ambang ON - OFF
static const int DEFAULT_THR_ON = 2500;
static const int DEFAULT_THR_OFF = 1800;

// Waktu (ms)
static const unsigned long TELEMETRY_INTERVAL = 2000;
static const unsigned long MIN_EVENT_SAMPLE_GAP = 150;  // jarak minimum antar sampel akibat perubahan
static const unsigned long FAULT_ALARM_DELAY = 3000;
static const unsigned long DEBOUNCE_MS = 50;
static const unsigned long WIFI_RETRY_MS = 10000;
static const unsigned long MQTT_RETRY_MIN = 5000;
static const unsigned long MQTT_RETRY_MAX = 30000;
static const unsigned long TEST_DISCONNECT_MS = 20000;
static const unsigned long GLITCH_MS = 900;       // lama lampu berkedip sebelum mati
static const unsigned long GLITCH_BLINK_MS = 90;  // kecepatan kedip

// ======================= STATE =======================
enum Mode { MODE_AUTO, MODE_MANUAL_ON, MODE_MANUAL_OFF };

// Struct harus berada sebelum fungsi pertama (aturan prototipe otomatis Arduino).
struct Button {
  uint8_t pin;
  bool stable;
  bool lastRaw;
  unsigned long changedAt;
};

static const char *modeName(Mode m) {
  switch (m) {
    case MODE_MANUAL_ON: return "MANUAL_ON";
    case MODE_MANUAL_OFF: return "MANUAL_OFF";
    default: return "AUTO";
  }
}

Mode mode = MODE_AUTO;
int thrOn = DEFAULT_THR_ON;
int thrOff = DEFAULT_THR_OFF;
int adcValue = 0;
bool lampCommand = false;     // perintah logika (ON/OFF)
bool lampOutput = false;      // keluaran pin LED (simulasi)
bool faultSimulated = false;  // gangguan simulasi (tombol)
bool alarmActive = false;     // perintah ON tetapi output OFF >= 3 detik
bool glitching = false;       // lampu sedang berkedip karena gangguan
unsigned long glitchStart = 0;

bool mismatchTracking = false;
unsigned long mismatchSince = 0;

unsigned long seq = 0;
bool dirty = false;  // ada perubahan penting -> kirim sampel segera
unsigned long lastSampleAt = 0;

Button btnFix = { PIN_BTN_FIX, HIGH, HIGH, 0 };
Button btnFault = { PIN_BTN_FAULT, HIGH, HIGH, 0 };

WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);
String clientId;
unsigned long wifiLastTry = 0;
unsigned long mqttLastTry = 0;
unsigned long mqttRetryDelay = MQTT_RETRY_MIN;
unsigned long mqttBlockUntil = 0;  // dipakai untuk uji putus MQTT
bool mqttWasConnected = false;

// ======================= FUNGSI BANTU =======================
// Simulasi cahaya dari web: -1 = pakai sensor LDR asli, selain itu nilai ADC paksaan.
// SIANG = 500 (terang), MALAM = 3800 (gelap). Hanya di RAM, kembali ke sensor saat reboot.
int simAdc = -1;

int readAdc() {
  if (simAdc >= 0) return simAdc;
  long sum = 0;
  for (int i = 0; i < 8; i++) sum += analogRead(PIN_LDR);
  int v = (int)(sum / 8);
  if (LDR_INVERTED) v = ADC_MAX - v;
  return v;
}

bool buttonPressed(Button &b) {
  bool raw = digitalRead(b.pin);
  unsigned long now = millis();
  if (raw != b.lastRaw) {
    b.lastRaw = raw;
    b.changedAt = now;
  }
  if ((now - b.changedAt) >= DEBOUNCE_MS && raw != b.stable) {
    b.stable = raw;
    if (b.stable == LOW) return true;  // tombol aktif LOW (INPUT_PULLUP)
  }
  return false;
}

void emitEvent(const char *type, const String &detail) {
  Serial.printf("[EVENT] %s: %s\n", type, detail.c_str());
  if (!mqtt.connected()) return;
  JsonDocument doc;
  doc["seq"] = seq;
  doc["uptime_ms"] = millis();
  doc["type"] = type;
  doc["detail"] = detail;
  char buf[256];
  size_t n = serializeJson(doc, buf, sizeof(buf));
  mqtt.publish(T_EVENT, (const uint8_t *)buf, n, false);
}

void publishConfig() {
  if (!mqtt.connected()) return;
  JsonDocument doc;
  doc["threshold_on"] = thrOn;
  doc["threshold_off"] = thrOff;
  doc["adc_min"] = ADC_MIN;
  doc["adc_max"] = ADC_MAX;
  doc["min_gap"] = MIN_GAP;
  char buf[192];
  size_t n = serializeJson(doc, buf, sizeof(buf));
  mqtt.publish(T_CONFIG, (const uint8_t *)buf, n, true);  // retained: konfigurasi terakhir
}

void publishOnline() {
  JsonDocument doc;
  doc["online"] = true;
  doc["client_id"] = clientId;
  doc["fw"] = "1.0";
  char buf[160];
  size_t n = serializeJson(doc, buf, sizeof(buf));
  mqtt.publish(T_STATUS, (const uint8_t *)buf, n, true);  // retained: status terakhir
}

void printSerialLine() {
  Serial.printf(
    "[#%lu t=%lus] ADC=%d | mode=%s | cmd=%s | out=%s | gangguan=%s | alarm=%s | WiFi=%s | MQTT=%s | ON>=%d OFF<=%d\n",
    seq, millis() / 1000, adcValue, modeName(mode),
    lampCommand ? "ON" : "OFF", lampOutput ? "ON" : "OFF",
    faultSimulated ? "AKTIF" : "tidak", alarmActive ? "ALARM" : "normal",
    WiFi.status() == WL_CONNECTED ? "OK" : "putus",
    mqtt.connected() ? "OK" : "putus", thrOn, thrOff);
}

// Membuat satu sampel: naikkan seq, cetak ke Serial, kirim ke MQTT jika tersambung.
void emitSample() {
  seq++;
  printSerialLine();
  if (mqtt.connected()) {
    // Kirim ulang status "online" (retained) tiap 15 dtk: bila Last Will basi dari sesi lama tiba
    // setelah restart dan menimpa status, ia terkoreksi dalam beberapa detik.
    static unsigned long lastOnlineAt = 0;
    if (millis() - lastOnlineAt >= 15000) {
      lastOnlineAt = millis();
      publishOnline();
    }
    JsonDocument doc;
    doc["seq"] = seq;
    doc["uptime_ms"] = millis();
    doc["adc"] = adcValue;
    doc["mode"] = modeName(mode);
    doc["lamp_command"] = lampCommand;
    doc["lamp_output"] = lampOutput;
    doc["fault_simulated"] = faultSimulated;
    doc["alarm"] = alarmActive;
    doc["threshold_on"] = thrOn;
    doc["threshold_off"] = thrOff;
    doc["sim"] = simAdc < 0 ? "SENSOR" : (simAdc >= thrOn ? "MALAM" : "SIANG");
    char buf[320];
    size_t n = serializeJson(doc, buf, sizeof(buf));
    mqtt.publish(T_TELEMETRY, (const uint8_t *)buf, n, false);  // tidak retained
  }
  lastSampleAt = millis();
  dirty = false;
}

// ======================= LOGIKA KONTROL =======================
void setMode(Mode m, const char *source) {
  if (m == mode) {
    emitEvent("MODE_UNCHANGED", String(modeName(m)) + " sudah aktif (" + source + ")");
    return;
  }
  mode = m;
  dirty = true;
  emitEvent("MODE_CHANGED", String(modeName(m)) + " via " + source);
}

void updateControl() {
  // 1) Perintah lampu
  bool newCmd = lampCommand;
  if (mode == MODE_MANUAL_ON) {
    newCmd = true;
  } else if (mode == MODE_MANUAL_OFF) {
    newCmd = false;
  } else {  // AUTO dengan hysteresis; di antara ambang = pertahankan perintah sebelumnya
    if (adcValue >= thrOn) newCmd = true;
    else if (adcValue <= thrOff) newCmd = false;
  }
  if (newCmd != lampCommand) {
    lampCommand = newCmd;
    dirty = true;
    emitEvent("LAMP_COMMAND", String(lampCommand ? "ON" : "OFF") + " (ADC=" + adcValue + ", mode=" + modeName(mode) + ")");
  }

  // 2) Output LED (gangguan simulasi memaksa OFF)
  bool newOut = lampCommand && !faultSimulated;
  if (newOut != lampOutput) {
    lampOutput = newOut;
    digitalWrite(PIN_LED, lampOutput ? HIGH : LOW);
    dirty = true;
  }

  // 3) Alarm: perintah ON tetapi output OFF terus-menerus >= 3 detik
  bool mismatch = lampCommand && !lampOutput;
  unsigned long now = millis();
  if (mismatch) {
    if (!mismatchTracking) {
      mismatchTracking = true;
      mismatchSince = now;
    }
    if (!alarmActive && (now - mismatchSince) >= FAULT_ALARM_DELAY) {
      alarmActive = true;
      dirty = true;
      emitEvent("ALARM_ON", "perintah ON tetapi output OFF lebih dari 3 detik");
    }
  } else {
    mismatchTracking = false;
    if (alarmActive) {
      alarmActive = false;
      dirty = true;
      emitEvent("ALARM_OFF", "perintah dan output sudah sesuai");
    }
  }
}

// ======================= GANGGUAN =======================
void startFault() {
  if (faultSimulated) {
    Serial.println("[GANGGUAN] sudah aktif; tekan tombol hijau PERBAIKI");
    return;
  }
  faultSimulated = true;
  glitching = lampOutput;  // kedip hanya bila lampu sedang menyala
  glitchStart = millis();
  dirty = true;
  emitEvent("FAULT_TOGGLE", "GANGGUAN! lampu dipaksa mati");
}

void fixFault() {
  if (!faultSimulated) {
    Serial.println("[PERBAIKI] tidak ada gangguan");
    return;
  }
  faultSimulated = false;
  dirty = true;
  emitEvent("FAULT_TOGGLE", "DIPERBAIKI: lampu kembali normal");
}

// Efek kedip hanya pada pin LED; status yang dikirim tetap "mati".
void serviceGlitch() {
  if (!glitching) return;
  unsigned long t = millis() - glitchStart;
  if (!faultSimulated || t >= GLITCH_MS) {
    glitching = false;
    digitalWrite(PIN_LED, lampOutput ? HIGH : LOW);
    return;
  }
  digitalWrite(PIN_LED, (t / GLITCH_BLINK_MS) % 2 ? HIGH : LOW);
}

// ======================= MQTT =======================
bool validThreshold(long on, long off, String &why) {
  if (on < ADC_MIN || on > ADC_MAX || off < ADC_MIN || off > ADC_MAX) {
    why = "ambang di luar rentang 0-4095";
    return false;
  }
  if (off >= on) {
    why = "ambang OFF harus lebih kecil dari ambang ON";
    return false;
  }
  if ((on - off) < MIN_GAP) {
    why = "selisih ambang minimal 100";
    return false;
  }
  return true;
}

void onMqttMessage(char *topic, byte *payload, unsigned int length) {
  if (length > 200) {
    emitEvent("BAD_JSON", "payload terlalu panjang");
    return;
  }
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err || !doc.is<JsonObject>()) {
    emitEvent("BAD_JSON", String("JSON tidak valid di ") + topic);
    return;  // perangkat tetap berjalan
  }

  if (strcmp(topic, T_CMD_MODE) == 0) {
    if (!doc["mode"].is<const char *>()) {
      emitEvent("BAD_MODE", "field mode tidak ada/bukan teks");
      return;
    }
    const char *m = doc["mode"];
    if (strcmp(m, "AUTO") == 0) setMode(MODE_AUTO, "dashboard");
    else if (strcmp(m, "MANUAL_ON") == 0) setMode(MODE_MANUAL_ON, "dashboard");
    else if (strcmp(m, "MANUAL_OFF") == 0) setMode(MODE_MANUAL_OFF, "dashboard");
    else emitEvent("BAD_MODE", String("mode tidak dikenal: ") + m);
  } else if (strcmp(topic, T_CMD_FIX) == 0) {
    if (doc["fix"] | false) fixFault();
    else emitEvent("BAD_FIX", "field fix harus true");
  } else if (strcmp(topic, T_CMD_LIGHT) == 0) {
    const char *l = doc["light"] | "";
    if (strcmp(l, "SIANG") == 0) simAdc = 500;
    else if (strcmp(l, "MALAM") == 0) simAdc = 3800;
    else if (strcmp(l, "SENSOR") == 0) simAdc = -1;
    else { emitEvent("BAD_LIGHT", String("light tidak dikenal: ") + l); return; }
    emitEvent("LIGHT_SIM", String(l) + " via web");
    dirty = true;
  } else if (strcmp(topic, T_CMD_THR) == 0) {
    if (!doc["threshold_on"].is<long>() || !doc["threshold_off"].is<long>()) {
      emitEvent("THRESHOLD_REJECTED", "threshold_on/threshold_off harus bilangan bulat");
      return;
    }
    long on = doc["threshold_on"];
    long off = doc["threshold_off"];
    String why;
    if (!validThreshold(on, off, why)) {
      emitEvent("THRESHOLD_REJECTED", why);
      return;
    }
    thrOn = (int)on;
    thrOff = (int)off;
    dirty = true;
    publishConfig();
    emitEvent("THRESHOLD_APPLIED", String("ON>=") + thrOn + " OFF<=" + thrOff);
  }
}

void connectMqtt() {
  // Catatan: connect() bisa memblokir sesaat (DNS + TCP). Dibatasi setSocketTimeout.
  Serial.println("[MQTT] mencoba tersambung...");
  bool ok = mqtt.connect(clientId.c_str(), nullptr, nullptr, T_STATUS, 1, true, WILL_PAYLOAD);
  if (ok) {
    mqttRetryDelay = MQTT_RETRY_MIN;
    mqttWasConnected = true;
    mqtt.subscribe(T_CMD_MODE, 0);  // subscribe ulang setiap kali tersambung
    mqtt.subscribe(T_CMD_THR, 0);
    mqtt.subscribe(T_CMD_LIGHT, 0);
    mqtt.subscribe(T_CMD_FIX, 0);
    publishOnline();
    publishConfig();
    emitEvent("MQTT_CONNECTED", clientId);
    dirty = true;  // kirim status terbaru segera
  } else {
    int rc = mqtt.state();
    const char *why = rc == -4 ? "timeout" : rc == -3 ? "koneksi terputus" : rc == -2 ? "broker tidak terjangkau (internet/DNS/port 1883)"
                    : rc == -1 ? "terputus" : rc == 2 ? "client ID ditolak" : rc == 5 ? "tidak diizinkan" : "lainnya";
    Serial.printf("[MQTT] gagal, rc=%d (%s). Coba lagi %lu detik\n", rc, why, mqttRetryDelay / 1000);
    mqttRetryDelay = min(mqttRetryDelay * 2, MQTT_RETRY_MAX);
  }
}

void serviceWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() - wifiLastTry >= WIFI_RETRY_MS) {
    wifiLastTry = millis();
    Serial.println("[WiFi] menyambung ulang...");
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASS, WIFI_CHANNEL);
  }
}

void serviceMqtt() {
  if (WiFi.status() != WL_CONNECTED) return;
  if (mqtt.connected()) {
    mqtt.loop();
    return;
  }
  if (mqttWasConnected) {
    mqttWasConnected = false;
    Serial.println("[MQTT] terputus; kontrol lokal tetap berjalan");
  }
  if (millis() < mqttBlockUntil) return;  // sedang uji putus
  if (millis() - mqttLastTry < mqttRetryDelay) return;
  mqttLastTry = millis();
  connectMqtt();
}

void handleSerial() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == 'd' || c == 'D') {
      Serial.println("[UJI] memutus MQTT secara paksa selama 20 detik");
      mqttBlockUntil = millis() + TEST_DISCONNECT_MS;
      wifiClient.stop();  // putus mendadak -> broker memicu Last Will
    }
  }
}

// ======================= SETUP & LOOP =======================
void setup() {
  Serial.begin(115200);
  delay(200);
  pinMode(PIN_LED, OUTPUT);
  digitalWrite(PIN_LED, LOW);
  pinMode(PIN_BTN_FIX, INPUT_PULLUP);
  pinMode(PIN_BTN_FAULT, INPUT_PULLUP);
  analogSetPinAttenuation(PIN_LDR, ADC_11db);

  // Kondisi awal: mode AUTO. Bacaan pertama >= ON -> ON; selain itu OFF
  // (termasuk saat bacaan pertama berada di antara dua ambang: OFF = aman/hemat).
  adcValue = readAdc();
  lampCommand = (adcValue >= thrOn);
  lampOutput = lampCommand && !faultSimulated;
  digitalWrite(PIN_LED, lampOutput ? HIGH : LOW);

  // Client ID = nama proyek + akhiran acak per sesi. Di broker publik, dua klien dengan ID yang sama
  // saling menendang (broker memutus yang lama setiap yang baru masuk), misalnya bila Wokwi terbuka di
  // dua tab/perangkat. Akhiran acak mencegah itu. Last Will sesi lama tetap terkirim begitu koneksinya
  // putus (Wokwi menutup soket saat simulasi dihentikan), dan web/aplikasi menilai "aktif" dari telemetry,
  // bukan dari status retained.
  char suffix[8];
  snprintf(suffix, sizeof(suffix), "%04x", (unsigned)(esp_random() & 0xFFFF));
  clientId = String("sekolah-siraj-streetlight-01-") + suffix;
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setBufferSize(512);
  mqtt.setKeepAlive(15);
  mqtt.setSocketTimeout(2);

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS, WIFI_CHANNEL);  // tidak menunggu; dicek di loop()
  wifiLastTry = millis();

  Serial.println();
  Serial.println("=== Smart Street Lighting v1.0 ===");
  Serial.printf("Client ID: %s | Topik: %s\n", clientId.c_str(), TOPIC_PREFIX);
  Serial.println("ADC tinggi = gelap. Nilai 'adc' bukan lux. Ketik 'd' untuk uji putus MQTT.");
  dirty = true;
}

void loop() {
  serviceWifi();
  serviceMqtt();
  handleSerial();

  adcValue = readAdc();

  if (buttonPressed(btnFault)) startFault();  // merah
  if (buttonPressed(btnFix)) fixFault();      // hijau

  updateControl();
  serviceGlitch();

  unsigned long now = millis();
  if ((now - lastSampleAt) >= TELEMETRY_INTERVAL || (dirty && (now - lastSampleAt) >= MIN_EVENT_SAMPLE_GAP)) {
    emitSample();
  }
  delay(5);
}
