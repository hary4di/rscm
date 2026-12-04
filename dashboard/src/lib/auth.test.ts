/**
 * Jalankan: npm test
 *
 * Tiket sesi adalah satu-satunya yang dipercaya middleware. Kalau tiket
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
    const t = await buatTiket("hary@markplusinc.com", "google");
    const s = await bacaTiket(t);
    assert.equal(s?.email, "hary@markplusinc.com");
    assert.equal(s?.cara, "google");
    assert.equal(await tiketSah(t), true);
  });

  it("masuk lewat sandi bersama tidak membawa email", async () => {
    const s = await bacaTiket(await buatTiket(null, "sandi"));
    assert.equal(s?.email, null);
    assert.equal(s?.cara, "sandi");
  });

  it("menolak tiket kosong, tanpa titik, atau sampah", async () => {
    for (const t of ["", "abc", "a.b", "...", "eyJhIjoxfQ"]) {
      assert.equal(await tiketSah(t), false, `seharusnya ditolak: ${JSON.stringify(t)}`);
    }
    assert.equal(await tiketSah(undefined), false);
  });

  it("menolak tiket yang tanda tangannya diubah satu karakter", async () => {
    const t = await buatTiket("hary@markplusinc.com", "google");
    const titik = t.indexOf(".");
    const sig = t.slice(titik + 1);
    const rusak = t.slice(0, titik + 1) + (sig[0] === "a" ? "b" : "a") + sig.slice(1);
    assert.notEqual(rusak, t);
    assert.equal(await tiketSah(rusak), false);
  });

  it("menolak muatan yang ditukar sambil memakai tanda tangan lama", async () => {
    const asli = await buatTiket(null, "sandi");
    const lain = await buatTiket("penyusup@gmail.com", "google");
    const palsu = lain.slice(0, lain.indexOf(".") + 1) + asli.slice(asli.indexOf(".") + 1);
    assert.equal(await tiketSah(palsu), false);
  });

  it("menolak tiket yang sudah lewat waktunya", async () => {
    const kedaluwarsa = await bungkus({ email: null, cara: "sandi" }, -1000);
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
