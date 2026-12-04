/**
 * Jalankan: npm test
 *
 * Ini penjaga kedua, sesudah aturan .env: yang menentukan siapa yang boleh
 * masuk dan siapa yang boleh mengubah daftarnya. Kasus terpenting di bawah
 * adalah yang HARUS ditolak, dan yang harus tetap menolak ketika berkasnya
 * hilang atau rusak.
 *
 * Semuanya dibungkus SATU suite supaya beforeEach/afterEach-nya berlaku untuk
 * ketiga kelompok tanpa disalin tiga kali: tiap tes dapat folder data sendiri
 * dan tidak pernah membaca berkas milik tes lain.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { NextRequest } from "next/server";
import { buatTiket } from "./auth.ts";
import {
  GalatAkses,
  bacaDaftar,
  hapusPengguna,
  izinkan,
  sesiAktif,
  tambahPengguna,
  ubahPeran,
} from "./akses.ts";

describe("akses", () => {
  let folder = "";

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), "rscm-akses-"));
    process.env.RSCM_DATA_DIR = folder;
    process.env.RSCM_SUPER_ADMIN = "hary4di@gmail.com";
    process.env.RSCM_SESSION_SECRET = "kunci-uji-yang-cukup-panjang-123456";
    delete process.env.GOOGLE_DOMAIN_DIIZINKAN;
    delete process.env.GOOGLE_EMAIL_DIIZINKAN;
  });

  afterEach(() => {
    fs.rmSync(folder, { recursive: true, force: true });
    delete process.env.RSCM_DATA_DIR;
    delete process.env.RSCM_SUPER_ADMIN;
  });

  describe("izinkan()", () => {
    it("super admin selalu masuk sebagai admin, tanpa perlu ada di berkas", () => {
      const p = izinkan("hary4di@gmail.com");
      assert.equal(p.boleh, true);
      assert.equal(p.peran, "admin");
      assert.equal(p.sumber, "super-admin");
      assert.equal(bacaDaftar().pengguna.length, 0);
    });

    it("super admin dikenali walau ditulis huruf besar atau berspasi", () => {
      assert.equal(izinkan("  Hary4di@Gmail.com ").boleh, true);
    });

    it("MENOLAK siapa pun kalau daftar kosong dan tidak ada aturan .env", () => {
      assert.equal(izinkan("orang@gmail.com").boleh, false);
      assert.equal(izinkan("orang@markplusinc.com").boleh, false);
      assert.equal(izinkan(null).boleh, false);
      assert.equal(izinkan("").boleh, false);
    });

    it("berkas daftar yang RUSAK berarti menolak, bukan menerima", () => {
      fs.writeFileSync(path.join(folder, "akses.json"), "{ ini bukan json", "utf8");
      assert.equal(izinkan("orang@gmail.com").boleh, false);
      // Super admin tetap masuk — kalau tidak, tidak ada yang bisa
      // memperbaiki daftarnya lewat halaman admin.
      assert.equal(izinkan("hary4di@gmail.com").boleh, true);
    });

    it("orang di daftar masuk dengan peran yang tercatat", () => {
      tambahPengguna("dokter@gmail.com", "pengguna", "hary4di@gmail.com");
      tambahPengguna("spi@gmail.com", "admin", "hary4di@gmail.com");
      assert.equal(izinkan("dokter@gmail.com").peran, "pengguna");
      assert.equal(izinkan("spi@gmail.com").peran, "admin");
      assert.equal(izinkan("dokter@gmail.com").sumber, "daftar");
    });

    it("aturan domain .env tetap berlaku, tetapi hanya sebagai pengguna biasa", () => {
      process.env.GOOGLE_DOMAIN_DIIZINKAN = "markplusinc.com";
      const p = izinkan("siapa@markplusinc.com");
      assert.equal(p.boleh, true);
      assert.equal(p.peran, "pengguna");
      assert.equal(p.sumber, "aturan-env");
      assert.equal(izinkan("x@evil-markplusinc.com").boleh, false);
    });

    it("peran dari berkas yang disunting tangan disaring, bukan dipercaya", () => {
      fs.writeFileSync(
        path.join(folder, "akses.json"),
        JSON.stringify({
          versi: 1,
          // Huruf besar dan spasi sengaja: berkas ini bisa disunting tangan di
          // server, dan barisnya harus tetap cocok dengan email yang masuk.
          pengguna: [{ email: "  X@Gmail.COM ", peran: "dewa" }],
        }),
        "utf8",
      );
      assert.equal(izinkan("x@gmail.com").peran, "pengguna");
      assert.equal(izinkan("x@gmail.com").sumber, "daftar");
      assert.deepEqual(
        bacaDaftar().pengguna.map((p) => p.email),
        ["x@gmail.com"],
      );
    });
  });

  describe("mengubah daftar", () => {
    it("menolak email yang tidak berbentuk email", () => {
      for (const buruk of ["", "bukan-email", "a@b", "a b@c.com"]) {
        assert.throws(
          () => tambahPengguna(buruk, "pengguna", "uji"),
          GalatAkses,
          `terlewat: ${buruk}`,
        );
      }
    });

    it("menolak email kembar, termasuk yang beda huruf besar-kecil", () => {
      tambahPengguna("Orang@Gmail.com", "pengguna", "uji");
      assert.throws(() => tambahPengguna("orang@gmail.com", "admin", "uji"), GalatAkses);
      assert.equal(bacaDaftar().pengguna.length, 1);
    });

    it("super admin tidak bisa ditambahkan, dihapus, atau diturunkan perannya", () => {
      assert.throws(() => tambahPengguna("hary4di@gmail.com", "admin", "uji"), GalatAkses);
      assert.throws(() => hapusPengguna("hary4di@gmail.com", "uji"), GalatAkses);
      assert.throws(() => ubahPeran("hary4di@gmail.com", "pengguna", "uji"), GalatAkses);
      assert.equal(izinkan("hary4di@gmail.com").peran, "admin");
    });

    it("menghapus benar-benar mencabut izinnya", () => {
      tambahPengguna("sementara@gmail.com", "pengguna", "uji");
      assert.equal(izinkan("sementara@gmail.com").boleh, true);
      hapusPengguna("sementara@gmail.com", "uji");
      assert.equal(izinkan("sementara@gmail.com").boleh, false);
    });

    it("super admin tetap kebal walau namanya ADA di dalam berkas", () => {
      // ⛔ Penjaga super admin di hapusPengguna/ubahPeran hanya teruji
      // kalau namanya memang ada di berkas. Kalau tidak ada, keduanya tetap
      // melempar GalatAkses — dengan alasan "tidak ada di daftar". Galatnya
      // sama, jadi penjaganya bisa dibuang tanpa satu tes pun merah. Uji
      // mutasi membuktikan itu, dan tes inilah yang menutupnya.
      fs.writeFileSync(
        path.join(folder, "akses.json"),
        JSON.stringify({
          versi: 1,
          pengguna: [
            {
              email: "hary4di@gmail.com",
              peran: "pengguna",
              ditambah_oleh: "disunting-tangan",
              ditambah_pada: new Date().toISOString(),
            },
          ],
        }),
        "utf8",
      );
      assert.throws(() => hapusPengguna("hary4di@gmail.com", "uji"), GalatAkses);
      assert.throws(() => ubahPeran("hary4di@gmail.com", "pengguna", "uji"), GalatAkses);
      assert.equal(bacaDaftar().pengguna.length, 1);
      // Barisnya berkata "pengguna", tetapi izinnya tetap dari super admin.
      assert.equal(izinkan("hary4di@gmail.com").peran, "admin");
      assert.equal(izinkan("hary4di@gmail.com").sumber, "super-admin");
    });

    it("menghapus yang tidak ada ditolak, bukan didiamkan", () => {
      assert.throws(() => hapusPengguna("hantu@gmail.com", "uji"), GalatAkses);
    });

    it("mencatat siapa menambahkan dan kapan", () => {
      tambahPengguna("baru@gmail.com", "pengguna", "hary4di@gmail.com");
      const p = bacaDaftar().pengguna[0];
      assert.equal(p.ditambah_oleh, "hary4di@gmail.com");
      assert.ok(!Number.isNaN(new Date(p.ditambah_pada).getTime()));
      const jejak = fs
        .readFileSync(path.join(folder, "akses-jejak.jsonl"), "utf8")
        .trim()
        .split("\n");
      assert.equal(jejak.length, 1);
      assert.equal(JSON.parse(jejak[0]).tindakan, "tambah");
    });

    it("berkasnya tetap JSON yang sah sesudah ditulis, tanpa sisa .tmp", () => {
      tambahPengguna("a@gmail.com", "pengguna", "uji");
      tambahPengguna("b@gmail.com", "admin", "uji");
      const isi = fs.readFileSync(path.join(folder, "akses.json"), "utf8");
      assert.deepEqual(
        JSON.parse(isi).pengguna.map((p: { email: string }) => p.email),
        ["a@gmail.com", "b@gmail.com"],
      );
      assert.deepEqual(
        fs.readdirSync(folder).filter((f) => f.endsWith(".tmp")),
        [],
      );
    });

    it("daftar kosong tidak boleh dipakai bersama antar pembacaan", () => {
      // ⛔ bacaDaftar() pernah memulangkan SATU objek konstanta yang sama
      // setiap kali berkasnya belum ada atau rusak. tambahPengguna() mendorong
      // entri ke array milik konstanta itu, jadi daftar hantu menumpuk di
      // memori proses: berkas yang RUSAK — yang seharusnya menolak semua
      // orang — justru memberi akses kepada siapa pun yang pernah sempat
      // disebut. Di tes, ini terlihat sebagai entri tes lain yang bocor masuk.
      const a = bacaDaftar();
      assert.equal(a.pengguna.length, 0);
      a.pengguna.push({
        email: "hantu@gmail.com",
        peran: "admin",
        ditambah_oleh: "uji",
        ditambah_pada: new Date().toISOString(),
      });
      assert.equal(bacaDaftar().pengguna.length, 0);
      assert.equal(izinkan("hantu@gmail.com").boleh, false);
    });
  });

  describe("sesiAktif()", () => {
    function permintaan(tiket: string | undefined) {
      return {
        cookies: { get: () => (tiket ? { value: tiket } : undefined) },
      } as unknown as NextRequest;
    }

    it("menolak permintaan tanpa tiket", async () => {
      assert.equal(await sesiAktif(permintaan(undefined)), null);
    });

    it("tiket Google yang tidak ada di daftar mana pun ditolak", async () => {
      const s = await sesiAktif(permintaan(await buatTiket("orang.luar@gmail.com")));
      assert.equal(s, null);
    });

    it("super admin masuk sebagai admin tanpa perlu ada di berkas", async () => {
      const s = await sesiAktif(permintaan(await buatTiket("hary4di@gmail.com")));
      assert.equal(s?.peran, "admin");
    });

    it("akun Google yang izinnya dicabut langsung tertolak, tiketnya masih berlaku", async () => {
      tambahPengguna("dicabut@gmail.com", "pengguna", "uji");
      const tiket = await buatTiket("dicabut@gmail.com");
      assert.notEqual(await sesiAktif(permintaan(tiket)), null);

      hapusPengguna("dicabut@gmail.com", "uji");
      // Tiket yang SAMA, tanpa menunggu kedaluwarsa 12 jam.
      assert.equal(await sesiAktif(permintaan(tiket)), null);
    });

    it("peran yang diturunkan langsung terasa pada permintaan berikutnya", async () => {
      tambahPengguna("tadinya@gmail.com", "admin", "uji");
      const tiket = await buatTiket("tadinya@gmail.com");
      assert.equal((await sesiAktif(permintaan(tiket)))?.peran, "admin");
      ubahPeran("tadinya@gmail.com", "pengguna", "uji");
      assert.equal((await sesiAktif(permintaan(tiket)))?.peran, "pengguna");
    });
  });
});
