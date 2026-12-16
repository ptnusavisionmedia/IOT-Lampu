// Uji lokal bot: Telegram TIRUAN + ESP32 TIRUAN. Tidak memakai token atau bot asli.
// Perlu internet (broker publik HiveMQ). Jalankan:  npm test
// Hasil uji ini membuktikan logika bot, BUKAN koneksi ke Telegram sungguhan atau ke Wokwi.

import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import mqtt from "mqtt";

const BOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bot.js");
const TOKEN = "999999:TOKEN-TIRUAN-UNTUK-UJI";
const OWNER = 111;
const PREFIX = "uji/lampu/" + Math.random().toString(16).slice(2, 10); // topik unik agar tidak bentrok
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
const check = (name, ok, extra = "") => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + extra}`);
};

// ---------------------------------------------------------------- Telegram tiruan
const queue = [];
const sent = []; // {chat_id, text}
let updateId = 1;
const tgServer = http.createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  const method = req.url.split("/").pop();
  const json = (result) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true, result }));
  };
  if (!req.url.includes(`/bot${TOKEN}/`)) {
    res.statusCode = 401;
    return res.end(JSON.stringify({ ok: false, description: "Unauthorized" }));
  }
  const p = body ? JSON.parse(body) : {};
  if (method === "getMe") return json({ username: "bot_uji" });
  if (method === "setMyCommands") return json(true);
  if (method === "sendMessage") {
    sent.push({ chat_id: p.chat_id, text: p.text });
    return json({ message_id: sent.length });
  }
  if (method === "getUpdates") {
    for (let i = 0; i < 20 && !queue.length; i++) await sleep(50);
    return json(queue.splice(0));
  }
  json(true);
});
const say = (chat, text) => queue.push({ update_id: updateId++, message: { chat: { id: chat }, text } });
const toChat = (m, chat) => String(m.chat_id) === String(chat); // notifikasi memakai Chat ID bertipe teks
const lastTo = (chat) => [...sent].reverse().find((m) => toChat(m, chat))?.text ?? "";
async function waitFor(pred, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (pred()) return true;
    await sleep(100);
  }
  return false;
}
const ask = async (chat, text, expect, ms = 9000) => {
  const n = sent.length;
  say(chat, text);
  await waitFor(() => sent.length > n && (!expect || sent.slice(n).some((m) => expect.test(m.text))), ms);
  return sent.slice(n).map((m) => m.text).join("\n---\n");
};

// ---------------------------------------------------------------- ESP32 tiruan
const esp = { mode: "AUTO", simAdc: -1, thrOn: 2500, thrOff: 1800, fault: false, old: false, silent: false, autoOn: false };
const espClient = mqtt.connect("mqtt://broker.hivemq.com:1883", { clientId: "esp-uji-" + Math.random().toString(16).slice(2, 8) });
function sample() {
  const adc = esp.simAdc >= 0 ? esp.simAdc : 1001;
  if (adc >= esp.thrOn) esp.autoOn = true;
  else if (adc <= esp.thrOff) esp.autoOn = false;
  const cmd = esp.mode === "MANUAL_OFF" ? false : esp.mode === "MANUAL_ON" ? true : esp.autoOn;
  const out = cmd && !esp.fault;
  const t = {
    seq: 1, uptime_ms: Date.now(), adc, mode: esp.mode, lamp_command: cmd, lamp_output: out,
    fault_simulated: esp.fault, alarm: cmd && !out, threshold_on: esp.thrOn, threshold_off: esp.thrOff,
  };
  if (!esp.old) t.sim = esp.simAdc < 0 ? "SENSOR" : esp.simAdc >= esp.thrOn ? "MALAM" : "SIANG";
  return t;
}
const publishNow = () => !esp.silent && espClient.publish(`${PREFIX}/telemetry`, JSON.stringify(sample()));
espClient.on("connect", () => espClient.subscribe(`${PREFIX}/cmd/#`));
espClient.on("message", (topic, b) => {
  const j = JSON.parse(b.toString());
  if (topic.endsWith("/cmd/mode")) esp.mode = j.mode;
  else if (topic.endsWith("/cmd/light") && !esp.old) esp.simAdc = j.light === "SIANG" ? 500 : j.light === "MALAM" ? 3800 : -1;
  else if (topic.endsWith("/cmd/fix")) esp.fault = false;
  else if (topic.endsWith("/cmd/threshold")) {
    esp.thrOn = j.threshold_on;
    esp.thrOff = j.threshold_off;
  }
  publishNow();
});
setInterval(publishNow, 500);

