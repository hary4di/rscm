# Masuk dengan akun Google

Dasbor punya dua pintu: **sandi bersama** (selalu ada) dan **akun Google**
(menyala hanya kalau kredensialnya diisi). Keduanya menghasilkan tiket sesi
yang sama, jadi gerbang di `middleware.ts` tidak perlu tahu lewat mana orangnya
masuk.

Dalam keadaan bawaan SSO **mati**: tombolnya tidak muncul, `/api/auth/google`
menjawab 404. Menyalakan dan mematikannya cukup dengan mengisi atau
mengosongkan `.env.dasbor` lalu restart — tanpa deploy, tanpa build.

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
EOF
pm2 restart rscm-kobo --update-env'
```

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

**Mencabut akses satu orang** = hapus emailnya dari daftar (atau cabut akun
Google-nya di Workspace), lalu `pm2 restart rscm-kobo --update-env`. Sesinya
yang sedang berjalan tetap hidup sampai 12 jam; untuk memutusnya sekarang juga,
ganti `RSCM_SESSION_SECRET` — itu melogout semua orang.

---

## 4. Kenapa sandi bersama tetap ada

Sandi bersama adalah jalan darurat ketika client secret bermasalah atau Google
sedang tidak bisa dihubungi. Mematikannya nanti cukup dengan mengosongkan
`RSCM_PASSWORD` — tetapi jangan buru-buru: kalau keduanya mati bersamaan,
tidak ada yang bisa masuk sama sekali.

---

## 5. Jebakan yang sudah diperhitungkan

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
