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

  describe("isi survei yang bukan teks", () => {
    it("entri bukan-teks dibuang, bukan diteruskan ke proses anak", () => {
      const h = bacaPermintaanTarik('{"survei":["pegawai",5,null,{"a":1},"pasien_os"]}');
      assert.equal(h.ok, true);
      assert.deepEqual(h.ok === true && h.survei, ["pegawai", "pasien_os"]);
    });

    it("⚠️ survei bertipe salah masih diartikan SEMUA — belum diperbaiki", () => {
      // Ini BUKAN perilaku yang benar, dan tesnya memaku keadaan sekarang
      // supaya tidak ada yang mengira sudah tertutup. `{"survei":"pegawai"}`
      // adalah objek JSON yang sah, jadi penolakan di atas tidak kena, dan
      // array-nya jatuh ke [] yang berarti tarik semua. Di luar lingkup
      // permintaan 6 Des 2026 (yang meminta badan TAK TERBACA ditolak).
      const h = bacaPermintaanTarik('{"survei":"pegawai"}');
      assert.equal(h.ok, true);
      assert.deepEqual(h.ok === true && h.survei, []);
    });
  });
});