// ---------------------------------------------------------------- jalankan bot
function startBot(extraEnv) {
  const out = [];
  const child = spawn(process.execPath, [BOT], {
    env: { ...process.env, TELEGRAM_BOT_TOKEN: TOKEN, TOPIC_PREFIX: PREFIX, MQTT_URL: "mqtt://broker.hivemq.com:1883", TELEGRAM_API_BASE: `http://127.0.0.1:${tgServer.address().port}`, ...extraEnv },
  });
  child.stdout.on("data", (d) => out.push(String(d)));
  child.stderr.on("data", (d) => out.push(String(d)));
  return { child, out };
}

await new Promise((r) => tgServer.listen(0, "127.0.0.1", r));
await waitFor(() => espClient.connected, 10000);

// ---- 1) bot terkonfigurasi
const bot = startBot({ TELEGRAM_CHAT_ID: String(OWNER) });
check("bot memberi tahu pemilik saat aktif", await waitFor(() => /Bot monitoring aktif/.test(lastTo(OWNER)), 10000), lastTo(OWNER));
await sleep(2500); // tunggu bot tersambung MQTT & menerima telemetry

let r = await ask(OWNER, "/status", /Sambungan/);
check("/status: sudah tersambung", /Sudah tersambung/.test(r) && /siang/.test(r), r);
check("pesan sudah tersambung terkirim", sent.some((m) => /IoT sudah tersambung/.test(m.text)), lastTo(OWNER));

r = await ask(OWNER, "🌙 Malam", /Dikonfirmasi/);
check("tombol Malam: dikonfirmasi ESP32, lampu menyala", /Dikonfirmasi/.test(r) && /MENYALA/.test(r) && /malam/.test(r), r);

r = await ask(OWNER, "/matikan", /Dikonfirmasi/);
check("/matikan: Manual OFF, lampu mati", /Manual OFF/.test(r) && /mati/.test(r), r);

r = await ask(OWNER, "↩️ Otomatis", /Dikonfirmasi/);
check("/otomatis: kembali otomatis, lampu menyala (malam)", /Otomatis/.test(r) && /MENYALA/.test(r), r);

r = await ask(OWNER, "/siang", /Dikonfirmasi/);
check("/siang: lampu mati", /siang/.test(r) && /⚫ MATI/.test(r), r);

r = await ask(OWNER, "/sensor", /Dikonfirmasi/);
check("/sensor: kembali ke sensor LDR", /sensor LDR/.test(r), r);

r = await ask(OWNER, "/ambang 2400 1700", /Ambang diterapkan/);
check("/ambang mengubah ambang", /Ambang diterapkan/.test(r) && /ON ≥ 2400/.test(r), r);
r = await ask(OWNER, "/ambang 100 200", /Format/);
check("/ambang menolak ON <= OFF", /Format/.test(r), r);

r = await ask(OWNER, "/riwayat", /./);
check("/riwayat menjawab", /Belum ada peristiwa|Peristiwa terakhir/.test(r), r);

// ---- 2) keamanan: chat lain
const before = sent.length;
r = await ask(222, "/malam", /pribadi/);
check("chat tidak berizin ditolak", /pribadi/.test(r) && !/Dikonfirmasi|Status/.test(r), r);
await sleep(1500);
check("perintah chat tidak berizin tidak mengubah ESP32", esp.simAdc === -1, String(esp.simAdc));
void before;

