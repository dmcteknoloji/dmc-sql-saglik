import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { ONEMSIZ_BEKLEMELER, SQL_LISTESI } = require("../mcp/lib/bekleme.cjs");

test("onemsiz bekleme listesi tekrarsiz ve bilinen idle beklemeleri iceriyor", () => {
  assert.equal(new Set(ONEMSIZ_BEKLEMELER).size, ONEMSIZ_BEKLEMELER.length);
  assert.equal(ONEMSIZ_BEKLEMELER.length, 67); // eski satir ici listenin tekrarsiz hali
  for (const w of ["LAZYWRITER_SLEEP", "SLEEP_TASK", "XE_TIMER_EVENT", "HADR_WORK_QUEUE", "CHKPT", "REDO_THREAD_PENDING_WORK"]) {
    assert.ok(ONEMSIZ_BEKLEMELER.includes(w), w);
  }
  assert.ok(!ONEMSIZ_BEKLEMELER.includes("PAGEIOLATCH_SH"));
  assert.match(SQL_LISTESI, /^'[A-Z0-9_]+'(,'[A-Z0-9_]+')*$/);
});

test("bekleme_istatistikleri ve tam_teshis ayni listeyi kullanir", () => {
  const index = readFileSync(new URL("../mcp/index.js", import.meta.url), "utf8");
  assert.match(index, /wait_type NOT IN \(\$\{bekleme\.SQL_LISTESI\}\)/);
  const karne = readFileSync(new URL("../mcp/lib/karne.js", import.meta.url), "utf8");
  assert.match(karne, /beklemeMod\.SQL_LISTESI/);
});
