import fs from "node:fs";
import path from "node:path";
import { folderData } from "./konfig";

export type SumberRiwayat = {
  account: string;
  uid: string;
  baris: number;
  klaim: number | null;
  form: string | null;
};
export type SurveiRiwayat = {
  key: string;
  label: string;
  sheet: string;
  baris: number;
  kolom: number;
  catatan: number;
  sumber: SumberRiwayat[];
};
export type Tarikan = {
  waktu_wib: string;
  selesai_wib: string;
  berkas: string;
  ukuran_byte: number;
  mode: string;
  total_baris: number;
  survei: SurveiRiwayat[];
};

/** Riwayat tarikan, terbaru di depan. Ditulis oleh kobo_pull.py. */
export function bacaRiwayat(): Tarikan[] {
  const berkas = path.join(folderData(), "riwayat.json");
  try {
    const isi = JSON.parse(fs.readFileSync(berkas, "utf8"));
    return Array.isArray(isi) ? (isi as Tarikan[]) : [];
  } catch {
    return [];
  }
}

export type BerkasHasil = { nama: string; ukuran_byte: number; diubah: string };

/** Daftar XLSX di folder data, terbaru di depan. */
export function daftarBerkas(): BerkasHasil[] {
  const dir = folderData();
  let isi: string[];
  try {
    isi = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return isi
    .filter((n) => n.toLowerCase().endsWith(".xlsx") && !n.startsWith("~$"))
    .map((nama) => {
      const st = fs.statSync(path.join(dir, nama));
      return { nama, ukuran_byte: st.size, diubah: st.mtime.toISOString() };
    })
    .sort((a, b) => b.diubah.localeCompare(a.diubah));
}

/**
 * Selesaikan nama berkas menjadi jalur di dalam folder data.
 *
 * Nama datang dari URL, jadi jangan pernah disambung begitu saja: '..' atau
 * jalur absolut akan membaca berkas di luar folder data. Yang dipakai hanya
 * basename, lalu hasilnya dibuktikan masih berada di dalam folder data.
 */
export function jalurBerkasAman(nama: string): string | null {
  const bersih = path.basename(nama);
  if (!bersih.toLowerCase().endsWith(".xlsx") || bersih.startsWith("~$")) return null;
  const dir = path.resolve(folderData());
  const penuh = path.resolve(dir, bersih);
  if (penuh !== path.join(dir, bersih)) return null;
  if (!penuh.startsWith(dir + path.sep)) return null;
  if (!fs.existsSync(penuh)) return null;
  return penuh;
}
