import { NextResponse } from "next/server";
import { NAMA_COOKIE, UMUR_SESI_MS, buatTiket, sandiCocok } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Rem sederhana per proses: menahan tebakan sandi beruntun. */
const percobaan = new Map<string, { jumlah: number; sampai: number }>();
const BATAS = 8;
const JEDA_MS = 10 * 60 * 1000;

function kunciRem(req: Request): string {
  // X-Forwarded-For kiriman klien TIDAK dipercaya: entri pertama bisa
  // dipalsukan, dan rem laju jadi alat untuk mengunci orang lain. nginx di
  // depan mengisi X-Real-IP dari soket.
  return req.headers.get("x-real-ip") || "tanpa-ip";
}

export async function POST(req: Request) {
  const kunci = kunciRem(req);
  const sekarang = Date.now();
  const catatan = percobaan.get(kunci);
  if (catatan && catatan.sampai > sekarang && catatan.jumlah >= BATAS) {
    return NextResponse.json(
      { galat: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." },
      { status: 429 },
    );
  }

  let sandi = "";
  try {
    const badan = (await req.json()) as { sandi?: unknown };
    sandi = typeof badan.sandi === "string" ? badan.sandi : "";
  } catch {
    return NextResponse.json({ galat: "Permintaan tidak terbaca." }, { status: 400 });
  }

  if (!process.env.RSCM_PASSWORD) {
    return NextResponse.json(
      { galat: "RSCM_PASSWORD belum diatur di server." },
      { status: 500 },
    );
  }

  if (!(await sandiCocok(sandi))) {
    const baru = catatan && catatan.sampai > sekarang ? catatan.jumlah + 1 : 1;
    percobaan.set(kunci, { jumlah: baru, sampai: sekarang + JEDA_MS });
    return NextResponse.json({ galat: "Sandi salah." }, { status: 401 });
  }

  percobaan.delete(kunci);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(NAMA_COOKIE, await buatTiket(null, "sandi"), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(UMUR_SESI_MS / 1000),
  });
  return res;
}
