// Pots with three or more players as a subject: counting, comparing with heads-up, and a planted weakness found. Lesson checks at the end.
import test from "node:test";
import assert from "node:assert/strict";
import "../core/late-on.mjs"; // rivers with three players against those with two, which are looked at here with their grades
import { stopWorkers } from "../core/shim.mjs";
import { follow, poolOf } from "./run.mjs";
import { loadApp } from "./the-app.mjs";
import { EVERYWHERE, PLANTED, isCrowd } from "./crowd-players.mjs";
import { analyse, analysisFacts, flatten, suggestDrills } from "../../web/js/leaks.js";
import { crowd, crowdFacts, crowdSay, judged, playersOf, streetSay } from "../../web/js/crowd.js";
import * as L from "../../web/js/multiway-lib.js";
import { RIVERS } from "../../web/js/model.js";
import { situation } from "../../web/js/skills.js";
import { makePlan, studyOf } from "../../web/js/tutor-plan.js";
import { topicOfSpot } from "../../web/js/tutor-topics.js";
import { plan as planDay } from "../../web/js/daily.js";
import { parse } from "../../web/js/cards.js";
import { CHECK, againSay, checked, dueAt, dueCheck, later, proved } from "../../web/js/lesson-checks.js";

const pool = await poolOf();
const app = await loadApp();
test.after(stopWorkers);

let clock = 1e12;
// On the river: with three players that is the street that is graded.
const two = { s: 3, k: "btn-bb-Kd8c5h|0.1.2s.0.3c.0", d: "river-call", c: parse("7h6h"), b: parse("Kd8c2h4sTc"), p: "BB", acts: ["f", "c", "r9"], f: [95, 5, 0], e: [0, -1, -3], a: 0, g: "best", l: 0, pot: 8, n: "BB vs BTN, raised pot" };
const many = { ...two, k: "mw|btn-sb-bb-Kd8c5h|2.0.0.1", d: "mw-late", ac: 0.05, rv: RIVERS, n: "BTN raises, both blinds call" };
const a = (base, o) => ({ t: (clock += 6e4), ...base, ...o });
const wrong = { a: 1, g: "blunder", l: 1 };
const list = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const flat = (l) => flatten([{ start: 1e12, hands: l }]);

test("how many players an answer is about", () => {
  const n = (o) => playersOf({ s: 1, k: "x|", n: "", ...o }).n;
  for (const [k, want] of [["btn-sb-bb-Kd8c5h", 3], ["co-btn-sb-bb-Kd8c5h", 4], ["co-btn-bb-4x-Kd8c5h", 3], ["limp4-9s8s6d", 4], ["limp8-9s8s6d", 8], ["raise5-9s8s6d", 5], ["bb-squeeze-9s8s6d", 3], ["limp-btn-bb-9s8s6d", 3], ["limp-bb-9s8s6d", 2]]) assert.equal(n({ k: `mw|${k}|0` }), want, k);
  assert.equal(n({ n: "BB, raised pot, 4 players" }), 4);
  assert.equal(n({ n: "BB vs BTN, raised pot" }), 2);
  assert.equal(n({ n: undefined }), 2);
  assert.equal(n({ s: 0, k: "pf|f f f r2.5 c c" }), 0);
  assert.equal(situation(flat([a(many)])[0]).pot, "multi", "whatever its title says");
  assert.equal(topicOfSpot(a(many, { d: "play" })).id, "multiway");
});

test("an answer the solver could not judge counts nowhere", () => {
  const vague = a(many, { ac: 0.6 });
  assert.equal(judged(flat([vague])[0]), false);
  assert.equal(judged(flat([a(many)])[0]), true);
  const c = crowd(flat([...list(30, () => a(many, { ac: 0.6 })), ...list(5, () => a(many))]));
  assert.deepEqual([c.n, c.judged, c.open], [35, 5, 30]);
  assert.equal(c.rows.find((r) => r.players === 3).cells[2].enough, false);
  assert.match(crowdSay(c), /^Only 5 spots .* too few/);
});

