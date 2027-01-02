// The skill test's rules, and its calibration on players of known strength: node --test trainer/test/skill/apart.test.mjs
import "../core/late-on.mjs"; // the skill test is not offered before turns and rivers are graded again (skillShut in skill-card.js): looked at as it will be then
import test from "node:test";
import assert from "node:assert/strict";
import { readPool } from "./pool.mjs";
import { BLIND, EYES, LADDER, LEAKS } from "./players.mjs";
import { apart, calibrate } from "./simulate.mjs";
import { JOBS, LENGTH, LEVELS, PART, PARTS, answersOf, compare, findingsOf, layout, levelOf, nextStep, readSlot, slotOf, standing, testsOf } from "../../web/js/skill-test.js";
import { SURE } from "../../web/js/trust.js";

const pool = readPool([new URL("./stock.jsonl.gz", import.meta.url).pathname]);
const all = calibrate(pool, { ...BLIND, ...LADDER, ...EYES, ...LEAKS }, 200);
const near = all["near the solver, with noise"];
const share = (l, f) => l.filter(f).length / l.length;

test("every test has the same make-up, spread over its parts, and only drills that are trusted", () => {
  const sorted = [...layout()].sort().join();
  for (let i = 0; i < 50; i++) {
    const o = layout();
    assert.equal(o.length, LENGTH);
    assert.equal([...o].sort().join(), sorted);
    for (let p = 0; p < PARTS; p++) assert.ok(new Set(o.slice(p * PART, (p + 1) * PART).map((s) => readSlot(s).street)).size >= 3, "streets are mixed");
  }
  for (const j of Object.values(JOBS)) for (const d of j.drills) assert.ok(SURE.has(d), d);
});
test("a hand with a play that has no grade is out", () => {
  assert.equal(slotOf("face3", { kinds: ["fold", "call"], best: "fold", cost: [-1, null] }, ["call", "call", "call", "call", "fold"]), null);
  assert.equal(slotOf("face3", { kinds: ["fold", "call"], best: "fold", cost: [-1, 0.2] }, ["call", "call", "call", "call", "fold"]), "face3 stop hard");
  assert.equal(slotOf("face3", { kinds: ["fold", "call"], best: "fold", cost: [-1, 0.2] }, ["fold", "fold", "fold", "fold", "fold"]), "face3 stop plain");
});
test("no blind habit gets anywhere", () => {
  for (const name of Object.keys(BLIND)) {
    assert.ok(all[name].got.every((g) => g.low <= 1), name);
    assert.ok(share(all[name].got, (g) => g.low > 0) <= 0.01, name); // guesses may be lucky once in hundreds of tests
  }
});
test("the range holds the truth nine times in ten and seldom says too much", () => {
  for (const [name, r] of Object.entries(all)) {
    assert.ok(r.holds >= 0.88, `${name}: ${r.holds}`);
    assert.ok(r.over <= 0.1, `${name} over: ${r.over}`);
  }
  assert.ok(share(near.got, (g) => g.low === LEVELS.length - 1) > 0.8);
});
test("players two steps apart are told apart, the same player hardly ever from themselves", () => {
  const names = Object.keys(LADDER);
  for (let i = 1; i + 2 < names.length; i++) assert.ok(apart(all[names[i]], all[names[i + 2]]).better > 0.7, names[i]);
  for (const n of names) {
    const same = apart(all[n], all[n]);
    assert.ok(same.better <= 0.08 && same.worse <= 0.08, `${n}: ${JSON.stringify(same)}`);
  }
});
test("a leaning is seen where it is, and seldom where it is not", () => {
  const way = (name, w) => share(all[name].list, (l) => findingsOf(l).way === w);
  assert.ok(way("strong, calls too much", "calls") > 0.9);
  assert.ok(way("strong, folds too much", "folds") > 0.9);
  assert.ok(way("strong, bets too much", "bets") > 0.9);
  assert.ok(share(near.list, (l) => findingsOf(l).way) < 0.03);
});
const doc = (list, more) => ({ kind: "skill", v: 1, id: "skill-x", start: 1, order: layout(), hands: list.map((ok, q) => ({ q, slot: layout()[q], g: ok ? "best" : "mistake", s: 0, a: 0, acts: ["f"] })), ...more });
test("a test that is left goes on where it stood, places without a hand are passed over", () => {
  const t = doc(Array(14).fill(true));
  assert.deepEqual([standing(t).part, standing(t).left.length], [1, 10]);
  assert.equal(standing({ ...t, none: [14] }).left.length, 9);
  assert.equal(testsOf([t]).open.id, "skill-x");
  assert.equal(testsOf([{ ...t, left: true }]).open, null);
  assert.equal(testsOf([{ kind: "drill" }, { kind: "skill", v: 99, start: 1, order: [], hands: [] }]).open, null);
});
test("no level from a test that is not done, no comparison across versions", () => {
  assert.equal(levelOf(answersOf(doc(Array(20).fill(true)))), null);
  const [a, b] = [doc(Array(60).fill(true), { end: 9 }), doc(Array(60).fill(false), { end: 5 })];
  assert.equal(compare(a, b), "better");
  assert.equal(compare(a, { ...b, v: 2 }), null);
  assert.equal(compare(a, { ...a, end: 4 }), "same");
});
test("the next step goes to a drill that is trusted, and to none when nothing went wrong", () => {
  for (const l of all["rule of thumb"].list) assert.ok(SURE.has(nextStep(l).drill));
  assert.equal(nextStep(all["eye, sharp"].list.find((l) => l.every((x) => x.ok))), null);
});
