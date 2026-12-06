import { NextResponse, type NextRequest } from "next/server";
import { sesiAktif } from "@/lib/akses";
import { jalankanPenarik, penarikSibuk, surveiSah } from "@/lib/penarik";

export const dynamic = "force-dynamic";
export const maxDuration = 1800;

export async function POST(req: NextRequest) {
  // Menarik data berarti menulis berkas berisi PII. Izinnya diperiksa ulang
  // di sini, bukan dipercayakan pada tiket yang mungkin sudah dicabut.
  if (!(await sesiAktif(req))) {
    return NextResponse.json({ galat: "Access revoked." }, { status: 401 });
  }

  if (penarikSibuk()) {
    return NextResponse.json(
      { galat: "A pull is already running. Wait for it to finish." },
      { status: 409 },
    );
  }

  let diminta: string[] = [];
  let kode = false;
  try {
    const badan = (await req.json()) as { survei?: unknown; kode?: unknown };
    if (Array.isArray(badan.survei)) {
      diminta = badan.survei.filter((s): s is string => typeof s === "string");
    }
    kode = badan.kode === true;
  } catch {
    /* badan kosong = tarik semua survei */
  }

  // Hanya nama yang ada di konfigurasi yang diteruskan ke proses anak.
  const sah = new Set(surveiSah());
  const tidakDikenal = diminta.filter((s) => !sah.has(s));
  if (tidakDikenal.length) {
    return NextResponse.json(
      { galat: `Unknown survey${tidakDikenal.length > 1 ? "s" : ""}: ${tidakDikenal.join(", ")}` },
      { status: 400 },
    );
  }

  return new Response(jalankanPenarik(diminta, kode), {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
