/**
 * Membaca badan permintaan POST /api/tarik.
 *
 * Dipisah dari rutenya supaya bisa diuji langsung oleh `node --test`: rute
 * App Router menarik runtime Next, berkas ini tidak menarik apa pun.
 *
 * Badan KOSONG berarti "tarik semua survei". Itu kemudahan untuk curl; dasbor
 * sendiri selalu mengirim `{"survei":[...]}`, dengan array kosong untuk semua.
 *
 * ⛔ Badan yang ADA tetapi tidak bisa dibaca sebagai objek JSON DITOLAK, bukan
 * diperlakukan seperti badan kosong. Dulu semua galat pembacaan ditelan satu
 * `catch`, jadi satu permintaan salah ketik — `{"survei":` yang terpotong,
 * atau `null` — memicu tarikan PENUH ke Kobo. Tarikan itu menulis berkas
 * berisi nama dan nomor telepon responden, dan menahan kunci penarik selama
 * beberapa menit. Terbukti di server lokal 6 Des 2026: empat badan rusak,
 * empat-empatnya menjawab 200 dan mulai menarik semua survei.
 */

export type PermintaanTarik =
  | { ok: true; survei: string[]; kode: boolean }
  | { ok: false; galat: string };

export function bacaPermintaanTarik(mentah: string): PermintaanTarik {
  // Hanya badan yang benar-benar kosong yang berarti "semua". Spasi dan baris
  // baru dari klien yang rapi juga dihitung kosong.
  if (mentah.trim() === "") return { ok: true, survei: [], kode: false };

  let badan: unknown;
  try {
    badan = JSON.parse(mentah);
  } catch {
    return { ok: false, galat: "The request body is not valid JSON." };
  }

  // `null`, array, angka, dan teks semuanya lolos JSON.parse tetapi tidak bisa
  // dibaca sebagai permintaan. `null` dulu bahkan melempar TypeError di
  // `badan.survei` dan ikut ditelan catch yang sama.
  if (badan === null || typeof badan !== "object" || Array.isArray(badan)) {
    return { ok: false, galat: "The request body must be a JSON object." };
  }

  const o = badan as { survei?: unknown; kode?: unknown };
  const survei = Array.isArray(o.survei)
    ? o.survei.filter((s): s is string => typeof s === "string")
    : [];
  return { ok: true, survei, kode: o.kode === true };
}
