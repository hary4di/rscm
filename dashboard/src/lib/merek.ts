/**
 * Logo dan warna merek — didefinisikan SEKALI di sini.
 *
 * Nama berkas memuat 8 karakter hash isinya. Itu disengaja: kalau gambarnya
 * diganti tanpa nama berkasnya berubah, peramban dan CDN tetap memegang
 * gambar lama berjam-jam, dan orang yang menggantinya mengira sudah tayang.
 * Ganti gambar → hitung ulang hash → ganti nilai di sini, bukan di halaman.
 *
 * Lebar/tinggi adalah ukuran asli berkas; next/image memakainya untuk
 * memesan ruang supaya tata letak tidak melompat saat gambar selesai dimuat.
 */
export const LOGO_RSCM = {
  src: "/rscm-134e8d1a.png",
  lebar: 1000,
  tinggi: 374,
  alt: "RSUPN Dr. Cipto Mangunkusumo",
} as const;

export const LOGO_MCORP = {
  src: "/mcorp-ungu-7ee57424.png",
  lebar: 2046,
  tinggi: 949,
  alt: "MarkPlus Corp",
} as const;
