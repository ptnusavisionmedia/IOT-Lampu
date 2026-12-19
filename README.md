# Smart Street Lighting (ESP32 + Wokwi + MQTT + Node-RED + Telegram)

Lampu jalan pintar simulasi: LED menyala saat gelap (hysteresis), bisa dikontrol manual, dan Telegram memberi tahu bila lampu gagal mengikuti perintah.

> Dashboard dibuka lewat **browser** (laptop atau Chrome di Android). Ini **bukan aplikasi Android native**.

## Isi folder

| Berkas | Fungsi |
|---|---|
| `diagram.json`, `sketch.ino`, `libraries.txt` | Proyek Wokwi (ESP32) |
| `node-red-flow.json` | Flow Node-RED + dashboard (impor) |
| `telegram-bot/` | Bot Telegram mandiri (Node.js): `/status`, kontrol siang/malam, peringatan alarm dan offline. Lihat `telegram-bot/README.md` |
| `web/`, `mobile-app/` | Panel web dan aplikasi Expo |
| `.env.example`, `jalankan-nodered.ps1` | Konfigurasi Telegram lokal + peluncur |
| `desain-sistem.md` | Kebutuhan, aturan kontrol, pin, topik MQTT |
| `skenario-pengujian.csv` | Kasus uji (hasil aktual masih kosong) |
| `laporan-proyek.md`, `panduan-presentasi.md`, `checklist-pengumpulan.md` | Laporan dan presentasi |

## Langkah A — Wokwi

1. Buka <https://wokwi.com/projects/new/esp32> (pilih ESP32 jika diminta).
2. Ganti isi `sketch.ino` dengan berkas ini. Buka tab `diagram.json`, ganti isinya. Buka/buat `libraries.txt` (atau gunakan **Library Manager** → tambah `PubSubClient` dan `ArduinoJson`).
3. Klik **Start**. Serial Monitor menampilkan baris seperti `[#3 t=6s] ADC=... | mode=AUTO | cmd=... `.
4. Klik LDR di diagram → geser slider **Lux** untuk mengubah terang/gelap.
5. Jika kabel terlihat berantakan, geser komponen/kabel di editor (hanya tampilan).
6. Untuk tautan proyek: **Save** (perlu login Wokwi, dilakukan Anda sendiri) lalu salin URL dari browser. Tautan tidak saya buat.

**Kalibrasi (wajib):** geser lux dari terang ke gelap, catat ADC di Serial Monitor. Di rangkaian ini ADC tinggi = gelap. Jika ternyata terbalik, ubah `LDR_INVERTED` menjadi `true`. Sesuaikan ambang bila perlu (lewat dashboard atau `DEFAULT_THR_*`).

**Catatan hasil uji di Wokwi:** diagram memakai board `board-esp32-devkit-c-v4` (bawaan proyek ESP32 baru; pin ditulis `esp:34`, `esp:23`, dst.). Di Wokwi, pustaka `ArduinoJson` harus terpasang lewat Library Manager (isi `libraries.txt` saja tidak cukup bila tab Library Manager belum menambahkannya). Kompilasi pertama bisa antre 20–40 detik. Tombol bisa juga ditekan dengan papan ketik: **P** = PERBAIKI, **G** = GANGGUAN (atribut `key`, aktif setelah simulasi dimulai ulang). Tekan tombol di layar cukup beberapa ratus milidetik; klik yang terlalu singkat (< 50 ms) sengaja diabaikan oleh debounce.

**Tombol:** GANGGUAN (merah) = lampu berkedip lalu mati (simulasi gagal). PERBAIKI (hijau) = memperbaiki gangguan; web dan aplikasi juga punya tombol **Perbaiki lampu** (topik `cmd/fix`). Mode AUTO/Manual diatur dari dashboard atau web. Ketik `d` di Serial Monitor untuk menguji MQTT putus ±20 detik.

### Tidak tersambung? (web / aplikasi tetap "menunggu wokwi")

Web dan aplikasi hanya membaca data yang dikirim ESP32 lewat broker, jadi cek berurutan:

