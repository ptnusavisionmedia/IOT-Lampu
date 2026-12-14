# Smart Street Lighting — Aplikasi Mobile (Expo Go)

Aplikasi Android/iOS tanpa login yang terhubung ke ESP32 di Wokwi lewat MQTT. Fiturnya sama dengan `web/public/index.html`, dengan tampilan lebih lengkap.

## Fitur
- Gambar lampu jalan: siang/malam dan lampu nyala/mati mengikuti data **dari Wokwi** (bukan tebakan aplikasi).
- Tombol **Siang** dan **Malam**: mengatur kondisi cahaya di ESP32. Siang membuat lampu mati, malam membuat lampu menyala.
- Tombol **Matikan Lampu (manual)**: lampu mati apa pun kondisinya. Tekan lagi untuk **Kembali Otomatis**.
- Link **Kembali pakai slider Lux di Wokwi**: mengembalikan ke sensor LDR.
- Status langsung: ADC dengan bar ambang, mode, perintah, alarm, ambang, usia data.
- Konfirmasi perintah: aplikasi menunggu telemetry dari ESP32 yang membuktikan perintah diterapkan. Bila tidak ada balasan dalam 6 detik, muncul pesan galat.
- Daftar peristiwa dari ESP32, dan pengaturan awalan topik MQTT (ikon gir).
- Menyambung ulang otomatis bila internet putus.

## Cara menjalankan
1. Pasang **Expo Go** (Play Store / App Store) di HP. Proyek ini memakai Expo SDK 58, jadi gunakan Expo Go versi terbaru.
2. Di laptop, dari folder ini:
   ```
   npm install
   npx expo start
   ```
3. Pindai QR yang muncul dengan Expo Go (Android) atau kamera (iOS). HP dan laptop harus satu Wi-Fi. Bila tidak terhubung (Wi-Fi tamu/kampus atau firewall), pakai:
   ```
   npx expo start --tunnel
   ```
4. Buka Wokwi (proyek IOT), jalankan simulasi, dan biarkan **tab Wokwi terbuka di depan** (simulasi berhenti bila tab tersembunyi). Sketch harus yang terbaru dari `sketch.ino` (sudah ada topik `cmd/light`).
5. Status di aplikasi berubah menjadi **Wokwi tersambung**. Tombol aktif hanya saat Wokwi mengirim data.

## Build APK dan update otomatis (EAS)
Proyek terhubung ke Expo: `@smartglobalnusantara/smart-street-lighting` (ID di `app.json`). Perlu login Expo di komputer (`npx eas-cli login`, dilakukan Anda sendiri).

**Build APK (sekali saja, atau saat versi aplikasi/native berubah):**
```
npx eas-cli build --platform android --profile preview
```
Hasilnya tautan unduh APK di <https://expo.dev/accounts/smartglobalnusantara/projects/smart-street-lighting/builds>. Buka tautan itu atau pindai QR-nya di HP, unduh, lalu pasang (izinkan "pasang dari sumber tidak dikenal"). **Profil build menentukan saluran update**: profil `preview` memakai saluran `preview`, profil `production` memakai `production` (lihat `eas.json`). iOS tidak bisa dipasang langsung tanpa akun Apple Developer berbayar.

Paket gratis Expo membatasi jumlah build Android per bulan. Bila jatah habis, build ditolak sampai bulan berikutnya; update OTA (di bawah) tidak memakai jatah build.

**Update tanpa build ulang (OTA):** setelah mengubah kode JavaScript/tampilan, kirim ke saluran yang **sama dengan profil build APK-nya** (untuk APK `preview`: `--channel preview`; salah saluran = HP tidak menerima update):
```
npx eas-cli update --channel preview --environment preview --message "ringkasan perubahan"
```
Aplikasi di HP mengecek update saat dibuka dan saat kembali ke layar depan, lalu langsung memuat ulang dengan versi baru (`src/useAutoUpdate.ts`). Batasannya: OTA hanya untuk kode JS dan aset. Bila Anda menambah pustaka native, mengubah izin/ikon/`app.json` native, atau menaikkan `version`, build APK harus diulang. Update hanya sampai ke APK dengan `version` yang sama (`runtimeVersion` mengikuti versi aplikasi).

## Catatan
- Aplikasi memakai broker publik `broker.hivemq.com` lewat WebSocket aman (port 8884). HP butuh internet. Broker publik tidak privat: jangan kirim data rahasia.
- Awalan topik bawaan `sekolah/siraj/streetlight/01` harus sama dengan `TOPIC_PREFIX` di sketch. Ubah lewat ikon gir bila perlu.
- Tidak ada token atau kata sandi di aplikasi ini.

## Struktur
- `App.tsx` — layar utama dan pengaturan
- `src/mqttClient.ts` — klien MQTT (Paho, WebSocket) dengan sambung ulang
- `src/useStreetLight.ts` — status, perintah, dan konfirmasi dari ESP32
- `src/components/Scene.tsx` — gambar lampu jalan (SVG)

## Bila aplikasi tidak tersambung
Bila tidak ada data, aplikasi menampilkan kotak **"Belum ada data dari ESP32"** berisi status broker, **penyebab terakhir** kegagalan sambungan (mis. "gagal tersambung ke broker: ..."), dan langkah pemeriksaan. Cek berurutan: simulasi Wokwi berjalan dengan `MQTT=OK`, tab Wokwi di depan, sketch terbaru, dan awalan topik (ikon gir) sama dengan `TOPIC_PREFIX`.

Koneksi dibuat lebih tahan banting: aplikasi hanya berlangganan topik yang dipakai (`telemetry`, `event`), dianggap tersambung hanya setelah subscribe dikonfirmasi broker, menyambung ulang otomatis, dan **menyambung ulang segera saat aplikasi kembali ke layar depan** (soket bisa mati diam-diam saat HP terkunci atau jaringan berganti).

## Status pengujian
Diuji: pengetikan (`tsc`); `npm run test:koneksi` (15 pemeriksaan: sambung, telemetry, publish, sambung ulang paksa, pulih otomatis setelah soket diputus, berhenti bersih) terhadap broker asli di Node; dan seluruh tombol (Siang, Malam, Sensor, Matikan lampu manual) lewat build web aplikasi terhadap **simulasi Wokwi asli**. **Belum diuji di HP sungguhan atau Expo Go.** Perilaku khusus HP (soket mati saat layar dikunci) hanya ditangani lewat kode, belum diamati langsung.
