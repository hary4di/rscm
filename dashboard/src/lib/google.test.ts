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
import { aktif, alamatCallback, asalPermintaan, periksaIzin } from "./google.ts";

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

describe("asal permintaan", () => {
  function permintaan(kepala: Record<string, string>) {
    return new Request("http://localhost:3360/api/auth/google/callback", { headers: kepala });
  }

  it("memakai Host dan X-Forwarded-Proto dari nginx, bukan alamat soket", () => {
    const req = permintaan({
      host: "rscm.flazinsight.com",
      "x-forwarded-proto": "https",
    });
    // ⛔ Kalau ini jatuh kembali ke req.url, orang yang sudah berhasil login
    // Google mendarat di https://localhost:3360/ dan menganggap login gagal.
    assert.equal(asalPermintaan(req), "https://rscm.flazinsight.com");
    assert.equal(
      alamatCallback(req),
      "https://rscm.flazinsight.com/api/auth/google/callback",
    );
  });

  it("tanpa X-Forwarded-Proto jatuh ke http — itu keadaan pengembangan lokal", () => {
    assert.equal(asalPermintaan(permintaan({ host: "localhost:3000" })), "http://localhost:3000");
  });

  it("alamat cadangan tidak dibelokkan ke alamat utama", () => {
    const req = permintaan({ host: "rscm.markplusinc.com", "x-forwarded-proto": "https" });
    assert.equal(alamatCallback(req), "https://rscm.markplusinc.com/api/auth/google/callback");
  });
});
