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
 *
 * Aturannya satu: apa pun yang berakhir sebagai daftar KOSONG berarti tarik
 * semua, jadi tidak ada masukan rusak yang boleh berakhir di sana. Itu
 * sebabnya `{"survei":"pegawai"}` dan `{"survei":[5]}` juga ditolak, bukan
 * disaring (7 Des 2026).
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

  // `survei` yang TIDAK ADA berarti "semua". `survei` yang ADA tetapi bukan
  // array nama survei ditolak, tidak disaring.
  //
  // ⛔ Menyaring entri buruk terdengar sopan dan justru berbahaya di sini:
  // `{"survei":[5]}` akan menjadi `[]`, dan `[]` berarti TARIK SEMUA. Jadi
  // satu permintaan satu survei yang salah tulis berubah menjadi tarikan
  // penuh 8 form. Itu lubang yang sama dengan menelan galat JSON, hanya
  // pintu masuknya berbeda.
  let survei: string[] = [];
  if (o.survei !== undefined) {
    if (!Array.isArray(o.survei)) {
      return { ok: false, galat: 'The "survei" field must be an array of survey names.' };
    }
    // Array kosong SAH dan memang berarti semua survei — itu yang dikirim
    // tombol "Pull all" di dasbor.
    if (!o.survei.every((s) => typeof s === "string" && s.trim() !== "")) {
      return { ok: false, galat: 'Every entry in "survei" must be a survey name.' };
    }
    survei = o.survei as string[];
  }

  return { ok: true, survei, kode: o.kode === true };
}
