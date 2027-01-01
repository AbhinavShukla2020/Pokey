// The re-test of a weakness: what it asks, when it is offered, and what it takes to be told "better". The limits
// themselves were set with run.mjs on simulated players over six weeks; here are the rules around them. A few seconds.
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import "../core/dom.mjs";
import { flatten } from "../../web/js/leaks.js";
import { finding, traps } from "../../web/js/patterns.js";
import { LEAST, OTHER, SPOTS, dueFor, isBetter, judge, layout, resultsOf, saysOf, slowSay, takenOf, worth } from "../../web/js/retest.js";
import { drill } from "../../web/js/drills.js";
import { works } from "../../web/js/tutor-plan.js";

globalThis.pokeyAllSpots = true; // see web/js/trust.js
const DAY = 864e5;
const spot = { s: 3, k: "btn-bb-Kd8c5h|0", d: "river-call", c: [40, 33], b: [46, 24, 13, 2, 7], p: "BB", acts: ["f", "c", "r9"], f: [5, 90, 5], e: [0, 2, 0.4], pot: 10, n: "BB vs BTN, raised pot" };
const right = { ...spot, a: 1, g: "best", l: 0 };
const fold = { ...spot, a: 0, g: "blunder", l: 2 };
// Here the fold is right and the call costs two big blinds, enough to be called wrong on a river (RIVER_WRONG).
const other = { ...spot, f: [95, 3, 2], e: [0, -2, -3] };
const wellFolded = { ...other, a: 0, g: "best", l: 0 };
const badCall = { ...other, a: 1, g: "mistake", l: 2 };
const ID = "facing-fold-river";
const focus = { id: ID, title: "Folding too much to bets on the river", at: 100 * DAY };
const run = (from, l) => l.map((h, i) => ({ ...h, t: from + i * 1000 }));
const old = { start: 90 * DAY, mode: "endless", hands: run(90 * DAY, Array.from({ length: 60 }, (_, i) => (i % 2 ? right : fold))) };
const since = (n) => ({ start: 102 * DAY, mode: "endless", hands: run(102 * DAY, Array(n).fill(right)) });
const taken = (folds, calls = 0, day = 110) => ({ start: day * DAY, mode: "retest", focus: ID, hands: run(day * DAY, [...Array(folds).fill(fold), ...Array(SPOTS - OTHER - folds).fill(right), ...Array(calls).fill(badCall), ...Array(OTHER - calls).fill(wellFolded)]) });
const said = (...s) => resultsOf(focus, flatten([old, ...s]), [old, ...s]);

test("the spots: clear ones where the habit is wrong, some where it is right, and no others", () => {
  const x = finding(ID);
  const h = (o) => ({ ...flatten([{ hands: [{ ...right, t: 1 }] }])[0], ...o });
  assert.deepEqual(worth(x, h()), { tell: 1, other: false });
  assert.deepEqual(worth(x, h({ f: other.f, e: other.e })), { tell: 0, other: true });
  assert.equal(worth(x, h({ e: [0, 0.2, -3] })).tell, 0, "a close one says little");
  assert.equal(worth(x, h({ s: 2 })).tell, 0, "another street is another habit");
  const l = layout(ID);
  assert.equal(l.order.length, SPOTS);
  assert.equal(l.order.filter((k) => k === "other").length, OTHER);
  assert.deepEqual(l.drills, ["river-call"]);
  assert.equal(layout("nothing-of-this-name"), null);
  assert.ok(layout("area-3bet").order.every((k) => k === "tell"), "where every kind of mistake counts there is no other side");
  assert.deepEqual(layout("crowd-facing-call-river").drills, ["mw-late"]);
  // A flop with several players is not graded, so no re-test can be about one.
  assert.equal(layout("crowd-facing-call-flop"), null);
  const due = dueFor({ id: "crowd-first-check-flop", at: 0 }, [], [], 1e12);
  assert.deepEqual([due.ready, due.held, due.shut], [false, true, true]);
});

test("better needs fewer mistakes and a lower cost, and both are compared on the same spots", () => {
  const [good] = said(taken(1));
  assert.equal(good.better, true);
  assert.deepEqual([good.before, good.now, good.other], [{ n: 60, o: 30 }, { n: SPOTS - OTHER, o: 1 }, { n: OTHER, o: 0 }]);
  assert.ok(good.was > 4 * good.is, JSON.stringify(good));
  assert.match(saysOf(good).cost, /would have cost about \d\.\d+ bb each/);
  const [same] = said(taken(6));
  assert.equal(same.better, false);
  assert.match(saysOf(same).sure, /About as often/);
  const [wide] = said(taken(0, OTHER));
  assert.match(saysOf(wide).other, /do not overdo it/, "doing the opposite every time is noticed");
  assert.ok(wide.isShare > good.isShare);
});

