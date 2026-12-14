# Desain Sistem — Smart Street Lighting (Pertemuan 1)

## 1. Kebutuhan

| No | Kebutuhan |
|----|-----------|
| K1 | Lampu menyala otomatis saat gelap dan mati saat terang, memakai hysteresis. |
| K2 | Tiga mode: AUTO, MANUAL ON, MANUAL OFF (tombol fisik dan dashboard). |
| K3 | Kontrol lokal tetap jalan saat Wi-Fi/MQTT putus. |
| K4 | Telemetry JSON ±2 detik dan pembaruan saat ada perubahan. |
| K5 | Dashboard web responsif (laptop dan browser Android). |
| K6 | Telegram saat alarm mulai dan pulih, dengan cooldown. |
| K7 | Simulasi gangguan: lampu gagal menyala mengikuti perintah. |

## 2. Variabel

| Variabel | Jenis | Arti |
|----------|-------|------|
| `adc` | input | ADC mentah 0–4095 (rata-rata 8 bacaan). **Bukan lux.** Pada rangkaian ini tinggi = gelap. |
| `mode` | status | `AUTO` / `MANUAL_ON` / `MANUAL_OFF` |
| `lamp_command` | logika | Perintah lampu hasil kontrol (ON/OFF) |
| `lamp_output` | output | Keadaan pin LED (simulasi). Bukan bukti lampu fisik menyala. |
| `fault_simulated` | input | Tombol GANGGUAN memaksa LED OFF; tombol PERBAIKI memulihkan |
| `alarm` | status | `lamp_command` ON tetapi `lamp_output` OFF ≥ 3 detik |
| `threshold_on` / `threshold_off` | konfigurasi | Ambang hysteresis (awal 2500 / 1800) |
| `seq` | identitas | Nomor sampel; sama di Serial Monitor dan dashboard |

## 3. Aturan kontrol

**Hysteresis (mode AUTO)**
- `adc ≥ threshold_on` → perintah ON
- `adc ≤ threshold_off` → perintah OFF
- di antara keduanya → **pertahankan perintah sebelumnya** (inilah hysteresis; mencegah lampu berkedip saat cahaya berada di sekitar satu ambang).

**Kondisi awal (boot, mode AUTO):** bacaan pertama ≥ ON → ON; selain itu OFF. Jadi jika bacaan pertama berada di antara ambang, lampu OFF (pilihan aman dan hemat).

**Kembali ke AUTO dari manual:** sensor dievaluasi dengan aturan hysteresis yang sama. Jika ADC berada di antara ambang, perintah terakhir (dari mode manual) dipertahankan sampai ADC melewati salah satu ambang.

**Mode manual:** MANUAL_ON → perintah selalu ON; MANUAL_OFF → selalu OFF.

**Gangguan simulasi:** `lamp_output = lamp_command AND NOT fault_simulated`. Alarm menyala jika `lamp_command=ON` dan `lamp_output=OFF` terus-menerus 3 detik; padam saat keduanya sesuai lagi. Gangguan saat perintah OFF tidak menimbulkan alarm (output memang OFF).

**Validasi ambang:** bilangan bulat, 0–4095, OFF < ON, selisih ≥ 100. Yang tidak valid ditolak (dashboard dan ESP32 sama-sama memeriksa). Ambang yang diterapkan hanya disimpan di RAM; kembali ke 2500/1800 setelah ESP32 reboot.

**Kalibrasi:** 2500/1800 adalah angka awal. Gerakkan slider lux pada LDR di Wokwi, catat ADC di Serial Monitor, lalu pilih ambang yang sesuai.

## 4. Diagram blok

```
 [LDR] --ADC(GPIO34)--+
 [Tombol PERBAIKI](GPIO18)--+--> [ESP32: kontrol lokal + hysteresis] --GPIO23--> [R220] --> [LED lampu jalan]
 [Tombol GANGGUAN](GPIO19)-+            |   ^
                                        |   | cmd/mode, cmd/threshold (JSON)
                          telemetry,    v   |
                          status, event   [Broker MQTT publik]
                                        |   ^
                                        v   |
                                    [Node-RED]----> Dashboard web (laptop / browser Android)
                                        |
                                        +--HTTP Request--> Telegram Bot API
```

