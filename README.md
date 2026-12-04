# RSCM — Penarik Data KoboToolbox

Empat survei RSCM tersebar di **lima akun KoboToolbox** (akun pertama kena limit,
sisanya dibuat menyusul). Alat ini menarik semua submission, menerjemahkan kode
jadi label, menyatukan form kembar antar-akun, dan menulis satu berkas Excel
siap olah.

Tahap 1 (**jalan**): penarik baris perintah → XLSX.
Tahap 2 (**jalan**): dasbor web `rscm.flazinsight.com` — tombol tarik, pemantau
progres lapangan per akun, riwayat, dan unduhan XLSX. Lihat `dashboard/` dan
`deploy/README.md`.

Logika gabung-skema dan terjemah label hanya ada di **satu** tempat,
`kobo_pull.py`. Dasbor memanggilnya sebagai proses anak, tidak menulis ulang
logikanya di TypeScript: dua implementasi akan menyimpang diam-diam, dan yang
satu terlanjur dipakai untuk analisis.

## Pasang

```powershell
pip install -r requirements.txt
Copy-Item .env.example .env   # lalu isi token tiap akun
```

`.env` tidak pernah masuk git. Alias akun di `.env` (`KOBO_TOKEN_SPI02`, dst.)
harus sama dengan kolom `account` di `config/surveys.json`.

## Pakai

```powershell
python kobo_pull.py                  # tarik semua survei -> output/RSCM-Kobo-<tanggal>.xlsx
python kobo_pull.py --simpan 30      # sisakan 30 XLSX terbaru, hapus selebihnya
python kobo_pull.py --cek            # cek koneksi + jumlah submission tiap form
python kobo_pull.py --survey pegawai # satu survei saja
python kobo_pull.py --offline        # bangun ulang XLSX dari cache output/raw/
python kobo_pull.py --kode           # tulis kode mentah, bukan label
python kobo_pull.py --out hasil.xlsx
```

Tiap tarikan menyimpan JSON mentah ke `output/raw/`. Jadi mengubah bentuk
keluaran tidak perlu menarik ulang dari API — penting karena akun Kobo ini
pernah kena limit.

Hanya **satu** tarikan boleh jalan pada satu waktu. Yang kedua berhenti
dengan kode 1 dan pesan jelas, karena cron harian dan tombol Tarik di dasbor
memanggil skrip yang sama dan akan saling menimpa cache tanpa bersuara.

Di produksi tarikan berjalan otomatis **tiap hari 06:00 WIB**; lihat
`deploy/README.md`.

## Isi berkas keluaran

| Sheet | Isi |
|---|---|
| `Ringkasan` | jumlah baris per akun vs klaim Kobo, waktu tarik, mode nilai |
| `Budaya Keselamatan`, `Pegawai`, `Pasien OS`, `Pasien F2F` | data gabungan; header = nama variabel |
| `Kamus Variabel` | tiap kolom: label pertanyaan, tipe, daftar pilihan + opsinya, lokasi grup per akun |
| `Catatan Skema` | **baca ini sebelum analisis** — selisih skema antar-akun & jebakan skala |

Sembilan kolom pertama tiap sheet data adalah metadata: `_akun`, `_form_uid`,
`_id`, `_uuid`, `waktu_submit_wib`, `_submission_time`, `_validation_status`,
`_submitted_by`, `__version__`. `_id` unik per form, jadi kunci baris yang
benar adalah pasangan (`_akun`, `_id`).

## Yang perlu diwaspadai (terbukti di data, bukan dugaan)

1. **Skala 0–10: kode Kobo bergeser satu.** Daftar pilihan `PUAS10`, `D1`, dan
   `Mungkin` memakai kode 1–11 untuk nilai skala 0–10. Berkas ini menulis
   *nilai skala*, bukan kode. Merata-ratakan kode mentah dari Kobo menaikkan
   skor satu poin penuh. Terkena: 46 kolom di survei Pasien OS, Pasien F2F,
   dan Pegawai.
2. **Dua ujung skala berisi teks**, mis. `0 (Sangat Tidak Puas)` dan
   `10 (Sangat Puas)`. Bersihkan dulu sebelum menghitung rata-rata.
3. **Satu pertanyaan, grup berbeda per akun.** Mis. S1 ada di `Group_S/S1`
   (SPI02) tapi `Group_S1/S1` (SPI10). Alat ini menyatukan berdasarkan nama
   variabel; kalau disatukan per path, satu pertanyaan akan pecah jadi dua
   kolom setengah kosong.
4. **Demografi pegawai: `hidden` di satu akun, `select_one` di akun lain.**
   Di form SPI02 S3–S9 diisi lewat tautan prefilled (tipe `hidden`, tanpa
   daftar pilihan di skema), di form MONITORING_DP jadi pertanyaan biasa.
   Peta label digabung antar-akun supaya kolom gabungan tidak campur kode dan
   label. Terbukti: 0 sel kode mentah di 114 kolom pilihan survei Pegawai.
5. **63 nomor telepon sudah rusak di sumbernya** (survei Pegawai, akun SPI02,
   kolom `S2`) — tersimpan sebagai `6.29E+12` karena tautan prefilled-nya
   berasal dari spreadsheet. Tidak bisa dipulihkan dari data ini.
6. **Lapangan masih berjalan.** Jumlah submission naik saat alat ini dibangun
   (3.084 → 3.089 dalam hitungan menit). Selalu lihat waktu tarik di sheet
   `Ringkasan`.

## Dasbor

```powershell
cd dashboard
npm install
Copy-Item .env.example .env.local   # isi RSCM_PASSWORD + RSCM_SESSION_SECRET
npm run dev                          # buka http://localhost:3000
```

Gunakan `localhost`, bukan `127.0.0.1`: di mode dev Next 16, halaman yang
dibuka lewat `127.0.0.1` bisa tampil utuh tetapi **tidak terhidrasi**, dan
tombolnya diam tanpa pesan galat.

Isi dasbor: jumlah submission di Kobo **sekarang** per akun dibanding tarikan
terakhir per survei, tombol tarik (semua atau satu survei) dengan log
berjalan, daftar berkas XLSX beserta survei apa saja yang ada di dalamnya,
dan riwayat tarikan.

Dasbor dikunci sandi karena datanya memuat nama dan nomor telepon responden.
Sandi dan kunci sesi tidak pernah masuk git.

## Sumber data

Daftar akun dan form UID ada di `config/surveys.json` dan
`docs/sumber-data-kobo.md`. Token hanya di `.env` lokal.
