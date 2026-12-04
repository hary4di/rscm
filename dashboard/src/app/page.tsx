"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LOGO_MCORP, LOGO_RSCM } from "@/lib/merek";

type StatusSumber = {
  account: string;
  uid: string;
  form: string | null;
  kobo: number | null;
  galat: string | null;
};
type StatusSurvei = { key: string; label: string; sheet: string; sumber: StatusSumber[] };
type SumberRiwayat = { account: string; uid: string; baris: number; klaim: number | null };
type SurveiRiwayat = {
  key: string;
  label: string;
  baris: number;
  kolom: number;
  catatan: number;
  sumber: SumberRiwayat[];
};
type Tarikan = {
  waktu_wib: string;
  selesai_wib: string;
  berkas: string;
  ukuran_byte: number;
  mode: string;
  total_baris: number;
  survei: SurveiRiwayat[];
};
type BerkasHasil = { nama: string; ukuran_byte: number; diubah: string };
type TerakhirSurvei = SurveiRiwayat & { selesai_wib: string; berkas: string };
type Status = {
  akun: string | null;
  cara: "sandi" | "google" | null;
  peran: "admin" | "pengguna" | null;
  kobo: StatusSurvei[];
  per_survei: Record<string, TerakhirSurvei>;
  isi_berkas: Record<string, string[]>;
  terakhir: Tarikan | null;
  riwayat: Tarikan[];
  berkas: BerkasHasil[];
  sibuk: boolean;
  sekarang: string;
  galat?: string;
};

const WIB_MS = 7 * 60 * 60 * 1000;