test("answers on a flop with three players count nowhere any more, facing a bet or not", () => {
  const flop = { s: 1, k: "mw|btn-sb-bb-Kd8c5h|0.0.0.1", b: parse("Kd8c5h") };
  assert.equal(flat([a(many, flop), a(many, { ...flop, ...wrong })]).length, 0);
  assert.equal(flat([a(many, { ...flop, k: "mw|btn-sb-bb-Kd8c5h|0.0", acts: ["x", "b2.6"], f: [70, 30], e: [1, 0], a: 0 })]).length, 0);
  assert.equal(flat([a(two, { s: 1, b: parse("Kd8c5h") })]).length, 1, "with one opponent they do");
});

test("a mistake is a crowd weakness only when it is rarer heads-up", () => {
  const only = analyse([{ start: 1, hands: [...list(80, (i) => a(two, i % 10 ? {} : wrong)), ...list(40, (i) => a(many, i % 2 ? wrong : {}))] }]);
  const l = only.leaks.find((x) => x.focus.pot === "multi");
  assert.ok(l, JSON.stringify(only.leaks));
  assert.equal(only.leaks.filter((x) => x.focus.act === "call").length, 1, "named once");
  assert.deepEqual([l.topic, l.drill, l.focus.act], ["multiway", "mw-late", "call"]);
  assert.match(l.detail, /heads-up/i);
  assert.equal(only.crowd.streets[2].say, "worse");
  const p = makePlan({ analysis: only, sessions: [{ hands: [a(many, wrong)] }], now: clock });
  assert.equal(p.topic, "multiway");
  assert.ok(p.steps.some((s) => s.drill === "mw-late"));
  assert.match(l.lesson, /^multi-/, "the finding names its lesson");
  assert.ok(!p.steps.some((s) => s.kind === "lesson"), "the week has none");
  assert.equal(p.steps.find((s) => s.kind === "study").go[1].mode, "multi");
  assert.ok(suggestDrills(only).every((s) => !/three or more/.test(s.blurb)));
  assert.ok(analysisFacts(only).some((f) => /^Pots with three or more players: 40 /.test(f)));

  const both = analyse([{ start: 1, hands: [...list(80, (i) => a(two, i % 2 ? wrong : {})), ...list(40, (i) => a(many, i % 2 ? wrong : {}))] }]);
  assert.equal(both.crowd.finds.length, 0);
  assert.equal(both.crowd.streets[2].say, "same");
});

test("a street that is not graded says so, and not that answers are missing", () => {
  const { gradedStreets } = L;
  const on = (s, n) => [false, true].some((here) => gradedStreets({ street: [s] }, { here, ...(n && { saw: [n] }) }).length > 0);
  const c = crowd(flat(list(30, () => a(many))));
  assert.deepEqual(c.streets.map((x) => [x.say, x.drill]), [1, 2, 3].map((s) => (on(s) ? ["few", "mw-late"] : ["none", null])));
  assert.deepEqual([on(1), on(3, 3)], [false, true]);
  assert.match(streetSay(c.streets[0]), /^Not graded:/);
  for (const r of c.rows) assert.deepEqual(r.cells.map((x) => !!x.none), [1, 2, 3].map((s) => r.players > 2 && !on(s, r.players)), r.name);
  assert.doesNotMatch(crowdSay(c), /flop/);
  assert.ok(crowdFacts(c).some((x) => /nothing is graded on the .*flop/.test(x)));
});

test("without heads-up answers nothing is compared", () => {
  const c = crowd(flat(list(60, (i) => a(many, i % 2 ? wrong : {}))));
  assert.equal(c.finds.length, 0);
  assert.equal(c.streets[2].say, "few");
});

test("a stored pot opens in Study at its place", () => assert.deepEqual(studyOf(many), { mode: "multi", id: "btn-sb-bb-Kd8c5h", at: "2.0.0.1" }));

