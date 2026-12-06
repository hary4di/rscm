import { bacaKonfig, baseUrlKobo, tokenAkun, type Survei } from "./konfig";

export type StatusSumber = {
  account: string;
  uid: string;
  form: string | null;
  /** Jumlah submission menurut Kobo SEKARANG, null kalau gagal dibaca. */
  kobo: number | null;
  galat: string | null;
};
export type StatusSurvei = {
  key: string;
  label: string;
  sheet: string;
  sumber: StatusSumber[];
};

async function statusSatuSumber(
  baseUrl: string,
  account: string,
  uid: string,
): Promise<StatusSumber> {
  const token = tokenAkun(account);
  if (!token) {
    return {
      account,
      uid,
      form: null,
      kobo: null,
      galat: `The token for account ${account} is not set in .env`,
    };
  }
  try {
    const r = await fetch(`${baseUrl}/api/v2/assets/${uid}/?format=json`, {
      headers: { Authorization: `Token ${token}`, "User-Agent": "RSCM-kobo-dashboard/1.0" },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    if (!r.ok) {
      // Jangan pernah mengembalikan badan jawaban apa adanya: Kobo bisa
      // memantulkan balik permintaan, dan token ikut di dalamnya.
      return { account, uid, form: null, kobo: null, galat: `Kobo replied HTTP ${r.status}` };
    }
    const a = (await r.json()) as Record<string, unknown>;
    const n = a["deployment__submission_count"];
    return {
      account,
      uid,
      form: typeof a["name"] === "string" ? (a["name"] as string) : null,
      kobo: typeof n === "number" ? n : null,
      galat: null,
    };
  } catch (e) {
    const pesan = e instanceof Error ? e.message : "Could not reach Kobo.";
    return { account, uid, form: null, kobo: null, galat: pesan.slice(0, 160) };
  }
}

/** Hitungan langsung dari Kobo untuk semua form. Dipakai halaman status. */
export async function statusKobo(): Promise<StatusSurvei[]> {
  const konfig = bacaKonfig();
  const baseUrl = baseUrlKobo(konfig);
  return Promise.all(
    konfig.surveys.map(async (s: Survei) => ({
      key: s.key,
      label: s.label,
      sheet: s.sheet,
      sumber: await Promise.all(s.sources.map((src) => statusSatuSumber(baseUrl, src.account, src.uid))),
    })),
  );
}
