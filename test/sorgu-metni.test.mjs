import { test } from "node:test";
import assert from "node:assert/strict";
import { sorguMetniniMaskele, gizlemeAcikMi } from "../mcp/lib/sorgu-metni.js";

const rows = [{ oturum: 52, sorgu: "SELECT * FROM maas", veritabani: "IK" }, { oturum: 53, sorgu: null, veritabani: "IK" }];

test("varsayilan: metin degismez", () => {
  assert.deepEqual(sorguMetniniMaskele("pahali_sorgular", rows, {}), rows);
});

test("acikken iki arac icin sorgu sutunu maskelenir, diger sutunlar kalir", () => {
  const env = { MSSQL_SORGU_METNI_GIZLE: "1" };
  for (const arac of ["pahali_sorgular", "aktif_sorgular_blocking"]) {
    const o = sorguMetniniMaskele(arac, rows, env);
    assert.equal(o[0].sorgu, "[gizlendi]");
    assert.equal(o[0].veritabani, "IK");
    assert.equal(o[1].sorgu, null);
    assert.ok(!JSON.stringify(o).includes("maas"));
  }
});

test("baska araclar etkilenmez", () => {
  assert.deepEqual(sorguMetniniMaskele("eksik_index_create", rows, { MSSQL_SORGU_METNI_GIZLE: "1" }), rows);
});

test("deger yorumlama: 1/true/evet acik, 0 ve bos kapali", () => {
  for (const v of ["1", "true", "EVET", " yes "]) assert.equal(gizlemeAcikMi({ MSSQL_SORGU_METNI_GIZLE: v }), true, v);
  for (const v of ["0", "", "hayir", undefined]) assert.equal(gizlemeAcikMi({ MSSQL_SORGU_METNI_GIZLE: v }), false, String(v));
});
