/**
 * Gerbang masuk dasbor.
 *
 * Data di balik dasbor ini berisi nama dan nomor telepon responden, jadi
 * tidak boleh terbuka. Semua fungsi di sini memakai Web Crypto saja supaya
 * bisa dipanggil dari middleware (edge) maupun route handler (node).
 *
 * Ada dua pintu masuk — sandi bersama dan akun Google — tetapi hanya satu
 * jenis tiket. Apa pun pintunya, yang disimpan di cookie adalah bungkusan
 * bertanda tangan yang sama, jadi penjaga di middleware tidak perlu tahu
 * lewat mana orangnya masuk.
 */
export const NAMA_COOKIE = "rscm_sesi";
export const UMUR_SESI_MS = 12 * 60 * 60 * 1000;

export type Sesi = {
  /** Email akun Google; null untuk masuk lewat sandi bersama. */
  email: string | null;
  cara: "sandi" | "google";
  exp: number;
};

function rahasia(): string {
  const r = process.env.RSCM_SESSION_SECRET;
  if (!r || r.length < 16) {
    throw new Error(
      "RSCM_SESSION_SECRET belum diisi (minimal 16 karakter). Lihat dashboard/.env.example.",
    );
  }
  return r;
}

async function kunci(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(rahasia()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

function keHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function tandaTangan(pesan: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", await kunci(), new TextEncoder().encode(pesan));
  return keHex(sig);
}

/** Bandingkan dalam waktu tetap, supaya panjang kecocokan tidak bocor lewat waktu. */
function samaTetap(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let beda = 0;
  for (let i = 0; i < a.length; i++) beda |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return beda === 0;
}

function keB64url(teks: string): string {
  const bytes = new TextEncoder().encode(teks);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function dariB64url(teks: string): string {
  const b64 = teks.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/**
 * Bungkus data jadi `muatan.tandatangan`. Muatannya base64url, jadi tidak
 * pernah memuat titik — pemisahnya aman.
 */
export async function bungkus(data: object, umurMs: number): Promise<string> {
  const muatan = keB64url(JSON.stringify({ ...data, exp: Date.now() + umurMs }));
  return `${muatan}.${await tandaTangan(muatan)}`;
}

/** Membuka bungkusan. null kalau tanda tangannya salah, bentuknya rusak, atau sudah lewat. */
export async function bukaBungkus<T extends { exp: number }>(
  token: string | undefined | null,
): Promise<T | null> {
  if (!token) return null;
  const titik = token.indexOf(".");
  if (titik < 1) return null;
  const muatan = token.slice(0, titik);
  const sig = token.slice(titik + 1);
  // Tanda tangan diperiksa LEBIH DULU: isi yang belum tepercaya tidak boleh
  // sampai ke JSON.parse.
  if (!samaTetap(sig, await tandaTangan(muatan))) return null;
  try {
    const data = JSON.parse(dariB64url(muatan)) as T;
    if (typeof data?.exp !== "number" || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

export async function buatTiket(email: string | null, cara: Sesi["cara"]): Promise<string> {
  return bungkus({ email, cara }, UMUR_SESI_MS);
}

export async function bacaTiket(tiket: string | undefined | null): Promise<Sesi | null> {
  const s = await bukaBungkus<Sesi>(tiket);
  if (!s) return null;
  if (s.cara !== "sandi" && s.cara !== "google") return null;
  return s;
}

export async function tiketSah(tiket: string | undefined | null): Promise<boolean> {
  return (await bacaTiket(tiket)) !== null;
}

export async function sandiCocok(diberikan: string): Promise<boolean> {
  const benar = process.env.RSCM_PASSWORD;
  if (!benar) return false;
  // Dibandingkan sebagai hash supaya panjang sandi tidak bocor lewat waktu.
  const [a, b] = await Promise.all([tandaTangan("sandi:" + diberikan), tandaTangan("sandi:" + benar)]);
  return samaTetap(a, b);
}