1. **Simulasi harus jalan** (tombol Start ditekan) dan Serial Monitor menampilkan `WiFi=OK | MQTT=OK`. Bila `MQTT=putus`, baris `[MQTT] gagal, rc=...` menjelaskan sebabnya.
2. **Tab Wokwi harus di depan.** Di tab/jendela tersembunyi simulasi melambat atau berhenti.
3. **Sketch harus yang terbaru.** Sketch lama tetap mengirim data (status "tersambung") tetapi tidak mengenal topik `cmd/light`, sehingga Siang/Malam gagal. Web dan aplikasi sekarang memberi pesan khusus untuk kasus ini.
4. **`TOPIC_PREFIX` di sketch harus sama** dengan topik di web/aplikasi. Di web pakai tautan "ubah topik" di bawah halaman (atau `?topic=...`); di aplikasi pakai ikon gir.
5. **Jangan jalankan dua simulasi bersamaan.** Client ID MQTT kini memakai akhiran acak sehingga dua simulasi tidak saling memutus, tetapi keduanya tetap mengirim ke topik yang sama dan data saling tumpang tindih.

## Langkah B — Node-RED dan dashboard

1. Pasang Node.js LTS dari <https://nodejs.org>, lalu di PowerShell: `npm install -g --unsafe-perm node-red`.
2. Jalankan sekali: `node-red`, buka <http://localhost:1880>.
3. Pasang dashboard: menu ☰ → **Manage palette** → **Install** → cari `@flowfuse/node-red-dashboard` → Install. (Paket lama `node-red-dashboard` jangan dipakai.)
4. Menu ☰ → **Import** → pilih `node-red-flow.json` → **Import** → **Deploy**.
5. Broker: sudah diatur ke `broker.hivemq.com:1883` (node *Broker publik HiveMQ*). Untuk broker lain, klik dua kali node MQTT → ikon pensil.
6. Dashboard laptop: <http://localhost:1880/dashboard/lampu>.

### Dari HP Android (browser)

1. HP dan laptop harus pada Wi-Fi yang sama.
2. Di laptop: `ipconfig` → catat **IPv4 Address** Wi-Fi (misal `192.168.1.20`).
3. Di Chrome HP: `http://192.168.1.20:1880/dashboard/lampu`.
4. `localhost` di HP berarti **HP itu sendiri**, bukan laptop — jadi harus memakai IP laptop.
5. Jika tidak terbuka: (a) Wi-Fi tamu/kampus sering memblokir antar perangkat (client isolation) — coba hotspot HP/jaringan lain; (b) izinkan hanya port 1880 di Windows Defender Firewall dengan **Inbound Rule baru** (Port TCP 1880, hanya profil *Private*); jangan mematikan firewall seluruhnya; (c) pastikan profil jaringan laptop *Private*.
6. Dashboard ini tanpa login: pakai hanya di jaringan tepercaya dan jangan buka port 1880 ke internet.

## Langkah C — Telegram

1. Di Telegram, cari **@BotFather** → `/newbot` → beri nama dan username (berakhiran `bot`) → BotFather memberi **token**. Rahasiakan; jangan dibagikan atau di-screenshot.
2. Buka bot Anda → kirim `/start`.
3. Chat ID: buka di browser `https://api.telegram.org/bot<TOKEN>/getUpdates` (ganti `<TOKEN>`; lakukan sendiri, jangan tempel hasilnya ke chat/laporan) → cari `"chat":{"id":123456789`. Angka itu chat ID.
4. Salin `.env.example` menjadi `.env`, isi `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID`. `.env` sudah ada di `.gitignore`.
5. Jalankan Node-RED dengan `.\jalankan-nodered.ps1` (memuat `.env` lalu menjalankan `node-red`). Tutup Node-RED yang berjalan sebelumnya.
6. **Uji Telegram terpisah dulu:** di editor, klik tombol di node inject **TES Telegram**. Pesan tes harus muncul di Telegram, dan log dashboard menulis `[TELEGRAM] Terkirim`.
7. Baru uji alarm: Wokwi jalan, mode MANUAL ON (atau gelap di AUTO), tekan tombol GANGGUAN, tunggu ±3 detik → pesan ALARM. Tekan tombol PERBAIKI → pesan PULIH.

Kebijakan notifikasi: kirim hanya saat **alarm mulai** dan **pulih** (perubahan status). Pengingat tiap 60 detik hanya jika `TELEGRAM_REMINDER=true`. Status retained dari broker diabaikan saat Node-RED baru mulai. Perubahan ONLINE/OFFLINE ESP32 dikirim paling cepat sekali per 60 detik. Kirim hanya sekali, tanpa retry otomatis; kegagalan dicatat di log dashboard.

## Versi flow sederhana (`node-red-flow-sederhana.json`)

