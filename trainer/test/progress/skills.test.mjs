// node --test "trainer/test/progress/*.test.mjs"
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { flatten } from "../../web/js/leaks.js";
import { parse } from "../../web/js/cards.js";
import { day } from "../../web/js/util.js";
import { MIN_SKILL, direction, drillFor, estimate, focusProgress, habits, isHard, lessonsFor, look, lossOf, reviewList, sayWhere, situation, skillMap, sureOf, trends, week } from "../../web/js/skills.js";
import { LESSONS } from "../../web/js/lessons.js";
import { rng } from "../core/shim.mjs";

let clock = 1e12;
const face = { s: 1, k: "btn-bb-Kd8c5h|0.1", c: parse("8h7h"), b: parse("Kd8c5h"), p: "BB", acts: ["f", "c", "r9"], f: [2, 90, 8], e: [0, 1.4, 1.1], a: 1, g: "best", l: 0, pot: 7.3, n: "BB vs BTN, raised pot" };
const a = (o = {}) => ({ t: (clock += 60000), d: "vs-cbet", ...face, ...o });
const pre = (o = {}) => a({ s: 0, k: "pf|f f f", b: [], p: "BTN", acts: ["f", "r2.5"], f: [0, 100], e: null, l: null, pot: 1.5, n: "BTN first in", ...o });
const all = (...l) => flatten([{ start: 1e12, hands: l.flat() }]);
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const where = (o, make = a) => situation(all(make(o))[0]);

test("an answer lands in the right situation", () => {
  assert.equal(where({}).id, "raised-oop-1-face");
  assert.equal(where({ p: "BTN", acts: ["x", "b2"], a: 0, f: [50, 50], n: "BTN vs BB, raised pot" }).id, "raised-ip-1-bet");
  assert.equal(where({ p: "BTN", s: 3, n: "BTN vs BB, 3-bet pot" }).id, "3bet-ip-3-face");
  assert.equal(where({ p: "BB", n: "BB vs SB, limped pot" }).side, "ip");
  assert.equal(where({ p: "CO", n: "CO vs BTN, 4-bet pot" }).id, "4bet-oop-1-face");
  assert.equal(where({ p: "BTN", n: "BTN vs SB and BB, raised pot" }).pot, "multi");
  assert.equal(where({ n: "BB vs BTN, your hand" }).pot, "other");
  assert.equal(where({ n: undefined }).side, null);
});

test("preflop situations come from the line, not the name", () => {
  const at = (k, p = "BTN") => where({ k, p }, pre).spot;
  assert.equal(at("pf|"), "open");
  assert.equal(at("pf|f f f"), "open");
  assert.equal(at("pf|f f f r2.5 f", "BB"), "bb");
  for (const k of ["pf|c f f", "pf|r2.5 c f f f"]) assert.equal(all(pre({ k, p: "BB" })).length, 0, "with a limper or a caller in nothing is graded");
  for (const k of ["pf|f f r2.5", "pf|f f f r2.5 f r11"]) assert.equal(all(pre({ k, p: "BTN" })).length, 1, "graded by TSolver's chart since 1 January 2027");
  for (const k of ["pf|f r2.5", "pf|f f r3", "pf|f f f r2.5 f r10"]) assert.equal(all(pre({ k, p: "BTN" })).length, 0, "not from a seat without a call, nor against another size");
  for (const k of ["pf|f f f r2.5 f r11 r24", "pf|f f f f", "pf|f f f|60"]) assert.equal(all(pre({ k, p: "BB" })).length, 0, "nor where only our chart speaks (bot/eval/PREFLOP-ALONE.md)");
});

test("right answers cost nothing, whatever small value was stored", () => {
  assert.equal(lossOf(all(a({ g: "good", l: 0.03 }))[0]), 0);
  assert.equal(lossOf(all(a({ g: "mistake", l: 0.4 }))[0]), 0.4);
  assert.equal(lossOf(all(pre({ g: "mistake", a: 0 }))[0]), null);
});

