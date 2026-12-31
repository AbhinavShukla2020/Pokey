// The button against a blind's 3-bet, and the cutoff against the button's: marks, grades and what Practice may deal (bot/eval/VS-THREEBET.md).
//   node --test trainer/test/core/vs-threebet.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
globalThis.pokeyAllSpots = false;
const { load, stop } = await import("../tutor/app.mjs");
const { POTS, readMarks, dealt } = await import("../../vs-threebet.mjs");
const [E, M, C, W, D, O, B, T, P] = await Promise.all(["engine.js", "model.js", "cards.js", "preflop-why.js", "drills.js", "close-opens.js", "bb-exact.js", "trust.js", "plain.js"].map(load));
after(stop);
await D.flopsIn;
const file = JSON.parse(fs.readFileSync(new URL("../../web/data/vs-threebet.json", import.meta.url)));
const marks = readMarks(fs.readFileSync(new URL("../../../bot/eval/vs-threebet-marks.tsv", import.meta.url), "utf8"));
const at = async (line, k, n = 6) => {
  const pf = await E.preflop(line, { players: n, stack: 100 });
  const key = M.preKey(line, 100, n);
  return W.weigh(M.preflopDecision(pf, line, [...C.COMBOS[C.classCombos(k)[0]]].reverse(), { key, title: "t", drill: "vs-3bet" }), { players: n, stack: 100 });
};
const i = (d, t) => d.acts.findIndex((a) => a.t === t);

test("the data file is the table, and pots are dealt by the rule", () => {
  for (const p of file.pots) {
    assert.deepEqual(p.marks, marks[p.id]);
    assert.equal(p.deal, dealt(p.marks));
    assert.equal(p.deal, T.sureLine(p.line, {}), p.id);
  }
});
test("every hand: a clear mark grades call and fold, a close one neither, and no 4-bet has a grade", async () => {
  for (const p of POTS) for (const n of [6, 8]) {
    const line = [...Array(n - 6).fill("f"), ...p.line];
    for (let k = 0; k < 169; k++) {
      const m = marks[p.id][C.className(k)];
      if (!m) continue;
      const d = await at(line, k, n);
      const name = `${C.className(k)} ${p.id} at ${n}`;
      const [f, c] = ["f", "c"].map((t) => M.grade(d, i(d, t)));
      const bad = (g) => M.counts(g) && g.score < 100;
      d.acts.forEach((a, j) => a.t === "r" && (assert.ok(!M.counts(M.grade(d, j)), `${name} 4-bet`), assert.match(O.closeness(d, j).say, /not checked a 4-bet/)));
      if (m[0] !== "call" || m[7]) assert.ok(!bad(f), `${name} fold`);
      if (m[0] !== "fold" || m[7]) assert.ok(!bad(c), `${name} call`);
      if (m[0] !== "close" && !m[7]) assert.ok(bad(m[0] === "call" ? f : c), `${name}: the other one is wrong`);
      if (B.mayDeal(d)) {
        assert.ok(p.id !== "co-btn3" && m[0] !== "close" && !m[7] && m[6] < 10, name);
        assert.equal(M.kindOf(d.acts[M.mainOf(d)]), m[0], name);
        assert.ok(!M.doubtful(d), name);
      }
    }
  }
});
test("only the measured sizes, stacks and hands", async () => {
  assert.ok(T.sureLine(["f", "f", "f", "R", "f", "R"]));
  for (const l of ["f f f r3 f r10", "f f f r2.5 f r12", "f f r2.5 f f r10", "f f f r2.5 r10 r22", "f f f r2.5 r10 c"]) assert.ok(!T.sureLine(l.split(" ")), l);
  assert.ok(!T.sureLine(POTS[0].line, { stack: 60 }));
  const other = await at(["f", "f", "f", "r2.5", "f", "r12"], C.classOf(...[0, 1].map((s) => 9 * 4 + s)));
  assert.equal(B.recordOf(other), null);
  assert.ok(!B.mayDeal(other));
});
test("the drill deals clear hands only, both answers, at six and eight seats", async () => {
  const drill = D.DRILLS.find((d) => d.id === "vs-3bet");
  for (const seats of [6, 8]) {
    const n = { call: 0, fold: 0 };
    for (let go = 0; go < 40; go++) {
      const d = await drill.make({ seats, level: 2, wide: false });
      assert.ok(B.mayDeal(d) && T.sureLine(d.line, { n: seats }), d.key);
      assert.ok(!d.wide && !d.doubt, "no doubt is shown on a measured hand");
      n[M.kindOf(d.acts[M.mainOf(d)])]++;
    }
    assert.ok(n.call >= 8 && n.fold >= 8, JSON.stringify(n));
  }
  await assert.rejects(drill.make({ hard: true }), /what looks right is right/);
});
