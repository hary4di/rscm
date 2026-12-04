/**
 * Masuk dengan akun Google.
 *
 * Dirancang MATI secara bawaan: tanpa GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET,
 * rutenya menjawab 404 dan tombolnya tidak muncul. Menyalakan atau mematikan
 * SSO cukup dengan mengisi/mengosongkan .env lalu restart — tanpa deploy.
 *
 * ⛔ Tombol Google TANPA daftar izin berarti siapa pun yang punya akun Gmail
 * bisa masuk, dan data di balik dasbor ini memuat nama serta nomor telepon
 * responden. Karena itu `periksaIzin()` dipanggil di callback dan menolak
 * secara bawaan: tanpa daftar izin yang terisi, tidak ada yang diterima.
 */
import { createRemoteJWKSet, jwtVerify } from "jose";

const ENDPOINT_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const ENDPOINT_TOKEN = "https://oauth2.googleapis.com/token";
const ISSUER = ["https://accounts.google.com", "accounts.google.com"];
const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export const NAMA_COOKIE_OAUTH = "rscm_oauth";
export const UMUR_OAUTH_DETIK = 10 * 60;

export function clientId(): string {
  return (process.env.GOOGLE_CLIENT_ID || "").trim();
}

function clientSecret(): string {
  return (process.env.GOOGLE_CLIENT_SECRET || "").trim();
}

/** SSO hidup hanya kalau kedua kredensial ada. Setengah terisi = mati. */
export function aktif(): boolean {
  return clientId() !== "" && clientSecret() !== "";
}

export function domainDiizinkan(): string[] {
  return (process.env.GOOGLE_DOMAIN_DIIZINKAN || "")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
}

export function emailDiizinkan(): string[] {
  return (process.env.GOOGLE_EMAIL_DIIZINKAN || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Menolak secara bawaan. Daftar kosong berarti TIDAK ADA yang boleh masuk,
 * bukan semua boleh — kesalahan ketik di .env tidak boleh membuka pintu.
 */
export function periksaIzin(email: string): boolean {
  const e = email.trim().toLowerCase();
  if (!e.includes("@")) return false;
  if (emailDiizinkan().includes(e)) return true;
  const domain = e.slice(e.lastIndexOf("@") + 1);
  return domainDiizinkan().includes(domain);
}

/**
 * Asal permintaan menurut kepala HTTP, BUKAN menurut `req.url`.
 *
 * ⛔ `new URL("/", req.url)` di balik nginx menghasilkan alamat soket internal
 * (`https://localhost:3360/`), bukan domain yang dibuka orangnya. Terbukti di
 * produksi 4 Desember 2026: pengalihan sesudah login Google mendarat di
 * localhost, dan di peramban orang itu artinya login "gagal" padahal berhasil.
 * nginx mengisi Host dan X-Forwarded-Proto; keduanya yang dipakai di sini.
 */
export function asalPermintaan(req: Request): string {
  const proto = req.headers.get("x-forwarded-proto") || "http";
  const host = req.headers.get("host") || "localhost:3000";
  return `${proto}://${host}`;
}

/**
 * Alamat callback dibangun dari host permintaan, tidak dipatok.
 * Kalau dipatok, orang yang membuka lewat alamat cadangan akan terlempar ke
 * alamat utama di tengah login.
 */
export function alamatCallback(req: Request): string {
  return `${asalPermintaan(req)}/api/auth/google/callback`;
}

function acakB64url(byte: number): string {
  const buf = new Uint8Array(byte);
  crypto.getRandomValues(buf);
  return keB64url(buf);
}

function keB64url(buf: Uint8Array | ArrayBuffer): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function tantanganPKCE(verifier: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return keB64url(hash);
}

export type BekalOAuth = { state: string; verifier: string; nonce: string };

/** Menyiapkan URL otorisasi Google + bekal yang harus disimpan di cookie. */
export async function mulaiLogin(
  req: Request,
): Promise<{ url: string; bekal: BekalOAuth }> {
  const bekal: BekalOAuth = {
    state: acakB64url(32),
    verifier: acakB64url(32),
    nonce: acakB64url(16),
  };
  const p = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: alamatCallback(req),
    response_type: "code",
    scope: "openid email profile",
    state: bekal.state,
    nonce: bekal.nonce,
    code_challenge: await tantanganPKCE(bekal.verifier),
    code_challenge_method: "S256",
    // Selalu tampilkan pemilih akun: banyak orang punya lebih dari satu akun
    // Google aktif di peramban yang sama, dan diam-diam memakai yang salah
    // berakhir dengan "akses ditolak" yang membingungkan.
    prompt: "select_account",
  });
  const domain = domainDiizinkan();
  if (domain.length === 1) p.set("hd", domain[0]); // petunjuk, BUKAN penjaga
  return { url: `${ENDPOINT_AUTH}?${p.toString()}`, bekal };
}

export type AkunGoogle = { email: string; nama: string | null };

/**
 * Menukar kode otorisasi jadi identitas yang sudah diverifikasi.
 *
 * Tanda tangan, issuer, audience, kedaluwarsa, dan nonce id_token diperiksa
 * oleh `jose` terhadap kunci publik Google — bukan dirakit sendiri di sini.
 */
export async function selesaikanLogin(
  req: Request,
  kode: string,
  bekal: BekalOAuth,
): Promise<AkunGoogle> {
  const r = await fetch(ENDPOINT_TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: kode,
      client_id: clientId(),
      client_secret: clientSecret(),
      redirect_uri: alamatCallback(req),
      grant_type: "authorization_code",
      code_verifier: bekal.verifier,
    }),
  });
  if (!r.ok) {
    // Badan balasan Google bisa memuat kembali client_secret pada beberapa
    // galat; yang dicatat hanya statusnya.
    throw new Error(`Google menolak penukaran kode (HTTP ${r.status}).`);
  }
  const j = (await r.json()) as { id_token?: string };
  if (!j.id_token) throw new Error("Google tidak mengirim id_token.");

  const { payload } = await jwtVerify(j.id_token, JWKS, {
    issuer: ISSUER,
    audience: clientId(),
  });

  if (payload.nonce !== bekal.nonce) throw new Error("Nonce tidak cocok.");
  if (payload.email_verified !== true) throw new Error("Email Google belum terverifikasi.");
  const email = typeof payload.email === "string" ? payload.email : "";
  if (!email) throw new Error("Google tidak mengirim email.");

  return { email, nama: typeof payload.name === "string" ? payload.name : null };
}
