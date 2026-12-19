// Bot Telegram untuk memantau dan mengontrol lampu jalan pintar (ESP32 di Wokwi) lewat MQTT.
//
// Jalankan dari folder ini:   npm install   lalu   npm start
// Konfigurasi dibaca dari ../.env (lihat README). Token TIDAK PERNAH ditulis ke kode atau log.
//
//  ESP32 --MQTT--> broker --MQTT--> bot ini --HTTPS--> Telegram
//  Telegram --HTTPS--> bot ini --MQTT--> broker --MQTT--> ESP32

import mqtt from "mqtt";

// ---------------------------------------------------------------- konfigurasi
const env = (k, d = "") => (process.env[k] ?? d).trim();
const TOKEN = env("TELEGRAM_BOT_TOKEN");
const CHAT_ID = env("TELEGRAM_CHAT_ID");
const PREFIX = env("TOPIC_PREFIX", "sekolah/siraj/streetlight/01").replace(/^\/+|\/+$/g, "");
const MQTT_URL = env("MQTT_URL", "mqtt://broker.hivemq.com:1883");
const API_BASE = env("TELEGRAM_API_BASE", "https://api.telegram.org");

const STALE_MS = 10_000; // ESP32 kirim tiap 2 dtk; lewat 10 dtk dianggap tidak aktif
const ACK_MS = 6_000; // batas menunggu konfirmasi perintah
const FIRST_CHECK_MS = 8_000; // setelah bot aktif, bila belum ada data: kabari "belum tersambung"

const placeholder = (v) => !v || /^ISI_/i.test(v);
const hasChat = !placeholder(CHAT_ID);

if (placeholder(TOKEN)) {
  console.error("TELEGRAM_BOT_TOKEN belum diisi. Salin .env.example menjadi .env (di folder induk) lalu isi nilainya.");
  process.exit(1);
}

const mask = (s) => String(s).split(TOKEN).join("***");
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a.map(mask));

