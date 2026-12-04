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
  // en-GB: tanggal sebelum bulan dan jam 24 jam, jadi tidak dibaca terbalik
  // oleh pembaca Inggris-Amerika seperti format angka 05/12.
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    hourCycle: "h23",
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
        setTolak(j.galat || "You are not allowed to open this page.");
        return;
      }
      setTolak(null);
      setData(j);
    } catch {
      setGalat("Could not reach the server.");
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
        setGalat(j.galat || "Failed.");
        return;
      }
      setPesan(
        cara === "POST"
          ? `${isi.email} added.`
          : cara === "DELETE"
            ? `${isi.email} removed.`
            : `Role for ${isi.email} changed.`,
      );
      if (cara === "POST") setEmail("");
      await muat();
    } catch {
      setGalat("Could not reach the server.");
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
              Access Settings
            </h1>
            <p className="mt-1 text-sm" style={{ color: "var(--tinta-lembut)" }}>
              Who may open this dashboard and download its files.
            </p>
          </div>
        </div>
        <Link
          href="/"
          className="rounded-lg border px-3 py-1.5 text-sm"
          style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}
        >
          ← Dashboard
        </Link>
      </header>

      {memuat && <p className="mt-6 text-sm">Loading…</p>}

      {tolak && (
        <div
          className="mt-6 rounded-xl border p-4 text-sm"
          style={{ borderColor: "var(--awas)", color: "var(--awas)" }}
        >
          <strong>{tolak}</strong>
          <p className="mt-2" style={{ color: "var(--tinta-lembut)" }}>
            This page is for Google accounts with the admin role. Access is checked on
            every request, so a role that was just removed takes effect immediately.
          </p>
        </div>
      )}

      {data && (
        <>
          <section
            className="mt-6 rounded-xl border p-4"
            style={{ borderColor: "var(--garis)", background: "var(--kartu)" }}
          >
            <h2 className="text-sm font-semibold">Add a Google account</h2>
            <form
              className="mt-3 flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void kirim("POST", { email, peran });
              }}
            >
              <div className="min-w-[14rem] flex-1">
                <label htmlFor="email" className="block text-xs" style={{ color: "var(--tinta-lembut)" }}>
                  Email address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className="kolom-isian mt-1 w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="peran" className="block text-xs" style={{ color: "var(--tinta-lembut)" }}>
                  Role
                </label>
                <select
                  id="peran"
                  value={peran}
                  onChange={(e) => setPeran(e.target.value === "admin" ? "admin" : "pengguna")}
                  className="kolom-isian mt-1 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="pengguna">User</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={sibuk}
                className="tombol-utama rounded-lg px-4 py-2 text-sm font-semibold"
              >
                Add
              </button>
            </form>
            <p className="mt-2 text-xs" style={{ color: "var(--tinta-lembut)" }}>
              An <strong>admin</strong> can open this page and change the list. A{" "}
              <strong>user</strong> can only open the dashboard and download files.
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
            <h2 className="text-sm font-semibold">Accounts</h2>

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
                  From the server’s .env file — cannot be removed here
                </span>
              </div>
            )}

            {data.pengguna.length === 0 && (
              <p className="mt-3 text-sm" style={{ color: "var(--tinta-lembut)" }}>
                No accounts have been added from this page yet.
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
                      Added {tanggalWIB(p.ditambah_pada)} WIB by {p.ditambah_oleh}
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
                      {p.peran === "admin" ? "Make user" : "Make admin"}
                    </button>
                    <button
                      disabled={sibuk || p.email === data.saya}
                      onClick={() => {
                        if (confirm(`Revoke access for ${p.email}? Their session stops at once.`)) {
                          void kirim("DELETE", { email: p.email });
                        }
                      }}
                      className="rounded-lg border px-2.5 py-1 text-xs disabled:opacity-40"
                      style={{ borderColor: "var(--awas)", color: "var(--awas)" }}
                      title={p.email === data.saya ? "You cannot remove your own account" : undefined}
                    >
                      Revoke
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
            <h2 className="text-sm font-semibold">Rules from the server’s .env file</h2>
            <p className="mt-2 text-xs" style={{ color: "var(--tinta-lembut)" }}>
              These rules apply alongside the list above and <strong>cannot be changed from
              this page</strong> — they live in <code>/var/www/rscm/.env.dasbor</code>. Anyone
              matching them signs in as an ordinary user without being listed.
            </p>
            <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
              <div>
                <dt style={{ color: "var(--tinta-lembut)" }}>Allowed domains</dt>
                <dd className="font-mono">
                  {data.domain_env.length ? data.domain_env.join(", ") : "— none —"}
                </dd>
              </div>
              <div>
                <dt style={{ color: "var(--tinta-lembut)" }}>Extra emails in .env</dt>
                <dd className="font-mono">
                  {data.email_env.length ? data.email_env.join(", ") : "— none —"}
                </dd>
              </div>
            </dl>
          </section>

          <p className="mt-4 text-xs" style={{ color: "var(--tinta-lembut)" }}>
            Revoking access takes effect at once: permission is re-checked on every request,
            not once at sign-in — that person’s next request is already refused even though
            their session ticket has not expired. A Google account is the only way in.
          </p>
        </>
      )}
    </main>
  );
}
