# Sumber data KoboToolbox — RSCM

Server: `https://kf.kobotoolbox.org`

Token **tidak** dicatat di sini. Token ada di `.env` lokal (lihat `.env.example`),
satu baris per akun: `KOBO_TOKEN_<ALIAS>`.

| Survei | Alias akun | Pemilik akun Kobo | Form UID | Nama form di Kobo |
|---|---|---|---|---|
| Budaya Keselamatan | `SPI02` | survey_spi02 | `a5RTwvbRpEjnjicueLnjiV` | RSCM - Survey Budaya Keselamatan Pasien |
| Budaya Keselamatan | `SPI10` | survey_spi10 | `auAz2uuHEyJzetubapuLqM` | RSCM - Survey Budaya Keselamatan Pasien |
| Pegawai | `SPI02` | survey_spi02 | `a6r2tqkRRoUDUc89g6g2Sc` | RSCM - Pegawai Survey |
| Pegawai | `MONITORING_DP` | monitoring_dp | `aRu6bWWvFrD3AKWEj4WpWe` | RSCM Pegawai - Survey |
| Pasien OS | `SPI02` | survey_spi02 | `aYPK3dx6gHA9qXvppNzSjW` | RSCM Pasien - Survey |
| Pasien OS | `SPI13` | survei_spi13 | `aYRbUSLAVREevtkni3eRvu` | RSCM Pasien - Survey |
| Pasien F2F | `SPI02` | survey_spi02 | `aTSoqK8iWc7VUzyaDPPHes` | RSCM Pasien - Survey (F2F) |
| Pasien F2F | `SPI22` | survei_spi22 | `aX8WK5nAAgvWNPgfJFsTWx` | RSCM Pasien F2F |

Akun kedua dibuat karena akun pertama kena limit KoboToolbox. Satu survei =
dua form di dua akun, kuesionernya sama tetapi strukturnya tidak persis sama
(lihat sheet `Catatan Skema` di berkas keluaran).

## Jumlah submission per 4 Des 2026, 11:45 WIB

| Survei | SPI02 | Akun kedua | Total |
|---|---:|---:|---:|
| Budaya Keselamatan | 3.089 | 229 | 3.318 |
| Pegawai | 959 | 365 | 1.324 |
| Pasien OS | 881 | 184 | 1.065 |
| Pasien F2F | 917 | 420 | 1.337 |
| **Total** | **5.846** | **1.198** | **7.044** |

Lapangan masih berjalan, angka ini bergerak.

## Kalau token kena limit atau diganti

1. Perbarui nilainya di `.env` (alias tetap).
2. Kalau akun baru: tambah barisnya di `config/surveys.json` pada `sources`
   survei yang sesuai, dan tambah `KOBO_TOKEN_<ALIAS>` di `.env`.
3. `python kobo_pull.py --cek` untuk memastikan semua form terbaca.
