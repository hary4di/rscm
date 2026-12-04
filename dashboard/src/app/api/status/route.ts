import { NextResponse } from "next/server";
import { statusKobo } from "@/lib/kobo";
import { bacaRiwayat, daftarBerkas, type SurveiRiwayat } from "@/lib/data";
import { penarikSibuk } from "@/lib/penarik";

export const dynamic = "force-dynamic";

export type TerakhirSurvei = SurveiRiwayat & { selesai_wib: string; berkas: string };

export async function GET() {
  try {
    const [kobo, riwayat, berkas] = await Promise.all([
      statusKobo(),
      Promise.resolve(bacaRiwayat()),
      Promise.resolve(daftarBerkas()),
    ]);

    // Tarikan terakhir dihitung PER SURVEI, bukan dari entri riwayat teratas.
    // Menarik satu survei saja tidak boleh membuat tiga survei lain terbaca
    // "belum pernah ditarik" — datanya ada, hanya tidak ikut tarikan terakhir.
    const perSurvei: Record<string, TerakhirSurvei> = {};
    for (const t of riwayat) {
      for (const s of t.survei) {
        if (!perSurvei[s.key]) {
          perSurvei[s.key] = { ...s, selesai_wib: t.selesai_wib, berkas: t.berkas };
        }
      }
    }

    // Berkas mana memuat survei apa — supaya tidak ada yang mengunduh berkas
    // satu survei dan mengira isinya lengkap.
    const isiBerkas: Record<string, string[]> = {};
    for (const t of riwayat) {
      if (!isiBerkas[t.berkas]) isiBerkas[t.berkas] = t.survei.map((s) => s.label);
    }

    return NextResponse.json({
      kobo,
      per_survei: perSurvei,
      isi_berkas: isiBerkas,
      terakhir: riwayat[0] ?? null,
      riwayat: riwayat.slice(0, 10),
      berkas: berkas.slice(0, 20),
      sibuk: penarikSibuk(),
      sekarang: new Date().toISOString(),
    });
  } catch (e) {
    const pesan = e instanceof Error ? e.message : "gagal membaca status";
    return NextResponse.json({ galat: pesan.slice(0, 200) }, { status: 500 });
  }
}
