/**
 * Siapa yang boleh masuk, dan siapa yang boleh mengatur daftarnya.
 *
 * Daftarnya disimpan sebagai berkas JSON DI LUAR pohon kode (folder data yang
 * sama dengan cache dan XLSX), karena `deploy/kirim.sh` menghapus dan menulis
 * ulang pohon kode setiap deploy. Daftar pengguna di dalam pohon kode akan
 * hilang pada deploy berikutnya tanpa ada yang menyadarinya.
 *
 * Tiga sumber izin, dengan urutan tetap:
 *   1. super admin   — dari RSCM_SUPER_ADMIN, selalu admin, tidak bisa dihapus
 *   2. daftar        — akses.json, yang dikelola lewat halaman /admin
 *   3. aturan .env   — GOOGLE_DOMAIN_DIIZINKAN dan GOOGLE_EMAIL_DIIZINKAN
 *
 * Modul ini membaca berkas, jadi HANYA boleh dipakai dari route handler
 * (runtime Node). Middleware berjalan di runtime edge dan tidak bisa membaca
 * berkas — di sana yang diperiksa hanya keabsahan tiket.
 */
import fs from "node:fs";
import path from "node:path";
// import type: supaya `node --test` bisa memuat modul ini tanpa menarik
// seluruh runtime Next hanya demi sebuah tipe.
import type { NextRequest } from "next/server";
// Ekstensi .ts ditulis eksplisit: berkas ini diuji langsung oleh
// `node --test`, dan Node ESM tidak menebak ekstensi seperti bundler Next.
import { NAMA_COOKIE, type Sesi, bacaTiket } from "./auth.ts";
import { folderData } from "./konfig.ts";
import { periksaIzin } from "./google.ts";

export type Peran = "admin" | "pengguna";

export type Pengguna = {
  email: string;
  peran: Peran;
  catatan?: string;
  ditambah_oleh: string;
  ditambah_pada: string;
};

type Daftar = { versi: 1; pengguna: Pengguna[] };

/**
 * Daftar kosong yang BARU setiap kali, bukan satu konstanta yang dipakai
 * bersama. `tambahPengguna()` mendorong entri ke array yang dipulangkan
 * pembacaan; kalau array itu milik sebuah konstanta, daftar hantu menumpuk di
 * memori proses dan berkas yang rusak — yang seharusnya menolak semua orang
 * — justru memberi akses.
 */
function kosong(): Daftar {
  return { versi: 1, pengguna: [] };
}

function berkasDaftar(): string {
  return path.join(folderData(), "akses.json");
}

function berkasJejak(): string {
  return path.join(folderData(), "akses-jejak.jsonl");
}

export function superAdmin(): string | null {
  const e = (process.env.RSCM_SUPER_ADMIN || "").trim().toLowerCase();
  return e.includes("@") ? e : null;
}

function rapikan(e: string): string {
  return e.trim().toLowerCase();
}

export function bacaDaftar(): Daftar {
  try {
    const isi = JSON.parse(fs.readFileSync(berkasDaftar(), "utf8")) as Partial<Daftar>;
    if (!Array.isArray(isi.pengguna)) return kosong();
    // Disaring, bukan dipercaya: berkas ini bisa disunting tangan di server.
    const pengguna = isi.pengguna
      .filter((p): p is Pengguna => typeof p?.email === "string" && p.email.includes("@"))
      .map((p) => ({
        ...p,
        email: rapikan(p.email),
        peran: p.peran === "admin" ? ("admin" as const) : ("pengguna" as const),
      }));
    return { versi: 1, pengguna };
  } catch {
    // Belum ada berkasnya, atau rusak. Keduanya berarti daftar kosong —
    // yaitu MENOLAK, bukan menerima.
    return kosong();
  }
}

/** Tulis-lalu-ganti-nama: pembaca tidak pernah melihat berkas separuh tertulis. */
function tulisDaftar(d: Daftar): void {
  const tujuan = berkasDaftar();
  fs.mkdirSync(path.dirname(tujuan), { recursive: true });
  const sementara = `${tujuan}.${process.pid}.tmp`;
  fs.writeFileSync(sementara, JSON.stringify(d, null, 2) + "\n", "utf8");
  fs.renameSync(sementara, tujuan);
}