test("spots of the same kind in the week before a re-test speak with it, older ones do not", () => {
  const week = (day) => ({ start: day * DAY, mode: "endless", hands: run(day * DAY, Array(10).fill(right)) });
  assert.equal(said(week(106), taken(1))[0].now.n, SPOTS - OTHER + 10);
  assert.equal(said(week(101), taken(1))[0].now.n, SPOTS - OTHER);
  assert.equal(said({ ...taken(1), start: 99 * DAY, hands: run(99 * DAY, taken(1).hands) }).length, 0, "a re-test from before it was the focus");
});

test("when a re-test is offered", () => {
  const due = (s, day) => dueFor(focus, flatten(s), s, day * DAY);
  assert.equal(due([old, since(30)], 104).ready, false, "too soon");
  assert.equal(due([old, since(30)], 104).days, 3);
  assert.equal(due([old, since(5)], 110).ready, false, "too little practice since");
  assert.deepEqual([9, 10].map((n) => due([old, since(n)], 110).ready), [false, true], "ten chances are practice enough");
  assert.equal(due([old, since(30)], 108).ready, true);
  assert.equal(due([old, since(30), taken(5)], 112).ready, false, "just taken");
  const broken = { ...taken(5), hands: taken(5).hands.slice(0, LEAST - 1) };
  assert.equal(takenOf(ID, [broken]).length, 0);
  assert.equal(due([old, since(30), broken], 112).ready, true, "one broken off stays on offer");
  // With 2 chances before and 10 since there would be no result, however it went: it waits for the 14 that judge() asks for.
  const thin = { ...old, hands: old.hands.slice(0, 2) };
  assert.deepEqual([10, 11, 12].map((n) => { const s = [thin, since(n)]; const all = flatten([...s, taken(0)]); return [due(s, 110).ready, !!judge(ID, all, focus.at, all.slice(-SPOTS))]; }), [[false, false], [false, false], [true, true]], "offered only where it can end with a result");
  assert.deepEqual((({ met, need }) => [met, need])(due([thin, since(10)], 110)), [10, 12]);
});

test("every re-test asks for drills of the street its weakness is on", () => {
  for (const id of ["pre-fold", "pre-call", "pre-raise", "pre-blinds-call", "pre-open-fold"]) for (const d of layout(id).drills) assert.equal(drill(d).street, 0, `${id}: ${d}`);
  for (const id of ["facing-fold", "facing-fold-river", "first-check-turn", "bluff-check"]) for (const d of layout(id).drills) assert.ok(drill(d).street > 0, `${id}: ${d}`);
});

test("what is left of a habit: folding rivers has to go further, and vague findings need more", () => {
  const r = { z: 3, zCost: 2, wasShare: 0.1, isShare: 0.03, habit: [0.6, 0.18], area: false, river: false, now: { n: 40 }, other: { n: 0 }, was: 1, is: 0.3 };
  assert.ok(isBetter(r));
  assert.equal(isBetter({ ...r, river: true }), false);
  assert.match(saysOf({ ...r, river: true }).sure, /habit still wins/);
  assert.ok(isBetter({ ...r, river: true, habit: [0.6, 0.14] }));
  assert.equal(isBetter({ ...r, isShare: 0.06 }), false, "cost has not halved");
  assert.ok(isBetter({ ...r, isShare: 0.06, restShare: 0.04 }), "most of it was never the habit: of the 0.06 the habit added 0.04 are gone");
  assert.equal(isBetter({ ...r, isShare: 0.08, restShare: 0.04 }), false, "only a third of what it added is gone");
  assert.equal(isBetter({ ...r, isShare: 0.09, restShare: 0.12 }), false, "a habit that added nothing cannot be seen going");
  assert.ok(isBetter({ ...r, isShare: 0.06, pre: true }), "before the flop there are no prices, only mistakes");
  assert.equal(isBetter({ ...r, isShare: 0.08, pre: true }), false);
  assert.equal(isBetter({ ...r, area: true }), false);
  assert.match(saysOf({ ...r, area: true }).sure, /luck/);
  assert.match(saysOf({ ...r, area: true, z: 5, isShare: 0.06 }).sure, /cost/);
});

test("a bet size is judged by the bets alone, not by what else went wrong that week", () => {
  const bet = { s: 2, k: "btn-bb-Kd8c5h|1", d: "turn-barrel", c: [40, 33], b: [46, 24, 13, 2], p: "BTN", acts: ["x", "b3", "b9"], f: [2, 3, 95], e: [0, 1, 3], pot: 10, n: "BTN vs BB, raised pot" };
  const small = { ...bet, a: 1, g: "mistake", l: 2 };
  const big = { ...bet, a: 2, g: "best", l: 0 };
  const run = (hand, n, day, o) => ({ start: day * DAY, drill: "mixed", mode: "daily", hands: Array.from({ length: n }, (_, i) => ({ ...hand, t: day * DAY + i })), ...o });
  const before = run(small, 30, 90);
  const test = run(big, 20, 110, { mode: "retest", focus: "sizing-small", since: 100 * DAY });
  const elsewhere = run(fold, 60, 109);
  const f = { id: "sizing-small", at: 100 * DAY };
  const of = (...s) => resultsOf(f, flatten(s), s)[0];
  assert.equal(of(before, test).better, true);
  assert.equal(of(before, elsewhere, test).better, true, "folds of the same week do not count here");
  assert.equal(of(before, elsewhere, { ...test, hands: test.hands.map((h) => ({ ...h, a: 1, g: "mistake", l: 2 })) }).better, false);
});

