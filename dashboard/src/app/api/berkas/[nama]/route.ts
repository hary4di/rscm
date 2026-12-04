import fs from "node:fs";
import { NextResponse, type NextRequest } from "next/server";
import { sesiAktif } from "@/lib/akses";
import { jalurBerkasAman } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, ctx: { params: Promise<{ nama: string }> }) {
  // Berkas XLSX inilah PII-nya. Izin diperiksa ulang tiap unduhan.
  if (!(await sesiAktif(req))) {
    return NextResponse.json({ galat: "Akses dicabut." }, { status: 401 });
  }

  const { nama } = await ctx.params;
  const jalur = jalurBerkasAman(decodeURIComponent(nama));
  if (!jalur) {
    return NextResponse.json({ galat: "Berkas tidak ada." }, { status: 404 });
  }
  const isi = fs.readFileSync(jalur);
  const bersih = jalur.split(/[\\/]/).pop() ?? "hasil.xlsx";
  return new Response(new Uint8Array(isi), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${bersih}"`,
      "Content-Length": String(isi.length),
      "Cache-Control": "no-store",
    },
  });
}
