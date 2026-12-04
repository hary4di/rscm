#!/usr/bin/env bash
#
# Kirim dan bangun rscm.flazinsight.com di VPS.
#
#   bash deploy/kirim.sh            # tayangkan HEAD
#   bash deploy/kirim.sh 2ef4d46    # tayangkan commit lain, untuk rollback
#
# Argumen commit itu yang membuat rollback tidak perlu `git checkout`. HEAD
# tetap di tempatnya, jadi nol kemungkinan repo tertinggal detached pada saat
# produksi bermasalah dan orangnya sedang buru-buru.
#
# Pola ini disalin dari Bank Sumut MS dan Jasa Marga-BHT, yang sudah menelan
# enam kegagalan deploy Next ke VPS yang sama. LIMA di antaranya KELUAR DENGAN
# KODE 0, jadi tidak satu pun tertangkap oleh kode keluar. Yang menangkapnya
# pemeriksaan berkas sesudah ekstraksi dan perbandingan commit di akhir.
# Jangan hapus keduanya.
#
#   0. rsync tidak ada di Git Bash Windows. Pengiriman memakai `git archive`
#      yang dipipa ke `tar` di VPS, jadi yang terkirim PERSIS isi commit.
#   1. `set -e` saja tidak cukup; tiap blok ssh dibungkus `if ! ssh ...`.
#   2. `ssh` tanpa `-T` mengalokasikan pty dan merusak aliran tar biner.
#   3. `tar -x` tanpa `-f -` tidak membaca stdin di VPS ini, tetapi keluar 0.
#   4. `.gitattributes` dicari relatif terhadap pohon yang diarsipkan. Repo ini
#      diarsipkan dari AKAR (bukan subfolder), jadi .gitattributes akar terbaca.
#      `-c core.autocrlf=false` dipasang sebagai lapis kedua.
#   5. `npm ci` melewati devDependencies kalau NODE_ENV=production, padahal
#      build butuh tailwindcss dan typescript. Karena itu `--include=dev`.
#
# Khas proyek ini, dan tidak ada di dasbor lain:
#   - Dasbor memanggil penarik Python. VPS punya python3 tetapi TIDAK punya
#     openpyxl, jadi skrip ini membuat venv sendiri di /var/www/rscm/.venv.
#   - Data (cache mentah + XLSX) tinggal di /var/www/rscm-data, DI LUAR pohon
#     kode, supaya tidak ikut terhapus tiap deploy.
#   - Token Kobo (.env) dan kunci dasbor (.env.dasbor) dibuat manual di server
#     dan tidak pernah dikirim dari sini. Skrip menolak jalan kalau keduanya
#     belum ada, supaya tidak menayangkan aplikasi yang pasti gagal.
#
# ⚠️ VPS ini menjalankan 57 aplikasi PM2 lain. Skrip hanya menyentuh
# /var/www/rscm, /var/www/rscm-data, dan satu proses PM2 bernama rscm-kobo.

set -euo pipefail

VPS="${VPS_HOST:-145.79.10.104}"
TUJUAN="/var/www/rscm"
DATA="/var/www/rscm-data"
DOMAIN="rscm.flazinsight.com"
PORT=3360
PM2_NAMA="rscm-kobo"
MIN_DISK_MB=4096
AKAR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUJUKAN="${1:-HEAD}"

cd "${AKAR}"

gagal() {
  echo "GAGAL: $1" >&2
  exit 1
}

KOMIT="$(git rev-parse --verify --quiet "${RUJUKAN}^{commit}")" \
  || gagal "'${RUJUKAN}' bukan commit yang dikenal repo ini. Lihat 'git log --oneline -10'."
VERSI="$(git rev-parse --short "${KOMIT}")"

if [ "${RUJUKAN}" = "HEAD" ]; then
  echo "==> Deploy ${DOMAIN}, versi ${VERSI} dari HEAD, port ${PORT}"
else
  echo "==> Deploy ${DOMAIN}, versi ${VERSI} dari '${RUJUKAN}', port ${PORT}"
  echo "    HEAD tetap di $(git rev-parse --short HEAD). Tidak ada checkout."
fi

