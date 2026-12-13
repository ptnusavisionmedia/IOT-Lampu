# Web Panel Lampu Jalan

Halaman web satu berkas (HTML + JavaScript, tanpa build) untuk mengendalikan dan memantau simulasi ESP32 di Wokwi lewat MQTT.

## Isi folder
| Berkas | Fungsi |
|---|---|
| `public/index.html` | Halaman utama. Hanya folder `public/` yang di-hosting. |
| `vercel.json` | Pengaturan Vercel (`outputDirectory: public`). |
| `extra/web-tester.html` | Halaman penguji lama (tabel uji U1–U8), tidak ikut di-hosting. |
| `screenshot/` | Gambar tampilan (data dari ESP32 tiruan, bukan Wokwi asli). |

## Cara kerja koneksi ke Wokwi
Browser membuka WebSocket aman ke `wss://broker.hivemq.com:8884/mqtt`. ESP32 di Wokwi memakai broker dan awalan topik yang sama (`sekolah/siraj/streetlight/01`), jadi:
- **Wokwi → web:** web berlangganan `.../telemetry` dan `.../event`.
- **Web → Wokwi:** web mengirim `.../cmd/mode` dan `.../cmd/light`.

Syarat agar lampu di Wokwi berubah:
1. `sketch.ino` terbaru (ada topik `cmd/light`) berjalan di Wokwi.
2. Simulasi Wokwi berjalan dan tab-nya terbuka di depan (simulasi berhenti bila tab tersembunyi).
3. Awalan topik sama dengan `TOPIC_PREFIX` di sketch. Bawaannya `sekolah/siraj/streetlight/01`; untuk mengganti, klik "ubah topik" di bawah halaman atau buka `index.html?topic=awalan/anda` (hanya huruf, angka, `_`, `-`, dan `/`).

Bila belum ada data dari ESP32, halaman menampilkan kotak "Belum ada data dari ESP32" berisi status broker dan langkah pemeriksaan. Bila sketch di Wokwi masih lama (tanpa `cmd/light`), tombol Siang/Malam menampilkan pesan khusus. Lihat juga bagian "Tidak tersambung?" di README utama.

## Menjalankan
**Lokal:** klik dua kali `public/index.html` (perlu internet untuk pustaka MQTT dan broker).

**Hosting (pilih salah satu):**
- EAS Hosting (sudah dipakai: <https://smart-street-lighting.expo.app>), dari folder `mobile-app`:
  ```
  npx eas-cli deploy --prod --export-dir ../web/public
  ```
- Vercel, dari folder `web` (perlu login Vercel):
  ```
  vercel deploy --prod
  ```
- Hosting statis lain mana pun: unggah isi `public/`.

## Catatan keamanan
URL hosting publik dan broker HiveMQ publik: siapa pun yang tahu URL dan awalan topik bisa mengirim perintah Siang/Malam. Cukup untuk demo sekolah, bukan untuk sistem sungguhan. Tidak ada token atau kata sandi di halaman ini.
