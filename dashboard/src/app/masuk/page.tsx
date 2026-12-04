"use client";

import { useState } from "react";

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
    <main className="flex min-h-screen items-center justify-center p-6">
      <form
        onSubmit={kirim}
        className="w-full max-w-sm rounded-xl border bg-white p-6 shadow-sm"
        style={{ borderColor: "var(--garis)" }}
      >
        <h1 className="text-lg font-semibold" style={{ color: "var(--utama)" }}>
          RSCM — Penarik Data Kobo
        </h1>
        <p className="mt-1 text-sm" style={{ color: "var(--tinta-lembut)" }}>
          Data di balik halaman ini memuat nama dan nomor telepon responden.
        </p>

        <label htmlFor="sandi" className="mt-5 block text-sm font-medium">
          Sandi
        </label>
        <input
          id="sandi"
          type="password"
          autoComplete="current-password"
          value={sandi}
          onChange={(e) => setSandi(e.target.value)}
          className="mt-1 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2"
          style={{ borderColor: "var(--garis)" }}
          required
        />

        {galat && (
          <p className="mt-3 text-sm" style={{ color: "var(--awas)" }} role="alert">
            {galat}
          </p>
        )}

        <button
          type="submit"
          disabled={sibuk}
          className="mt-5 w-full rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          style={{ background: "var(--utama)" }}
        >
          {sibuk ? "Memeriksa…" : "Masuk"}
        </button>
      </form>
    </main>
  );
}
