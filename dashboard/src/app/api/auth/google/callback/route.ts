import { NextResponse, type NextRequest } from "next/server";
import { NAMA_COOKIE, UMUR_SESI_MS, buatTiket, bukaBungkus } from "@/lib/auth";
import { izinkan } from "@/lib/akses";
import {
  NAMA_COOKIE_OAUTH,
  type BekalOAuth,
  aktif,
  asalPermintaan,
  selesaikanLogin,
} from "@/lib/google";

export const dynamic = "force-dynamic";

/** Kode galat tetap; halaman masuk yang menerjemahkannya jadi kalimat. */
type Kode = "mati" | "dibatalkan" | "kedaluwarsa" | "ditolak" | "gagal";

function kembali(req: NextRequest, kode: Kode) {
  const u = new URL("/masuk", asalPermintaan(req));
  u.searchParams.set("galat", kode);
  const res = NextResponse.redirect(u);
  res.cookies.set(NAMA_COOKIE_OAUTH, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}

export async function GET(req: NextRequest) {
  if (!aktif()) return kembali(req, "mati");

  const url = new URL(req.url);
  const kode = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (url.searchParams.get("error") || !kode || !state) return kembali(req, "dibatalkan");

  const bekal = await bukaBungkus<BekalOAuth & { exp: number }>(
    req.cookies.get(NAMA_COOKIE_OAUTH)?.value,
  );
  if (!bekal) return kembali(req, "kedaluwarsa");
  // Perbandingan state harus terjadi SEBELUM kode ditukar.
  if (bekal.state !== state) return kembali(req, "gagal");

  let akun;
  try {
    akun = await selesaikanLogin(req, kode, bekal);
  } catch {
    return kembali(req, "gagal");
  }

  // Penjaga sesungguhnya. Parameter `hd` di URL otorisasi hanyalah petunjuk
  // tampilan bagi Google dan bisa diabaikan; yang menentukan adalah ini.
  if (!izinkan(akun.email).boleh) return kembali(req, "ditolak");

  const res = NextResponse.redirect(new URL("/", asalPermintaan(req)));
  res.cookies.set(NAMA_COOKIE, await buatTiket(akun.email, "google"), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(UMUR_SESI_MS / 1000),
  });
  // Bekal dibuang begitu dipakai, supaya tombol "kembali" di peramban tidak
  // bisa memutar ulang kode yang sama.
  res.cookies.set(NAMA_COOKIE_OAUTH, "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
