#!/usr/bin/env bash
#
# Tarikan terjadwal harian. Dipanggil cron, bukan manusia.
#
#   0 23 * * * /var/www/rscm/deploy/tarik-harian.sh
#
# ⚠️ VPS ini jalan di UTC. 23:00 UTC = 06:00 WIB HARI BERIKUTNYA. Jangan
# tulis "0 6 * * *" dengan harapan pagi WIB; itu akan jalan pukul 13:00 WIB.
#
# Penarik tidak butuh dasbor untuk jalan: dasbor memanggil skrip Python yang
# sama. Kalau seseorang kebetulan menekan tombol Tarik pada menit yang sama,
# kunci di dalam kobo_pull.py menahan yang kedua dan keluar dengan kode 1 —
# itu BUKAN kegagalan yang perlu dikhawatirkan, dan dicatat apa adanya.
#
# `--simpan 30` menyisakan 30 XLSX terbaru. Tanpa itu, ~4,8 MB menumpuk tiap
# hari di disk VPS yang sudah 81% terpakai, dan tidak ada yang menyadarinya
# sampai deploy aplikasi lain gagal karena kehabisan ruang.

set -uo pipefail

AKAR="/var/www/rscm"
DATA="/var/www/rscm-data"
PYTHON="${AKAR}/.venv/bin/python"
SIMPAN=30

# Waktu dicatat dalam WIB supaya log bisa dibaca tanpa menghitung di kepala,
# sekaligus UTC supaya cocok dengan log sistem lain di VPS ini.
stempel() {
  printf '%s WIB (%s UTC)' "$(TZ=Asia/Jakarta date '+%Y-%m-%d %H:%M:%S')" "$(date -u '+%H:%M:%S')"
}

echo "===== tarikan terjadwal mulai $(stempel) ====="

if [ ! -x "${PYTHON}" ]; then
  echo "GAGAL: ${PYTHON} tidak ada. Jalankan deploy/kirim.sh dulu."
  exit 1
fi

cd "${AKAR}" || { echo "GAGAL: ${AKAR} tidak bisa dimasuki"; exit 1; }

RSCM_PEMICU=jadwal RSCM_DATA_DIR="${DATA}" "${PYTHON}" kobo_pull.py --simpan "${SIMPAN}"
KODE=$?

if [ "${KODE}" -eq 0 ]; then
  echo "===== selesai $(stempel) ====="
else
  echo "===== BERHENTI dengan kode ${KODE} pada $(stempel) ====="
  echo "      Kode 1 lazimnya berarti ada tarikan lain yang sedang berjalan."
fi
exit "${KODE}"