test("a bet size only counts where a wrong one would have been marked", () => {
  const bet = { s: 2, k: "btn-bb-Kd8c5h|1", d: "turn-barrel", c: [40, 33], b: [46, 24, 13, 2], p: "BTN", acts: ["x", "b3", "b9"], f: [2, 3, 95], e: [0, 1, 3], pot: 10, n: "BTN vs BB, raised pot", a: 2, g: "best", l: 0 };
  const sizes = (o) => flatten([{ hands: [{ ...bet, t: 1, ...o }] }]).flatMap((h) => traps(h)).filter((t) => t.kind === "small").map((t) => t.fell);
  assert.deepEqual(sizes({}), [false]);
  assert.deepEqual(sizes({ a: 1, g: "mistake", l: 2 }), [true]);
  // A small bet on a stored flop is marked as right, whatever it loses. Counted as a chance it would look as if the habit had gone.
  const flop = { s: 1, b: [46, 24, 13], d: "cbet-ip" };
  assert.deepEqual([sizes(flop), sizes({ ...flop, a: 1 }), sizes({ sm: 1 })], [[], [], []]);
  assert.deepEqual(sizes({ e: [0, 2.7, 3] }), [], "on a turn a seldom size that loses 3% of the pot has no mark");
  assert.deepEqual(sizes({ s: 3, b: [46, 24, 13, 2, 7], a: 1, g: "mistake", l: 2 }), [], "and no size of a river bet has one");
  for (const id of ["sizing-small", "sizing-big"]) for (const d of layout(id).drills) assert.ok(drill(d).street > 1, `${id}: ${d}`);
  // Few bets can show it, so its re-test comes after four of them. What it takes to pass is the same.
  const f = { id: "sizing-small", at: 100 * DAY };
  const due = (n) => ((s) => dueFor(f, flatten(s), s, 110 * DAY))([{ start: 90 * DAY, mode: "endless", hands: run(90 * DAY, Array(14).fill(bet)) }, { start: 102 * DAY, mode: "endless", hands: run(102 * DAY, Array(n).fill(bet)) }]);
  assert.deepEqual([3, 4].map((n) => [due(n).ready, due(n).need]), [[false, 4], [true, 4]]);
  assert.match(slowSay("sizing-small"), /we count the size of a bet only on the turn/);
  assert.match(slowSay("bluff-check"), /call a check wrong only when it clearly costs/);
  assert.equal(slowSay(ID), "");
});

test("no re-test in spots that practice holds back, unless the player has all of them on", () => {
  const was = globalThis.pokeyAllSpots;
  try {
    globalThis.pokeyAllSpots = false;
    for (const id of ["multi-pair", "area-3bet"]) {
      assert.ok(finding(id), id);
      assert.equal(layout(id), null, id);
      assert.equal(dueFor({ id, at: 0 }, [], [], 100 * DAY).held, true, id);
    }
    assert.ok(layout(ID).drills.includes("river-call"));
    assert.equal(dueFor(focus, flatten([old, since(30)]), [old, since(30)], 108 * DAY).ready, true);
    globalThis.pokeyAllSpots = true;
    assert.ok(layout("multi-pair") && layout("area-3bet"));
  } finally {
    globalThis.pokeyAllSpots = was;
  }
});

test("what Progress is told, and that odd documents do no harm", () => {
  const plan = { focuses: [focus], topic: "river-call" };
  const of = (s, day) => works(plan, { sessions: s, analysis: { leaks: [], signs: [] }, now: day * DAY })[0];
  assert.equal(of([old, since(3)], 108).state, "training");
  assert.equal(of([old, since(30)], 108).state, "ready");
  assert.equal(of([old, since(30), taken(6)], 112).state, "again");
  assert.equal(of([old, since(30), taken(0)], 112).state, "better");
  assert.deepEqual(works({ focuses: [] }, { sessions: [] }), []);
  assert.equal(works({ focuses: [{ id: "gone", title: "x", at: 1 }] }, { sessions: [old] })[0].state, "training");
  assert.equal(judge(ID, [], 0, []), null);
  assert.equal(takenOf(ID, [{ mode: "retest", focus: ID }, { mode: "retest", focus: ID, hands: [] }]).length, 0);
});
