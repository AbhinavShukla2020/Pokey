// The first player's first bet on the flop, in btn-bb and the ten pots with a cold caller: wrong only from 2% of the pot (LEAD in menu.js, bot/eval/OUTSIDE-CHECK.md, fourth part).
import "./late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import * as N from "../../web/js/menu.js";
import * as M from "../../web/js/model.js";
import { noLonger } from "../../web/js/guessed-answers.js";
import { traps } from "../../web/js/patterns.js";
import { Tree } from "../../web/js/tree.js";

const at = (loss, o = {}) => ({ street: 1, pot: 5.5, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 1.81 }, { t: "b", to: 4.12 }], freq: [0.98, 0.01, 0.01], ev: [1, 1 - loss * 5.5, 0.5 - loss * 5.5],
  view: { exploit: 0.001, source: "library", close: N.THREE, lead: N.LEAD }, ...o });
const open = async (id) => {
  const raw = fs.readFileSync(new URL(`../../web/data/flops/${id}.bin`, import.meta.url));
  const b = raw[0] === 31 && raw[1] === 139 ? zlib.gunzipSync(raw) : raw;
  return new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};

test("which spots: only the first decision, after one usual raise and one call, not in sb-bb and not in the three pots with the 6% line", () => {
  assert.deepEqual(["btn-bb", "sb-bb", "co-btn", "utg-sb", "btn-bb5", "btn-bb3", "co-bb", "hj-bb", "utg-bb", "iso-co-hj", undefined].map(N.leadFrom), [0.02, 0, 0.02, 0.02, 0, 0, 0, 0, 0, 0, 0]);
  const keys = { "btn-bb-Kd8c5h|": 0.02, "play-btn-bb-Kd8c5h|": 0.02, "f:f-f-f-r2.5-f-c:100:Kd8c5h|": 0.02, "f:f-f-f-f-r2.5-f-c:100x7:Kd8c5h|": 0.02, "btn-bb-Kd8c5h|0": 0, "btn-bb-Kd8c5h|1": 0, "co-bb-Kd8c5h|": 0,
    "f:f-f-f-r5-f-c:100:Kd8c5h|": 0, "f:f-f-f-r2.5-c-f:100:Kd8c5h|": 0.02, "f:f-f-f-f-r3-c:100:Kd8c5h|": 0, "sb-bb-Kd8c5h|": 0, "f:r2.5-f-c-f-f-f:100:Kd8c5h|": 0.02, "f:f-f-r2.5-f-f-c:100:Kd8c5h|": 0, "f:f-f-f-r2.5-c-c:100:Kd8c5h|": 0, "f:f-f-f-r2.5-f-c:40:Kd8c5h|": 0, "hand|7": 0, "mw|btn-sb-bb-Kd8c5h|": 0 };
  for (const [k, want] of Object.entries(keys)) assert.equal(N.leadFromKey(k), want, k);
});
test("by the line of a hand: only for the player who acts first on the flop, at any table", () => {
  const l = (s) => s.split(" ");
  assert.deepEqual([0, 1, 5, undefined].map((seat) => N.leadFromLine(l("f f f r2.5 f c"), seat)), [0, 0.02, 0, 0.02]); // seat 1 is the big blind, 5 the button
  assert.deepEqual([0, 5].map((seat) => N.leadFromLine(l("f f f r2.5 c f"), seat)), [0.02, 0]); // the small blind called
  assert.deepEqual([2, 4].map((seat) => N.leadFromLine(l("r2.5 f c f f f"), seat)), [0.02, 0]); // under the gun raised, the cutoff called
  assert.deepEqual([1, 7].map((seat) => N.leadFromLine(l("f f f f f r2.5 f c"), seat)), [0.02, 0]);
  assert.deepEqual(["r2.5 f f f f f f c", "f f f f f r5 f c", "f f f r2.5 r10 f c"].map((x) => N.leadFromLine(l(x))), [0, 0, 0]);
});
test("such a bet has no grade under 2% and is as wrong as ever from there; nothing becomes right", () => {
  assert.deepEqual([0.002, 0.016, 0.0199, 0.0201, 0.03, 0.1].map((l) => M.grade(at(l), 1).grade), ["unsure", "unsure", "unsure", "inaccuracy", "mistake", "blunder"]);
  const old = (l) => M.grade(at(l, { view: { ...at(0).view, lead: undefined } }), 1).grade;
  assert.deepEqual([0.002, 0.016, 0.0201, 0.03, 0.1].map(old), ["unsure", "inaccuracy", "inaccuracy", "mistake", "blunder"]);
  assert.equal(M.grade(at(0.016), 0).score, 100);
});
test("a check that is wrong keeps its line, and so does everything after the first decision", () => {
  const check = (o) => M.grade(at(0, { freq: [0.02, 0.98, 0], ev: [1, 1.09, 1], ...o }), 0).grade; // 1.6% behind the bet
  assert.equal(check(), "inaccuracy");
  assert.equal(M.grade(at(0.016, { street: 2 }), 1).grade, M.grade(at(0.016, { street: 2, view: { ...at(0).view, lead: undefined } }), 1).grade);
});
test("the words name the reason: how the raiser answers, not the ranges", () => {
  assert.match(M.unsureSay(M.grade(at(0.018), 1)), /0\.10 bb behind, which a different answer by the other player could change, so this/);
  assert.equal(M.grade(at(0.018), 1).ranges, "lead");
  assert.equal(M.grade(at(0.01), 1).ranges, undefined);
});
test("the files: only the first decision of a btn-bb flop carries it, and AcJd on Qh8h4s loses its mark", async () => {
  const t = await open("btn-bb-Qh8h4s");
  assert.equal((await t.node([])).lead, N.LEAD);
  assert.equal((await t.node([0])).lead, undefined);
  assert.equal((await (await open("co-bb-AcJsTs")).node([])).lead, undefined);
  const v = await t.node([]);
  let gone = 0;
  for (const [, h] of v.hands) {
    const d = (view) => ({ street: 1, pot: v.pot, toCall: 0, acts: v.acts, freq: h.freq, ev: h.ev, view });
    const [now, was] = [v, { ...v, exploit: v.exploit, close: v.close, source: v.source, lead: undefined }].map((x) => M.grade(d(x), 1));
    if (M.counts(now)) assert.deepEqual(now, was);
    else if (M.counts(was)) { assert.ok(was.score < 100 && was.share < 0.02); gone++; }
  }
  assert.ok(gone > 0);
});
test("answers from before: such a mark is gone and no chance that went well; dearer ones, checks and other spots stay", () => {
  const a = (o) => ({ t: 1, d: "draws", k: "btn-bb-Kd8c5h|", s: 1, off: 0.001, ac: 0.015, a: 1, acts: ["x", "b1.81", "b4.12"], f: [98, 1, 1], e: [1, 0.9, 0.9], g: "inaccuracy", l: 0.1, pot: 5.5, ...o });
  assert.deepEqual([a(), a({ l: 0.12, e: [1, 0.88, 0.88] }), a({ k: "btn-bb-Kd8c5h|0" }), a({ k: "btn-bb5-Kd8c5h|" })].map(noLonger), [true, false, false, false]);
  const h = (k) => ({ k, s: 1, pot: 5.5, ac: 0.015, x: [{ t: "x" }, { t: "b", to: 1.81 }], f: [99, 1], e: [1, 0.9], kind: "check" });
  assert.deepEqual([traps(h("btn-bb-Kd8c5h|")).length, traps(h("btn-bb-Kd8c5h|0")).length], [0, 1]);
});
