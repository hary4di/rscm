/**
 * Jalankan: npm test
 *
 * Yang dijaga di sini bukan kerapian API, melainkan satu hal: badan permintaan
 * yang rusak TIDAK BOLEH berarti "tarik semua survei". Tarikan penuh menulis
 * berkas berisi PII dan menahan kunci penarik beberapa menit, jadi memulainya
 * karena salah ketik adalah cacat, bukan kemudahan.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bacaPermintaanTarik } from "./permintaan-tarik.ts";

describe("bacaPermintaanTarik()", () => {
  describe("badan kosong = tarik semua", () => {
    it("badan tanpa isi sama sekali", () => {
      assert.deepEqual(bacaPermintaanTarik(""), { ok: true, survei: [], kode: false });
    });

    it("hanya spasi dan baris baru juga dihitung kosong", () => {
      assert.deepEqual(bacaPermintaanTarik("  \n\t "), { ok: true, survei: [], kode: false });
    });
  });

  describe("badan rusak DITOLAK, bukan diartikan kosong", () => {
    it("teks yang bukan JSON", () => {
      const h = bacaPermintaanTarik("bukan json");
      assert.equal(h.ok, false);
      assert.equal(h.ok === false && h.galat, "The request body is not valid JSON.");
    });

    it("JSON yang terpotong di tengah", () => {
      assert.equal(bacaPermintaanTarik('{"survei":').ok, false);
      assert.equal(bacaPermintaanTarik('{"survei":["a"').ok, false);
    });

    for (const [nama, isi] of [
      ["null", "null"],
      ["array", "[1,2]"],
      ["angka", "7"],
      ["teks ber-JSON", '"budaya_keselamatan"'],
      ["boolean", "true"],
    ] as const) {
      it(`${nama} lolos JSON.parse tetapi tetap ditolak`, () => {
        const h = bacaPermintaanTarik(isi);
        assert.equal(h.ok, false, `${nama} seharusnya ditolak`);
        assert.equal(h.ok === false && h.galat, "The request body must be a JSON object.");
      });
    }

    it("tidak ada badan rusak yang menghasilkan daftar kosong", () => {
      // ⛔ Inti cacatnya: `survei: []` berarti TARIK SEMUA. Kalau penolakan
      // dilepas, setiap baris di bawah berubah menjadi tarikan penuh.
      for (const rusak of ["bukan json", '{"survei":', "null", "[1,2]", "7", "true"]) {
        const h = bacaPermintaanTarik(rusak);
        assert.equal(h.ok, false, `BOCOR: ${rusak} tidak ditolak`);
      }
    });
  });

  describe("badan yang sah", () => {
    it("array kosong berarti semua survei, dan itu memang sah", () => {
      assert.deepEqual(bacaPermintaanTarik('{"survei":[]}'), {
        ok: true,
        survei: [],
        kode: false,
      });
    });

    it("objek kosong juga sah", () => {
      assert.deepEqual(bacaPermintaanTarik("{}"), { ok: true, survei: [], kode: false });
    });

    it("daftar survei diteruskan apa adanya", () => {
      assert.deepEqual(bacaPermintaanTarik('{"survei":["pegawai","pasien_os"]}'), {
        ok: true,
        survei: ["pegawai", "pasien_os"],
        kode: false,
      });
    });
  });

  describe("kode", () => {
    it("true hanya untuk boolean true", () => {
      for (const [isi, harap] of [
        ['{"kode":true}', true],
        ['{"kode":"true"}', false],
        ['{"kode":1}', false],
        ["{}", false],
      ] as const) {
        const h = bacaPermintaanTarik(isi);
        assert.equal(h.ok, true);
        assert.equal(h.ok === true && h.kode, harap, `salah untuk ${isi}`);
      }
    });
  });

  describe('medan "survei" bertipe salah DITOLAK', () => {
    // ⛔ Bahayanya sama dengan badan rusak, hanya pintu masuknya berbeda:
    // apa pun yang berakhir sebagai daftar KOSONG berarti TARIK SEMUA.
    // `{"survei":"pegawai"}` dan `{"survei":[5]}` dulu keduanya jatuh ke [],
    // jadi permintaan satu survei yang salah tulis berubah menjadi tarikan
    // penuh 8 form — berkas berisi nama dan nomor telepon responden.
    for (const [nama, isi] of [
      ["teks, bukan array", '{"survei":"pegawai"}'],
      ["angka", '{"survei":5}'],
      ["objek", '{"survei":{"0":"pegawai"}}'],
      ["null", '{"survei":null}'],
      ["boolean", '{"survei":true}'],
    ] as const) {
      it(`${nama} ditolak, bukan diartikan semua survei`, () => {
        const h = bacaPermintaanTarik(isi);
        assert.equal(h.ok, false, `${nama} seharusnya ditolak`);
        assert.equal(
          h.ok === false && h.galat,
          'The "survei" field must be an array of survey names.',
        );
      });
    }

    it("array dengan entri bukan-teks ditolak, bukan disaring diam-diam", () => {
      // Menyaring entri buruk terdengar sopan, tetapi `{"survei":[5]}` lalu
      // menjadi [] — yaitu tarik semua. Menyaring DI SINI sama bahayanya
      // dengan menelan galat.
      for (const isi of [
        '{"survei":[5]}',
        '{"survei":[null]}',
        '{"survei":["pegawai",5]}',
        '{"survei":[{"a":1}]}',
        '{"survei":[["pegawai"]]}',
      ]) {
        const h = bacaPermintaanTarik(isi);
        assert.equal(h.ok, false, `BOCOR: ${isi} tidak ditolak`);
        assert.equal(
          h.ok === false && h.galat,
          'Every entry in "survei" must be a survey name.',
          isi,
        );
      }
    });

    it("entri teks kosong juga ditolak — itu bukan nama survei", () => {
      const h = bacaPermintaanTarik('{"survei":["pegawai",""]}');
      assert.equal(h.ok, false);
    });

    it("survei yang TIDAK ADA sama sekali tetap berarti tarik semua", () => {
      assert.deepEqual(bacaPermintaanTarik('{"kode":true}'), {
        ok: true,
        survei: [],
        kode: true,
      });
    });
  });
});