Versi ringkas bergaya "node MQTT di kiri, tampilan di kanan, Telegram sender di ujung". Isinya: gauge ADC, grafik, teks status (mode, perintah, output, alarm, ambang, online, data terakhir, log terakhir), tombol AUTO/MANUAL ON/MANUAL OFF, form ambang, dan Telegram. **Impor salah satu saja** (flow ini ATAU `node-red-flow.json`), jangan keduanya. Dashboard-nya di `http://localhost:1880/lampu-sederhana/utama`.

Perbedaan dari versi lengkap: Telegram memakai node **Telegram sender** dari paket `node-red-contrib-telegrambot` (pasang lewat Manage palette), bukan HTTP Request. Langkahnya:
1. Pasang `node-red-contrib-telegrambot` dan `@flowfuse/node-red-dashboard`, lalu impor flow.
2. Klik dua kali node **Telegram sender** → klik ikon pensil di *Bot* → isi **Token** dari BotFather → Update → Deploy. Token tersimpan terenkripsi di Node-RED lokal, tidak ikut berkas flow ini.
3. Isi chat ID lewat variabel lingkungan `TELEGRAM_CHAT_ID` (pakai `.env` dan `jalankan-nodered.ps1`).
4. Uji dengan klik tombol inject **TES Telegram**.

Kebijakan notifikasinya sama dengan versi lengkap (saat alarm mulai dan pulih, tanpa spam). Perbedaan lain: versi ini hanya menampilkan **log terakhir** (satu baris), bukan 40 baris.

## Halaman web siang–malam (folder `web/`)

Versi paling sederhana: dua tombol **Siang** dan **Malam**, plus gambar lampu jalan yang menyala/mati sesuai data dari Wokwi. Tombol mengirim `cmd/light` (`SIANG`/`MALAM`/`SENSOR`) ke ESP32, yang menimpa nilai LDR (siang = ADC 500, malam = ADC 3800); lampu mengikuti aturan AUTO. Link "Kembali pakai slider Lux" mengembalikan ke sensor. Wajib memakai `sketch.ino` terbaru (sudah ada topik `cmd/light`) dan Wokwi harus berjalan dengan tab di depan.

## Halaman penguji (`web/extra/web-tester.html`)

Halaman web satu berkas untuk uji siang–malam, kontrol manual, dan sinkronisasi status. Buka dengan klik dua kali (perlu internet untuk pustaka MQTT dan broker). Halaman membaca telemetry dari Wokwi dan mengirim `cmd/mode` serta `cmd/threshold` ke ESP32, jadi pengaruhnya dua arah. Jalankan simulasi Wokwi dulu dan biarkan tabnya terbuka di depan. Hasil PASS/FAIL dinilai dari data ESP32 yang benar-benar diterima, dan bisa diunduh sebagai CSV.

## Dependensi dan versi

| Komponen | Keterangan |
|---|---|
| Node-RED | Diuji muat di v5.0.9 |
| `@flowfuse/node-red-dashboard` | Diuji muat di v1.35.0 (versi terbaru di npm saat dicek) |
| Arduino: `PubSubClient`, `ArduinoJson` (v7) | **Belum dikompilasi** — versi dipilih Wokwi |
| Telegram | HTTP Request ke Bot API, tanpa paket tambahan |

## Cara kerja singkat

Lihat `desain-sistem.md`. Dashboard hanya menampilkan **telemetry dari ESP32**, bukan tombol yang ditekan, sehingga status yang tampil adalah status yang dikonfirmasi perangkat.

## Batasan

- Output LED hanyalah keluaran pin simulasi; kerusakan lampu nyata butuh umpan balik tambahan (mis. sensor arus).
- Broker publik tidak privat dan tidak dijamin tersedia.
- Ambang hasil dashboard tidak disimpan setelah ESP32 reboot.
- Pustaka MQTT `connect()` dapat memblokir beberapa detik saat jaringan bermasalah (dibatasi `setSocketTimeout(2)`); selama itu pembacaan LDR/tombol tertunda sejenak, tetapi tidak berhenti.

## Tautan
- Web: <https://smart-street-lighting.expo.app>
- Simulasi Wokwi: <https://wokwi.com/projects/480656481276124161>
- Bot Telegram: <https://t.me/lampu_jalan_siraj_bot>

## Hosting web
Web sudah di-hosting di EAS Hosting: <https://smart-street-lighting.expo.app>. Sumbernya ada di `web/public/index.html`; panduan hosting dan koneksi ke Wokwi ada di `web/README.md`.
