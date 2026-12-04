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

# Kunci tanda tangan cookie + masuk Google. RSCM_PASSWORD sudah TIDAK dipakai
# sejak sandi bersama dicabut (5 Des 2026); baris itu hanya disimpan supaya
# deploy mundur ke versi lama langsung bisa dipakai.
ssh root@145.79.10.104 'cat > /var/www/rscm/.env.dasbor <<EOF
RSCM_SESSION_SECRET=<64-karakter-acak>
RSCM_SUPER_ADMIN=hary4di@gmail.com
GOOGLE_CLIENT_ID=<dari Google Cloud Console>
GOOGLE_CLIENT_SECRET=<dari Google Cloud Console>
GOOGLE_DOMAIN_DIIZINKAN=markplusinc.com
EOF
chmod 600 /var/www/rscm/.env /var/www/rscm/.env.dasbor'
```

Kunci acak: `openssl rand -hex 32`. Mengganti `RSCM_SESSION_SECRET` membuat
semua sesi yang sedang berjalan logout — itu cara mencabut akses.

Masuk dengan akun Google bersifat opsional dan **mati** kalau `GOOGLE_CLIENT_ID`
dan `GOOGLE_CLIENT_SECRET` tidak ada di `.env.dasbor`. Cara menyalakannya,
beserta daftar siapa yang boleh masuk: [`docs/masuk-google.md`](../docs/masuk-google.md).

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
| `.env` + `.env.dasbor` wajib ada lebih dulu | aplikasi tayang tetapi tidak bisa dipakai; gejalanya terbaca sebagai login Google yang gagal |
| ukuran arsip ≥ 100 KB | `git archive` yang salah prefiks menghasilkan arsip kosong 10 KB dan keluar 0 |
| 6 berkas kunci + jumlah survei dihitung sesudah ekstraksi | `tar -x` tanpa `-f -` tidak membaca stdin tetapi keluar 0 |
| `ssh -T` | tanpa `-T`, ssh mengalokasikan pty dan merusak aliran tar biner |
| tiap blok ssh dibungkus `if ! ssh` | `set -e` saja tidak cukup; `KODE=$?` sesudah heredoc tidak pernah tercapai |
| venv Python dibangun di `/var/www/rscm/.venv` | VPS punya python3 tanpa openpyxl, dan python sistem dipakai 57 aplikasi lain — jangan dikotori |
| `kobo_pull.py --cek` dijalankan DARI VPS | token/jaringan yang bermasalah ketahuan saat deploy, bukan saat Hary menekan tombol tarik |
| `npm test` dijalankan di VPS, jumlahnya dicetak | daftar izin masuk Google dan keabsahan tiket sesi tidak terlihat rusak dari luar sampai ada yang masuk tanpa hak; "lulus" tanpa angka tidak membuktikan ada tes yang berjalan |
| `npm ci --include=dev` | `NODE_ENV=production` membuat npm melewati devDependencies, padahal build butuh tailwindcss dan typescript |
| `.gitattributes` di akar + `-c core.autocrlf=false` | CRLF masuk arsip membuat skrip `.sh` di server gagal dengan pesan yang membingungkan |
| `/api/sehat` dibandingkan dengan commit yang dikirim | `pm2 --update-env` tidak memperbarui variabel yang sudah terekam; tanpa perbandingan ini, deploy gagal terlihat berhasil |
| `/` harus 307 dan `/api/status` harus 401 tanpa cookie | gerbang yang lolos karena redirect di dalam Suspense tetap menjawab 200; data di baliknya memuat PII responden |
| `pm2 save` dilewati kalau ada app tim lain yang turun | dump PM2 memuat SELURUH 57 aplikasi; menyimpan saat salah satunya berhenti membuatnya tidak bangkit setelah reboot |

## Data tidak ikut terhapus

`deploy/kirim.sh` menghapus dan menulis ulang pohon kode, tetapi **tidak
menyentuh** `/var/www/rscm-data`, `.env`, `.env.dasbor`, dan `.venv`.
Cache tarikan dan berkas XLSX aman melewati deploy.

## Tarikan terjadwal

Terpasang: **tiap hari 06:00 WIB**.

```cron
0 23 * * * /var/www/rscm/deploy/tarik-harian.sh >> /var/log/rscm-tarik.log 2>&1
```

⚠️ `23:00` itu UTC. VPS ini jalan di `Etc/UTC`, jadi 23:00 UTC = **06:00 WIB
hari berikutnya**. Menulis `0 6 * * *` akan menjalankannya pukul 13:00 WIB.

| Hal | Nilai |
|---|---|
| Skrip | `/var/www/rscm/deploy/tarik-harian.sh` (ikut tiap deploy) |
| Log | `/var/log/rscm-tarik.log`, dirotasi mingguan, disimpan 8 pekan |
| Berkas disimpan | 30 XLSX terbaru, selebihnya dihapus otomatis |

Melihat hasilnya:

```bash
ssh root@145.79.10.104 "tail -40 /var/log/rscm-tarik.log"
```

Di dasbor, tarikan terjadwal tercatat di riwayat dengan pemicu `jadwal`;
yang dari tombol tercatat `manual`.

### Kenapa butuh kunci

Cron dan tombol Tarik memanggil skrip Python yang sama. Kalau keduanya jalan
bersamaan, mereka menulis cache mentah dan `riwayat.json` yang sama, dan
tabrakannya tidak bersuara — cache separuh tertulis baru ketahuan sebagai
JSON rusak pada tarikan berikutnya.

`kobo_pull.py` memegang `penarik.lock` di folder data, dibuat dengan
`O_CREAT|O_EXCL` supaya tidak ada celah antara memeriksa dan membuat. Yang
kedua berhenti dengan kode 1 dan pesan jelas. Kunci sisa proses yang mati
dibuang otomatis.

⛔ Pemeriksaan "proses masih hidup" TIDAK boleh disederhanakan jadi
`os.kill(pid, 0)` saja. Di Linux PID mati melempar `ProcessLookupError`,
tetapi di Windows melempar `OSError WinError 87`; kalau itu diperlakukan
sebagai galat izin, kunci sisa proses mati tidak pernah dibuang dan penarik
terkunci selamanya. Terbukti 4 Desember 2026, dan Hary juga menjalankan
penarik dari Windows.

### Memasang ulang (kalau cron hilang)

```bash
scp deploy/logrotate-rscm root@145.79.10.104:/etc/logrotate.d/rscm-tarik
ssh root@145.79.10.104 '(crontab -l 2>/dev/null | grep -v tarik-harian.sh;   echo "0 23 * * * /var/www/rscm/deploy/tarik-harian.sh >> /var/log/rscm-tarik.log 2>&1") | crontab -'
```
