/**
 * Gerbang sandi.
 *
 * Data di balik dasbor ini berisi nama dan nomor telepon responden, jadi
 * tidak boleh terbuka. Semua fungsi di sini memakai Web Crypto saja supaya
 * bisa dipanggil dari middleware (edge) maupun route handler (node).
 */
export const NAMA_COOKIE = "rscm_sesi";
export const UMUR_SESI_MS = 12 * 60 * 60 * 1000;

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

export async function buatTiket(): Promise<string> {
  const kedaluwarsa = String(Date.now() + UMUR_SESI_MS);
  return `${kedaluwarsa}.${await tandaTangan(kedaluwarsa)}`;
}

export async function tiketSah(tiket: string | undefined | null): Promise<boolean> {
  if (!tiket) return false;
  const titik = tiket.indexOf(".");
  if (titik < 1) return false;
  const kedaluwarsa = tiket.slice(0, titik);
  const sig = tiket.slice(titik + 1);
  if (!/^\d+$/.test(kedaluwarsa)) return false;
  if (Number(kedaluwarsa) < Date.now()) return false;
  return samaTetap(sig, await tandaTangan(kedaluwarsa));
}

export async function sandiCocok(diberikan: string): Promise<boolean> {
  const benar = process.env.RSCM_PASSWORD;
  if (!benar) return false;
  // Dibandingkan sebagai hash supaya panjang sandi tidak bocor lewat waktu.
  const [a, b] = await Promise.all([tandaTangan("sandi:" + diberikan), tandaTangan("sandi:" + benar)]);
  return samaTetap(a, b);
}