test("a number needs hands, and says how sure it is", () => {
  const few = skillMap(all(many(MIN_SKILL - 1, () => a({ a: 0, g: "blunder", l: 1.4 }))));
  assert.equal(few.cells["raised-oop-1-face"].sure, "none");
  assert.equal(few.worst.length, 0);
  const lots = skillMap(all(many(150, (i) => a(i % 4 ? {} : { a: 0, g: "blunder", l: 1.4 }))));
  const c = lots.cells["raised-oop-1-face"];
  assert.equal(c.sure, "sure");
  assert.ok(Math.abs(c.per100 - 35) < 2, String(c.per100));
  assert.ok(c.lo < c.per100 && c.per100 < c.hi);
  assert.equal(lots.worst[0].id, c.id);
});

test("no mistakes yet is not proof of none", () => {
  const e = estimate(Array(30).fill(0), 1);
  assert.equal(e.avg, 0);
  assert.ok(e.hi > 0.02);
  assert.notEqual(sureOf(e), "sure");
});

test("the 90% range holds the truth about nine times in ten", () => {
  const r = rng(5);
  let held = 0;
  for (let k = 0; k < 600; k++) {
    // A mistake in one hand of five, costing 0 to 2 bb: 0.2 bb a hand.
    const e = estimate(Array.from({ length: 120 }, () => (r() < 0.2 ? r() * 2 : 0)), 1);
    if (e.lo <= 0.2 && 0.2 <= e.hi) held++;
  }
  assert.ok(held / 600 > 0.86 && held / 600 < 0.98, String(held / 600));
});

test("an unlucky start does not outrank a leak seen often", () => {
  const r = skillMap(all(
    many(20, (i) => a({ s: 2, a: i < 5 ? 0 : 1, g: i < 5 ? "blunder" : "best", l: i < 5 ? 1 : 0 })),
    many(150, (i) => a({ s: 3, a: i % 4 ? 1 : 0, g: i % 4 ? "best" : "blunder", l: i % 4 ? 0 : 1 })),
    many(300, () => a())));
  assert.equal(r.worst[0].street, 3);
});

test("every situation leads to a drill or a spec, and names are words", () => {
  for (const h of all(a(), a({ s: 2 }), a({ s: 3, p: "BTN", acts: ["x", "b3"], a: 0, f: [50, 50] }), pre())) {
    const s = situation(h);
    assert.ok(drillFor(s).drill);
    if (s.street) assert.equal(drillFor(s).spec.street, ["", "flop", "turn", "river"][s.street]);
    assert.doesNotMatch(sayWhere(s), /undefined|null/);
  }
});

const easyRight = () => a({ f: [0, 100, 0], e: [0, 5, 2] });
// Two overcards without a draw: the simple players fold, and the call is right.
const hardSpot = (ok) => a({ c: parse("QhTh"), a: ok ? 1 : 0, f: [2, 90, 8], e: [0, 0.6, 0.1], g: ok ? "best" : "mistake", l: ok ? 0 : 0.6 });
test("hard and easy spots are told apart by whether simple habits find the play", () => {
  assert.equal(isHard(all(easyRight())[0]), false);
  assert.equal(isHard(all(hardSpot(true))[0]), true);
  assert.equal(isHard(all(a({ e: [0, 1, 1.001] }))[0]), false);
  assert.equal(isHard(all(a({ e: [0, 0.3, 0.1] }))[0]), false, "that a mistake costs little does not make a hand hard");
  assert.equal(isHard(all(pre({ c: parse("Kh3h") }))[0]), true, "a raise that looks like a fold");
  assert.equal(isHard(all(pre({ c: parse("AhAd") }))[0]), false);
});

test("an easier week is not called progress", () => {
  // The same skill throughout: hard spots right half the time, easy ones always. Only the mix changes.
  const old = many(200, (i) => (i % 5 ? hardSpot(i % 2) : easyRight()));
  const now = many(100, (i) => (i % 5 ? easyRight() : hardSpot(i % 2)));
  const d = direction(all(old, now), 100);
  assert.ok(d.raw > 15);
  assert.equal(d.say, "same");
  assert.equal(d.easier, "easier");
});

