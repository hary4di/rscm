import { NextResponse, type NextRequest } from "next/server";
import { NAMA_COOKIE, tiketSah } from "@/lib/auth";
import { LOGO_MCORP, LOGO_RSCM } from "@/lib/merek";

/**
 * Gerbang di depan SEMUA halaman dan API kecuali yang dibuka sengaja.
 *
 * Dipasang di middleware, bukan di tiap halaman: gerbang yang dipasang di
 * dalam komponen bisa lolos sebagai 200 ketika redirect terjadi di dalam
 * Suspense, dan lolosnya tidak terlihat dari status HTTP.
 */
const TERBUKA = [
  "/masuk",
  "/api/masuk",
  "/api/sehat",
  // Jalur masuk Google: halaman masuk menanyakan status SSO sebelum orangnya
  // punya cookie, dan Google mengembalikan orangnya ke callback juga tanpa
  // cookie sesi. Keduanya tidak membuka data apa pun.
  "/api/sso-status",
  "/api/auth/google",
  // Logo halaman masuk. Tanpa baris ini gerbang menjawab 307 untuk berkas
  // gambarnya juga, jadi halaman masuk tampil TANPA logo untuk setiap orang
  // yang belum punya cookie — persis semua orang yang melihat halaman itu.
  // Jalurnya diambil dari merek.ts supaya tidak basi saat logo diganti.
  LOGO_RSCM.src,
  LOGO_MCORP.src,
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (TERBUKA.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return NextResponse.next();
  }

  const sah = await tiketSah(req.cookies.get(NAMA_COOKIE)?.value).catch(() => false);
  if (sah) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ galat: "Belum masuk." }, { status: 401 });
  }
  const tujuan = req.nextUrl.clone();
  tujuan.pathname = "/masuk";
  tujuan.search = "";
  return NextResponse.redirect(tujuan);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
