# Laporan Proyek: Smart Street Lighting Berbasis ESP32, MQTT, Node-RED, dan Telegram

Nama: ______  Kelas: ______  Tanggal: ______

> Bagian bertanda **[ISI SETELAH PENGUJIAN]** harus diisi dari hasil nyata. Jangan mengarang data.

## 1. Latar Belakang
Lampu jalan yang menyala manual atau terjadwal kaku boros energi dan sulit dipantau. Proyek ini mensimulasikan lampu jalan pintar yang menyala sesuai gelap-terang, dapat dikontrol dari jarak jauh, dan memberi notifikasi bila lampu tidak menyala sesuai perintah. Pengerjaan dibantu AI; logika proyek tidak memakai machine learning karena cukup dengan aturan ambang dan hysteresis.

## 2. Rumusan Masalah
1. Bagaimana lampu menyala otomatis tanpa berkedip di sekitar ambang cahaya?
2. Bagaimana lampu dikontrol manual dan dipantau jarak jauh?
3. Bagaimana mendeteksi (dalam simulasi) lampu yang gagal mengikuti perintah dan memberi tahu pengguna?

## 3. Tujuan
1. Membuat kontrol otomatis LDR dengan hysteresis.
2. Menyediakan mode AUTO, MANUAL ON, MANUAL OFF.
3. Menghubungkan ESP32 ke dashboard lewat MQTT berformat JSON.
4. Mengirim notifikasi Telegram saat alarm mulai dan pulih.
5. Menguji siang-malam, kontrol manual, dan sinkronisasi status.

## 4. Alat dan Layanan
ESP32 DevKit (Wokwi), modul LDR, LED + resistor 220 Ω, dua tombol; Wokwi, broker MQTT publik HiveMQ, Node-RED, `@flowfuse/node-red-dashboard`, Telegram Bot API (BotFather), PubSubClient, ArduinoJson.

## 5. Desain Sistem
Lihat `desain-sistem.md` (diagram blok, kebutuhan, aturan kontrol). Ringkasan: ESP32 mengontrol lampu secara lokal; MQTT membawa telemetry, status, dan perintah; Node-RED menampilkan dashboard dan mengirim Telegram.

## 6. Variabel dan Hysteresis
`adc` adalah ADC mentah (bukan lux; tinggi = gelap pada rangkaian ini). ON saat `adc ≥ threshold_on` (awal 2500), OFF saat `adc ≤ threshold_off` (awal 1800), di antaranya perintah dipertahankan. Angka awal perlu dikalibrasi: **[ISI SETELAH PENGUJIAN: ADC terang = ___, ADC gelap = ___, ambang akhir = ___/___]**.

## 7. Pemetaan Pin
| Fungsi | GPIO |
|---|---|
| LDR AO | 34 |
| LED (via 220 Ω) | 23 |
| Tombol PERBAIKI | 18 |
| Tombol GANGGUAN | 19 |

## 8. Komunikasi MQTT dan Payload JSON
Awalan `sekolah/siraj/streetlight/01`; topik `telemetry`, `status`, `config`, `event`, `cmd/mode`, `cmd/threshold`. QoS 0. Status dan config retained; perintah dan telemetry tidak. Contoh payload dan tabel lengkap ada di `desain-sistem.md`. Keterbatasan broker publik: tidak privat, tanpa jaminan ketersediaan, topik bisa bentrok.

## 9. Dashboard
Gauge ADC, grafik ADC, indikator perintah/output/alarm/online/kedaluwarsa, tombol mode, form ambang dengan validasi, ambang yang diterapkan ESP32, waktu telemetry terakhir, dan log kejadian (maks. 40 baris). Status berasal dari telemetry ESP32, bukan dari tombol dashboard. Diakses lewat browser laptop dan browser Android (bukan aplikasi native). **[ISI: screenshot dashboard — nama berkas: ___]**

## 10. Notifikasi Telegram
Node-RED memanggil Bot API lewat HTTP Request; token dan chat ID dari variabel lingkungan lokal. Pesan dikirim saat alarm mulai dan pulih (berbasis perubahan), pengingat opsional dengan cooldown 60 detik, tanpa retry tak terbatas. **[ISI: screenshot Telegram dengan token/chat ID disamarkan — nama berkas: ___]**

## 11. Metode Pengujian
Tabel di `skenario-pengujian.csv` dijalankan satu per satu di Wokwi dan dashboard; hasil aktual dan bukti dicatat. Kesesuaian data diperiksa dengan membandingkan nomor `seq` Serial Monitor dan dashboard.

## 12. Hasil Pengujian
**[ISI SETELAH PENGUJIAN]** Salin ringkasan dari `skenario-pengujian.csv`.

| ID | Hasil aktual | Lulus/Gagal | Bukti |
|---|---|---|---|
| T01–T24 | | | |

## 13. Panduan Analisis (hapus setelah diisi)
- Apakah hasil aktual sama dengan harapan? Jika tidak, apa penyebabnya (kalibrasi, arah ADC, jaringan)?
- Berapa lebar zona hysteresis dan apakah lampu berkedip tanpanya?
- Berapa lama alarm terdeteksi setelah gangguan (harusnya ≈ 3 detik) dan berapa lama Telegram sampai?
- Apakah ada nomor `seq` yang terlewat di dashboard? Mengapa (QoS 0)?
- Apa yang terjadi saat MQTT putus dan tersambung kembali?

## 14. Keterbatasan Simulasi
- Output pin LED bukan bukti lampu fisik menyala; kerusakan lampu nyata butuh umpan balik tambahan seperti sensor arus.
- ADC mentah tidak setara lux; ambang perlu dikalibrasi ulang di perangkat nyata.
- Broker publik tidak aman untuk data sensitif.
- MQTT QoS 0 dapat kehilangan pesan; ambang tidak tersimpan setelah reboot; dashboard tanpa autentikasi.
- Waktu simulasi Wokwi tidak identik dengan perangkat nyata.

## 15. Kesimpulan Sementara
Rancangan dan program telah disusun sesuai kebutuhan. Apakah seluruh fungsi berjalan sesuai harapan **belum dapat disimpulkan sebelum pengujian dilakukan**. **[ISI KESIMPULAN SETELAH PENGUJIAN]**

## 16. Referensi
Gunakan hanya yang benar-benar Anda baca:
- Wokwi Docs — ESP32, Wi-Fi, photoresistor, LED, pushbutton: <https://docs.wokwi.com>
- Node-RED: <https://nodered.org/docs/>
- FlowFuse Node-RED Dashboard 2.0: <https://dashboard.flowfuse.com>
- Telegram Bot API: <https://core.telegram.org/bots/api>
- PubSubClient: <https://github.com/knolleary/pubsubclient>
- ArduinoJson: <https://arduinojson.org>
- HiveMQ public broker: <https://www.hivemq.com/mqtt/public-mqtt-broker/>

(Catatan: saya belum membuka halaman-halaman ini saat menyusun berkas; periksa isinya sebelum mengutipnya.)
