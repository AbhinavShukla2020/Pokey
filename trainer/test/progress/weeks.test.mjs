// Three weeks of made-up play (weeks.mjs): what Home, Progress and the plan may say about getting better, and what not. The full count: node weeks.mjs 16.
//   node --test trainer/test/progress/weeks.test.mjs
import "../core/late-on.mjs"; // made-up players with habits on turns and rivers, looked at here with their grades
import test from "node:test";
import assert from "node:assert/strict";
import { stopWorkers } from "../core/shim.mjs";
import { THREE_WEEKS, threeWeeks } from "./weeks.mjs";
import { poolOf } from "./run.mjs";
import { loadApp } from "./the-app.mjs";
import { analyse, flatten } from "../../web/js/leaks.js";
import { MIN_SKILL, direction, drillFor, focusProgress, goingSay, look, skillFacts, skillMap } from "../../web/js/skills.js";
import { works } from "../../web/js/tutor-plan.js";
const X = await import("../../web/js/leak-then.js");
const pool = await poolOf();
const app = await loadApp();
test.after(stopWorkers);

const DAY = 864e5;
const START = new Date(2027, 0, 4, 12).getTime();
/** One answer facing a bet; `hard`: dealt by the choice Hard. */
const spot = (i, { wrong = false, hard = false, s = 1, l = 1, n = "BB vs BTN, raised pot", d = "vs-cbet" } = {}) => ({ t: START + i * 6e4, k: `x${i}|1`, d, s, c: [44, 16], b: [46, 24, 13, 0, 5].slice(0, s + 2), n, p: "BB", a: wrong ? 0 : 1, acts: ["f", "c", "r30"], f: [2, 95, 3], e: [0, l, 0], pot: 10, tc: 4, g: wrong ? "blunder" : "best", l: wrong ? l : 0, ...(hard && { hc: 1 }) });
const list = (...groups) => { let i = 0; return flatten([{ start: START, hands: groups.flatMap(([n, o]) => Array.from({ length: n }, (_, j) => spot(i++, typeof o === "function" ? o(j) : o))) }]); };
const every = (k, o = {}) => (j) => ({ ...o, wrong: j % k === 0 });

test("hard spots are never mixed into the number of plain ones, nor called the leak for being hard", () => {
  // Plain flops with one mistake in five; rivers that were nearly all dealt as hard, with the same share of mistakes on hard ones as anywhere.
  const all = list([100, every(5)], [60, every(2, { hard: true, l: 3 })], [8, every(5, { s: 3, l: 3 })], [60, every(2, { s: 3, hard: true, l: 3 })]);
  const m = skillMap(all);
  const [flop, river] = [m.cells["raised-oop-1-face"], m.cells["raised-oop-3-face"]];
  assert.equal(flop.n, 100);
  assert.deepEqual(flop.left, { n: 60, right: 30 });
  assert.ok(!flop.hard && river.hard);
  assert.equal(river.n, 60, "only the hard ones");
  assert.ok(river.per100 > 2 * flop.per100 && river.above < 1.2, "dearer, but no worse than the other hard spots");
  assert.match(skillFacts(all).join(" "), /all of them hard spots, where losing more is normal/);
});

test("a situation with too few plain answers and too few hard ones has no number", () => {
  const c = skillMap(list([12, {}], [MIN_SKILL - 1, { hard: true, wrong: true }])).cells["raised-oop-1-face"];
  assert.deepEqual([c.sure, c.n, c.left.n], ["none", 12, MIN_SKILL - 1]);
  const none = skillMap(list([5, { hard: true }])).cells["raised-oop-1-face"];
  assert.deepEqual([none.sure, none.n], ["none", 0]);
});

test("a goal begun from hard spots is not reached by plain ones", () => {
  const all = list([60, {}]);
  const goal = { id: "raised-oop-1-face", start: START - 1, from: 50, unit: "bb" };
  assert.ok(focusProgress(all, goal).better);
  assert.deepEqual(((p) => [p.n, p.better])(focusProgress(all, { ...goal, hard: true })), [0, false]);
});

test("a drill known by hard hands only stands behind the others and says so", () => {
  const a = analyse([{ start: START, hands: [...Array.from({ length: 60 }, (_, i) => spot(i, { wrong: i % 5 === 0 })), ...Array.from({ length: 60 }, (_, i) => spot(100 + i, { wrong: i % 2 === 0, hard: true, d: "river-call", s: 3 }))] }]);
  assert.deepEqual(a.byDrill.map((x) => [x.id, !!x.hard]), [["vs-cbet", false], ["river-call", true]]);
});

test("3-bet pots are trained by their own drill", () => {
  assert.equal(drillFor({ pot: "3bet", street: 1, act: "face" }).drill, "3bet-pots");
  assert.equal(drillFor({ pot: "raised", street: 1, act: "face" }).drill, "vs-cbet");
});

