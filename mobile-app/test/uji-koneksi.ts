// Uji lapisan koneksi MQTT aplikasi (src/mqttClient.ts) terhadap broker publik asli, di Node.
// ESP32 DIAMBIL ALIH oleh klien Paho kedua yang mengirim telemetry tiruan pada topik uji unik.
// Jalankan dari folder mobile-app:  npm run test:koneksi
// Membuktikan logika sambung/ulang/subscribe/publish. BUKAN uji di HP atau Expo Go sungguhan.

import Paho from 'paho-mqtt';
import { StreetLightMqtt, BROKER_HOST, BROKER_PORT, BROKER_PATH } from '../src/mqttClient.ts';

const PREFIX = 'uji/app/' + Math.random().toString(16).slice(2, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, extra = '') => {
  ok ? pass++ : fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + extra}`);
};
async function waitFor(pred: () => boolean, ms = 10000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (pred()) return true;
    await sleep(50);
  }
  return false;
}

// Catat soket yang dibuat Paho (soketnya tersimpan di closure, jadi tak terjangkau dari luar).
const sockets: WebSocket[] = [];
const RealWS = globalThis.WebSocket;
globalThis.WebSocket = class extends RealWS {
  constructor(url: string | URL, protocols?: string | string[]) {
    super(url, protocols);
    sockets.push(this);
  }
} as typeof WebSocket;

// ---- ESP32 tiruan (Paho)
const esp = new Paho.Client(BROKER_HOST, BROKER_PORT, BROKER_PATH, 'esp-uji-' + Math.random().toString(16).slice(2, 8));
const received: string[] = [];
let espUp = false;
esp.onMessageArrived = (m) => received.push(m.destinationName + ' ' + m.payloadString);
esp.connect({
  useSSL: true,
  onSuccess: () => {
    esp.subscribe(PREFIX + '/cmd/#');
    espUp = true;
  },
});
const tele = (n: number) => {
  const m = new Paho.Message(
    JSON.stringify({ seq: n, adc: 1001, mode: 'AUTO', lamp_command: false, lamp_output: false, alarm: false, threshold_on: 2500, threshold_off: 1800, sim: 'SENSOR' }),
  );
  m.destinationName = PREFIX + '/telemetry';
  esp.send(m);
};
await waitFor(() => espUp, 15000);
check('ESP32 tiruan tersambung ke broker', espUp);
let n = 0;
const timer = setInterval(() => espUp && tele(++n), 500);

// ---- klien aplikasi
const states: string[] = [];
const details: string[] = [];
const got: Array<{ sub: string; adc?: number }> = [];
const app = new StreetLightMqtt(PREFIX, {
  onState: (s, d) => {
    states.push(s);
    if (d) details.push(d);
  },
  onMessage: (sub, payload) => got.push({ sub, adc: (payload as { adc?: number }).adc }),
});

app.start();
check('aplikasi: status connected', await waitFor(() => states.includes('connected'), 15000), states.join(','));
check('aplikasi: telemetry diterima dan di-parse', await waitFor(() => got.some((g) => g.sub === '/telemetry' && g.adc === 1001), 8000), JSON.stringify(got.slice(0, 2)));
check('aplikasi: isConnected() true', app.isConnected());

received.length = 0;
check('aplikasi: publish mengembalikan true', app.publish('/cmd/mode', { mode: 'MANUAL_OFF' }));
check('perintah sampai ke ESP32 tiruan', await waitFor(() => received.some((r) => r.includes('/cmd/mode') && r.includes('MANUAL_OFF')), 8000), received.join('|'));

// ---- sambung ulang paksa (mis. aplikasi kembali ke layar depan)
const c0 = states.filter((s) => s === 'connected').length;
got.length = 0;
app.reconnectNow();
check('reconnectNow(): tersambung lagi', await waitFor(() => states.filter((s) => s === 'connected').length > c0, 15000), states.join(','));
check('reconnectNow(): telemetry mengalir lagi', await waitFor(() => got.some((g) => g.sub === '/telemetry'), 8000));

// ---- soket mati mendadak -> harus pulih sendiri
const c1 = states.filter((s) => s === 'connected').length;
got.length = 0;
const sock = sockets[sockets.length - 1];
check('soket dapat diakses untuk uji putus paksa', !!sock && sock.readyState === 1, String(sock?.readyState));
sock?.close(4000, 'uji putus paksa');
check('soket putus: status offline terdeteksi', await waitFor(() => states.slice(-4).includes('offline'), 8000), states.slice(-5).join(','));
check('soket putus: alasan putus tersedia', details.length > 0 && /terputus|gagal/.test(details[details.length - 1]), details.join(' | '));
check('soket putus: pulih sendiri (tersambung lagi)', await waitFor(() => states.filter((s) => s === 'connected').length > c1, 20000), states.slice(-6).join(','));
check('soket putus: telemetry mengalir lagi setelah pulih', await waitFor(() => got.some((g) => g.sub === '/telemetry'), 8000));

// ---- stop() tidak menyisakan sambung ulang
app.stop();
const before = states.length;
await sleep(4000);
check('stop(): tidak ada aktivitas setelah dihentikan', states.length === before, states.slice(before).join(','));
check('stop(): publish ditolak', app.publish('/cmd/mode', { mode: 'AUTO' }) === false);

clearInterval(timer);
try {
  esp.disconnect();
} catch {
  /* abaikan */
}
console.log(`\n${pass} lolos, ${fail} gagal`);
process.exit(fail ? 1 : 0);
