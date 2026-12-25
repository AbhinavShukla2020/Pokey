// The list of opens too close to call a mistake belongs to the charts it names. Other charts: make the marks again, then node trainer/close-opens.mjs.
//   node --test trainer/test/core/close-opens.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install, stopWorkers } from "./shim.mjs";
install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const own = JSON.parse(fs.readFileSync(new URL("../../web/data/close-opens.json", import.meta.url)));
const [S, C, M] = await Promise.all(["seats.js", "close-opens.js", "model.js"].map((f) => import(`../../web/js/${f}`)));
const { parse, className, CLASS } = await import("../../web/js/cards.js");
after(stopWorkers);
const q = (hand, line, i, fold, n = 6, to = 2.5) => ({ k: M.preKey(line, 100, n), c: parse(hand), acts: ["f", "r" + to], f: [fold, 100 - fold], e: null });

test("the marks were made for the charts that are here", async () => {
  assert.equal(own.charts, await S.openPrint(), "the charts have changed: measure the opens again and run trainer/close-opens.mjs");
  assert.deepEqual(own.seats, { 6: [5, 4, 3, 2], 7: [5, 4, 3, 2], 8: [5, 4, 3, 2] }, "six and seven players behind failed their check and stay out");
  assert.ok(own.source.length > 100);
});

test("a seat with the same players behind it has the same chart at every table size, all 169 hands", async () => {
  const charts = await S.openCharts();
  const at = (n, behind) => charts.find((c) => c.n === n && n - 1 - c.line.length === behind).usual;
  for (const n of [7, 8]) for (const behind of own.seats[n]) {
    const [a, b] = [at(6, behind), at(n, behind)];
    assert.deepEqual(b.acts, a.acts);
    assert.equal(a.grid.length, 169);
    a.grid.forEach((x, k) => assert.deepEqual([...b.grid[k]], [...x], `${n} players, ${behind} behind, ${className(k)}`));
  }
});

test("a choice against the chart with a close hand has no grade; one with the chart, or never made by it, keeps its own", async () => {
  assert.equal(C.closeness(q("Qc6d", ["f", "f", "f"], 1, 98), 1), null, "not loaded yet");
  await C.closeOpens();
  const d = (hand, freq) => ({ key: "pf|f f f", street: 0, line: ["f", "f", "f"], hero: { cards: parse(hand) }, acts: [{ t: "f" }, { t: "r", to: 2.5 }], freq, ev: null, pot: 1.5, toCall: 1 });
  const g = M.grade(d("Qc6d", [0.93, 0.07]), 1);
  assert.deepEqual([g.grade, g.loss, g.tied, M.counts(g), M.labelOf(g)], ["unsure", null, true, false, "Close"]);
  assert.equal(M.grade(d("Qc6d", [0.93, 0.07]), 0).grade, "best");
  assert.equal(M.grade(d("Qc6d", [0.8, 0.2]), 1).grade, "good");
  assert.equal(M.grade(d("Qc6d", [1, 0]), 1).grade, "mistake");
  assert.equal(M.grade(d("7c2d", [0.98, 0.02]), 1).grade, "mistake");
  assert.equal(M.grade({ ...d("Qc6d", [0.93, 0.07]), opened: 4 }, 1).grade, "inaccuracy");
});

test("no hand that is clear to everybody is on the list", () => {
  for (const [behind, l] of Object.entries(own.marks)) {
    for (const h of ["AA", "KK", "QQ", "JJ", "TT", "AKs", "72o", "83o", "94o", "J4o"]) assert.ok(!(h in l), `${h}, ${behind} behind`);
    for (const h of Object.keys(l)) assert.ok(CLASS.some((k) => className(k) === h), h);
  }
});

test("nothing is close before the list is there, and then only what was measured", async () => {
  const btn = ["f", "f", "f"];
  await C.closeOpens();
  assert.equal(C.closeness(q("Qc6d", btn, 1, 98), 1).say, "The chart mostly folds this hand, but it is close: as far as we can measure, opening it costs next to nothing.");
  assert.equal(C.closeness(q("Ac6d", btn, 0, 10), 0).say, "The chart mostly opens this hand, but it is close, too close to call the fold wrong.");
  assert.equal(C.closeness(q("Qc6d", btn, 1, 100), 1).v, "maybe", "the chart never does it");
  assert.equal(C.closeness(q("Qc6d", btn, 1, 98), 0), null, "the chart's own play");
  for (const [x, why] of [
    [q("7c2d", btn, 1, 98), "not marked"], [q("Qc6d", btn, 1, 98, 6, 4.2), "another size"], [{ ...q("Qc6d", btn, 1, 98), k: M.preKey(btn, 40) }, "other stacks"],
    [q("Qc6d", ["f", "f", "c"], 1, 98), "somebody limped"], [q("Qc6d", ["f", "f", "r2.5"], 1, 98), "somebody raised"], [q("Qc6d", [...btn, "f"], 1, 98), "small blind"],
    [q("Ac8d", [], 1, 98, 7), "first of seven"], [q("Ac8d", [], 1, 98, 8), "first of eight"], [q("Ac8d", ["f"], 1, 98, 8), "second of eight"],
    [{ ...q("Qc6d", btn, 1, 98), opened: 4 }, "the player made it bigger"], [{ ...q("Qc6d", btn, 1, 98), e: [0, -0.01] }, "a value is known"],
  ]) assert.equal(C.closeness(x, 1), null, why);
  assert.ok(C.closeness(q("Qc6d", ["f", "f", "f", "f", "f"], 1, 98, 8), 1), "the button of eight");
  assert.ok(C.closeness(q("Ac8d", ["f"], 1, 98, 7), 1), "second of seven, as first of six");
});

test("a hand of the player's own that was close is called so in the list too", async () => {
  const [{ grades, worst }, { blank, toHistory }] = await Promise.all(["own-hands.js", "hand.js"].map((f) => import(`../../web/js/${f}`)));
  const at = async (cards) => worst(await grades(toHistory(blank({ n: 6, hero: 5, cards: parse(cards), acts: ["f", "f", "f", "r2.5", "f", "f"] }), { id: cards })));
  const w = await at("Qc6d");
  assert.deepEqual([w.grade, w.tied, M.labelOf(w)], ["unsure", true, "Close"]);
  assert.equal(M.labelOf(await at("7c2d")), "Mistake");
});

test("no rule that calls the hand a fold stands beside a close raise", async () => {
  const [{ judge }, { blank, toHistory }, { reason }] = await Promise.all(["own-hands.js", "hand.js", "hand-results.js"].map((f) => import(`../../web/js/${f}`)));
  const { classOf } = await import("../../web/js/cards.js");
  const seen = [];
  for (let a = 1; a < 52; a++) for (let b = 0; b < a; b++) if (own.marks[2][className(classOf(a, b))] !== undefined) {
    const [v] = await judge(toHistory(blank({ n: 6, hero: 5, cards: [a, b], acts: ["f", "f", "f", "r2.5", "f", "f"] }), { id: `r${a}-${b}` }));
    if (v.grade.tied) seen.push((await reason(v.decision, v.chosen)).tip);
  }
  assert.ok(seen.length > 10, `${seen.length} close raises`);
  assert.deepEqual(seen.filter((t) => /is a fold/.test(t)), []);
});
