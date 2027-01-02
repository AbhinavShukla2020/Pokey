// While practice keeps to the spots the solver is sure of (trust.js), the tutor suggests only those. What the player asks for by name still opens.
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
globalThis.pokeyLate ??= "on"; // turns and rivers stand for drills in general here (test/core/late-on.mjs)
process.env.LISTED = "1";
const { drills, load, stop } = await import("./app.mjs");
const { SURE } = await load("trust.js");
const { helpFor } = await load("tutor-show.js");
const { CARDS } = await load("tutor-cards.js");
const { makePlan, outdated } = await load("tutor-plan.js");
const { lookBack } = await load("tutor-review.js");
const { TOPICS, topic } = await load("tutor-topics.js");
const quiz = await load("tutor-quiz.js");
after(stop);

const list = () => new Set(drills.DRILLS.map((d) => d.id));
const byName = () => new Set(drills.byName().map((d) => d.id));
const none = { leaks: [], signs: [], hands: 0, byStreet: [], byPosition: [] };

test("what Claude may suggest is sure; the rest is listed for requests only", async () => {
  const [a, b] = (await helpFor({ kind: "topic" })).split("never suggest one yourself");
  for (const id of ["bb-defend", "cbet-ip", "river-bet", "3bet-pots", "4bet-pots", "vs-open", "vs-3bet"]) assert.ok(a.includes(`${id} (`), id);
  for (const id of ["mw-bet"]) assert.ok(!a.includes(`${id} (`) && b.includes(`${id} (`), id);
  for (const id of ["blinds", "vs-4bet", "big-opens"]) assert.ok(!a.includes(`${id} (`) && !b.includes(`${id} (`), `${id} is closed`);
});

test("a drill asked for by name opens", async () => {
  for (const id of ["mw-bet"]) {
    let to;
    const r = await CARDS.drill({ id }, {}, { go: (...x) => (to = x) });
    assert.match(r.say, /^A link to the drill/);
    const d = drills.drill(id);
    assert.ok(d.available && !SURE.has(id));
  }
  for (const id of ["blinds", "vs-4bet", "big-opens"]) await assert.rejects(async () => CARDS.drill({ id }, {}, { go() {} }), /Closed for now|not available/, id);
});

test("plans and looks back name sure drills, a goal of the player's own is kept", () => {
  const at = (x) => makePlan({ analysis: none, sessions: [], drills: list(), byName: byName(), ...x });
  const drill = (p) => p.steps.find((s) => s.kind === "drill")?.drill;
  assert.ok(SURE.has(drill(at({}))));
  assert.ok(SURE.has(drill(at({ wish: { topic: "bb-defence", at: 1, name: "defending the big blind" } }))));
  const own = at({ wish: { topic: "four-bet", at: 1, name: "4-bet pots" } });
  assert.equal(own.topic, "four-bet");
  assert.equal(drill(own), "4bet-pots"); // the one of its two drills that practice deals
  const old = { ...at({}), steps: [{ id: "drill", kind: "drill", drill: "big-opens", goal: 10, min: 10 }] };
  assert.match(outdated(old, { analysis: none, sessions: [], drills: list(), byName: byName(), shut: drills.closed() }) || "", /practice deals none of these spots for now/); // closed since 1 January 2027
  assert.match(outdated({ ...old, steps: [{ ...old.steps[0], drill: "mw-bet" }] }, { analysis: none, sessions: [], drills: list(), byName: byName(), shut: drills.closed() }) || "", /sure of/);
  for (const t of TOPICS) {
    const l = { d: t.drills[0], g: "blunder", a: 0, f: [0, 100], acts: ["f", "c"], s: 0, t: 1, k: "pf|f f f r2.5 f", l: 1, c: [0, 5] };
    const r = lookBack([l], { drills: list() });
    assert.ok(!r.drill || SURE.has(r.drill), r.drill);
  }
});

test("a quiz on an idea takes its sure drills, and one asked for by name is dealt", async () => {
  for (let i = 0; i < 4; i++) {
    const { d } = await quiz.make("bb-defence", Array.from({ length: i }, () => ({ right: null, q: {} })));
    assert.equal(d.drill, "bb-defend");
  }
  const own = topic("threebet").drills.filter((x) => SURE.has(x));
  const { drill } = (await quiz.make("threebet", [])).d;
  assert.ok(own.length > 0 && own.includes(drill), `its own sure drills are ${own}, asked was ${drill}`);
  const { d } = await quiz.make("four-bet", []);
  assert.equal(d.drill, "4bet-pots");
});

test("a weakness in spots that practice holds back is named, not denied", () => {
  const l = { id: "multi-pair", title: "Putting too much money in with one pair when several players are in", topic: "multiway", drill: "mw-bet", weight: 5, sure: "sure", detail: "" };
  const at = (leaks) => makePlan({ analysis: { ...none, leaks }, sessions: [], drills: list(), byName: byName() });
  const p = at([l]);
  assert.match(p.why, /point to putting too much money in with one pair/);
  assert.match(p.why, /turn on Every kind of spot in Settings/);
  assert.equal(p.leak, null, "it is not the week's work");
  assert.doesNotMatch(at([]).why, /point to/);
});

test("an early sign is something to watch, never a weakness", () => {
  const l = { id: "facing-fold-river", title: "Folding too much to bets on the river", topic: "river-call", drill: "river-call", weight: 5, sure: "early", detail: "Facing a bet on the river you folded 9 of 12 hands. That is an early sign, and those often turn out to be chance.", fix: "x" };
  const p = makePlan({ analysis: { ...none, signs: [l] }, sessions: [], drills: list(), byName: byName() });
  assert.match(p.why, /^Worth watching, but not proven: folding too much/);
  assert.equal(p.early, true);
  assert.equal(p.why.match(/chance/g).length, 1, "said once");
  assert.doesNotMatch(makePlan({ analysis: { ...none, leaks: [{ ...l, sure: "sure", detail: "You folded." }] }, sessions: [], drills: list(), byName: byName() }).why, /watching|chance/);
});

test("a sign that proves real changes the plan's words, not the week's work", async () => {
  const { nextPlan, focusesOf } = await load("tutor-plan.js");
  const l = { id: "facing-fold-river", title: "Folding too much to bets on the river", topic: "river-call", drill: "river-call", weight: 5, sure: "early", detail: "You folded 9 of 12.", fix: "Work out the price." };
  const at = (o, now) => ({ analysis: { ...none, hands: 100, ...o }, sessions: [], drills: list(), byName: byName(), now });
  const old = { ...nextPlan(null, at({ signs: [l] }, 1000)), ticked: { study: 5 }, answers: 0 };
  assert.deepEqual([old.early, focusesOf(old).length], [true, 0]);
  const x = at({ leaks: [{ ...l, sure: "sure" }] }, 2000);
  const p = nextPlan(old, x, outdated(old, x));
  assert.match(p.note, /call it a weakness/);
  assert.match(p.why, /^Folding too much/);
  assert.deepEqual([p.early, p.made, p.ticked, p.past], [undefined, 1000, { study: 5 }, []]);
  assert.deepEqual(focusesOf(p).map((f) => [f.id, f.at]), [["facing-fold-river", 2000]], "the re-test counts from the day it was proven");
  assert.equal(outdated(p, x), null);
});
