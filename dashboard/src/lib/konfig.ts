import fs from "node:fs";
import path from "node:path";

/**
 * Jalur dan konfigurasi dasbor.
 *
 * Dasbor hidup di <repo>/dashboard, sedangkan penarik Python dan
 * config/surveys.json ada di akar repo. Hanya ada SATU definisi jalur di
 * berkas ini; jangan menyalinnya ke tempat lain, konstanta jalur kembar
 * membuat salah satunya basi diam-diam.
 */
export const AKAR_REPO = path.resolve(process.cwd(), "..");
export const BERKAS_KONFIG = path.join(AKAR_REPO, "config", "surveys.json");
export const SKRIP_PENARIK = path.join(AKAR_REPO, "kobo_pull.py");

/** Folder data bisa dipindah keluar pohon kode (di VPS deploy menulis ulang pohon). */
export function folderData(): string {
  return process.env.RSCM_DATA_DIR || path.join(AKAR_REPO, "output");
}

export function folderMentah(): string {
  return path.join(folderData(), "raw");
}

export type Sumber = { account: string; uid: string };
export type Survei = {
  key: string;
  label: string;
  sheet: string;
  sources: Sumber[];
};
export type Konfig = { base_url: string; surveys: Survei[] };

export function bacaKonfig(): Konfig {
  const mentah = fs.readFileSync(BERKAS_KONFIG, "utf8");
  return JSON.parse(mentah) as Konfig;
}

/**
 * Baca .env di AKAR repo. Next hanya memuat .env dari folder aplikasi
 * (dashboard/), padahal token Kobo tinggal satu tempat bersama penarik
 * Python supaya tidak ada dua sumber kebenaran.
 *
 * Parser sendiri, bukan `source`: nilai bertanda kutip dan nilai berspasi
 * mematahkan `set -a; . ./.env`.
 */
let envAkarCache: Record<string, string> | null = null;

export function envAkar(): Record<string, string> {
  if (envAkarCache) return envAkarCache;
  const hasil: Record<string, string> = {};
  const berkas = path.join(AKAR_REPO, ".env");
  if (fs.existsSync(berkas)) {
    for (const baris of fs.readFileSync(berkas, "utf8").split(/\r?\n/)) {
      const t = baris.trim();
      if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("=");
      if (i < 1) continue;
      const kunci = t.slice(0, i).trim();
      let nilai = t.slice(i + 1).trim();
      if (
        (nilai.startsWith('"') && nilai.endsWith('"') && nilai.length > 1) ||
        (nilai.startsWith("'") && nilai.endsWith("'") && nilai.length > 1)
      ) {
        nilai = nilai.slice(1, -1);
      }
      hasil[kunci] = nilai;
    }
  }
  envAkarCache = hasil;
  return hasil;
}

/** process.env menang atas .env akar, supaya PM2 bisa menimpa tanpa menyunting berkas. */
export function ambilEnv(kunci: string): string | undefined {
  const dariProses = process.env[kunci];
  if (dariProses && dariProses.trim()) return dariProses.trim();
  const v = envAkar()[kunci];
  return v && v.trim() ? v.trim() : undefined;
}

export function tokenAkun(alias: string): string | undefined {
  return ambilEnv("KOBO_TOKEN_" + alias.toUpperCase().replace(/[^A-Z0-9_]/g, "_"));
}

export function baseUrlKobo(konfig: Konfig): string {
  return (ambilEnv("KOBO_BASE_URL") || konfig.base_url || "https://kf.kobotoolbox.org").replace(
    /\/+$/,
    "",
  );
}

export const WIB_OFFSET_MENIT = 7 * 60;

/** Format waktu WIB. VPS jalan di UTC, jadi jangan pernah pakai waktu lokal server. */
export function keWIB(iso: string | number | Date | null | undefined): string {
  if (!iso) return "—";
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const wib = new Date(d.getTime() + WIB_OFFSET_MENIT * 60_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${p(wib.getUTCDate())}/${p(wib.getUTCMonth() + 1)}/${wib.getUTCFullYear()} ` +
    `${p(wib.getUTCHours())}:${p(wib.getUTCMinutes())} WIB`
  );
}