test("every day has a pot with three or more players, unless the player plays online only", () => {
  const A = app();
  const pr = A.profile([], null);
  const has = (p) => planDay(p, [], A.DRILLS, []).todo.filter((x) => /^mw-/.test(x.id)).length;
  assert.ok(A.DRILLS.some((d) => d.multi));
  assert.ok(has({ ...pr, online: false }) >= 2);
  assert.ok(has({ ...pr, online: false, focus: "river-call" }) >= 2);
  assert.equal(planDay({ ...pr, focus: "river-call" }, [], A.DRILLS, []).why[0].id, "river-call");
});

test("simulated players: a planted crowd weakness is found, one they have everywhere is not called one", () => {
  // Five weeks, not three and a half: since a seldom river play is wrong only from 12% of the pot, the answers against one player that this is compared with say less.
  // Of ten such players four are told after 24 days and nine after 34; with the old line of 1.5% it was ten after 24.
  const some = (name, n) => list(n, (i) => follow(name, app, pool, 70 + i * 11, { days: 35, perDay: 45 }));
  const named = (r) => r.looks.filter((l) => l.leaks.some(isCrowd)).length;
  const found = some(PLANTED[0], 4).filter((r) => r.looks.at(-1).leaks.some(isCrowd)).length;
  assert.ok(found >= 2, `${found} of 4`);
  for (const name of [EVERYWHERE[0], "noise, middling"]) {
    const l = some(name, 3);
    const days = l.reduce((s, r) => s + named(r), 0) / l.reduce((s, r) => s + r.looks.length, 0);
    assert.ok(days < 0.08, `${name}: ${days}`);
  }
});

/* ---------- lessons that come back ---------- */

const DAY = 864e5;
const T = new Date(2026, 5, 1, 12).getTime();
test("a proven lesson comes back after three weeks, then later each time, then never", () => {
  let m = { at: T, right: 7, of: 8 }; // as older versions stored it
  const gaps = [];
  for (let now = T; dueAt(m) !== null; ) {
    gaps.push(Math.round((dueAt(m) - now) / DAY));
    now = dueAt(m);
    m = checked(m, CHECK.of, now);
  }
  assert.deepEqual(gaps, [21, 49, 112]);
  assert.match(againSay(m), /yours/);
  assert.deepEqual([m.at, m.right, m.of], [T, 7, 8], "the proof itself is untouched");
});
test("a missed check comes back in a week and starts over", () => {
  const m = checked({ at: T, right: 8, of: 8, box: 2, seen: T }, CHECK.pass - 1, T + 60 * DAY);
  assert.deepEqual([m.box, m.miss, Math.round((dueAt(m) - T) / DAY)], [0, 1, 67]);
  const ok = checked(m, CHECK.pass, dueAt(m));
  assert.deepEqual([ok.box, ok.miss], [1, undefined]);
});
test("one a day at the most, the longest waiting first", () => {
  const m = { cbet: { at: T, right: 7, of: 8 }, turn: { at: T - DAY, right: 7, of: 8 }, gone: { at: 1, right: 8, of: 8 }, odd: { at: "x" }, empty: null };
  const has = (id) => id !== "gone";
  assert.equal(dueCheck(m, has, T + 10 * DAY), null);
  const now = T + 40 * DAY;
  assert.equal(dueCheck(m, has, now).id, "turn");
  m.turn = checked(m.turn, 4, now);
  assert.equal(dueCheck(m, has, now + 36e5), null, "done for today");
  assert.equal(dueCheck(m, has, now + DAY).id, "cbet");
  assert.equal(dueCheck(undefined), null);
});
test("another full round keeps what is known, and the newer note wins between devices", () => {
  const m = { at: T, right: 8, of: 8, box: 1, seen: T + 21 * DAY };
  assert.equal(proved(m, 7, 8, T + 22 * DAY).box, 1);
  assert.equal(proved(m, 7, 8, T + 100 * DAY).box, 2);
  assert.equal(proved(m, 7, 8, T + 22 * DAY).right, 8);
  assert.equal(proved(undefined, 7, 8, T).at, T);
  assert.equal(later({ at: 1 }, { at: 1, seen: 5 }).seen, 5);
  assert.equal(later(undefined, m), m);
});
