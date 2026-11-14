# Checklist Pengumpulan

## Berkas
- [ ] `diagram.json`, `sketch.ino`, `libraries.txt`
- [ ] `node-red-flow.json` (diekspor ulang bila diubah; pastikan **tidak ada token**)
- [ ] `.env.example` (**bukan** `.env`)
- [ ] `README.md`, `desain-sistem.md`
- [ ] `skenario-pengujian.csv` terisi (hasil aktual, status, bukti)
- [ ] `laporan-proyek.md` — semua tanda **[ISI SETELAH PENGUJIAN]** sudah diisi
- [ ] `panduan-presentasi.md`
- [ ] ZIP seluruh berkas

## Bukti (diambil sendiri dari uji nyata)
- [ ] Tautan proyek Wokwi (Save → salin URL)
- [ ] Screenshot Wokwi + Serial Monitor (terang, gelap, hysteresis)
- [ ] Screenshot dashboard laptop dan (bila ada) browser Android
- [ ] Screenshot Telegram: ALARM dan PULIH (token/chat ID disamarkan)
- [ ] Screenshot log dashboard
- [ ] Pasangan Serial vs dashboard untuk beberapa nomor `seq`

## Keamanan
- [ ] Token Telegram tidak ada di flow, laporan, screenshot, ZIP, atau chat
- [ ] Jika token pernah bocor: BotFather → `/revoke`
- [ ] Tidak ada rahasia di payload MQTT

## Sebelum presentasi
- [ ] Tes Telegram terpisah berhasil
- [ ] Latihan naskah demo sekali
- [ ] Jawaban pertanyaan guru sudah dibaca