function catatJejak(baris: object): void {
  try {
    fs.appendFileSync(
      berkasJejak(),
      JSON.stringify({ pada: new Date().toISOString(), ...baris }) + "\n",
      "utf8",
    );
  } catch {
    // Jejak yang gagal ditulis tidak boleh menggagalkan perubahannya sendiri.
  }
}

export type Putusan = {
  boleh: boolean;
  peran: Peran | null;
  sumber: "super-admin" | "daftar" | "aturan-env" | "tidak-ada";
};

/** Satu-satunya tempat keputusan "boleh masuk atau tidak" diambil. */
export function izinkan(email: string | null | undefined): Putusan {
  if (!email) return { boleh: false, peran: null, sumber: "tidak-ada" };
  const e = rapikan(email);

  if (e === superAdmin()) return { boleh: true, peran: "admin", sumber: "super-admin" };

  const dari = bacaDaftar().pengguna.find((p) => p.email === e);
  if (dari) return { boleh: true, peran: dari.peran, sumber: "daftar" };

  // Aturan domain di .env tetap berlaku: karyawan tidak perlu didaftarkan
  // satu per satu. Mereka masuk sebagai pengguna biasa, bukan admin.
  if (periksaIzin(e)) return { boleh: true, peran: "pengguna", sumber: "aturan-env" };

  return { boleh: false, peran: null, sumber: "tidak-ada" };
}

export type SesiAktif = { sesi: Sesi; peran: Peran };

/**
 * Tiket yang sah DAN izin yang masih berlaku.
 *
 * Memeriksa daftar pada tiap permintaan, bukan sekali saat login: mencabut
 * akses seseorang harus langsung berlaku, bukan menunggu tiketnya kedaluwarsa
 * 12 jam lagi.
 *
 * Masuk lewat sandi bersama selalu berperan `pengguna`. Sandi itu dipegang
 * beberapa orang dan tidak menunjuk siapa pun, jadi ia tidak boleh membuka
 * pengaturan pengguna.
 */
export async function sesiAktif(req: NextRequest): Promise<SesiAktif | null> {
  const sesi = await bacaTiket(req.cookies.get(NAMA_COOKIE)?.value);
  if (!sesi) return null;
  if (sesi.cara !== "google") return { sesi, peran: "pengguna" };
  const izin = izinkan(sesi.email);
  if (!izin.boleh) return null;
  return { sesi, peran: izin.peran ?? "pengguna" };
}

export class GalatAkses extends Error {}

export function tambahPengguna(email: string, peran: Peran, oleh: string): Pengguna {
  const e = rapikan(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new GalatAkses("Alamat email tidak sah.");
  if (e === superAdmin()) throw new GalatAkses("Super admin sudah punya akses penuh.");

  const d = bacaDaftar();
  if (d.pengguna.some((p) => p.email === e)) throw new GalatAkses("Email itu sudah ada di daftar.");

  const baru: Pengguna = {
    email: e,
    peran,
    ditambah_oleh: oleh,
    ditambah_pada: new Date().toISOString(),
  };
  d.pengguna.push(baru);
  d.pengguna.sort((a, b) => a.email.localeCompare(b.email));
  tulisDaftar(d);
  catatJejak({ tindakan: "tambah", email: e, peran, oleh });
  return baru;
}

export function hapusPengguna(email: string, oleh: string): void {
  const e = rapikan(email);
  if (e === superAdmin()) throw new GalatAkses("Super admin tidak bisa dihapus dari sini.");

  const d = bacaDaftar();
  const sisa = d.pengguna.filter((p) => p.email !== e);
  if (sisa.length === d.pengguna.length) throw new GalatAkses("Email itu tidak ada di daftar.");
  tulisDaftar({ versi: 1, pengguna: sisa });
  catatJejak({ tindakan: "hapus", email: e, oleh });
}

export function ubahPeran(email: string, peran: Peran, oleh: string): Pengguna {
  const e = rapikan(email);
  if (e === superAdmin()) throw new GalatAkses("Peran super admin tidak bisa diubah.");

  const d = bacaDaftar();
  const p = d.pengguna.find((x) => x.email === e);
  if (!p) throw new GalatAkses("Email itu tidak ada di daftar.");
  p.peran = peran;
  tulisDaftar(d);
  catatJejak({ tindakan: "ubah-peran", email: e, peran, oleh });
  return p;
}
