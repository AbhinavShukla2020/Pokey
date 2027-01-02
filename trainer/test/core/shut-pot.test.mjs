// A pot whose flop has no grades (SHUT in menu.js; bot/eval/OUTSIDE-CHECK.md, sixth part): hj-bb3. Turns and rivers keep theirs.
import "./late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "./shim.mjs";
install({ library: "bare" });
globalThis.pokeyAllSpots = true;
const N = await import("../../web/js/menu.js");
const M = await import("../../web/js/model.js");
const D = await import("../../web/js/drills.js");
const { noLonger } = await import("../../web/js/guessed-answers.js");
const { gradeOf } = await import("../../web/js/tutor-spotcard.js");
const { limitOf } = await import("../../web/js/study-say.js");
const { costGate } = await import("../../web/js/study-cost.js");
const { because } = await import("../../web/js/because.js");
const { openBook } = await import("../../web/js/flop-pool.js");
await D.flopsIn;
after(stopWorkers);
const entry = (m) => D.flops().find((e) => e.match === m);

test("which pot, by name, line and key", () => {
  assert.deepEqual(["hj-bb3", "hj-bb", "hj-bb34", "co-bb3", undefined].map(N.shutPot), [true, false, false, false, false]);
  const l = (s) => N.shutLine(s.split(" "));
  assert.deepEqual(["f r2.5 f f f r10 c", "f f f r2.5 f f f r11 c", "f r3 f f f r10 c", "f r4.2 f f f r15 c", "f r2.5 f f f c", "f f r2.5 f f r10 c", "f r2.5 f f r10 f c", "f r2.5 f f f r10 r22 c"].map(l), [true, true, true, false, false, false, false, false]);
  const keys = { "hj-bb3-Jh7s4s|0.1": true, "play-hj-bb3-Jh7s4s|": true, "f:f-r2.5-f-f-f-r10-c:100:Jh7s4s|0": true, "f:f-f-r2.5-f-f-f-r10-c:100x7:Jh7s4s|0": true, "hj-bb-Jh7s4s|": false, "f:f-r2.5-f-f-f-r10-c:40:Jh7s4s|0": false, "f:f-r2.5-f-f-f-c:100:Jh7s4s|0": false };
  for (const [k, want] of Object.entries(keys)) assert.equal(N.shutKey(k), want, k);
});
test("no play on its flop has a grade, right or wrong; Study keeps the solution and says why", async () => {
  for (const [m, shut] of [["hj-bb3", true], ["co-bb3", false]]) {
    const tree = await openBook(entry(m));
    let marks = 0;
    for (const way of [[], [0], [1]]) {
      const v = await tree.node(way);
      assert.ok(v.hands.size > 100);
      for (const [c, h] of v.hands) {
        const d = { kind: "postflop", street: 1, pot: v.pot, toCall: v.toCall, acts: v.acts, freq: h.freq, ev: h.ev, view: v };
        for (const simple of [false, true]) marks += v.acts.filter((_, i) => M.counts(M.grade(d, i, { simple }))).length;
      }
      assert.equal(limitOf(v), shut ? "rough" : "");
      assert.equal(costGate(v, { sure: true }) === M.SHUT_SAY, shut);
    }
    assert.equal(marks === 0, shut);
  }
  const g = M.grade({ street: 1, shut: true, pot: 20, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 7 }], freq: [1, 0], ev: [5, 1] }, 1);
  assert.deepEqual([g.grade, g.shut, M.labelOf(g)], ["unsure", true, "Not graded"]);
  assert.match(M.unsureSay(g), /^The flop in this pot has no grades for now, so this$/);
});
test("Practice asks nothing about that flop, and says so where only it is left; its turn is still asked", async () => {
  const own = (street) => D.customDrill({ name: "x", street, pot: ["3-bet pot"], hero: ["HJ"], villain: ["BB"] }, null, { everything: true });
  await assert.rejects(async () => own("flop").make({}), /^Error: Closed for now\. On these flops our answers have not passed our checks/); // said as soon as the drill is made
  for (let k = 0; k < 40; k++) {
    const d = await D.drill("3bet-pots").make({ street: 1, level: 2 });
    assert.ok(!N.shutKey(d.key), d.key);
  }
  const t = await own("turn").make({});
  assert.equal(t.street, 2);
  assert.equal(M.isShut(t), false);
});
test("the words of an answer there say why, and call nothing right or wrong", async () => {
  const e = entry("hj-bb3");
  const v = await (await openBook(e)).node([0]);
  const [c] = [...v.hands].find(([x]) => v.reach[v.player][x] > 0.5);
  const d = await D.replay({ d: "3bet-pots", k: `${e.id}|0`, s: 1, c: (await import("../../web/js/cards.js")).COMBOS[c], b: v.board, p: e.id.startsWith("hj") ? "HJ" : "", a: 0, acts: ["x"], g: "best" }, {});
  assert.ok(M.isShut(d));
  await (await import("../../web/js/because.js")).meet(d);
  assert.ok(because(d, 0).lead.startsWith(M.SHUT_SAY));
});
test("answers from before count neither way", () => {
  const a = (o) => ({ t: 1, d: "3bet-pots", k: "hj-bb3-Jh7s4s|0", s: 1, off: 0.001, ac: 0.015, a: 1, acts: ["x", "b6.76"], f: [100, 0], e: [9, 5], g: "blunder", l: 4, pot: 20.5, c: [0, 5], b: [40, 22, 9], ...o });
  assert.deepEqual([a(), a({ a: 0, g: "best", l: 0 }), a({ k: "hj-bb3-Jh7s4s|0.0.2c", s: 2, g: "best", a: 0, l: 0 }), a({ k: "co-bb3-Jh7s4s|0" })].map(noLonger), [true, true, false, false]);
  const g = gradeOf({ ...a(), fr: [1, 0], ev: [9, 5] }, 1);
  assert.deepEqual([g.grade, g.shut], ["unsure", true]);
});
