/**
 * Konfigurasi PM2 untuk rscm.flazinsight.com.
 *
 * Port 3360 DIUKUR bebas di VPS pada 4 Desember 2026 dari TIGA sumber,
 * bukan satu:
 *   ss -ltn            tidak ada yang mendengarkan
 *   pm2 jlist          57 aplikasi, tidak satu pun memesan 3360
 *   grep /etc/nginx/   tidak ada yang meneruskan ke sana
 * Satu sumber tidak cukup: pada pengukuran yang sama PM2 memesan 3002, 3004,
 * dan 3203 yang TIDAK terlihat di `ss` karena aplikasinya sedang berhenti.
 *
 * Aplikasi hanya mendengar di 127.0.0.1; yang menghadap internet nginx.
 *
 * ⚠️ Rahasia TIDAK ditulis di berkas ini. RSCM_PASSWORD dan
 * RSCM_SESSION_SECRET dibaca dari /var/www/rscm/.env.dasbor yang dibuat
 * manual di server dan tidak pernah masuk git.
 */
const fs = require("node:fs");

function envDasbor() {
  const hasil = {};
  try {
    for (const baris of fs.readFileSync("/var/www/rscm/.env.dasbor", "utf8").split(/\r?\n/)) {
      const t = baris.trim();
      if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("=");
      if (i < 1) continue;
      let nilai = t.slice(i + 1).trim();
      if (nilai.length > 1 && /^".*"$|^'.*'$/.test(nilai)) nilai = nilai.slice(1, -1);
      hasil[t.slice(0, i).trim()] = nilai;
    }
  } catch {
    // Dibiarkan kosong: aplikasi akan menolak login dengan pesan jelas,
    // bukan diam-diam membuka gerbang.
  }
  return hasil;
}

module.exports = {
  apps: [
    {
      name: "rscm-kobo",
      cwd: "/var/www/rscm/dashboard",
      script: "node_modules/next/dist/bin/next",
      args: "start --hostname 127.0.0.1 --port 3360",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "600M",
      env: {
        NODE_ENV: "production",
        PORT: "3360",
        // Data (cache mentah + XLSX) sengaja DI LUAR pohon kode: tiap deploy
        // menghapus dan menulis ulang /var/www/rscm, dan hasil tarikan tidak
        // boleh ikut hilang.
        RSCM_DATA_DIR: "/var/www/rscm-data",
        RSCM_PYTHON: "/var/www/rscm/.venv/bin/python",
        // Dibaca ULANG tiap PM2 memuat berkas ini, jadi nilainya selalu segar.
        // `pm2 --update-env` sendiri TIDAK memperbarui variabel yang sudah
        // terekam saat proses pertama dijalankan.
        VERSI_BUILD: process.env.VERSI_BUILD || "tak-diketahui",
        ...envDasbor(),
      },
    },
  ],
};
