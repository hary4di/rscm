"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { LOGO_MCORP, LOGO_RSCM } from "@/lib/merek";

/**
 * Satu-satunya pintu masuk: akun Google.
 *
 * Sandi bersama sudah dicabut sampai ke kodenya, bukan sekadar disembunyikan
 * dari layar. Tombol yang hilang tetapi rutenya hidup adalah pintu belakang
 * yang tidak ada yang menjaga.
 *
 * Teks halaman ini berbahasa Inggris atas permintaan RSCM.
 */

/** Kode galat dari callback Google diterjemahkan di sini, bukan dikirim server. */
const PESAN_GALAT: Record<string, string> = {
  mati: "Google sign-in is not enabled on this server.",
  dibatalkan: "Google sign-in was cancelled.",
  kedaluwarsa: "This sign-in page has expired. Please try again.",
  ditolak: "That Google account is not on the allowed list.",
  gagal: "Google sign-in failed. Please try again.",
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
  const [galat, setGalat] = useState<string | null>(null);
  // null = status SSO belum diketahui. Dibedakan dari false supaya peringatan
  // "tidak ada cara masuk" tidak berkedip muncul sebelum jawabannya datang.
  const [google, setGoogle] = useState<boolean | null>(null);

  useEffect(() => {
    let batal = false;
    void (async () => {
      // Dibaca dari window, bukan useSearchParams: halaman ini statis, dan
      // useSearchParams akan menyeretnya ke dalam Suspense tanpa perlu.
      const kode = new URLSearchParams(window.location.search).get("galat");
      if (!batal && kode) setGalat(PESAN_GALAT[kode] ?? "Sign-in failed.");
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
          Kobo Data Puller
        </h1>
        <p className="mt-1.5 text-center text-sm" style={{ color: "var(--tinta-lembut)" }}>
          Field monitoring dashboard for RSCM surveys
        </p>

        {galat && (
          <p className="kotak-galat mt-6 rounded-xl px-3.5 py-2.5 text-sm" role="alert">
            {galat}
          </p>
        )}

        {/* <a>, bukan fetch: alur OAuth adalah navigasi tingkat atas. */}
        <a
          href="/api/auth/google"
          aria-disabled={google === false}
          className="tombol-google mt-7 w-full rounded-xl px-4 py-2.5 text-sm font-semibold"
          style={google === false ? { opacity: 0.5, pointerEvents: "none" } : undefined}
        >
          <LogoGoogle />
          Sign in with Google
        </a>

        {google === false && (
          // Tidak didiamkan: tanpa Google tidak ada cara masuk sama sekali,
          // dan tombol yang diam saja ditekan akan terasa seperti kerusakan.
          <p className="kotak-galat mt-4 rounded-xl px-3.5 py-2.5 text-sm" role="alert">
            Google sign-in is not configured on this server yet, so there is no way
            in. Please contact the dashboard administrator.
          </p>
        )}

        <p
          className="mt-7 border-t pt-5 text-center text-xs leading-relaxed"
          style={{ borderColor: "var(--garis)", color: "var(--tinta-lembut)" }}
        >
          Restricted access. The data behind this page contains respondent names
          and phone numbers.
        </p>
      </div>

      <div className="mt-9 w-full max-w-[400px]">
        <div className="h-px w-full" style={{ background: "var(--garis)" }} />
        <div className="mt-5 flex flex-col items-center gap-2.5">
          <span
            className="text-[0.625rem] font-semibold tracking-[0.18em] uppercase"
            style={{ color: "#9aa4af" }}
          >
            Prepared by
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
