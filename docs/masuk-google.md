# Masuk dengan akun Google

Akun Google adalah **satu-satunya** pintu masuk. Sandi bersama dicabut pada
5 Desember 2026 atas permintaan RSCM — dicabut sampai ke kodenya, bukan
disembunyikan dari layar: rute `/api/masuk` dihapus, dan tiket lama yang
dibuat lewat pintu itu ditolak `bacaTiket()`, jadi sesi yang sedang berjalan
berhenti saat deploy, bukan 12 jam sesudahnya.

⚠️ Konsekuensinya: **tidak ada pintu cadangan**. Kalau client secret dicabut
atau Google tidak bisa dihubungi, tidak ada yang bisa masuk. Jalan keluarnya
adalah deploy ulang versi sebelum 5 Desember 2026 (`bash deploy/kirim.sh
<commit>`), yang mengembalikan sandi bersama. `RSCM_PASSWORD` sengaja
dibiarkan di `.env.dasbor` supaya jalan itu tetap satu langkah.

Dalam keadaan bawaan SSO **mati**: `/api/auth/google` menjawab 404 dan halaman
masuk berkata terus terang bahwa tidak ada cara masuk. Menyalakannya cukup
dengan mengisi `.env.dasbor` lalu restart — tanpa deploy, tanpa build.

---

## 1. Yang dibuat di Google Cloud Console

Project **MarkPlusProject** → **APIs & services** → **Credentials** →
**Create credentials** → **OAuth client ID**.

| Isian | Nilai |
|---|---|
| Application type | **Web application** |
| Name | `RSCM-Kobo` |
| Authorised redirect URIs | `https://rscm.flazinsight.com/api/auth/google/callback` |
| | `http://localhost:3000/api/auth/google/callback` (untuk pengembangan) |

**Authorised JavaScript origins tidak perlu diisi.** Penukaran kode jadi token
terjadi di server; peramban tidak pernah memanggil endpoint token Google, jadi
tidak ada permintaan lintas asal. Kolom itu baru perlu untuk Google One Tap.

Alamat callback harus **sama persis**, karakter per karakter. Satu garis miring
berlebih membuat Google menolak dengan `redirect_uri_mismatch`.

Dari layar setelah client dibuat, ambil **Client ID** dan **Client secret**.

### OAuth consent screen

Kalau belum pernah diisi untuk project ini: tipe **Internal** bila semua yang
masuk memakai akun Google Workspace MarkPlus; **External** bila ada akun di luar
itu (mis. orang RSCM dengan Gmail). External yang masih "Testing" membatasi
jumlah akun penguji — tambahkan email mereka di daftar Test users, atau
terbitkan (publish) aplikasinya.

---

## 2. Yang diisi di server

Semua ada di `/var/www/rscm/.env.dasbor` (mode 600, tidak pernah lewat git).
PM2 membacanya saat proses dinyalakan.

```bash
ssh root@145.79.10.104 'cat >> /var/www/rscm/.env.dasbor <<EOF
GOOGLE_CLIENT_ID=<Client ID dari Console>
GOOGLE_CLIENT_SECRET=<Client secret dari Console>
GOOGLE_DOMAIN_DIIZINKAN=markplusinc.com
GOOGLE_EMAIL_DIIZINKAN=
RSCM_SUPER_ADMIN=hary4di@gmail.com
EOF
cd /var/www/rscm && pm2 startOrRestart deploy/ecosystem.config.cjs --update-env'
```

⛔ `pm2 restart rscm-kobo --update-env` TIDAK cukup, dan diamnya menyesatkan:
perintah itu memuat ulang prosesnya tetapi **tidak membaca ulang**
`ecosystem.config.cjs`, jadi nilai lama tetap terpakai dan aplikasinya tampak
jalan — hanya saja dengan kredensial yang belum ada. Terbukti di server pada
4 Desember 2026: sesudah `.env.dasbor` diisi benar, `/api/auth/google` masih
memakai Client ID lama sampai dijalankan dengan `startOrRestart`.

Memverifikasi dari luar, tanpa perlu login:

```bash
curl -s https://rscm.flazinsight.com/api/sso-status
curl -s -D - -o /dev/null https://rscm.flazinsight.com/api/auth/google | grep -i location
```

Yang harus terlihat di URL otorisasi: `client_id` yang benar, `redirect_uri`
yang persis sama dengan yang didaftarkan, `code_challenge_method=S256`, `state`,
dan `nonce`.

⛔ **Jangan menilai kredensial dari status HTTP halaman Google.** Endpoint
otorisasi Google menjawab **200 untuk client_id apa pun**, termasuk yang
dikarang. Yang membuktikan hanya isi halamannya (`invalid_client` /
"OAuth client was not found") atau login sungguhan.

---

## 3. Siapa yang boleh masuk

Ini satu-satunya penjaga antara tombol Google dan data responden, yang memuat
nama dan nomor telepon. Tanpa daftar ini, siapa pun yang punya akun Gmail bisa
masuk.