test("no proof is not called steady", () => {
  const d = direction(list([200, every(5)], [100, every(4)]), 100);
  assert.equal(d.say, "same");
  const s = goingSay(d);
  assert.equal(s.head, "No sure change lately");
  assert.match(s.text, /neither better nor worse/);
  assert.equal(goingSay({ say: "few" }), null);
});

test("better or worse is said after two practice days that say so, and the tutor says what the pages say", () => {
  // 300 answers over some days with half of them wrong, then good ones, a day at a time.
  const days = (...l) => { let k = 0; return flatten([{ start: START, hands: l.flatMap(([on, n, wrong]) => Array.from({ length: n }, (_, i) => ({ ...spot(k++, { wrong: i % 10 < wrong }), t: START + on * DAY + i * 6e4 }))) }]); };
  const old = [[0, 100, 5], [1, 100, 5], [2, 100, 5]];
  const one = days(...old, [3, 60, 0]);
  const two = days(...old, [3, 60, 0], [4, 40, 0]);
  const late = days(...old, [3, 60, 0], [12, 40, 0]);
  assert.deepEqual([look(one).say, direction(one).say], ["up", "same"], "one day says so: nothing is said of it");
  assert.match(goingSay(direction(one)).head, /No sure change/);
  assert.deepEqual([direction(two).say, direction(late).say], ["up", "up"], "a week without practice does not count");
  const worse = [[0, 100, 1], [1, 100, 1], [2, 100, 1], [3, 60, 8]];
  assert.deepEqual([look(days(...worse)).say, direction(days(...worse)).say, direction(days(...worse, [4, 40, 8])).say], ["down", "same", "down"]);
  for (const l of [one, two]) assert.ok(skillFacts(l).join(" ").includes(goingSay(direction(l)).text));
});

test("a leak of two or three weeks is compared with its own first half", () => {
  const at = (n, from, k) => Array.from({ length: n }, (_, i) => ({ ...spot(i, { wrong: i % 10 < k, s: 2, d: "turn-defence" }), t: START + from * DAY + i * 6e4 }));
  const say = (...l) => ((x) => [x.say, x.why, !!x.half])(X.thenNow("facing-fold-turn", flatten([{ start: START, hands: l.flat() }]), START + 14 * DAY));
  assert.deepEqual(say(at(50, 0, 7), at(50, 10, 1)), ["smaller", null, true]);
  assert.deepEqual(say(at(50, 0, 1), at(50, 10, 7)), ["larger", null, true]);
  assert.deepEqual(say(at(50, 0, 5), at(50, 10, 4)), ["same", null, true]);
  assert.deepEqual(say(at(20, 0, 7), at(20, 10, 1)), ["early", "before", false]);
  const t = X.thenSay({ id: "facing-fold-turn" }, X.thenNow("facing-fold-turn", flatten([{ start: START, hands: [...at(50, 0, 7), ...at(50, 10, 1)] }]), START + 14 * DAY));
  assert.match(t.text, /In your latest 50 chances you went wrong this way 5 times, in the 50 before 35 times\./);
});

test("a leak still named under a wider name is not called gone", () => {
  const sessions = [{ start: START, hands: Array.from({ length: 60 }, (_, i) => spot(i, { s: 3, l: 3, d: "river-call" })) }];
  const plan = { leak: "facing-fold-river", made: START - 1, title: "t", focuses: [{ id: "facing-fold-river", title: "Folding too much to bets on the river", at: START - 1 }] };
  const of = (...leaks) => works(plan, { sessions, analysis: { leaks: leaks.map((id) => ({ id })), signs: [] }, now: START + DAY })[0];
  assert.deepEqual(["facing-fold", "facing-call-river"].map((id) => [of(id).still, of(id).named]), [[false, true], [false, false]]);
  assert.equal(of().named, false);
});

const some = (name, n) => Array.from({ length: n }, (_, i) => threeWeeks(name, app, X, pool, 7000 + i * 13, { every: 7 }));
const last = (r) => r.looks.at(-1);
test("made-up players: no progress is claimed where there is none, and a real slide shows", () => {
  for (const name of ["does not change", "the same, on harder hands each week"]) for (const r of some(name, 2)) for (const y of r.looks) {
    assert.ok(!["up", "down"].includes(y.d.say), `${name} ${r.seed} day ${y.day}: ${y.d.say}`);
    assert.ok(y.leaks.every((l) => !/smaller|larger/.test(l.then?.say)), `${name} ${r.seed} day ${y.day}`);
  }
  const worse = some("gets worse at opening", 3);
  assert.ok(worse.filter((r) => last(r).leaks.some((l) => THREE_WEEKS["gets worse at opening"].names.test(l.id))).length >= 2, "the new leak is named");
  assert.ok(worse.every((r) => r.looks.every((y) => y.d.say !== "up")));
});
