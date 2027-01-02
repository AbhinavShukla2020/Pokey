// The button against a blind's 3-bet, and the cutoff against the button's: marks, grades and what Practice may deal (bot/eval/VS-THREEBET.md).
//   node --test trainer/test/core/vs-threebet.test.mjs
import "./own-chart.mjs";
import "./late-on.mjs"; // its subject is the lists, every hand of them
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
const [table, sets] = ["marks", "sets"].map((n) => fs.readFileSync(new URL(`../../../bot/eval/vs-threebet-${n}.tsv`, import.meta.url), "utf8"));
const marks = readMarks(table, sets);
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
test("no mark stands that another set of ranges contradicts", () => {
  const rows = sets.split("\n").filter((l) => l && !/^#|^pot/.test(l)).map((l) => l.split("\t"));
  const before = readMarks(table);
  let gone = 0;
  for (const [pot, hand, , back, ...x] of rows) {
    const was = before[pot]?.[hand];
    if (!was || was[0] === "close") continue;
    const against = x.filter((_, i) => i % 2 === 0).some((v) => v > 0 !== (was[0] === "call"));
    assert.equal(back === "yes", against, `${hand} ${pot}`);
    assert.equal(marks[pot][hand][0], against ? "close" : was[0], `${hand} ${pot}`);
    gone += against;
  }
  assert.equal(gone, 7);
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
      d.acts.forEach((a, j) => a.t === "r" && (assert.ok(!M.counts(M.grade(d, j)), `${name} 4-bet`), assert.match(O.closeness(d, j).say, m[0] !== "close" && !m[7] && m[6] < 10 ? new RegExp(`^${m[0] === "call" ? "Calling" : "Folding"} is right here\\. How a 4-bet compares is not known, so it does not count\\.$`) : /not checked a 4-bet/, name)));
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
    for (let go = 0; go < 120; go++) {
      const d = await drill.make({ seats, level: 2, wide: false });
      assert.ok(B.mayDeal(d) && T.sureLine(d.line, { n: seats }), d.key);
      assert.ok(!d.wide && !d.doubt, "no doubt is shown on a measured hand");
      n[M.kindOf(d.acts[M.mainOf(d)])]++;
    }
    assert.ok(n.call >= 8 && n.fold >= 8 /* about one in six is a fold */, JSON.stringify(n));
  }
  // One hand fools three of the five players since the values are over all flops: 54s against the big blind.
  const avoid = new Set();
  const hard = new Set();
  await assert.rejects(async () => {
    for (let go = 0; go < 80; go++) { const d = await drill.make({ hard: true, avoid }); avoid.add(d.sig); if (d.look.hard) hard.add(C.className(C.classOf(...d.hero.cards))); }
  }, /the one hard hand/);
  assert.deepEqual([...hard], ["54s"]);
});
test("what the summary says of all these hands is true of the file", async () => {
  const { threeSum, TRAP } = await load("three-sum.js");
  for (const p of file.pots.filter((x) => x.deal)) {
    const clear = Object.entries(p.marks).filter(([, m]) => m[0] !== "close" && !m[7]);
    for (const [h, m] of clear) {
      if (h.length === 2) assert.equal(m[0], "call", `${h} ${p.id}: every pair is a call`);
      if (m[0] === "fold" && m[6] < 10) assert.ok(h[2] === "s", `${h} ${p.id}: the folds that are asked are suited`);
    }
    assert.ok(clear.some(([, m]) => m[0] === "fold" && m[5] > m[4]), "the chart calls some of the folds");
  }
  for (const h of TRAP.match(/such as (\w+) or (\w+)/).slice(1)) assert.ok(file.pots.some((p) => p.deal && p.marks[h]?.[0] === "fold" && !p.marks[h][7]) && file.pots.every((p) => !p.deal || p.marks[h]?.[0] !== "call"), h);
  const one = async (h, t) => { let k = 0; while (C.className(k) !== h) k++; const d = await at(POTS[0].line, k); return { d, i: i(d, t), g: M.grade(d, i(d, t)) }; };
  const say = threeSum([await one("J8s", "c"), await one("T6s", "f"), await one("55", "f")]).join(" ");
  assert.match(say, /^You called with 1 of 2 hands that should fold: J8s\. You folded the one hand that should call: 55\./);
  assert.deepEqual(threeSum([]), []);
});
test("the five players of this spot: what each does, and only here", async () => {
  const H = await load("habits.js");
  const does = async (line, h) => { let k = 0; while (C.className(k) !== h) k++; return H.sayings(await at(line, k)).map((x) => x.kind[0]).join(""); };
  assert.equal(await does(POTS[0].line, "55"), "ccfcf");
  assert.equal(await does(POTS[0].line, "J8s"), "fcfff");
  assert.equal(await does(POTS[1].line, "86s"), "fcffc");
  assert.equal(await does(POTS[2].line, "KJs"), "ccfff"); // the button acts last there
  assert.equal(H.lastAgainst3(["f", "f", "f", "r2.5", "f"], 6), null);
  assert.equal(H.sayingsOf({ s: 0, k: M.preKey(POTS[0].line, 100, 6), c: C.COMBOS[C.classCombos(C.classOf(12, 13))[0]], x: ["f", "c", "r22"].map(M.readAct), p: "BTN" }).length, 5);
});