# ── 0. Ruang disk dan rahasia di server ─────────────────────────────────
echo "==> Memeriksa ruang disk VPS"
SISA_MB="$(ssh "root@${VPS}" "df -Pm / | awk 'NR==2 {print \$4}'")" || gagal "tidak bisa membaca sisa disk"
echo "    sisa ${SISA_MB} MB (ambang ${MIN_DISK_MB} MB)"
if [ "${SISA_MB}" -lt "${MIN_DISK_MB}" ]; then
  gagal "sisa disk ${SISA_MB} MB di bawah ambang ${MIN_DISK_MB} MB. Bereskan dulu, jangan paksa deploy."
fi

# Rahasia dibuat manual di server. Tanpa ini aplikasi tayang tetapi tidak bisa
# dipakai sama sekali, dan gejalanya menyesatkan ke arah login Google gagal.
echo "==> Memeriksa berkas rahasia di server"
if ! ssh "root@${VPS}" "test -f ${TUJUAN}/.env && test -f ${TUJUAN}/.env.dasbor"; then
  cat >&2 <<PESAN
GAGAL: ${TUJUAN}/.env atau ${TUJUAN}/.env.dasbor belum ada di server.

  Buat sekali, dari komputer Hary:

    ssh root@${VPS} "mkdir -p ${TUJUAN} ${DATA}"
    scp .env root@${VPS}:${TUJUAN}/.env
    ssh root@${VPS} "chmod 600 ${TUJUAN}/.env"

  Lalu .env.dasbor (kunci sesi + kredensial Google), lihat deploy/README.md.
PESAN
  exit 1
fi

# ── 1. Kirim sumber ─────────────────────────────────────────────────────
echo "==> Mengirim sumber (isi commit ${VERSI}, bukan isi folder kerja)"
KOTOR="$(git status --porcelain 2>/dev/null)"
if [ -n "${KOTOR}" ]; then
  if [ "${RUJUKAN}" = "HEAD" ]; then
    gagal "ada perubahan yang belum di-commit. Commit dulu, supaya yang tayang sama dengan yang tercatat di git."
  fi
  echo "    ⚠️ ada perubahan belum di-commit, dan semuanya tertinggal:"
  printf '%s\n' "${KOTOR}" | sed 's/^/       /'
fi

# Folder sumber lama dibersihkan supaya berkas yang sudah dihapus di git tidak
# tertinggal hidup di produksi. Yang SENGAJA tidak disentuh:
#   .env, .env.dasbor   rahasia, dibuat manual
#   .venv               venv Python, mahal dibangun ulang
#   dashboard/node_modules, dashboard/.next   supaya npm ci & build tidak dari nol
if ! ssh -T "root@${VPS}" bash -s <<REMOTE
set -euo pipefail
mkdir -p "${TUJUAN}" "${DATA}"
cd "${TUJUAN}"
rm -rf config deploy docs dashboard/src dashboard/public
rm -f kobo_pull.py requirements.txt README.md .gitattributes .env.example
rm -f dashboard/package.json dashboard/package-lock.json dashboard/tsconfig.json \
      dashboard/next.config.ts dashboard/postcss.config.mjs dashboard/eslint.config.mjs \
      dashboard/.env.example
REMOTE
then
  gagal "membersihkan folder tujuan"
fi

ARSIP="$(mktemp)"
trap 'rm -f "${ARSIP}"' EXIT
# Diarsipkan dari AKAR repo: penarik Python dan config/ ada di sana, dan
# .gitattributes akar ikut terbaca sehingga skrip .sh tetap berakhiran LF.
git -c core.autocrlf=false archive --format=tar "${KOMIT}" > "${ARSIP}" || gagal "git archive"

UKURAN="$(wc -c < "${ARSIP}" | tr -d ' ')"
if [ "${UKURAN}" -lt 100000 ]; then
  gagal "arsip hanya ${UKURAN} byte, terlalu kecil untuk berisi aplikasi."
fi
echo "    arsip ${UKURAN} byte dari pohon ${VERSI}"

ssh -T "root@${VPS}" "tar -xf - -C ${TUJUAN}" < "${ARSIP}" || gagal "ekstraksi di VPS"