// ---------------------------------------------------------------- Telegram
async function tg(method, body, signal) {
  const res = await fetch(`${API_BASE}/bot${TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    const err = new Error(`Telegram ${method}: ${res.status} ${data.description ?? ""}`.trim());
    err.status = res.status;
    throw err;
  }
  return data.result;
}

const KEYBOARD = {
  keyboard: [
    [{ text: "📊 Status" }, { text: "📜 Riwayat" }],
    [{ text: "🔧 Perbaiki" }],
    [{ text: "☀️ Siang" }, { text: "🌙 Malam" }, { text: "🔌 Sensor" }],
    [{ text: "⛔ Matikan lampu" }, { text: "↩️ Otomatis" }],
  ],
  resize_keyboard: true,
};
const BUTTONS = {
  "📊 Status": "/status",
  "📜 Riwayat": "/riwayat",
  "🔧 Perbaiki": "/perbaiki",
  "☀️ Siang": "/siang",
  "🌙 Malam": "/malam",
  "🔌 Sensor": "/sensor",
  "⛔ Matikan lampu": "/matikan",
  "↩️ Otomatis": "/otomatis",
};

async function send(chatId, text, keyboard = true) {
  try {
    await tg("sendMessage", { chat_id: chatId, text, ...(keyboard ? { reply_markup: KEYBOARD } : {}) });
  } catch (e) {
    log("Gagal kirim pesan:", e.message);
  }
}
const notify = (text) => (hasChat ? send(CHAT_ID, text) : Promise.resolve());

// ---------------------------------------------------------------- status perangkat
let tele = null; // telemetry terakhir
let teleAt = 0;
let night = false;
let events = []; // {t, type, detail}
let prevFault = false;
let link = "belum"; // belum | tersambung | terputus
let notifyLamp = false;
let prevLamp = null;
let waiter = null;

const online = () => tele && Date.now() - teleAt < STALE_MS;
const hhmmss = () => new Date().toTimeString().slice(0, 8);
const MODE = { AUTO: "Otomatis", MANUAL_ON: "Manual ON", MANUAL_OFF: "Manual OFF" };
const SIM = { SIANG: "disimulasikan siang", MALAM: "disimulasikan malam", SENSOR: "membaca sensor LDR (slider Lux Wokwi)" };

const LINK = { belum: "❌ Belum tersambung", tersambung: "✅ Sudah tersambung", terputus: "🔌 Terputus" };

function statusText() {
  if (!tele) return `📊 Status IoT\nSambungan: ${LINK.belum}\nJalankan simulasi Wokwi (tab di depan) dan pastikan topik sama.`;
  const t = tele;
  const age = Math.round((Date.now() - teleAt) / 1000);
  const lines = [
    "📊 Status IoT lampu jalan",
    `Sambungan: ${online() ? LINK.tersambung : LINK.terputus} (data ${age} dtk lalu)`,
    `${online() ? "Lampu" : "Lampu (data terakhir)"}: ${t.lamp_output ? "💡 MENYALA" : "⚫ MATI"}${t.mode === "MANUAL_OFF" ? " (dimatikan manual)" : ""}`,
    `Gangguan: ${t.fault_simulated ? "⚠️ ADA GANGGUAN" : "tidak ada"}`,
    `Kondisi: ${night ? "🌙 malam" : "☀️ siang"} (ADC ${t.adc}; ON ≥ ${t.threshold_on}, OFF ≤ ${t.threshold_off})`,
    `Mode: ${MODE[t.mode] ?? t.mode}`,
    `Perintah: ${t.lamp_command ? "ON" : "OFF"} · Output LED: ${t.lamp_output ? "ON" : "OFF"}`,
    `Alarm: ${t.alarm ? "🚨 ALARM" : "normal"}`,
  ];
  if (t.sim) lines.push(`Cahaya: ${SIM[t.sim] ?? t.sim}`);
  return lines.join("\n");
}

function onTelemetry(t) {
  tele = t;
  teleAt = Date.now();
  if (t.adc >= t.threshold_on) night = true;
  else if (t.adc <= t.threshold_off) night = false;

  if (link !== "tersambung") {
    const again = link === "terputus";
    link = "tersambung";
    notify(`✅ IoT sudah tersambung${again ? " kembali" : ""}.\nLampu: ${t.lamp_output ? "💡 MENYALA" : "⚫ MATI"}`);
  }

  // gangguan muncul / diperbaiki (hanya saat berubah)
  const fault = !!t.fault_simulated;
  if (fault !== prevFault) {
    notify(
      fault
        ? "⚠️ IoT mengalami gangguan!\nLampu dipaksa mati. Tekan 🔧 Perbaiki, tombol Perbaiki di web/aplikasi, atau tombol hijau di Wokwi."
        : `✅ IoT sudah diperbaiki.\nLampu: ${t.lamp_output ? "💡 MENYALA" : "⚫ MATI"}`,
    );
  }
  prevFault = fault;

  if (notifyLamp && prevLamp !== null && prevLamp !== !!t.lamp_output) {
    notify(t.lamp_output ? "💡 Lampu menyala." : "⚫ Lampu mati.");
  }
  prevLamp = !!t.lamp_output;

  if (waiter && waiter.check(t)) {
    clearTimeout(waiter.timer);
    const w = waiter;
    waiter = null;
    w.resolve(true);
  }
}

// ---------------------------------------------------------------- MQTT
const client = mqtt.connect(MQTT_URL, {
  clientId: "telegram-bot-" + Math.random().toString(16).slice(2, 8),
  reconnectPeriod: 3000,
  connectTimeout: 10_000,
});
client.on("connect", () => {
  log("MQTT tersambung:", MQTT_URL, "| topik:", PREFIX);
  client.subscribe([`${PREFIX}/telemetry`, `${PREFIX}/event`]);
});
client.on("reconnect", () => log("MQTT menyambung ulang..."));
client.on("error", (e) => log("MQTT galat:", e.message));
client.on("message", (topic, payload, packet) => {
  let j;
  try {
    j = JSON.parse(payload.toString());
  } catch {
    return;
  }
  if (topic.endsWith("/telemetry") && j && typeof j.adc === "number") {
    onTelemetry(j);
  } else if (topic.endsWith("/event") && !packet.retain && j && j.type) {
    events.unshift({ t: hhmmss(), type: j.type, detail: String(j.detail ?? "") });
    events = events.slice(0, 20);
  }
});

// ESP32 berhenti mengirim data -> sambungan terputus
setInterval(() => {
  if (link === "tersambung" && !online()) {
    link = "terputus";
    notify("🔌 Sambungan IoT terputus.\nCek simulasi Wokwi (Start, tab di depan, MQTT=OK).");
  }
}, 2000);

/** Kirim perintah lalu tunggu telemetry yang membuktikan perintah diterapkan. */
function command(sends, check) {
  return new Promise((resolve) => {
    if (!client.connected) return resolve("⚠️ Bot belum tersambung ke broker MQTT.");
    if (!online()) return resolve("⚠️ ESP32/Wokwi belum aktif. Jalankan simulasi di Wokwi dulu.");
    if (waiter) {
      clearTimeout(waiter.timer);
      waiter.resolve(false);
    }
    for (const [sub, body] of sends) client.publish(`${PREFIX}/${sub}`, JSON.stringify(body));
    const timer = setTimeout(() => {
      waiter = null;
      resolve("⚠️ ESP32 tidak membalas. Pastikan tab Wokwi di depan dan sketch terbaru berjalan.");
    }, ACK_MS);
    waiter = { check, timer, resolve: (ok) => resolve(ok ? "OK" : "⚠️ Perintah digantikan perintah baru.") };
  });
}

const setLight = async (l) => {
  if (online() && tele.sim === undefined) {
    return "⚠️ Sketch di Wokwi masih versi lama (tanpa cmd/light). Tempel sketch.ino terbaru di Wokwi lalu Start ulang.";
  }
  const r = await command(
    [
      ["cmd/mode", { mode: "AUTO" }],
      ["cmd/light", { light: l }],
    ],
    (t) => t.mode === "AUTO" && t.sim === l,
  );
  return r === "OK" ? "✅ Dikonfirmasi ESP32.\n\n" + statusText() : r;
};
const setMode = async (mode) => {
  const r = await command([["cmd/mode", { mode }]], (t) => (mode === "MANUAL_OFF" ? t.mode === "MANUAL_OFF" && !t.lamp_output : t.mode === mode));
  return r === "OK" ? "✅ Dikonfirmasi ESP32.\n\n" + statusText() : r;
};

const HELP = [
  "Bot monitoring lampu jalan pintar",
  "",
  "/status — kondisi terbaru",
  "/perbaiki — perbaiki gangguan",
  "/riwayat — 10 peristiwa terakhir dari ESP32",
  "/siang, /malam — simulasikan kondisi cahaya",
  "/sensor — kembali membaca slider Lux di Wokwi",
  "/matikan — matikan lampu secara manual",
  "/otomatis — kembali mode otomatis",
  "/ambang <ON> <OFF> — ubah ambang ADC (contoh: /ambang 2500 1800)",
  "/notif lampu on|off — notifikasi tiap lampu menyala/mati",
  "",
  "Pesan otomatis: IoT gangguan/diperbaiki, tersambung/terputus.",
].join("\n");

async function handle(chatId, raw) {
  const text = BUTTONS[raw] ?? raw;
  const [cmdRaw, ...args] = text.trim().split(/\s+/);
  const cmd = cmdRaw.toLowerCase().replace(/@\w+$/, "");

  if (!hasChat) {
    // mode penyiapan: bantu pengguna menemukan Chat ID, tidak ada perintah lain
    if (cmd === "/start" || cmd === "/id") {
      log("Chat ID pengirim:", chatId);
      return send(
        chatId,
        `Chat ID Anda: ${chatId}\n\nIsi TELEGRAM_CHAT_ID=${chatId} di berkas .env, lalu jalankan ulang bot. Sebelum itu bot belum menerima perintah.`,
        false,
      );
    }
    return send(chatId, "Bot belum dikonfigurasi. Kirim /start untuk melihat Chat ID Anda.", false);
  }
  if (String(chatId) !== CHAT_ID) {
    log("Pesan dari chat tidak berizin diabaikan:", chatId);
    return send(chatId, "Bot ini pribadi. Anda tidak berizin memakainya.", false);
  }

  switch (cmd) {
    case "/start":
    case "/bantuan":
    case "/help":
      return send(chatId, HELP);
    case "/status":
      return send(chatId, statusText());
    case "/perbaiki": {
      if (online() && !tele.fault_simulated) return send(chatId, "Tidak ada gangguan. IoT berjalan normal.");
      const r = await command([["cmd/fix", { fix: true }]], (t) => !t.fault_simulated);
      return send(chatId, r === "OK" ? "✅ Dikonfirmasi ESP32: IoT sudah diperbaiki.\n\n" + statusText() : r);
    }
    case "/riwayat":
      return send(
        chatId,
        events.length ? "📜 Peristiwa terakhir\n" + events.slice(0, 10).map((e) => `${e.t}  ${e.type}  ${e.detail}`).join("\n") : "Belum ada peristiwa sejak bot berjalan.",
      );
    case "/siang":
      return send(chatId, await setLight("SIANG"));
    case "/malam":
      return send(chatId, await setLight("MALAM"));
    case "/sensor":
      return send(chatId, await setLight("SENSOR"));
    case "/matikan":
      return send(chatId, await setMode("MANUAL_OFF"));
    case "/otomatis":
      return send(chatId, await setMode("AUTO"));
    case "/ambang": {
      const on = Number(args[0]);
      const off = Number(args[1]);
      if (!Number.isInteger(on) || !Number.isInteger(off) || on <= off || on > 4095 || off < 0) {
        return send(chatId, "Format: /ambang <ON> <OFF>, bilangan bulat 0–4095 dengan ON > OFF. Contoh: /ambang 2500 1800");
      }
      const r = await command(
        [["cmd/threshold", { threshold_on: on, threshold_off: off }]],
        (t) => t.threshold_on === on && t.threshold_off === off,
      );
      return send(chatId, r === "OK" ? "✅ Ambang diterapkan.\n\n" + statusText() : r);
    }
    case "/notif": {
      if (args[0]?.toLowerCase() === "lampu" && ["on", "off"].includes(args[1]?.toLowerCase())) {
        notifyLamp = args[1].toLowerCase() === "on";
        return send(chatId, `Notifikasi lampu menyala/mati: ${notifyLamp ? "AKTIF" : "mati"} (kembali mati bila bot dijalankan ulang).`);
      }
      return send(chatId, "Format: /notif lampu on  atau  /notif lampu off");
    }
    default:
      return send(chatId, "Perintah tidak dikenal. Kirim /bantuan.");
  }
}

// ---------------------------------------------------------------- polling Telegram
let offset = 0;
let stopping = false;

async function poll() {
  let backoff = 1000;
  while (!stopping) {
    try {
      const updates = await tg("getUpdates", { offset, timeout: 25, allowed_updates: ["message"] });
      backoff = 1000;
      for (const u of updates) {
        offset = u.update_id + 1;
        const m = u.message;
        if (m?.text && m.chat) await handle(m.chat.id, m.text).catch((e) => log("Galat perintah:", e.message));
      }
    } catch (e) {
      if (e.status === 401) {
        console.error("Telegram menolak token (401). Periksa TELEGRAM_BOT_TOKEN. Jika baru di-/revoke, pakai token baru.");
        process.exit(1);
      }
      if (e.status === 409) log("Konflik 409: ada program lain yang memakai bot ini (getUpdates/webhook). Hentikan yang lain.");
      else log("Telegram galat:", e.message, `— coba lagi ${Math.round(backoff / 1000)} dtk`);
      await new Promise((r) => setTimeout(r, backoff));
      backoff = Math.min(backoff * 2, 30_000);
    }
  }
}

async function main() {
  let me;
  try {
    me = await tg("getMe");
  } catch (e) {
    if (e.status === 401) {
      console.error("Telegram menolak token (401). Periksa TELEGRAM_BOT_TOKEN. Jika baru di-/revoke, pakai token baru.");
      process.exit(1);
    }
    console.error("Tidak bisa menghubungi Telegram:", mask(e.message));
    process.exit(1);
  }
  log(`Bot @${me.username} berjalan.`, hasChat ? "Chat ID terisi." : "Chat ID kosong: mode penyiapan (kirim /start ke bot).");
  await tg("setMyCommands", {
    commands: [
      { command: "status", description: "Kondisi lampu terbaru" },
      { command: "perbaiki", description: "Perbaiki gangguan" },
      { command: "riwayat", description: "Peristiwa terakhir" },
      { command: "siang", description: "Simulasikan siang" },
      { command: "malam", description: "Simulasikan malam" },
      { command: "sensor", description: "Pakai slider Lux Wokwi" },
      { command: "matikan", description: "Matikan lampu manual" },
      { command: "otomatis", description: "Kembali otomatis" },
      { command: "bantuan", description: "Daftar perintah" },
    ],
  }).catch((e) => log("setMyCommands gagal:", e.message));
  if (hasChat) await send(CHAT_ID, "🤖 Bot monitoring aktif. Kirim /bantuan untuk daftar perintah.");
  setTimeout(() => {
    if (link === "belum") notify("❌ IoT belum tersambung.\nJalankan simulasi Wokwi (Start, tab di depan).");
  }, FIRST_CHECK_MS);
  await poll();
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    stopping = true;
    client.end(true, () => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  });
}

main();
