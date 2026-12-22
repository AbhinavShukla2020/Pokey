// Does the app find the real weakness of simulated players, and keep quiet about the ones that are not there?
// The small version of run.mjs: fixed players, spots from pool.jsonl.gz. About a minute.
import test from "node:test";
import assert from "node:assert/strict";
import { stopWorkers } from "../core/shim.mjs";
import { follow, poolOf } from "./run.mjs";
import { loadApp } from "./the-app.mjs";
import { compareSets, moods, traps } from "../../web/js/patterns.js";
import { inOrder, nextCard } from "../../web/js/review-cards.js";

const pool = poolOf();
const app = await loadApp();
test.after(stopWorkers);
const some = (name, n, o = {}) => Array.from({ length: n }, (_, i) => follow(name, app, pool, 40 + i * 13, { days: 18, perDay: 45, ...o }));
const last = (r) => r.looks.at(-1);
const share = (l, f) => l.filter(f).length / l.length;

test("a real habit is found, named exactly, and becomes the plan", () => {
  // Wide habits show within weeks. Narrow ones are named for only about half the players after 800 answers (run.mjs, 20 players each),
  // because a wrong claim is worse than a late one; more of them have an early sign by then, which already steers the practice.
  for (const [name, clear, seen, n, days] of [["calls from the blinds", 1, 1, 3, 18], ["never bluffs", 1, 1, 3, 18], ["one bet size", 0.4, 0.6, 5, 28], ["one pair with many in", 0.4, 0.6, 5, 28]]) {
    const l = some(name, n, { days });
    const got = `${name}: ${JSON.stringify(l.map((r) => [last(r).leaks.map((x) => x.title), last(r).signTitles]))}`;
    assert.ok(share(l, (r) => last(r).says.includes(2)) >= clear, got);
    assert.ok(share(l, (r) => [...last(r).says, ...last(r).signs].some((x) => x > 0)) >= seen, got);
  }
});

test("mistakes without a pattern are not called a weakness", () => {
  let days = 0;
  let claims = 0;
  for (const name of ["noise, strong", "noise, middling", "noise, weak", "noise, careless"]) for (const r of some(name, 2)) {
    days += r.looks.length;
    claims += r.looks.filter((l) => l.leaks.length).length;
  }
  assert.ok(claims / days < 0.08, `${claims} of ${days} days`);
});

test("standing still is not called progress, and real progress is noticed", () => {
  for (const r of [...some("noise, middling", 2), ...some("never changes", 2)]) assert.ok(share(r.looks, (l) => l.dir === "up" || l.dir === "down") < 0.12, `${r.name} ${r.seed}`);
  const l = some("improves after two weeks", 5, { days: 28 }); // four of these five are noticed; the gain is 4 to 7 points
  assert.ok(share(l, (r) => r.looks.some((x) => x.day >= 14 && x.dir === "up")) >= 0.6);
  // Asked every day, about one day in a hundred says "up" by chance alone (3 of 288 over 16 players who stand still).
  const early = l.flatMap((r) => r.looks.filter((x) => x.day < 14));
  assert.ok(share(early, (x) => x.dir === "up") < 0.05);
});

test("forty answers prove nothing, and the app says so", () => {
  for (const r of [...some("forty answers", 4), ...some("forty answers, no habit", 4)]) {
    assert.equal(last(r).leaks.length, 0);
    assert.equal(last(r).dir, "few");
  }
});

test("haste is told apart from hard spots", () => {
  const l = some("worse when quick", 3, { days: 24 });
  assert.ok(share(l, (r) => last(r).moods.includes("quick")) >= 0.6);
  assert.ok(some("noise, weak", 2).every((r) => r.looks.every((x) => !x.moods.length)));
});

const base = { s: 3, k: "btn-bb-Kd8c5h|0", d: "river-call", c: [40, 33], b: [46, 24, 13, 2, 7], p: "BB", x: [{ t: "f" }, { t: "c" }, { t: "r", to: 9 }], acts: ["f", "c", "r9"], f: [5, 90, 5], e: [0, 2, 0.4], pot: 10, n: "BB vs BTN, raised pot", a: 1, g: "best", kind: "call", lost: 0, l: 0 };
test("traps: the wrong kinds of action, and only those", () => {
  assert.deepEqual(traps(base).map((t) => [t.kind, t.fell]), [["fold", false], ["raise", false]]);
  assert.deepEqual(traps({ ...base, a: 0, kind: "fold", lost: 1 }).filter((t) => t.fell).map((t) => t.kind), ["fold"]);
  assert.deepEqual(traps({ ...base, f: [45, 55, 0], e: [0, 0.01, -3] }).map((t) => t.kind), ["raise"], "a close call is nobody's mistake");
  assert.equal(traps({ ...base, f: [45, 55, 0], e: [0, 0.01, -3] }, true).filter((t) => t.free).length, 2);
  assert.doesNotThrow(() => traps({ ...base, e: null, hd: undefined }));
});
test("an equal record compares as equal", () => {
  const l = Array.from({ length: 60 }, (_, i) => (i % 3 ? base : { ...base, a: 0, kind: "fold", lost: 1 }));
  const c = compareSets(l, l);
  assert.equal(c.z, 0);
  assert.equal(Math.round(c.now), Math.round(c.before));
  assert.deepEqual(moods(l.map((h, i) => ({ ...h, t: i, ms: i % 2 ? 3000 : 20000 }))), []);
});

const missed = (o) => ({ ...base, a: 0, g: "mistake", l: 1, ...o });
test("a missed idea comes back later each time, and starts over when it is missed again", () => {
  const day = 864e5;
  let { card: c, say } = nextCard(null, missed(), 25, 0);
  assert.equal(say, "missed");
  const gaps = [];
  for (let i = 0; i < 4; i++) {
    const at = c.due;
    c = nextCard(c, base, 100, at).card;
    gaps.push(Math.round((c.due - at) / day));
  }
  assert.deepEqual(gaps, [3, 7, 16, 35]);
  assert.equal(nextCard(c, missed(), 25, c.due).card.box, 0);
  assert.equal(nextCard(c, base, 100, c.due).say, "learned");
  assert.equal(nextCard(undefined, base, 100, 0).card, undefined);
});
test("ideas that belong to a weakness come back first, then costly ones", () => {
  const cards = [{ id: "small", due: 0, attempt: missed({ g: "inaccuracy", l: 0.1, a: 2 }) }, { id: "dear", due: 5, attempt: missed({ g: "blunder", l: 6, a: 2 }) }, { id: "habit", due: 9, attempt: missed() }];
  assert.deepEqual(inOrder(cards, 10).map((c) => c.id), ["dear", "habit", "small"]);
  assert.deepEqual(inOrder(cards, 10, { leaks: [{ id: "facing-fold-river" }], signs: [] }).map((c) => c.id), ["habit", "dear", "small"]);
});
