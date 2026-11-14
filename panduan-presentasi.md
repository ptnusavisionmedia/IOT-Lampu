# Panduan Presentasi — Smart Street Lighting

## Bahan presentasi (10 bagian)

1. **Judul dan tujuan** — lampu jalan otomatis, bisa dipantau, ada notifikasi.
2. **Masalah** — lampu boros/manual, kerusakan tak terpantau.
3. **Arsitektur** — diagram blok: LDR/tombol → ESP32 → MQTT → Node-RED → Dashboard + Telegram.
4. **Rangkaian Wokwi** — tabel pin (GPIO34, 23, 18, 19) dan `diagram.json`.
5. **Logika kontrol** — hysteresis 2500/1800, kondisi awal, tiga mode.
6. **Gangguan simulasi** — `lamp_command` vs `lamp_output`, alarm 3 detik.
7. **MQTT dan JSON** — topik, contoh payload, kebijakan retained.
8. **Dashboard** — gauge, grafik, kontrol, log; akses laptop dan browser Android.
9. **Telegram dan pengujian** — notifikasi berbasis perubahan + cooldown; tabel hasil uji (isi dari data nyata).
10. **Keterbatasan dan kesimpulan** — simulasi bukan lampu nyata; pengembangan: sensor arus, broker privat, autentikasi.

## Persiapan sebelum demo
- Wokwi sudah berjalan, Serial Monitor terbuka, slider lux bisa dijangkau.
- Node-RED berjalan dengan `.\jalankan-nodered.ps1`; **TES Telegram** sudah berhasil.
- Dashboard terbuka di laptop (dan HP bila ada).
- Jangan tampilkan token/chat ID di layar.
- Siapkan screenshot cadangan **yang Anda ambil sendiri** dari uji nyata.

## Naskah demo (±5 menit)

1. **Terang** — "Lux saya buat terang. ADC rendah, perintah OFF, LED mati. Dashboard menunjukkan hal yang sama dan nomor sampel sama dengan Serial Monitor."
2. **Gelap** — "Saya geser ke gelap. ADC melewati 2500, perintah ON, LED menyala."
3. **Hysteresis** — "Saya naikkan sedikit cahaya sampai ADC sekitar 2000, antara 1800 dan 2500. Lampu tetap ON, tidak berkedip. Itu gunanya hysteresis."
4. **Kontrol manual** — "Tekan tombol MODE: MANUAL ON, lalu MANUAL OFF. Dari dashboard juga bisa. Status baru tampil setelah ESP32 mengonfirmasi lewat telemetry."
5. **Gangguan** — "Saya buat perintah ON lalu tekan tombol GANGGUAN. LED dipaksa mati. Setelah 3 detik alarm menyala."
6. **Telegram** — "Notifikasi alarm masuk satu kali, tidak setiap telemetry."
7. **Pemulihan** — "Tekan GANGGUAN lagi. LED menyala, alarm padam, Telegram mengirim pesan pulih."

## Pertanyaan guru dan jawaban sederhana

- **Apa itu hysteresis dan kenapa dipakai?** Dua ambang berbeda: ON di 2500, OFF di 1800. Di antaranya lampu mempertahankan keadaan terakhir. Tanpa itu, cahaya yang naik-turun di sekitar satu ambang membuat lampu berkedip.
- **Apa itu MQTT?** Cara kirim pesan ringan lewat broker: pengirim *publish* ke sebuah topik, penerima yang *subscribe* ke topik itu menerimanya. ESP32 dan Node-RED tidak perlu saling kenal langsung.
- **Kenapa JSON?** Formatnya teks berstruktur (`{"adc":3100,"mode":"AUTO"}`) sehingga mudah dibaca manusia dan diurai program, dan field bisa ditambah tanpa merusak yang lama.
- **Kalau internet/MQTT putus, apakah lampu mati?** Tidak. Kontrol dibaca dan dijalankan di ESP32. Yang putus hanya pemantauan; setelah tersambung ulang, status terbaru dikirim lagi.
- **Apa bedanya gangguan simulasi dengan kerusakan lampu nyata?** Di simulasi, kami sendiri memaksa LED OFF lewat tombol dan "alarm" berarti perintah ON tetapi output simulasi OFF. Pada lampu nyata, pin ESP32 tetap HIGH walau lampu putus, jadi perlu umpan balik seperti sensor arus atau sensor cahaya di lampu.
- **Kenapa perintah dari dashboard tidak retained?** Supaya perintah lama tidak dijalankan tanpa sengaja saat ESP32 tersambung kembali dan menimpa perubahan terbaru dari tombol.
- **Kenapa token Telegram tidak di ESP32?** Token adalah rahasia; di Node-RED lokal bisa disimpan di variabel lingkungan, sementara pesan MQTT publik bisa dibaca siapa saja.
- **Apakah ini AI/machine learning?** Tidak. AI hanya membantu pengerjaan. Logikanya aturan ambang yang pasti dan mudah dijelaskan.
- **Kenapa nilai ADC, bukan lux?** Sensor memberi tegangan yang dibaca ADC; mengubahnya ke lux butuh kalibrasi dengan alat ukur. Untuk keputusan gelap/terang, ADC mentah sudah cukup asal ambangnya dikalibrasi.