| Variabel | Arti |
|---|---|
| `GOOGLE_DOMAIN_DIIZINKAN` | domain yang diterima, dipisah koma. `markplusinc.com` menerima semua karyawan |
| `GOOGLE_EMAIL_DIIZINKAN` | email satu per satu di luar domain itu, dipisah koma |

**Menolak secara bawaan.** Kalau keduanya kosong, tidak ada akun Google yang
diterima — salah ketik di `.env.dasbor` tidak akan membuka pintu, ia hanya
menutupnya.

Pencocokan domain **persis**, bukan "berakhiran". `orang@evil-markplusinc.com`
dan `orang@sub.markplusinc.com` ditolak. Perilaku ini dikunci tes di
`dashboard/src/lib/google.test.ts`; jalankan `npm test` di folder `dashboard`.

Parameter `hd` pada URL otorisasi hanya **petunjuk tampilan** untuk Google —
ia memilihkan akun domain itu lebih dulu, tetapi bisa diabaikan dan **bukan**
penjaga. Yang menentukan adalah pemeriksaan di callback.

**Mencabut akses satu orang** = buka **/admin** dan tekan "Cabut". Tidak perlu
SSH dan tidak perlu restart: izin diperiksa ulang pada setiap permintaan, jadi
permintaan berikutnya dari orang itu sudah ditolak walau tiketnya masih berlaku.

Yang masuk lewat aturan `.env` (`GOOGLE_DOMAIN_DIIZINKAN`) tidak bisa dicabut
dari layar — aturan itu letaknya di `.env.dasbor`. Ubah berkasnya, lalu
`cd /var/www/rscm && pm2 startOrRestart deploy/ecosystem.config.cjs --update-env`.

Untuk memutus SEMUA sesi sekarang juga, ganti `RSCM_SESSION_SECRET`.

---

## 4. Siapa yang mengatur daftarnya

`RSCM_SUPER_ADMIN` berisi SATU alamat. Alamat itu selalu masuk sebagai admin,
tidak perlu ada di daftar, dan tidak bisa dihapus atau diturunkan dari layar.
Itu pintu darurat: kalau daftarnya rusak atau seseorang salah mencabut akses,
alamat inilah yang masih bisa memperbaikinya.

Admin membuka **/admin** untuk menambah, menaikkan, menurunkan, dan mencabut
akun Google. Daftarnya disimpan sebagai `akses.json` di `/var/www/rscm-data`,
di LUAR pohon kode — `deploy/kirim.sh` menghapus dan menulis ulang pohon kode
tiap deploy, jadi daftar yang disimpan di sana akan hilang diam-diam pada
deploy berikutnya. Setiap perubahan dicatat di `akses-jejak.jsonl`.

Setiap sesi menunjuk satu akun Google, jadi setiap tindakan di halaman /admin
tercatat atas nama orang — bukan atas nama sandi yang dipegang bersama.

---

## 5. Kalau Google bermasalah

Tidak ada pintu cadangan, jadi pemulihannya adalah **deploy ulang versi
sebelum sandi bersama dicabut**:

```bash
bash deploy/kirim.sh <commit-sebelum-5-des-2026>
```

Versi itu masih punya `/api/masuk`, dan `RSCM_PASSWORD` masih ada di
`.env.dasbor`, jadi sandi bersama langsung hidup lagi tanpa menyiapkan apa pun.
Sesudah Google beres, deploy maju lagi.

Yang TIDAK menolong: mengganti `RSCM_SESSION_SECRET` (itu hanya melogout
semua orang), atau menyunting `akses.json` (daftar izin tidak ada gunanya
kalau pintunya tidak bisa dibuka).

---

## 6. Jebakan yang sudah diperhitungkan

| Hal | Kenapa dibuat begitu |
|---|---|
| `state` + PKCE `S256` + `nonce` | kode otorisasi yang dicegat tidak bisa ditukar oleh orang lain |
| state dibandingkan **sebelum** kode ditukar | urutan terbalik berarti kode sudah terpakai sebelum sempat ditolak |
| cookie bekal dibuang begitu dipakai | tombol "kembali" di peramban tidak bisa memutar ulang kode yang sama |
| cookie bekal `SameSite=Lax`, bukan `Strict` | Strict tidak ikut terkirim saat Google mengembalikan orangnya lewat navigasi tingkat atas |
| id_token diverifikasi `jose` ke kunci publik Google | tanda tangan, issuer, audience, dan kedaluwarsa jangan dirakit sendiri |
| `email_verified` wajib `true` | alamat yang belum diverifikasi bisa diklaim orang lain |
| badan balasan galat Google tidak pernah dicatat | balasannya bisa memuat kembali client_secret |
| rute `/api/sso-status` selalu ada | kalau rutenya ikut hilang saat SSO mati, klien harus menebak dari status HTTP — dan itu cara yang pernah gagal diam-diam |
