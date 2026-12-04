"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { LOGO_MCORP, LOGO_RSCM } from "@/lib/merek";

/** Kode galat dari callback Google diterjemahkan di sini, bukan dikirim server. */
const PESAN_GALAT: Record<string, string> = {
  mati: "Masuk dengan Google sedang tidak aktif di server ini.",
  dibatalkan: "Login Google dibatalkan.",
  kedaluwarsa: "Halaman login sudah kedaluwarsa. Coba lagi.",
  ditolak: "Akun Google itu tidak ada dalam daftar yang diizinkan.",
  gagal: "Login Google gagal. Coba lagi.",
};

function LogoGoogle() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden focusable="false">
      <path
        fill="#4285F4"
        d="M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84c-.51 2.75-2.06 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17z"
      />
      <path
        fill="#34A853"
        d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7C7.96 41.07 15.4 46 24 46z"
      />
      <path
        fill="#FBBC05"
        d="M11.69 28.18A13.2 13.2 0 0 1 11 24c0-1.45.25-2.86.69-4.18v-5.7H4.34A21.99 21.99 0 0 0 2 24c0 3.55.85 6.91 2.34 9.88l7.35-5.7z"
      />
      <path
        fill="#EA4335"
        d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2 15.4 2 7.96 6.93 4.34 14.12l7.35 5.7c1.73-5.2 6.58-9.07 12.31-9.07z"
      />
    </svg>
  );
}

export default function Masuk() {
  const [sandi, setSandi] = useState("");
  const [galat, setGalat] = useState<string | null>(null);
  const [sibuk, setSibuk] = useState(false);
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    let batal = false;
    void (async () => {
      // Dibaca dari window, bukan useSearchParams: halaman ini statis, dan
      // useSearchParams akan menyeretnya ke dalam Suspense tanpa perlu.
      const kode = new URLSearchParams(window.location.search).get("galat");
      if (!batal && kode) setGalat(PESAN_GALAT[kode] ?? "Login gagal.");
      try {
        const r = await fetch("/api/sso-status");
        const j = (await r.json()) as { google?: boolean };
        if (!batal) setGoogle(Boolean(j.google));
      } catch {
        if (!batal) setGoogle(false);
      }
    })();
    return () => {
      batal = true;
    };
  }, []);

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

      <div className="kartu-masuk w-full max-w-[400px] rounded-2xl px-7 py-9 sm:px-9">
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

        {galat && (
          <p className="kotak-galat mt-6 rounded-xl px-3.5 py-2.5 text-sm" role="alert">
            {galat}
          </p>
        )}

        {google && (
          <>
            {/* <a>, bukan fetch: alur OAuth adalah navigasi tingkat atas. */}
            <a href="/api/auth/google" className="tombol-google mt-7 w-full rounded-xl px-4 py-2.5 text-sm font-semibold">
              <LogoGoogle />
              Masuk dengan Google
            </a>
            <div className="pemisah-atau mt-6">atau</div>
          </>
        )}

        <form onSubmit={kirim}>
          <label htmlFor="sandi" className={`${google ? "mt-6" : "mt-8"} block text-sm font-medium`}>
            Sandi bersama
          </label>
          <input
            id="sandi"
            type="password"
            autoComplete="current-password"
            value={sandi}
            onChange={(e) => setSandi(e.target.value)}
            className="kolom-isian mt-1.5 w-full rounded-xl px-3.5 py-2.5 text-sm"
            required
          />
          <button type="submit" disabled={sibuk} className="tombol-utama mt-4 w-full rounded-xl px-4 py-2.5 text-sm font-semibold">
            {sibuk ? "Memeriksa…" : "Masuk"}
          </button>
        </form>

        <p
          className="mt-7 border-t pt-5 text-center text-xs leading-relaxed"
          style={{ borderColor: "var(--garis)", color: "var(--tinta-lembut)" }}
        >
          Akses terbatas. Data di balik halaman ini memuat nama dan nomor telepon
          responden.
        </p>
      </div>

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
