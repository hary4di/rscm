# Deploy rscm.flazinsight.com

Jangan susun ulang prosedur ini. Isinya hasil dari jebakan yang sudah pernah
menggagalkan deploy Next ke VPS yang sama, dan sebagian besar gagal **tanpa
bersuara** — keluar dengan kode 0 sambil tidak menayangkan apa pun.

## Produksi

| Hal | Nilai |
|---|---|
| Domain | `rscm.flazinsight.com` |
| VPS | `145.79.10.104` (SSH root, sudah di `~/.ssh/config`) |
| Folder kode | `/var/www/rscm` |
| Folder data | `/var/www/rscm-data` (cache mentah + XLSX, **di luar** pohon kode) |
| Proses PM2 | `rscm-kobo` |
| Port | `3360`, hanya di `127.0.0.1` |
| Bukti versi | `https://rscm.flazinsight.com/api/sehat` |

## Pasang pertama kali

DNS `rscm.flazinsight.com` → `145.79.10.104`, **proxy Cloudflare mati**
(abu-abu). Dengan proxy menyala, certbot HTTP-01 tidak bisa terbit.

### 1. Rahasia di server (sekali saja, tidak pernah lewat git)

```bash
ssh root@145.79.10.104 "mkdir -p /var/www/rscm /var/www/rscm-data"

# Token Kobo — berkas yang sama dengan yang dipakai penarik di laptop
scp .env root@145.79.10.104:/var/www/rscm/.env

# Sandi masuk dasbor + kunci tanda tangan cookie
ssh root@145.79.10.104 'cat > /var/www/rscm/.env.dasbor <<EOF
RSCM_PASSWORD=<sandi-pilihan-Hary>
RSCM_SESSION_SECRET=<64-karakter-acak>
EOF
chmod 600 /var/www/rscm/.env /var/www/rscm/.env.dasbor'
```

Kunci acak: `openssl rand -hex 32`. Mengganti `RSCM_SESSION_SECRET` membuat
semua sesi yang sedang berjalan logout — itu cara mencabut akses.

### 2. Tayangkan

```bash
bash deploy/kirim.sh
```

### 3. nginx dan sertifikat

`nginx-rscm.conf` adalah versi **sebelum** certbot.

```bash
scp deploy/nginx-rscm.conf root@145.79.10.104:/etc/nginx/sites-available/rscm
ssh root@145.79.10.104 'ln -sf /etc/nginx/sites-available/rscm /etc/nginx/sites-enabled/rscm && nginx -t && systemctl reload nginx'
ssh root@145.79.10.104 'certbot --nginx -d rscm.flazinsight.com --non-interactive --agree-tos -m hary4di@gmail.com'
```

## Tayangkan ulang / rollback

```bash
bash deploy/kirim.sh            # HEAD
bash deploy/kirim.sh <commit>   # versi lama
```

Yang dikirim adalah **isi commit**, bukan isi folder kerja. Ada perubahan
belum di-commit → skrip berhenti; itu disengaja.

⛔ **Jangan pakai `git checkout` untuk rollback.** Skrip membaca arsip dari
commit yang disebut, HEAD tetap di tempatnya. Itu penting justru saat produksi
bermasalah dan orangnya sedang buru-buru.

## Yang dijaga skrip, dan kenapa

| Penjagaan | Kegagalan yang dicegah |
|---|---|
| sisa disk ≥ 4 GB sebelum mulai | kehabisan ruang di tengah `npm ci` meninggalkan `node_modules` separuh jadi, gejalanya menyesatkan ke "paket rusak" |
| `.env` + `.env.dasbor` wajib ada lebih dulu | aplikasi tayang tetapi tidak bisa dipakai; gejalanya terbaca sebagai "sandi salah" |
| ukuran arsip ≥ 100 KB | `git archive` yang salah prefiks menghasilkan arsip kosong 10 KB dan keluar 0 |
| 6 berkas kunci + jumlah survei dihitung sesudah ekstraksi | `tar -x` tanpa `-f -` tidak membaca stdin tetapi keluar 0 |
| `ssh -T` | tanpa `-T`, ssh mengalokasikan pty dan merusak aliran tar biner |
| tiap blok ssh dibungkus `if ! ssh` | `set -e` saja tidak cukup; `KODE=$?` sesudah heredoc tidak pernah tercapai |
| venv Python dibangun di `/var/www/rscm/.venv` | VPS punya python3 tanpa openpyxl, dan python sistem dipakai 57 aplikasi lain — jangan dikotori |
| `kobo_pull.py --cek` dijalankan DARI VPS | token/jaringan yang bermasalah ketahuan saat deploy, bukan saat Hary menekan tombol tarik |
| `npm ci --include=dev` | `NODE_ENV=production` membuat npm melewati devDependencies, padahal build butuh tailwindcss dan typescript |
| `.gitattributes` di akar + `-c core.autocrlf=false` | CRLF masuk arsip membuat skrip `.sh` di server gagal dengan pesan yang membingungkan |
| `/api/sehat` dibandingkan dengan commit yang dikirim | `pm2 --update-env` tidak memperbarui variabel yang sudah terekam; tanpa perbandingan ini, deploy gagal terlihat berhasil |
| `/` harus 307 dan `/api/status` harus 401 tanpa cookie | gerbang yang lolos karena redirect di dalam Suspense tetap menjawab 200; data di baliknya memuat PII responden |
| `pm2 save` dilewati kalau ada app tim lain yang turun | dump PM2 memuat SELURUH 57 aplikasi; menyimpan saat salah satunya berhenti membuatnya tidak bangkit setelah reboot |

## Data tidak ikut terhapus

`deploy/kirim.sh` menghapus dan menulis ulang pohon kode, tetapi **tidak
menyentuh** `/var/www/rscm-data`, `.env`, `.env.dasbor`, dan `.venv`.
Cache tarikan dan berkas XLSX aman melewati deploy.

## Tarikan terjadwal (opsional)

Belum dipasang. Kalau nanti diminta, satu baris cron sudah cukup — penarik
tidak butuh dasbor untuk jalan:

```cron
# tiap hari 06:00 WIB (VPS jalan di UTC, jadi 23:00 UTC hari sebelumnya)
0 23 * * * cd /var/www/rscm && RSCM_DATA_DIR=/var/www/rscm-data .venv/bin/python kobo_pull.py >> /var/log/rscm-tarik.log 2>&1
```
