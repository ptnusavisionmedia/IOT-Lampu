# Bot Telegram Monitoring Lampu Jalan

Bot ini memantau dan mengontrol lampu jalan (ESP32 di Wokwi) lewat Telegram. Bot berjalan di komputermu (Node.js) dan tersambung ke broker MQTT yang sama dengan ESP32, web, dan aplikasi.

```
ESP32 (Wokwi) ⇄ broker MQTT ⇄ bot ini ⇄ Telegram
```

## Fitur
**Perintah** (juga tersedia sebagai tombol di bawah kolom chat):

| Perintah | Fungsi |
|---|---|
| `/status` | Kondisi terbaru: online, lampu, siang/malam, ADC, mode, alarm |
| `/perbaiki` | Perbaiki gangguan (tombol 🔧 Perbaiki, butuh sketch dengan `cmd/fix`) |
| `/riwayat` | 10 peristiwa terakhir dari ESP32 |
| `/siang`, `/malam` | Simulasikan kondisi cahaya (menimpa LDR) |
| `/sensor` | Kembali membaca slider Lux di Wokwi |
| `/matikan` | Matikan lampu secara manual, apa pun kondisinya |
| `/otomatis` | Kembali ke mode otomatis |
| `/ambang <ON> <OFF>` | Ubah ambang ADC, mis. `/ambang 2500 1800` |
| `/notif lampu on\|off` | Beri tahu tiap lampu menyala/mati (bawaan: mati) |

Setiap perintah menunggu **konfirmasi dari ESP32** (telemetry yang membuktikan perintah diterapkan). Bila tidak ada dalam 6 detik, bot bilang tidak ada balasan.

**Pesan otomatis** (hanya saat berubah):
- ⚠️ IoT mengalami gangguan, dan ✅ IoT sudah diperbaiki.
- ❌ IoT belum tersambung, ✅ IoT sudah tersambung, 🔌 sambungan terputus (tidak ada data lebih dari 10 detik).

## Cara memakai
1. **Buat bot di Telegram** (sekali, kamu sendiri): buka **@BotFather** → `/newbot` → simpan token. Bila token pernah tertempel di chat atau layar, jalankan `/revoke` dan pakai token baru.
2. Di folder proyek (satu tingkat di atas folder ini), salin `.env.example` menjadi `.env`, lalu isi:
   ```
   TELEGRAM_BOT_TOKEN=token_dari_botfather
   TELEGRAM_CHAT_ID=
   ```
   Token hanya ada di `.env` di komputermu. `.env` sudah masuk `.gitignore`. Jangan menempelnya ke chat, kode, atau screenshot.
3. Di folder ini, di PowerShell:
   ```
   npm install
   npm start
   ```
4. **Cari Chat ID:** biarkan `TELEGRAM_CHAT_ID` kosong, jalankan bot, lalu kirim `/start` ke botmu di Telegram. Bot membalas `Chat ID Anda: 123456789`. Isi angka itu ke `TELEGRAM_CHAT_ID` di `.env`, hentikan bot (`Ctrl+C`), dan jalankan lagi dengan `npm start`.
5. Kirim `/bantuan` ke bot. Jalankan simulasi Wokwi (tab di depan) lalu kirim `/status`.

Bot hanya melayani **satu chat** (Chat ID-mu). Pesan dari chat lain ditolak. Sebelum Chat ID diisi, bot hanya membalas `/start` dengan Chat ID.

## Pengaturan opsional di `.env`
| Variabel | Bawaan |
|---|---|
| `TOPIC_PREFIX` | `sekolah/siraj/streetlight/01` (harus sama dengan sketch) |
| `MQTT_URL` | `mqtt://broker.hivemq.com:1883` |

## Syarat
- Node.js 22 atau lebih baru (diuji di Node 24).
- Simulasi Wokwi berjalan dengan tab di depan, memakai `sketch.ino` terbaru (perintah `/siang`, `/malam`, `/sensor` butuh topik `cmd/light`).
- Komputer yang menjalankan bot harus menyala dan online agar bot aktif. Bot berhenti bila terminal ditutup.
- **Jangan** menjalankan bot ini bersamaan dengan notifikasi Telegram dari Node-RED, supaya pesan tidak dobel. Pilih salah satu.

## Keamanan
- Broker publik tidak privat: siapa pun yang tahu topiknya bisa membaca data atau mengirim perintah ke ESP32 simulasi. Aman untuk demo, bukan untuk perangkat sungguhan.
- Bot tidak menulis token ke log. Pesan galat disamarkan.
- Token tidak pernah dikirim lewat MQTT.

## Pengujian
`npm test` menjalankan bot terhadap **Telegram tiruan dan ESP32 tiruan** (perlu internet untuk broker publik): perintah, konfirmasi, alarm, offline/online, sketch lama, chat tidak berizin, mode penyiapan, dan token tidak bocor ke log. Hasil terakhir: 23 dari 23 lolos. Uji ini membuktikan logika bot. **Koneksi ke Telegram sungguhan dan ke Wokwi sungguhan belum diuji.**