// ---- 3) gangguan dan perbaikan
esp.simAdc = 3800;
publishNow();
await sleep(1500);
esp.fault = true;
check("pesan IoT mengalami gangguan", await waitFor(() => sent.some((m) => /mengalami gangguan/.test(m.text)), 6000), lastTo(OWNER));
await sleep(3000);
const faultCount = sent.filter((m) => /mengalami gangguan/.test(m.text)).length;
check("pesan gangguan tidak berulang", faultCount === 1, String(faultCount));
r = await ask(OWNER, "🔧 Perbaiki", /Dikonfirmasi/);
check("tombol Perbaiki memperbaiki ESP32", !esp.fault && /Dikonfirmasi/.test(r), r);
check("pesan sudah diperbaiki terkirim", await waitFor(() => sent.some((m) => /^✅ IoT sudah diperbaiki/.test(m.text)), 6000), lastTo(OWNER));
r = await ask(OWNER, "/perbaiki", /Tidak ada gangguan/);
check("/perbaiki tanpa gangguan", /Tidak ada gangguan/.test(r), r);

// ---- 4) sambungan terputus / tersambung lagi
esp.silent = true;
check("pesan sambungan terputus", await waitFor(() => sent.some((m) => /terputus\./.test(m.text)), 20000), lastTo(OWNER));
r = await ask(OWNER, "/status", /Sambungan/);
check("/status saat terputus", /Terputus/.test(r), r);
r = await ask(OWNER, "/malam", /belum aktif/);
check("perintah saat terputus ditolak dengan jelas", /belum aktif/.test(r), r);
esp.silent = false;
check("pesan tersambung kembali", await waitFor(() => sent.some((m) => /tersambung kembali/.test(m.text)), 8000), lastTo(OWNER));

// ---- 5) sketch lama (tanpa field sim)
esp.old = true;
await sleep(1500);
r = await ask(OWNER, "/malam", /versi lama/);
check("sketch lama dikenali, pesan khusus", /versi lama/.test(r), r);
esp.old = false;

// ---- belum ada data sama sekali
bot.child.kill();
esp.silent = true;
const idle = startBot({ TELEGRAM_CHAT_ID: String(OWNER) });
check("pesan IoT belum tersambung", await waitFor(() => sent.some((m) => /belum tersambung\./.test(m.text)), 15000), lastTo(OWNER));
r = await ask(OWNER, "/status", /Sambungan/);
check("/status sebelum ada data", /Belum tersambung/.test(r), r);
idle.child.kill();
esp.silent = false;

// ---- 6) token tidak bocor
const all = JSON.stringify(sent) + bot.out.join("");
check("token tidak muncul di pesan atau log", !all.includes("TOKEN-TIRUAN"), "token terlihat!");
bot.child.kill();

// ---- 7) mode penyiapan (tanpa Chat ID)
esp.simAdc = -1; // kembalikan ke sensor agar bisa dipastikan perintah /malam tidak dijalankan
const setupBot = startBot({ TELEGRAM_CHAT_ID: "" });
await sleep(1500);
r = await ask(333, "/start", /Chat ID Anda/);
check("tanpa Chat ID: /start menampilkan Chat ID pengguna", /Chat ID Anda: 333/.test(r), r);
r = await ask(333, "/malam", /belum dikonfigurasi/);
check("tanpa Chat ID: perintah lain tidak dijalankan", /belum dikonfigurasi/.test(r) && esp.simAdc === -1, r);
setupBot.child.kill();

// ---- 8) token salah
const bad = startBot({ TELEGRAM_BOT_TOKEN: "1:salah", TELEGRAM_CHAT_ID: String(OWNER) });
const code = await new Promise((res) => bad.child.on("exit", res));
check("token salah: bot berhenti dengan pesan jelas", code === 1 && /menolak token/.test(bad.out.join("")), bad.out.join(""));

console.log(`\n${pass} lolos, ${fail} gagal`);
espClient.end(true);
tgServer.close();
process.exit(fail ? 1 : 0);