## 5. Tabel pin

| Komponen | Pin komponen | Pin ESP32 | Catatan |
|----------|--------------|-----------|---------|
| LDR modul | AO | GPIO34 (`D34`) | input ADC saja |
| LDR modul | VCC / GND | 3V3 / GND | |
| LED | A (anoda) | GPIO23 lewat R 220 Ω | |
| LED | C (katoda) | GND | |
| Tombol PERBAIKI | 1.l / 2.l | GPIO18 / GND | `INPUT_PULLUP`, aktif LOW |
| Tombol GANGGUAN | 1.l / 2.l | GPIO19 / GND | `INPUT_PULLUP`, aktif LOW |

## 6. Topik MQTT

Awalan: `sekolah/siraj/streetlight/01`. Semua memakai **QoS 0** (hanya itu yang dipakai implementasi; PubSubClient tidak mengirim publish QoS 1). Last Will memakai QoS 1.

| Topik | Arah | Retained | Contoh payload |
|-------|------|----------|----------------|
| `…/telemetry` | ESP32 → Node-RED | tidak | `{"seq":1,"uptime_ms":2000,"adc":3100,"mode":"AUTO","lamp_command":true,"lamp_output":true,"fault_simulated":false,"alarm":false,"threshold_on":2500,"threshold_off":1800}` |
| `…/status` | ESP32 → Node-RED | **ya** | `{"online":true,"client_id":"sekolah-siraj-streetlight-01-a3f1","fw":"1.0"}` (dikirim ulang tiap 15 dtk); Last Will: `{"online":false}` |
| `…/config` | ESP32 → Node-RED | **ya** | `{"threshold_on":2500,"threshold_off":1800,"adc_min":0,"adc_max":4095,"min_gap":100}` |
| `…/event` | ESP32 → Node-RED | tidak | `{"seq":12,"uptime_ms":24000,"type":"ALARM_ON","detail":"…"}` |
| `…/cmd/mode` | Node-RED → ESP32 | **tidak** | `{"mode":"MANUAL_ON"}` |
| `…/cmd/threshold` | Node-RED → ESP32 | **tidak** | `{"threshold_on":2600,"threshold_off":1700}` |

**Kebijakan retained:** status dan konfigurasi retained agar dashboard yang baru dibuka langsung tahu keadaan terakhir. Perintah **tidak** retained: kalau retained, perintah lama bisa dijalankan tanpa sengaja saat ESP32 tersambung kembali dan menimpa perubahan terbaru dari tombol lokal. Telemetry tidak retained agar tidak ada data usang.

**Client ID:** `sekolah-siraj-streetlight-01-` + 4 digit heks acak per sesi. Sebelumnya ID tetap, tetapi di broker publik dua klien ber-ID sama saling menendang: simulasi Wokwi yang terbuka di dua tab/perangkat memutus satu sama lain terus-menerus, sehingga ESP32 "tidak mau tersambung". Konsekuensi ID acak: Last Will sesi lama yang kedaluwarsa bisa tiba setelah restart dan menimpa status retained menjadi `offline`. Untuk itu ESP32 mengirim ulang status `online` (retained) tiap 15 detik sehingga status terkoreksi sendiri. Web dan aplikasi mobile menilai "aktif" dari telemetry, bukan dari status retained.

**Broker publik (HiveMQ, `broker.hivemq.com:1883`):** hanya untuk demo. Siapa pun bisa membaca/menulis topik yang sama, tanpa enkripsi, bisa tidak tersedia, dan topik bisa bentrok bila orang lain memakai nama yang sama. Karena itu awalan topik dibuat khusus dan **tidak ada rahasia** yang dikirim lewat MQTT. Token Telegram hanya ada di Node-RED.

## 7. Skenario pengujian

Lihat `skenario-pengujian.csv` (21 kasus wajib + kasus tambahan).
