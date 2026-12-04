import { NextResponse, type NextRequest } from "next/server";
import {
  GalatAkses,
  type Peran,
  bacaDaftar,
  hapusPengguna,
  sesiAktif,
  superAdmin,
  tambahPengguna,
  ubahPeran,
} from "@/lib/akses";
import { domainDiizinkan, emailDiizinkan } from "@/lib/google";

export const dynamic = "force-dynamic";

/**
 * Gerbang di middleware hanya memeriksa tiket; peran TIDAK bisa diperiksa di
 * sana karena middleware berjalan di runtime edge dan daftar penggunanya ada
 * di berkas. Jadi pemeriksaan admin harus di sini, di tiap rute, dan tidak
 * boleh diandalkan dari tampilan — tombol yang disembunyikan di layar bukan
 * penjaga.
 */
async function hanyaAdmin(req: NextRequest) {
  const s = await sesiAktif(req);
  if (!s) return { galat: NextResponse.json({ galat: "Not signed in." }, { status: 401 }) };
  if (s.peran !== "admin") {
    return { galat: NextResponse.json({ galat: "Admin role required." }, { status: 403 }) };
  }
  return { sesi: s };
}

function peranDari(nilai: unknown): Peran {
  return nilai === "admin" ? "admin" : "pengguna";
}

function pelaku(email: string | null): string {
  return email || "sandi-bersama";
}

export async function GET(req: NextRequest) {
  const g = await hanyaAdmin(req);
  if (g.galat) return g.galat;
  return NextResponse.json({
    super_admin: superAdmin(),
    domain_env: domainDiizinkan(),
    email_env: emailDiizinkan(),
    pengguna: bacaDaftar().pengguna,
    saya: g.sesi.sesi.email,
  });
}

export async function POST(req: NextRequest) {
  const g = await hanyaAdmin(req);
  if (g.galat) return g.galat;
  let badan: { email?: unknown; peran?: unknown };
  try {
    badan = (await req.json()) as typeof badan;
  } catch {
    return NextResponse.json({ galat: "The request could not be read." }, { status: 400 });
  }
  if (typeof badan.email !== "string") {
    return NextResponse.json({ galat: "Email address is required." }, { status: 400 });
  }
  try {
    const baru = tambahPengguna(badan.email, peranDari(badan.peran), pelaku(g.sesi.sesi.email));
    return NextResponse.json({ ok: true, pengguna: baru });
  } catch (e) {
    if (e instanceof GalatAkses) return NextResponse.json({ galat: e.message }, { status: 400 });
    throw e;
  }
}

export async function PATCH(req: NextRequest) {
  const g = await hanyaAdmin(req);
  if (g.galat) return g.galat;
  let badan: { email?: unknown; peran?: unknown };
  try {
    badan = (await req.json()) as typeof badan;
  } catch {
    return NextResponse.json({ galat: "The request could not be read." }, { status: 400 });
  }
  if (typeof badan.email !== "string") {
    return NextResponse.json({ galat: "Email address is required." }, { status: 400 });
  }
  try {
    const p = ubahPeran(badan.email, peranDari(badan.peran), pelaku(g.sesi.sesi.email));
    return NextResponse.json({ ok: true, pengguna: p });
  } catch (e) {
    if (e instanceof GalatAkses) return NextResponse.json({ galat: e.message }, { status: 400 });
    throw e;
  }
}

export async function DELETE(req: NextRequest) {
  const g = await hanyaAdmin(req);
  if (g.galat) return g.galat;
  const email = new URL(req.url).searchParams.get("email") || "";
  // Mencabut akses diri sendiri akan mengunci orangnya keluar pada permintaan
  // berikutnya, tanpa peringatan. Ditolak di sini, bukan hanya disembunyikan
  // tombolnya di layar.
  if (email.trim().toLowerCase() === (g.sesi.sesi.email || "").toLowerCase()) {
    return NextResponse.json({ galat: "You cannot remove your own account." }, { status: 400 });
  }
  try {
    hapusPengguna(email, pelaku(g.sesi.sesi.email));
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof GalatAkses) return NextResponse.json({ galat: e.message }, { status: 400 });
    throw e;
  }
}