# Jangan percaya kode keluar tar. Buktikan berkasnya ada.
JUMLAH="$(ssh "root@${VPS}" "ls ${TUJUAN}/kobo_pull.py ${TUJUAN}/requirements.txt ${TUJUAN}/config/surveys.json ${TUJUAN}/dashboard/package.json ${TUJUAN}/dashboard/src/app/page.tsx ${TUJUAN}/deploy/ecosystem.config.cjs ${TUJUAN}/deploy/tarik-harian.sh 2>/dev/null | wc -l")"
if [ "${JUMLAH}" != "7" ]; then
  gagal "hanya ${JUMLAH} dari 7 berkas kunci yang sampai di VPS. Pengiriman tidak utuh."
fi
SURVEI="$(ssh "root@${VPS}" "python3 -c \"import json;print(len(json.load(open('${TUJUAN}/config/surveys.json'))['surveys']))\" 2>/dev/null || echo 0")"
if [ "${SURVEI}" != "4" ]; then
  gagal "config/surveys.json di VPS memuat ${SURVEI} survei, seharusnya 4. Pengiriman tidak utuh."
fi
echo "    terkirim dan terverifikasi: 7 berkas kunci + konfigurasi ${SURVEI} survei"

# ── 2. Venv Python untuk penarik ────────────────────────────────────────
# VPS punya python3 tetapi tidak punya openpyxl, dan paketnya TIDAK dipasang
# ke python sistem: 57 aplikasi lain ikut memakainya.
echo "==> Menyiapkan venv Python penarik"
if ! ssh "root@${VPS}" bash -s <<REMOTE
set -euo pipefail
cd "${TUJUAN}"
if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv
fi
.venv/bin/pip install --quiet --upgrade pip
.venv/bin/pip install --quiet -r requirements.txt
.venv/bin/python -c "import requests, openpyxl, dotenv; print('    venv siap:', openpyxl.__version__)"
REMOTE
then
  gagal "menyiapkan venv Python"
fi

# Penarik harus benar-benar bisa membaca Kobo dari server ini. Kalau token
# atau jaringan bermasalah, ketahuan SEKARANG, bukan saat Hary menekan tombol.
echo "==> Menguji penarik membaca Kobo dari VPS"
if ! ssh "root@${VPS}" "cd ${TUJUAN} && RSCM_DATA_DIR=${DATA} .venv/bin/python kobo_pull.py --cek"; then
  gagal "penarik tidak bisa membaca Kobo dari VPS. Periksa ${TUJUAN}/.env."
fi

# ── 3. Pasang dependensi dan bangun ─────────────────────────────────────
echo "==> Memasang dependensi dan membangun di VPS"
if ! ssh "root@${VPS}" bash -s <<REMOTE
set -euo pipefail
cd "${TUJUAN}/dashboard"
npm ci --include=dev --no-audit --no-fund
# ⛔ .next sengaja TIDAK dihapus di langkah 2 supaya cache build tetap ada.
# Tetapi Next MEMBANGKITKAN berkas tipe per rute di .next/types dan
# .next/dev/types, dan tipe milik rute yang SUDAH DIHAPUS tetap tertinggal di
# sana. tsc lalu gagal mencari modul yang memang sudah tidak ada, dan deploy
# berhenti karena sisa build lama — bukan karena ada yang salah di kodenya.
# Terbukti 5 Des 2026: /api/masuk dihapus, typecheck di VPS merah sementara
# typecheck di laptop (yang .next-nya baru) hijau.
rm -rf .next/types .next/dev/types
npm run lint
npm run typecheck
# Tes dijalankan DI VPS, bukan hanya di laptop. Yang dijaga di sini adalah
# daftar izin masuk Google dan keabsahan tiket sesi; keduanya tidak terlihat
# rusak dari luar sampai ada yang masuk tanpa hak.
#
# Keluarannya ditampung supaya log deploy hanya memuat jumlahnya saat hijau,
# dan 40 baris terakhir saat merah. Jumlah SELALU dicetak: "lulus" tanpa
# angka tidak membuktikan ada tes yang benar-benar berjalan.
npm test > /tmp/rscm-tes.out 2>&1 || { tail -40 /tmp/rscm-tes.out; rm -f /tmp/rscm-tes.out; exit 1; }
grep -E '^# (tests|pass|fail)' /tmp/rscm-tes.out | sed 's/^/    /'
rm -f /tmp/rscm-tes.out
npm run build
REMOTE
then
  gagal "lint, typecheck, tes, atau build di VPS"
fi