function keWIB(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const w = new Date(d.getTime() + WIB_MS);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(w.getUTCDate())}/${p(w.getUTCMonth() + 1)}/${w.getUTCFullYear()} ${p(w.getUTCHours())}:${p(w.getUTCMinutes())} WIB`;
}

function mb(byte: number): string {
  return (byte / 1_048_576).toFixed(1) + " MB";
}

function angka(n: number | null | undefined): string {
  return typeof n === "number" ? n.toLocaleString("id-ID") : "—";
}

export default function Dasbor() {
  const [status, setStatus] = useState<Status | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [log, setLog] = useState<string[]>([]);
  const [menarik, setMenarik] = useState(false);
  const [pesan, setPesan] = useState<string | null>(null);
  const akhirLog = useRef<HTMLDivElement | null>(null);

  const muat = useCallback(async () => {
    try {
      const r = await fetch("/api/status", { cache: "no-store" });
      if (r.status === 401) {
        window.location.href = "/masuk";
        return;
      }
      setStatus((await r.json()) as Status);
    } catch {
      setStatus((s) => s);
    } finally {
      setMemuat(false);
    }
  }, []);

  // Muat sekali saat halaman dibuka. Status dibaca di dalam fungsi async,
  // jadi tidak ada setState yang jalan serentak dengan efeknya; `batal`
  // menahan penulisan state kalau halaman keburu ditutup.
  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const r = await fetch("/api/status", { cache: "no-store" });
        if (r.status === 401) {
          window.location.href = "/masuk";
          return;
        }
        const j = (await r.json()) as Status;
        if (!batal) setStatus(j);
      } catch {
        /* biarkan status kosong; tombol Segarkan bisa dicoba lagi */
      } finally {
        if (!batal) setMemuat(false);
      }
    })();
    return () => {
      batal = true;
    };
  }, []);

  useEffect(() => {
    akhirLog.current?.scrollIntoView({ block: "end" });
  }, [log]);

  async function tarik(survei: string[]) {
    setMenarik(true);
    setPesan(null);
    setLog([`> Mulai ${keWIB(new Date().toISOString())}`]);
    try {
      const r = await fetch("/api/tarik", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ survei }),
      });
      if (!r.ok || !r.body) {
        const j = (await r.json().catch(() => ({}))) as { galat?: string };
        setPesan(j.galat || `Gagal memulai penarik (HTTP ${r.status}).`);
        setMenarik(false);
        return;
      }
      const pembaca = r.body.getReader();
      const dec = new TextDecoder();
      let sisa = "";
      for (;;) {
        const { done, value } = await pembaca.read();
        if (done) break;
        sisa += dec.decode(value, { stream: true });
        const baris = sisa.split("\n");
        sisa = baris.pop() ?? "";
        for (const b of baris) {
          if (!b.trim()) continue;
          try {
            const o = JSON.parse(b) as { jenis: string; teks: string };
            setLog((l) => [...l, (o.jenis === "galat" ? "!! " : "") + o.teks]);
            if (o.jenis === "galat") setPesan(o.teks);
          } catch {
            setLog((l) => [...l, b]);
          }
        }
      }
    } catch (e) {
      setPesan(e instanceof Error ? e.message : "Aliran log terputus.");
    } finally {
      setMenarik(false);
      void muat();
    }
  }

  async function keluar() {
    await fetch("/api/keluar", { method: "POST" });
    window.location.href = "/masuk";
  }

  const t = status?.terakhir ?? null;

  return (
    <main className="mx-auto max-w-6xl p-5 sm:p-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 sm:gap-4">
          <Image
            src={LOGO_RSCM.src}
            alt={LOGO_RSCM.alt}
            width={LOGO_RSCM.lebar}
            height={LOGO_RSCM.tinggi}
            priority
            unoptimized
            className="mt-0.5 h-7 w-auto shrink-0 sm:h-8"
          />
          <div className="h-8 w-px shrink-0 sm:h-10" style={{ background: "var(--garis)" }} />
          <div>
          <h1 className="text-xl font-bold sm:text-2xl" style={{ color: "var(--utama)" }}>
            Penarik Data KoboToolbox
          </h1>
          <p className="mt-1 text-sm" style={{ color: "var(--tinta-lembut)" }}>
            Empat survei di lima akun Kobo. Tarikan terakhir:{" "}
            <strong>{keWIB(t?.selesai_wib)}</strong>
            {t ? ` — ${angka(t.total_baris)} baris, ${t.berkas}` : ""}
          </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          {status?.akun && (
            <span
              className="max-w-[11rem] truncate text-xs sm:max-w-none"
              style={{ color: "var(--tinta-lembut)" }}
              title={status.akun}
            >
              {status.akun}
            </span>
          )}
          {status?.peran === "admin" && (
            <Link
              href="/admin"
              className="rounded-lg border px-3 py-1.5 text-sm"
              style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}
            >
              Admin
            </Link>
          )}
          <button
            onClick={keluar}
            className="rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}
          >
            Keluar
          </button>
        </div>
      </header>

      {status?.galat && (
        <p className="mt-4 rounded-lg border p-3 text-sm" style={{ borderColor: "var(--awas)", color: "var(--awas)" }}>
          {status.galat}
        </p>
      )}

      <section className="mt-6 flex flex-wrap items-center gap-3">
        <button
          onClick={() => tarik([])}
          disabled={menarik}
          className="rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          style={{ background: "var(--aksen)" }}
        >
          {menarik ? "Menarik…" : "Tarik semua survei"}
        </button>
        <button
          onClick={() => void muat()}
          disabled={menarik}
          className="rounded-lg border px-4 py-2 text-sm disabled:opacity-60"
          style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}
        >
          Segarkan status
        </button>
        <span className="text-xs" style={{ color: "var(--tinta-lembut)" }}>
          Angka &quot;di Kobo&quot; dibaca langsung dari API tiap kali halaman disegarkan.
        </span>
      </section>

      {pesan && (
        <p className="mt-4 rounded-lg border p-3 text-sm" style={{ borderColor: "var(--awas)", color: "var(--awas)" }}>
          {pesan}
        </p>
      )}

      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        {memuat && <p className="text-sm">Memuat status…</p>}
        {status?.kobo.map((s) => {
          const r = status.per_survei?.[s.key];
          const totalKobo = s.sumber.reduce((a, b) => a + (b.kobo ?? 0), 0);
          const adaGalat = s.sumber.some((x) => x.galat);
          const selisih = r ? totalKobo - r.baris : null;
          return (
            <article
              key={s.key}
              className="rounded-xl border p-4"
              style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-semibold">{s.label}</h2>
                <button
                  onClick={() => tarik([s.key])}
                  disabled={menarik}
                  className="shrink-0 rounded-lg border px-2.5 py-1 text-xs disabled:opacity-60"
                  style={{ borderColor: "var(--garis)" }}
                >
                  Tarik
                </button>
              </div>

              <table className="mt-3 w-full text-sm">
                <thead>
                  <tr className="text-left text-xs" style={{ color: "var(--tinta-lembut)" }}>
                    <th className="font-medium">Akun</th>
                    <th className="font-medium">UID form</th>
                    <th className="text-right font-medium">Di Kobo</th>
                    <th className="text-right font-medium">Tarikan lalu</th>
                  </tr>
                </thead>
                <tbody>
                  {s.sumber.map((src) => {
                    const lalu = r?.sumber.find((x) => x.uid === src.uid);
                    return (
                      <tr key={src.uid} className="border-t" style={{ borderColor: "var(--garis)" }}>
                        <td className="py-1.5">{src.account}</td>
                        <td className="py-1.5 font-mono text-xs" style={{ color: "var(--tinta-lembut)" }}>
                          {src.uid.slice(0, 10)}…
                        </td>
                        <td className="angka py-1.5 text-right">
                          {src.galat ? (
                            <span style={{ color: "var(--awas)" }} title={src.galat}>
                              galat
                            </span>
                          ) : (
                            angka(src.kobo)
                          )}
                        </td>
                        <td className="angka py-1.5 text-right">{angka(lalu?.baris)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <p className="mt-3 text-xs" style={{ color: "var(--tinta-lembut)" }}>
                {adaGalat
                  ? "Sebagian form gagal dibaca — angka di Kobo belum lengkap."
                  : selisih === null
                    ? "Belum pernah ditarik."
                    : selisih > 0
                      ? `${angka(selisih)} submission baru belum ikut tarikan terakhir.`
                      : selisih < 0
                        ? `Tarikan lalu ${angka(-selisih)} baris lebih banyak — ada submission yang dihapus di Kobo.`
                        : "Sudah sama dengan Kobo."}
                {r ? ` · ${angka(r.kolom)} kolom · ${r.catatan} catatan skema` : ""}
              </p>
              {r && (
                <p className="mt-1 text-xs" style={{ color: "var(--tinta-lembut)" }}>
                  Ditarik {keWIB(r.selesai_wib)} ke <span className="font-mono">{r.berkas}</span>
                </p>
              )}
            </article>
          );
        })}
      </section>

      {log.length > 0 && (
        <section className="mt-6">
          <h2 className="text-sm font-semibold">Log penarik</h2>
          <div
            className="mt-2 max-h-72 overflow-auto rounded-xl border p-3 font-mono text-xs leading-relaxed"
            style={{ borderColor: "var(--garis)", background: "#0f172a", color: "#cbd5e1" }}
          >
            {log.map((b, i) => (
              <div key={i} style={b.startsWith("!!") ? { color: "#fca5a5" } : undefined}>
                {b}
              </div>
            ))}
            <div ref={akhirLog} />
          </div>
        </section>
      )}

      <section className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border p-4" style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}>
          <h2 className="text-sm font-semibold">Berkas hasil</h2>
          {status && status.berkas.length === 0 && (
            <p className="mt-2 text-sm" style={{ color: "var(--tinta-lembut)" }}>
              Belum ada berkas. Jalankan tarikan dulu.
            </p>
          )}
          <ul className="mt-2 space-y-1.5">
            {status?.berkas.map((b) => (
              <li key={b.nama} className="flex items-center justify-between gap-3 text-sm">
                <a
                  href={`/api/berkas/${encodeURIComponent(b.nama)}`}
                  className="truncate underline"
                  style={{ color: "var(--utama)" }}
                >
                  {b.nama}
                </a>
                <span className="angka shrink-0 text-xs" style={{ color: "var(--tinta-lembut)" }}>
                  {mb(b.ukuran_byte)} · {keWIB(b.diubah)}
                </span>
              </li>
            ))}
          </ul>
          <ul className="mt-1 space-y-0.5">
            {status?.berkas.map((b) => (
              <li key={b.nama + "-isi"} className="text-xs" style={{ color: "var(--tinta-lembut)" }}>
                <span className="font-mono">{b.nama.replace("RSCM-Kobo-", "")}</span>:{" "}
                {status.isi_berkas?.[b.nama]?.join(", ") ?? "isi tidak tercatat di riwayat"}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border p-4" style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}>
          <h2 className="text-sm font-semibold">Riwayat tarikan</h2>
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-left text-xs" style={{ color: "var(--tinta-lembut)" }}>
                <th className="font-medium">Selesai</th>
                <th className="text-right font-medium">Baris</th>
                <th className="text-right font-medium">Mode</th>
              </tr>
            </thead>
            <tbody>
              {status?.riwayat.map((r, i) => (
                <tr key={i} className="border-t" style={{ borderColor: "var(--garis)" }}>
                  <td className="py-1.5">{keWIB(r.selesai_wib)}</td>
                  <td className="angka py-1.5 text-right">{angka(r.total_baris)}</td>
                  <td className="py-1.5 text-right text-xs">{r.mode}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {status && status.riwayat.length === 0 && (
            <p className="mt-2 text-sm" style={{ color: "var(--tinta-lembut)" }}>
              Belum ada riwayat.
            </p>
          )}
        </div>
      </section>

      <footer className="mt-8 rounded-xl border p-4 text-xs" style={{ borderColor: "var(--garis)", color: "var(--tinta-lembut)" }}>
        <strong>Sebelum analisis:</strong> buka sheet <em>Catatan Skema</em> di berkas XLSX. Skala
        0–10 (daftar <code>PUAS10</code>, <code>D1</code>, <code>Mungkin</code>) memakai kode Kobo
        1–11; berkas ini menulis nilai skalanya, bukan kodenya. Merata-ratakan kode mentah dari
        Kobo menaikkan skor satu poin penuh.
      </footer>

      <div className="mt-6 mb-2 flex items-center justify-center gap-3">
        <span className="text-[0.625rem] font-semibold tracking-[0.18em] uppercase" style={{ color: "#9aa4af" }}>
          Disiapkan oleh
        </span>
        <Image
          src={LOGO_MCORP.src}
          alt={LOGO_MCORP.alt}
          width={LOGO_MCORP.lebar}
          height={LOGO_MCORP.tinggi}
          unoptimized
          className="h-7 w-auto"
        />
      </div>
    </main>
  );
}
