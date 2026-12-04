import { NextResponse } from "next/server";
import { bungkus } from "@/lib/auth";
import { NAMA_COOKIE_OAUTH, UMUR_OAUTH_DETIK, aktif, mulaiLogin } from "@/lib/google";

export const dynamic = "force-dynamic";

/** Langkah 1: simpan bekal (state, verifier, nonce) lalu lempar ke Google. */
export async function GET(req: Request) {
  if (!aktif()) {
    return NextResponse.json({ galat: "Masuk dengan Google tidak aktif." }, { status: 404 });
  }

  const { url, bekal } = await mulaiLogin(req);
  const res = NextResponse.redirect(url);
  res.cookies.set(NAMA_COOKIE_OAUTH, await bungkus(bekal, UMUR_OAUTH_DETIK * 1000), {
    httpOnly: true,
    // lax, bukan strict: Google mengembalikan orangnya lewat navigasi GET
    // tingkat atas, dan strict tidak mengirimkan cookie pada navigasi itu.
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: UMUR_OAUTH_DETIK,
  });
  return res;
}
