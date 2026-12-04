"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LOGO_RSCM } from "@/lib/merek";

type Peran = "admin" | "pengguna";
type Pengguna = {
  email: string;
  peran: Peran;
  ditambah_oleh: string;
  ditambah_pada: string;
};
type Daftar = {
  super_admin: string | null;
  domain_env: string[];
  email_env: string[];
  pengguna: Pengguna[];
  saya: string | null;
};

function tanggalWIB(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

export default function Admin() {
  const [data, setData] = useState<Daftar | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [tolak, setTolak] = useState<string | null>(null);
  const [galat, setGalat] = useState<string | null>(null);
  const [pesan, setPesan] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [peran, setPeran] = useState<Peran>("pengguna");
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    setMemuat(true);
    try {
      const r = await fetch("/api/admin/pengguna");
      if (r.status === 401) {
        window.location.href = "/masuk";
        return;
      }
      const j = (await r.json()) as Daftar & { galat?: string };
      if (!r.ok) {
        setTolak(j.galat || "Tidak boleh membuka halaman ini.");
        return;
      }
      setTolak(null);
      setData(j);
    } catch {
      setGalat("Tidak bisa menghubungi server.");
    } finally {
      setMemuat(false);
    }
  }, []);

  useEffect(() => {
    let batal = false;
    void (async () => {
      if (!batal) await muat();
    })();
    return () => {
      batal = true;
    };
  }, [muat]);

  async function kirim(
    cara: "POST" | "PATCH" | "DELETE",
    isi: { email: string; peran?: Peran },
  ) {
    setSibuk(true);
    setGalat(null);
    setPesan(null);
    try {
      const url =
        cara === "DELETE"
          ? `/api/admin/pengguna?email=${encodeURIComponent(isi.email)}`
          : "/api/admin/pengguna";
      const r = await fetch(url, {
        method: cara,
        headers: cara === "DELETE" ? undefined : { "Content-Type": "application/json" },
        body: cara === "DELETE" ? undefined : JSON.stringify(isi),
      });
      const j = (await r.json().catch(() => ({}))) as { galat?: string };
      if (!r.ok) {
        setGalat(j.galat || "Gagal.");
        return;
      }
      setPesan(
        cara === "POST"
          ? `${isi.email} ditambahkan.`
          : cara === "DELETE"
            ? `${isi.email} dihapus.`
            : `Peran ${isi.email} diubah.`,
      );
      if (cara === "POST") setEmail("");
      await muat();
    } catch {
      setGalat("Tidak bisa menghubungi server.");
    } finally {
      setSibuk(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl p-5 sm:p-8">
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
              Pengaturan Akses
            </h1>
            <p className="mt-1 text-sm" style={{ color: "var(--tinta-lembut)" }}>
              Siapa yang boleh membuka dasbor ini dan mengunduh berkasnya.
            </p>
          </div>
        </div>
        <Link
          href="/"
          className="rounded-lg border px-3 py-1.5 text-sm"
          style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}
        >
          ← Dasbor
        </Link>
      </header>

      {memuat && <p className="mt-6 text-sm">Memuat…</p>}

      {tolak && (
        <div
          className="mt-6 rounded-xl border p-4 text-sm"
          style={{ borderColor: "var(--awas)", color: "var(--awas)" }}
        >
          <strong>{tolak}</strong>
          <p className="mt-2" style={{ color: "var(--tinta-lembut)" }}>
            Halaman ini hanya untuk akun Google yang berperan admin. Masuk lewat sandi
            bersama tidak menunjuk siapa pun, jadi tidak bisa mengatur pengguna.
          </p>
        </div>
      )}

      {data && (
        <>
          <section
            className="mt-6 rounded-xl border p-4"
            style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}
          >
            <h2 className="text-sm font-semibold">Tambah akun Google</h2>
            <form
              className="mt-3 flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void kirim("POST", { email, peran });
              }}
            >
              <div className="min-w-[14rem] flex-1">
                <label htmlFor="email" className="block text-xs" style={{ color: "var(--tinta-lembut)" }}>
                  Alamat email
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@gmail.com"
                  className="kolom-isian mt-1 w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="peran" className="block text-xs" style={{ color: "var(--tinta-lembut)" }}>
                  Peran
                </label>
                <select
                  id="peran"
                  value={peran}
                  onChange={(e) => setPeran(e.target.value === "admin" ? "admin" : "pengguna")}
                  className="kolom-isian mt-1 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="pengguna">Pengguna</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={sibuk}
                className="tombol-utama rounded-lg px-4 py-2 text-sm font-semibold"
              >
                Tambahkan
              </button>
            </form>
            <p className="mt-2 text-xs" style={{ color: "var(--tinta-lembut)" }}>
              <strong>Admin</strong> bisa membuka halaman ini dan mengubah daftar.{" "}
              <strong>Pengguna</strong> hanya membuka dasbor dan mengunduh berkas.
            </p>
          </section>

          {galat && (
            <p className="kotak-galat mt-4 rounded-xl px-3.5 py-2.5 text-sm" role="alert">
              {galat}
            </p>
          )}
          {pesan && (
            <p
              className="mt-4 rounded-xl border px-3.5 py-2.5 text-sm"
              style={{ borderColor: "var(--garis)", color: "var(--aksen)" }}
            >
              {pesan}
            </p>
          )}

          <section
            className="mt-4 rounded-xl border p-4"
            style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}
          >
            <h2 className="text-sm font-semibold">Daftar akun</h2>

            {data.super_admin && (
              <div
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                style={{ borderColor: "var(--garis)" }}
              >
                <div>
                  <span className="text-sm font-medium">{data.super_admin}</span>
                  <span
                    className="ml-2 rounded px-1.5 py-0.5 text-[0.625rem] font-semibold tracking-wide uppercase"
                    style={{ background: "#eef1f6", color: "var(--utama)" }}
                  >
                    Super admin
                  </span>
                </div>
                <span className="text-xs" style={{ color: "var(--tinta-lembut)" }}>
                  Dari berkas .env di server — tidak bisa dihapus dari sini
                </span>
              </div>
            )}

            {data.pengguna.length === 0 && (
              <p className="mt-3 text-sm" style={{ color: "var(--tinta-lembut)" }}>
                Belum ada akun yang ditambahkan lewat halaman ini.
              </p>
            )}

            <ul className="mt-3 space-y-2">
              {data.pengguna.map((p) => (
                <li
                  key={p.email}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                  style={{ borderColor: "var(--garis)" }}
                >
                  <div>
                    <span className="text-sm font-medium">{p.email}</span>
                    {p.peran === "admin" && (
                      <span
                        className="ml-2 rounded px-1.5 py-0.5 text-[0.625rem] font-semibold tracking-wide uppercase"
                        style={{ background: "#eef1f6", color: "var(--utama)" }}
                      >
                        Admin
                      </span>
                    )}
                    <span className="mt-0.5 block text-xs" style={{ color: "var(--tinta-lembut)" }}>
                      Ditambahkan {tanggalWIB(p.ditambah_pada)} WIB oleh {p.ditambah_oleh}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      disabled={sibuk}
                      onClick={() =>
                        void kirim("PATCH", {
                          email: p.email,
                          peran: p.peran === "admin" ? "pengguna" : "admin",
                        })
                      }
                      className="rounded-lg border px-2.5 py-1 text-xs disabled:opacity-60"
                      style={{ borderColor: "var(--garis)" }}
                    >
                      {p.peran === "admin" ? "Jadikan pengguna" : "Jadikan admin"}
                    </button>
                    <button
                      disabled={sibuk || p.email === data.saya}
                      onClick={() => {
                        if (confirm(`Cabut akses ${p.email}? Sesinya langsung berhenti.`)) {
                          void kirim("DELETE", { email: p.email });
                        }
                      }}
                      className="rounded-lg border px-2.5 py-1 text-xs disabled:opacity-40"
                      style={{ borderColor: "var(--awas)", color: "var(--awas)" }}
                      title={p.email === data.saya ? "Tidak bisa menghapus akun sendiri" : undefined}
                    >
                      Cabut
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section
            className="mt-4 rounded-xl border p-4 text-sm"
            style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}
          >
            <h2 className="text-sm font-semibold">Aturan dari berkas .env di server</h2>
            <p className="mt-2 text-xs" style={{ color: "var(--tinta-lembut)" }}>
              Aturan ini berlaku di samping daftar di atas dan <strong>tidak bisa diubah dari
              halaman ini</strong> — letaknya di <code>/var/www/rscm/.env.dasbor</code>. Siapa
              pun yang cocok dengan aturan ini masuk sebagai pengguna biasa tanpa perlu
              didaftarkan.
            </p>
            <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
              <div>
                <dt style={{ color: "var(--tinta-lembut)" }}>Domain yang diizinkan</dt>
                <dd className="font-mono">
                  {data.domain_env.length ? data.domain_env.join(", ") : "— tidak ada —"}
                </dd>
              </div>
              <div>
                <dt style={{ color: "var(--tinta-lembut)" }}>Email tambahan di .env</dt>
                <dd className="font-mono">
                  {data.email_env.length ? data.email_env.join(", ") : "— tidak ada —"}
                </dd>
              </div>
            </dl>
          </section>

          <p className="mt-4 text-xs" style={{ color: "var(--tinta-lembut)" }}>
            Mencabut akses langsung berlaku: izin diperiksa ulang pada setiap permintaan,
            bukan sekali saat login — permintaan berikutnya dari orang itu sudah ditolak
            walau tiketnya belum kedaluwarsa. Akun Google adalah satu-satunya pintu masuk.
          </p>
        </>
      )}
    </main>
  );
}
