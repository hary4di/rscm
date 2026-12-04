/**
 * Jalankan: npm test
 *
 * Yang dikunci di sini adalah satu-satunya penjaga antara tombol "Masuk
 * dengan Google" dan data responden. Kalau berkas ini hijau tetapi daftar
 * izinnya salah, siapa pun yang punya akun Gmail bisa membuka nama dan nomor
 * telepon responden — jadi kasus yang paling penting di bawah justru yang
 * HARUS ditolak.
 */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { aktif, periksaIzin } from "./google.ts";

function pasang(env: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

afterEach(() => {
  pasang({
    GOOGLE_CLIENT_ID: undefined,
    GOOGLE_CLIENT_SECRET: undefined,
    GOOGLE_DOMAIN_DIIZINKAN: undefined,
    GOOGLE_EMAIL_DIIZINKAN: undefined,
  });
});

describe("aktif()", () => {
  it("mati kalau kedua kredensial kosong", () => {
    assert.equal(aktif(), false);
  });

  it("mati kalau hanya salah satu terisi — setengah konfigurasi bukan hidup", () => {
    pasang({ GOOGLE_CLIENT_ID: "abc.apps.googleusercontent.com" });
    assert.equal(aktif(), false);
    pasang({ GOOGLE_CLIENT_ID: undefined, GOOGLE_CLIENT_SECRET: "rahasia" });
    assert.equal(aktif(), false);
  });

  it("hidup kalau keduanya terisi", () => {
    pasang({ GOOGLE_CLIENT_ID: "abc.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "rahasia" });
    assert.equal(aktif(), true);
  });
});

describe("periksaIzin()", () => {
  it("MENOLAK semua orang kalau daftar izin kosong", () => {
    assert.equal(periksaIzin("hary@markplusinc.com"), false);
    assert.equal(periksaIzin("siapa.saja@gmail.com"), false);
  });

  it("menerima email di domain yang diizinkan, tanpa peduli huruf besar-kecil", () => {
    pasang({ GOOGLE_DOMAIN_DIIZINKAN: "markplusinc.com" });
    assert.equal(periksaIzin("hary@markplusinc.com"), true);
    assert.equal(periksaIzin("Hary@MarkPlusInc.Com"), true);
    assert.equal(periksaIzin("  hary@markplusinc.com  "), true);
  });

  it("menolak domain yang hanya MIRIP", () => {
    pasang({ GOOGLE_DOMAIN_DIIZINKAN: "markplusinc.com" });
    // Sufiks: domain penyerang berakhiran domain yang sah.
    assert.equal(periksaIzin("orang@evil-markplusinc.com"), false);
    assert.equal(periksaIzin("orang@sub.markplusinc.com"), false);
    // Prefiks: domain yang sah muncul di awal domain penyerang.
    assert.equal(periksaIzin("orang@markplusinc.com.evil.com"), false);
    // Domain sah ditaruh di bagian lokal, bukan di domain.
    assert.equal(periksaIzin("hary@markplusinc.com@gmail.com"), false);
  });

  it("menerima email yang terdaftar satu per satu, di luar domain mana pun", () => {
    pasang({ GOOGLE_EMAIL_DIIZINKAN: "spi.rscm@gmail.com, kepala.spi@rscm.co.id" });
    assert.equal(periksaIzin("spi.rscm@gmail.com"), true);
    assert.equal(periksaIzin("KEPALA.SPI@rscm.co.id"), true);
    // Yang tidak terdaftar tetap ditolak walau domainnya sama.
    assert.equal(periksaIzin("orang.lain@rscm.co.id"), false);
  });

  it("menolak yang bukan email", () => {
    pasang({ GOOGLE_DOMAIN_DIIZINKAN: "markplusinc.com" });
    assert.equal(periksaIzin(""), false);
    assert.equal(periksaIzin("markplusinc.com"), false);
    assert.equal(periksaIzin("hary"), false);
  });

  it("baris daftar yang kosong atau berkoma ganda tidak membuka pintu", () => {
    pasang({ GOOGLE_DOMAIN_DIIZINKAN: " , ,, ", GOOGLE_EMAIL_DIIZINKAN: ",, ," });
    assert.equal(periksaIzin("siapa.saja@gmail.com"), false);
    assert.equal(periksaIzin("hary@markplusinc.com"), false);
  });
});
