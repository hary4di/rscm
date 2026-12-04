import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Bukti versi yang benar-benar melayani. Skrip deploy membandingkan nilai
 * `versi` dengan commit yang dikirim; tanpa itu, deploy yang gagal bisa
 * terlihat berhasil karena PM2 masih menjalankan build lama.
 */
export async function GET() {
  return NextResponse.json({
    sehat: true,
    versi: process.env.VERSI_BUILD || "tak-diketahui",
    waktu: new Date().toISOString(),
  });
}
