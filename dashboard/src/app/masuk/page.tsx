"use client";

import Image from "next/image";
import { useState } from "react";
import { LOGO_MCORP, LOGO_RSCM } from "@/lib/merek";

export default function Masuk() {
  const [sandi, setSandi] = useState("");
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);

  async function kirim(e: React.FormEvent) {
    e.preventDefault();
    setSibuk(true);
    setGalat(null);
    try {
      const r = await fetch("/api/masuk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sandi }),
      });
      if (r.ok) {
        window.location.href = "/";
        return;
      }
      const j = (await r.json().catch(() => ({}))) as { galat?: string };
      setGalat(j.galat || "Gagal masuk.");
    } catch {
      setGalat("Tidak bisa menghubungi server.");
    } finally {
      setSibuk(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-5 py-12">
      {/* Garis merek: biru tua ke merah, dua warna logo RSCM. */}
      <div aria-hidden className="pita-merek" />

      <form onSubmit={kirim} className="kartu-masuk w-full max-w-[400px] rounded-2xl px-7 py-9 sm:px-9">
        {/* unoptimized: logo PNG kecil dan tidak perlu diperkecil lagi; ini juga
            membuat halaman masuk tidak bergantung pada pengoptimal gambar di VPS. */}
        <Image
          src={LOGO_RSCM.src}
          alt={LOGO_RSCM.alt}
          width={LOGO_RSCM.lebar}
          height={LOGO_RSCM.tinggi}
          priority
          unoptimized
          className="mx-auto h-9 w-auto sm:h-10"
        />

        <h1 className="mt-7 text-center text-[1.35rem] leading-tight font-semibold tracking-tight">
          Penarik Data Kobo
        </h1>
        <p className="mt-1.5 text-center text-sm" style={{ color: "var(--tinta-lembut)" }}>
          Dasbor pemantauan lapangan survei RSCM
        </p>

        <label htmlFor="sandi" className="mt-8 block text-sm font-medium">
          Sandi
        </label>
        <input
          id="sandi"
          type="password"
          autoComplete="current-password"
          autoFocus
          value={sandi}
          onChange={(e) => setSandi(e.target.value)}
          className="kolom-isian mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
          required
        />

        {galat && (
          <p className="kotak-galat mt-3 rounded-xl px-3.5 py-2.5 text-sm" role="alert">
            {galat}
          </p>
        )}

        <button type="submit" disabled={sibuk} className="tombol-utama mt-5 w-full rounded-xl px-4 py-2.5 text-sm font-semibold">
          {sibuk ? "Memeriksa…" : "Masuk"}
        </button>

        <p
          className="mt-7 border-t pt-5 text-center text-xs leading-relaxed"
          style={{ borderColor: "var(--garis)", color: "var(--tinta-lembut)" }}
        >
          Akses terbatas. Data di balik halaman ini memuat nama dan nomor telepon
          responden.
        </p>
      </form>

      <div className="mt-9 w-full max-w-[400px]">
        <div className="h-px w-full" style={{ background: "var(--garis)" }} />
        <div className="mt-5 flex flex-col items-center gap-2.5">
          <span className="text-[0.625rem] font-semibold tracking-[0.18em] uppercase" style={{ color: "#9aa4af" }}>
            Disiapkan oleh
          </span>
          <Image
            src={LOGO_MCORP.src}
            alt={LOGO_MCORP.alt}
            width={LOGO_MCORP.lebar}
            height={LOGO_MCORP.tinggi}
            unoptimized
            className="h-9 w-auto"
          />
        </div>
      </div>
    </main>
  );
}
