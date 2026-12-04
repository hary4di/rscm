import { NextResponse } from "next/server";
import { aktif, domainDiizinkan } from "@/lib/google";

export const dynamic = "force-dynamic";

/**
 * Halaman masuk memakai ini untuk memutuskan apakah tombol Google ditampilkan.
 *
 * Rute ini SELALU ada, juga ketika SSO mati. Kalau rutenya ikut hilang,
 * klien harus menebak dari 404 — dan menebak dari status HTTP adalah cara
 * yang pernah gagal diam-diam di aplikasi lain.
 */
export function GET() {
  return NextResponse.json({ google: aktif(), domain: domainDiizinkan() });
}
