/**
 * Jalankan: npm test
 *
 * Tiket sesi adalah satu-satunya yang dipercaya gerbang `proxy.ts`. Kalau tiket
 * palsu bisa lolos, seluruh gerbang tidak ada artinya.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { bacaTiket, buatTiket, bukaBungkus, bungkus, tiketSah } from "./auth.ts";

before(() => {
  process.env.RSCM_SESSION_SECRET = "kunci-uji-yang-cukup-panjang-123456";
});

describe("tiket sesi", () => {
  it("bolak-balik membawa email dan cara masuk", async () => {
    const t = await buatTiket("hary@markplusinc.com");
    const s = await bacaTiket(t);
    assert.equal(s?.email, "hary@markplusinc.com");
    assert.equal(s?.cara, "google");
    assert.equal(await tiketSah(t), true);
  });

  it("MENOLAK tiket sandi bersama lama — pintu itu sudah dicabut", async () => {
    // Sandi bersama dicabut 5 Des 2026. Tiket yang sudah beredar lewat pintu
    // itu tanda tangannya masih sah, jadi kalau tidak ditolak di sini ia tetap
    // membuka dasbor sampai 12 jam sesudah deploy — pintu yang dikira tertutup.
    const lama = await bungkus({ email: null, cara: "sandi" }, 60_000);
    assert.notEqual(await bukaBungkus(lama), null, "tanda tangannya memang sah");
    assert.equal(await bacaTiket(lama), null);
    assert.equal(await tiketSah(lama), false);
  });

  it("menolak tiket Google tanpa email", async () => {
    // Tanpa email tidak ada yang bisa dicocokkan ke daftar izin, jadi sesi
    // semacam ini tidak boleh dianggap menunjuk siapa pun.
    for (const kosong of [null, "", "bukan-email", 7]) {
      const t = await bungkus({ email: kosong, cara: "google" }, 60_000);
      assert.equal(await bacaTiket(t), null, `seharusnya ditolak: ${JSON.stringify(kosong)}`);
    }
  });

  it("menolak tiket kosong, tanpa titik, atau sampah", async () => {
    for (const t of ["", "abc", "a.b", "...", "eyJhIjoxfQ"]) {
      assert.equal(await tiketSah(t), false, `seharusnya ditolak: ${JSON.stringify(t)}`);
    }
    assert.equal(await tiketSah(undefined), false);
  });

  it("menolak tiket yang tanda tangannya diubah satu karakter", async () => {
    const t = await buatTiket("hary@markplusinc.com");
    const titik = t.indexOf(".");
    const sig = t.slice(titik + 1);
    const rusak = t.slice(0, titik + 1) + (sig[0] === "a" ? "b" : "a") + sig.slice(1);
    assert.notEqual(rusak, t);
    assert.equal(await tiketSah(rusak), false);
  });

  it("menolak muatan yang ditukar sambil memakai tanda tangan lama", async () => {
    const asli = await buatTiket("orang@markplusinc.com");
    const lain = await buatTiket("penyusup@gmail.com");
    const palsu = lain.slice(0, lain.indexOf(".") + 1) + asli.slice(asli.indexOf(".") + 1);
    assert.equal(await tiketSah(palsu), false);
  });

  it("menolak tiket yang sudah lewat waktunya", async () => {
    const kedaluwarsa = await bungkus({ email: "x@y.com", cara: "google" }, -1000);
    assert.equal(await tiketSah(kedaluwarsa), false);
    assert.equal(await bacaTiket(kedaluwarsa), null);
  });

  it("menolak cara masuk yang tidak dikenal", async () => {
    const aneh = await bungkus({ email: "x@y.com", cara: "pintu-belakang" }, 60_000);
    // Bungkusannya sah secara tanda tangan...
    assert.notEqual(await bukaBungkus(aneh), null);
    // ...tetapi tetap bukan sesi yang sah.
    assert.equal(await bacaTiket(aneh), null);
  });
});
