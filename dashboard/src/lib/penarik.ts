import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { AKAR_REPO, SKRIP_PENARIK, bacaKonfig, folderData } from "./konfig";

/**
 * Menjalankan penarik Python.
 *
 * Logika gabung-skema dan terjemah label hanya ada DI SATU TEMPAT, yaitu
 * kobo_pull.py. Dasbor memanggilnya, tidak menulis ulang logikanya di
 * TypeScript: dua implementasi akan menyimpang diam-diam, dan yang satu
 * terlanjur dipakai untuk analisis.
 */

let sedangJalan = false;

export function penarikSibuk(): boolean {
  return sedangJalan;
}

function jalurPython(): string {
  const dariEnv = process.env.RSCM_PYTHON;
  if (dariEnv) return dariEnv;
  const venv = path.join(AKAR_REPO, ".venv", process.platform === "win32" ? "Scripts" : "bin", "python");
  if (fs.existsSync(venv)) return venv;
  return process.platform === "win32" ? "python" : "python3";
}

/** Nama survei yang sah, dibaca dari konfigurasi — bukan dari permintaan. */
export function surveiSah(): string[] {
  return bacaKonfig().surveys.map((s) => s.key);
}

export type Baris = { jenis: "log" | "galat" | "selesai"; teks: string };

/**
 * Jalankan penarik dan kembalikan aliran baris log.
 *
 * `survei` sudah harus disaring pemanggil terhadap surveiSah(); argumen tidak
 * pernah lewat shell (spawn tanpa shell), jadi tidak ada jalan untuk
 * menyelipkan perintah.
 */
export function jalankanPenarik(survei: string[], kode: boolean): ReadableStream<Uint8Array> {
  const argumen = [SKRIP_PENARIK];
  for (const s of survei) argumen.push("--survey", s);
  if (kode) argumen.push("--kode");

  const enc = new TextEncoder();
  sedangJalan = true;

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const kirim = (b: Baris) => {
        try {
          controller.enqueue(enc.encode(JSON.stringify(b) + "\n"));
        } catch {
          /* aliran sudah ditutup klien */
        }
      };

      kirim({ jenis: "log", teks: `Menjalankan penarik untuk: ${survei.join(", ") || "semua survei"}` });

      const anak = spawn(jalurPython(), argumen, {
        cwd: AKAR_REPO,
        shell: false,
        env: {
          ...process.env,
          RSCM_DATA_DIR: folderData(),
          PYTHONUNBUFFERED: "1",
          PYTHONIOENCODING: "utf-8",
        },
      });

      let sisaOut = "";
      let sisaErr = "";
      const potong = (chunk: Buffer, sisa: string, jenis: "log" | "galat"): string => {
        const teks = sisa + chunk.toString("utf8");
        const baris = teks.split(/\r?\n/);
        const ekor = baris.pop() ?? "";
        for (const b of baris) if (b.trim()) kirim({ jenis, teks: b });
        return ekor;
      };

      // Python `logging` menulis ke stderr, jadi keduanya wajib dibaca.
      anak.stdout.on("data", (c: Buffer) => {
        sisaOut = potong(c, sisaOut, "log");
      });
      anak.stderr.on("data", (c: Buffer) => {
        sisaErr = potong(c, sisaErr, "log");
      });

      anak.on("error", (e) => {
        kirim({ jenis: "galat", teks: `Tidak bisa menjalankan Python: ${e.message}` });
        sedangJalan = false;
        try {
          controller.close();
        } catch {
          /* sudah tertutup */
        }
      });

      anak.on("close", (kodeKeluar) => {
        if (sisaOut.trim()) kirim({ jenis: "log", teks: sisaOut });
        if (sisaErr.trim()) kirim({ jenis: "log", teks: sisaErr });
        sedangJalan = false;
        if (kodeKeluar === 0) {
          kirim({ jenis: "selesai", teks: "Tarikan selesai." });
        } else {
          kirim({ jenis: "galat", teks: `Penarik berhenti dengan kode ${kodeKeluar}.` });
        }
        try {
          controller.close();
        } catch {
          /* sudah tertutup */
        }
      });
    },
    cancel() {
      // Klien menutup tab. Proses Python sengaja DIBIARKAN jalan sampai
      // selesai: menghentikannya di tengah meninggalkan cache separuh tertulis.
    },
  });
}
