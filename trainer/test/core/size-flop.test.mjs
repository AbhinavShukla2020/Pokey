// The mark for the size of a bet on a stored flop (sizeMark in menu.js, bot/eval/SIZE-FLOP.md).
import "./late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import * as N from "../../web/js/menu.js";
import * as M from "../../web/js/model.js";
import { Tree } from "../../web/js/tree.js";

const acts = [{ t: "x" }, { t: "b", to: 3.3 }, { t: "b", to: 7.5 }, { t: "b", to: 13 }];
const at = (freq, loss, o = {}, view = {}) => ({ key: "btn-bb-Kd8c5h|0", street: 1, pot: 10, toCall: 0, acts, freq, ev: loss.map((x) => 5 - x * 10), view: { exploit: 0.001, source: "library", close: N.THREE, ...view }, ...o });
const on = (f, set = { wrong: true, fine: true }) => { globalThis.pokeyFlopSizes = set; try { return f(); } finally { delete globalThis.pokeyFlopSizes; } };
const marks = (d) => [1, 2, 3].map((i) => N.sizeMark(d, i).mark);
const small = [[0.2, 0.7, 0.08, 0.02], [0.01, 0, 0.01, 0.05]];

test("on since both passed, and each can be turned off by itself", () => {
  assert.deepEqual(N.FLOP_SIZES, { wrong: true, fine: true });
  assert.deepEqual(marks(at(...small)), ["fine", "unsure", "wrong"]);
  assert.deepEqual(on(() => marks(at(...small)), { wrong: false, fine: false }), ["unsure", "unsure", "unsure"]);
  assert.deepEqual(on(() => marks(at(...small)), { wrong: true, fine: false }), ["unsure", "unsure", "wrong"]);
  assert.deepEqual(on(() => marks(at(...small)), { wrong: false, fine: true }), ["fine", "unsure", "unsure"]);
});
test("a bet that is far too big is wrong, one the hand often makes is fine, the rest cannot be told", () => on(() => {
  assert.deepEqual(marks(at(...small)), ["fine", "unsure", "wrong"]);
  const m = N.sizeMark(at(...small), 3);
  assert.deepEqual([m.best, +m.loss.toFixed(6)], [1, 0.5]);
  assert.equal(N.sizeMark(at(small[0], [0.01, 0, 0.01, 0.029]), 3).mark, "unsure", "under 3% of the pot");
  assert.deepEqual(marks(at([0, 0.02, 0.18, 0.8], [0.1, 0.09, 0.05, 0])), ["unsure", "unsure", "fine"], "too small is never called wrong");
  assert.deepEqual(marks(at([0.4, 0.2, 0.2, 0.2], [0, 0, 0, 0])), ["fine", "fine", "fine"]);
}));
test("nothing where the bet itself is not right, in other pots, on other streets, after seldom lines and for checks", () => on(() => {
  assert.deepEqual(marks(at([0.9, 0.08, 0.01, 0.01], small[1])), ["unsure", "unsure", "unsure"]);
  for (const [o, v] of [[{ street: 2 }], [{ limits: [0, 0, 0, 0] }], [{ key: "co-btn-Kd8c5h|0" }], [{ key: undefined }], [{ key: "btn-bb3-Kd8c5h|0" }], [{ hint: true }], [{}, { close: N.ONE_RIVER }], [{}, { rare: 0.04 }]])
    assert.deepEqual(marks(at(...small, o, v)), ["unsure", "unsure", "unsure"], JSON.stringify([o, v]));
  for (const key of ["f:f-f-f-r2.5-f-c:100:Kd8c5h|", "play-f:r2.5-f-f-f-f-c:100:Kd8c5h|0", "f:f-f-f-r2.5-f-f-c:100x7:Kd8c5h|0", "utg-bb-Kd8c5h|"]) assert.equal(N.sizeMark(at(...small, { key }), 3).mark, "wrong", key);
  for (const key of ["f:f-f-f-r5-f-c:100:Kd8c5h|", "f:f-f-r2.5-c-f-f:100:Kd8c5h|0", "f:f-f-f-r2.5-f-c:40:Kd8c5h|0"]) assert.equal(N.sizeMark(at(...small, { key }), 3).mark, "unsure", key);
  assert.deepEqual(N.sizeMark(at(...small), 0), { mark: "unsure", best: null, loss: null });
}));
test("on stored flops: both marks occur, and the marks for the play stay as they are", async () => {
  const dir = new URL("../../web/data/flops/", import.meta.url);
  const n = { wrong: 0, fine: 0, unsure: 0 };
  for (const p of ["btn-bb", "co-bb", "hj-bb", "utg-bb"]) for (const file of fs.readdirSync(dir).filter((x) => x.startsWith(`${p}-`) && x.endsWith(".bin")).slice(0, 2)) {
    const raw = fs.readFileSync(new URL(file, dir));
    const b = raw[0] === 31 && raw[1] === 139 ? zlib.gunzipSync(raw) : raw;
    const t = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    for (const path of [[], [0]]) {
      const v = await t.node(path);
      for (const [, h] of v.hands) {
        const d = { key: `${file.slice(0, -4)}|${path}`, street: 1, pot: v.pot, toCall: v.toCall, acts: v.acts, freq: h.freq, ev: h.ev, view: v };
        const plain = JSON.stringify(v.acts.map((_, i) => M.grade(d, i)));
        on(() => v.acts.forEach((a, i) => { const m = N.sizeMark(d, i); if (a.t === "b") n[m.mark]++; if (m.mark !== "unsure") assert.equal(M.grade(d, i).score, 100); if (m.mark === "wrong") assert.ok(a.to > v.acts[m.best].to && m.loss >= 0.03 * v.pot - 1e-9); }));
        assert.equal(on(() => JSON.stringify(v.acts.map((_, i) => M.grade(d, i)))), plain);
      }
    }
  }
  assert.ok(n.wrong > 0 && n.fine > n.wrong && n.unsure > 0, JSON.stringify(n));
});
