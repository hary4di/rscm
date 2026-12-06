import { NextResponse, type NextRequest } from "next/server";
import { sesiAktif } from "@/lib/akses";
import { jalankanPenarik, penarikSibuk, surveiSah } from "@/lib/penarik";
import { bacaPermintaanTarik } from "@/lib/permintaan-tarik";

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

  // Badan dibaca sebagai teks dulu, bukan lewat req.json(): hanya dengan
  // begitu "tidak ada badan" (= tarik semua) bisa dibedakan dari "ada badan
  // tetapi rusak" (= tolak). Dulu keduanya jatuh ke satu catch yang sama, dan
  // satu permintaan salah ketik memulai tarikan penuh berisi PII.
  let mentah: string;
  try {
    mentah = await req.text();
  } catch {
    return NextResponse.json({ galat: "The request body could not be read." }, { status: 400 });
  }

  const permintaan = bacaPermintaanTarik(mentah);
  if (!permintaan.ok) {
    return NextResponse.json({ galat: permintaan.galat }, { status: 400 });
  }
  const diminta = permintaan.survei;
  const kode = permintaan.kode;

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