# ── 4. Jalankan lewat PM2 ───────────────────────────────────────────────
#
# ⚠️ `pm2 save` menulis SELURUH daftar proses ke /root/.pm2/dump.pm2, bukan
# hanya aplikasi ini. Kalau aplikasi tim lain kebetulan sedang berhenti saat
# deploy, menyimpan begitu saja membekukan keadaan berhenti itu, dan setelah
# VPS reboot aplikasi itu tidak bangkit lagi. Karena itu dump dibandingkan
# dulu, dan simpan dilewati kalau ada yang turun.
echo "==> Menyalakan proses PM2 ${PM2_NAMA}"
if ! ssh "root@${VPS}" bash -s <<REMOTE
set -euo pipefail
cd "${TUJUAN}"
chmod 600 .env .env.dasbor || true
chmod +x deploy/tarik-harian.sh 2>/dev/null || true
export VERSI_BUILD="${VERSI}"
pm2 startOrRestart deploy/ecosystem.config.cjs --update-env
sleep 4
pm2 describe ${PM2_NAMA} | grep -E "status|restarts" | head -3

AMAN=\$(python3 - <<'PY'
import json, subprocess
jalan = json.loads(subprocess.run(["pm2","jlist"],capture_output=True,text=True).stdout)
hidup = {a["name"]: a["pm2_env"]["status"] for a in jalan}
try:
    dump = json.load(open("/root/.pm2/dump.pm2"))
except Exception:
    dump = []
d = {a["name"]: (a.get("status") or a.get("pm2_env",{}).get("status")) for a in dump}
turun = [n for n in d if d[n] == "online" and hidup.get(n, "hilang") != "online"]
print("TIDAK_AMAN:" + ",".join(sorted(turun)) if turun else "AMAN")
PY
)
if [ "\${AMAN}" = "AMAN" ]; then
  pm2 save --force >/dev/null
  echo "    daftar proses PM2 disimpan"
else
  echo "    ⚠️ pm2 save DILEWATI. Aplikasi tim lain yang di dump tercatat online tetapi sekarang tidak: \${AMAN#TIDAK_AMAN:}"
  echo "       ${PM2_NAMA} tetap tayang, tetapi tidak otomatis bangkit setelah reboot."
fi
REMOTE
then
  gagal "PM2"
fi

# ── 5. Bukti, bukan asumsi ──────────────────────────────────────────────
echo "==> Memeriksa versi yang benar-benar melayani"
JAWAB="$(ssh "root@${VPS}" "curl -sS --max-time 20 http://127.0.0.1:${PORT}/api/sehat")" \
  || gagal "health check tak terjawab"
echo "    /api/sehat -> ${JAWAB}"
VERSI_HIDUP="$(printf '%s' "${JAWAB}" | sed -n 's/.*"versi":"\([^"]*\)".*/\1/p')"
if [ "${VERSI_HIDUP}" != "${VERSI}" ]; then
  gagal "versi hidup '${VERSI_HIDUP}' tidak sama dengan yang dikirim '${VERSI}'. PM2 kemungkinan masih menjalankan build lama."
fi

# Gerbang masuk harus benar-benar menutup. Halaman yang lolos karena redirect
# di dalam Suspense tetap menjawab 200, jadi yang diperiksa status mentahnya.
echo "==> Memeriksa gerbang masuk menutup"
KODE="$(ssh "root@${VPS}" "curl -sS -o /dev/null -w '%{http_code}' --max-time 20 http://127.0.0.1:${PORT}/")"
if [ "${KODE}" != "307" ] && [ "${KODE}" != "302" ]; then
  gagal "halaman utama menjawab ${KODE} tanpa cookie, seharusnya mengalihkan ke /masuk. Gerbang TIDAK menutup."
fi
KODE_API="$(ssh "root@${VPS}" "curl -sS -o /dev/null -w '%{http_code}' --max-time 20 http://127.0.0.1:${PORT}/api/status")"
if [ "${KODE_API}" != "401" ]; then
  gagal "/api/status menjawab ${KODE_API} tanpa cookie, seharusnya 401. Gerbang TIDAK menutup."
fi
echo "    tanpa cookie: / -> ${KODE}, /api/status -> ${KODE_API}"

echo "==> Selesai. ${DOMAIN} menjalankan ${VERSI} di port ${PORT}."
