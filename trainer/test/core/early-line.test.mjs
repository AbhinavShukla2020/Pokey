// Three pots call a seldom play on the flop wrong only from 6% of the pot (EARLY in menu.js, bot/eval/pot-trust.md).
import "./late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import * as N from "../../web/js/menu.js";
import * as M from "../../web/js/model.js";
import { noLonger } from "../../web/js/guessed-answers.js";
import { Tree } from "../../web/js/tree.js";

const at = (match, loss, freq = [0.95, 0.05], o = {}) => ({ street: 1, pot: 10, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 5 }], freq, ev: [1, 1 - loss * 10],
  view: { exploit: 0.001, source: "library", close: N.THREE, wrong: N.wrongFrom(match) || undefined }, ...o });
const g = (...x) => M.grade(at(...x), 1);

test("which pots: the first three seats' raises that only the big blind called", () => {
  assert.deepEqual(["utg-bb", "hj-bb", "co-bb", "btn-bb", "sb-bb", "co-btn", "utg-bb5", "co-bb3", undefined].map(N.wrongFrom), [0.06, 0.06, 0.06, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(["co-bb-Kd8c5h|0", "play-utg-bb-3s3h2s|", "hj-bb-Kd8c5h", "btn-bb-Kd8c5h|0", "co-bb5-Kd8c5h|0", "mw|co-btn-bb-Kd8c5h|0", "hand|7", null].map(N.wrongFromKey), [0.06, 0.06, 0.06, 0, 0, 0, 0, 0]);
  const keys = { "f:r2.5-f-f-f-f-c:100:JsTd2h|0.1.2": 0.06, "play-f:f-f-r2.5-f-f-c:100:Kd8c5h|": 0.06, "f:f-f-f-r2.5-f-f-c:100x7:Kd8c5h|0": 0.06, "f:f-f-f-r2.5-f-c:100:Kd8c5h|0": 0, "f:f-f-r2.5-c-f-f:100:Kd8c5h|0": 0, "f:f-f-r5-f-f-c:100:Kd8c5h|0": 0, "f:f-f-r2.5-f-f-c:40:Kd8c5h|0": 0, "f:r2.5-f-f-f-f-f-c:100x7:Kd8c5h|0": 0 };
  for (const [k, want] of Object.entries(keys)) assert.equal(N.wrongFromKey(k), want, k);
});
test("a seldom play has no grade under 6%, and is as wrong as ever from there", () => {
  for (const p of ["utg-bb", "hj-bb", "co-bb"]) {
    assert.deepEqual([0.002, 0.03, 0.059, 0.061, 0.079, 0.1].map((l) => g(p, l).grade), ["unsure", "unsure", "unsure", "mistake", "mistake", "blunder"], p);
    assert.deepEqual([g(p, 0.01).ranges, g(p, 0.03).ranges], [undefined, true]);
  }
  assert.deepEqual([0.002, 0.02, 0.03, 0.061, 0.1].map((l) => g("btn-bb", l).grade), ["unsure", "inaccuracy", "mistake", "mistake", "blunder"]);
});
test("often made and favourite plays, turns and rivers keep their rules", () => {
  assert.deepEqual([g("co-bb", 0.03, [0.8, 0.2]).grade, g("co-bb", 0.03, [0.2, 0.8]).score, M.grade(at("co-bb", 0.03), 0).grade], ["good", 100, "best"]);
  for (const street of [2, 3]) assert.equal(g("co-bb", 0.03, undefined, { street }).grade, g("btn-bb", 0.03, undefined, { street }).grade);
});
test("the words say why: not the solution but the ranges", () => {
  assert.match(M.unsureSay(g("co-bb", 0.03)), /0\.30 bb behind, which other good preflop ranges could change, so this/);
  assert.match(M.unsureSay(g("co-bb", 0.01)), /less than this solution can be off/);
});
test("the files themselves: a flop of such a pot carries the line, its turns do not", async () => {
  const dir = new URL("../../web/data/flops/", import.meta.url);
  for (const [p, want] of [["co-bb", 0.06], ["utg-bb", 0.06], ["hj-bb", 0.06], ["btn-bb", undefined]]) {
    const raw = fs.readFileSync(new URL(fs.readdirSync(dir).find((x) => x.startsWith(`${p}-`)), dir));
    const b = raw[0] === 31 && raw[1] === 139 ? zlib.gunzipSync(raw) : raw;
    const t = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const v = await t.node([]);
    assert.equal(v.wrong, want, p);
    assert.equal(t.keep("9", { ...v, board: [...v.board, 51] }, { player: 0, acts: v.acts, hands: v.hands }, {}).wrong, undefined, "turn");
  }
});
test("answers from before: such a mark is gone, larger ones and those of other pots stay", () => {
  const a = (o) => ({ t: 1, d: "cbet-ip", k: "co-bb-Kd8c5h|0", s: 1, off: 0.001, ac: 0.015, a: 1, acts: ["x", "b3", "b7"], f: [92, 4, 4], e: [1, 0.7, 0.7], g: "mistake", l: 0.3, pot: 10, ...o });
  assert.deepEqual([a(), a({ k: "f:r2.5-f-f-f-f-c:100:Kd8c5h|0" }), a({ k: "btn-bb-Kd8c5h|0" }), a({ l: 0.7 }), a({ f: [80, 4, 16] }), a({ g: "best", l: 0 }), a({ s: 2, l: 0.5, e: [1, 0.5, 0.5] })].map(noLonger), [true, true, false, false, false, false, false]);
});