test("real improvement and real decline are seen", () => {
  const part = (n, good) => many(n, (i) => (i % 2 ? easyRight() : hardSpot(i % 20 < good * 20)));
  assert.equal(look(all(part(200, 0.3), part(100, 0.9)), 100).say, "up");
  assert.equal(look(all(part(200, 0.9), part(100, 0.3)), 100).say, "down");
  assert.equal(look(all(part(60, 0.9))).say, "few");
});

test("trend steps cover the answers and leave out dots made of a few hands", () => {
  const t = trends(all(many(200, (i) => (i % 10 ? easyRight() : hardSpot(i % 20)))));
  assert.ok(t.length >= 5 && t.length <= 10);
  assert.ok(t.every((x) => x.hard === null && x.easy === 100));
});

test("habits split by street, and by facing a bet or not", () => {
  const r = habits(all(many(60, (i) => a({ s: 3, a: i % 2 ? 0 : 1, g: i % 2 ? "blunder" : "best", l: i % 2 ? 1 : 0 })), many(10, () => a())));
  const river = r.find((x) => x.street === 3);
  assert.equal(river.facing.off, "fold");
  assert.equal(river.facing.dir, 1);
  assert.equal(river.first, null);
  assert.equal(r.find((x) => x.street === 1).facing.enough, false);
  assert.equal(r.find((x) => x.street === 0), undefined);
});

test("the review list: costliest first, filtered, one entry per hand", () => {
  const twice = { c: parse("9h9c"), a: 0, g: "blunder", l: 2 };
  const l = all(a(twice), a(twice), a({ c: parse("QhTh"), a: 0, g: "mistake", l: 0.5 }), a({ s: 3, a: 0, g: "blunder", l: 1 }), pre({ a: 0, g: "mistake" }), a());
  assert.deepEqual(reviewList(l).map((h) => h.l), [2, 1, 0.5, null]);
  assert.equal(reviewList(l, { street: 3 }).length, 1);
  assert.equal(reviewList(l, { act: "raise" }).length, 0);
  assert.equal(reviewList(l, { pot: "raised" }).length, 3);
  assert.equal(reviewList(l, { hide: new Set(l.filter((h) => h.s === 3).map((h) => String(h.t))) }).length, 3);
  assert.equal(reviewList(l, { days: 1 }, clock + 10 * 864e5).length, 0);
});

test("the week starts on Monday and marks days to come", () => {
  const now = new Date(2026, 11, 23, 9).getTime(); // a Wednesday
  const w = week({ [day(now)]: 12, "2026-12-21": 30, "2026-12-20": 99 }, day, now);
  assert.equal(w.days.length, 7);
  assert.equal(w.played, 2);
  assert.equal(w.hands, 42);
  assert.deepEqual(w.days.map((d) => d.ahead), [false, false, false, true, true, true, true]);
  assert.ok(w.days[2].today);
});

test("a goal counts only hands played since it was set", () => {
  const before = many(30, () => a({ a: 0, g: "blunder", l: 1 }));
  const goal = { id: "raised-oop-1-face", start: clock, from: 100, unit: "bb" };
  const p = focusProgress(all(before, many(45, (i) => a(i % 9 ? {} : { a: 0, g: "blunder", l: 1 }))), goal);
  assert.equal(p.n, 45);
  assert.ok(p.per100 < 15 && p.better);
  assert.equal(focusProgress([], null), null);
});

test("every situation leads to lessons that exist, and to its own first", () => {
  const all = [];
  for (const spot of ["open", "bb", "vsopen", "squeeze", "limpers", "vs3bet", "vs4bet"]) all.push({ street: 0, spot });
  for (const pot of ["raised", "3bet", "4bet", "limped", "multi", "other"]) for (const street of [1, 2, 3]) for (const act of ["face", "bet"]) for (const side of ["oop", "ip", null]) all.push({ street, pot, act, side });
  for (const s of all) for (const id of lessonsFor(s) || []) assert.ok(LESSONS.some((l) => l.id === id), `${id} for ${JSON.stringify(s)}`);
  assert.match(lessonsFor({ street: 1, pot: "multi", act: "face" })[0], /^multi-/);
});
