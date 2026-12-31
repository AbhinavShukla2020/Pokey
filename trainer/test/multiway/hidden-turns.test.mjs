// Turns solved on the device are too rough to show: every way to one is shut, and stored streets and rivers stay open.
// node --test trainer/test/multiway/hidden-turns.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";

const [L, S, MW, R, C, K, D] = await Promise.all(["multiway-lib.js", "multiway-solve.js", "multiway.js", "study-multi-runouts.js", "cards.js", "tutor-spotcard.js", "drills.js"].map(load));
after(stop);
const ix = await L.multiIndex();
const WHY = /not exact enough yet: a player could still win about a tenth of the pot/;
const crowd = ix.filter((x) => x.live > 2);
const free = (pot, k) => C.deckWithout(pot.streets[k].cards).find((c) => !pot.streets.some((s) => s.cards.includes(c)));
const lineTo = (pot, k) => R.quietWay(pot, pot.node(k));

test("the switch is off, and the sentence names the players", () => {
  assert.equal(L.TURNS.shown, false);
  assert.match(L.noTurn(3), /^On turns with three or more players/);
  assert.match(L.noTurn(2), /^On turns in these pots/);
});

test("no pot solves a turn, by itself or as part of a longer way, and the engine is not even asked", async () => {
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    const w = lineTo(pot, 0);
    const card = free(pot, 0);
    const n = pot.streets.length;
    const says = [];
    await assert.rejects(S.solveStreet(pot, 0, w.path, card, { onProgress: () => says.push(1) }), (x) => WHY.test(x.message) && x.ungraded);
    await assert.rejects(S.placeAt(pot, `0.${w.path.join(".")}~${C.name(card)}`), WHY);
    await assert.rejects(S.placeAt(pot, `0.${w.path.join(".")}~${C.name(card)}.0~${C.name(C.deckWithout([...pot.cards, card])[0])}`), WHY, "nor a river behind one");
    assert.equal(await S.keptStreets(pot, 0, w.path), 0);
    assert.deepEqual([pot.streets.length, says.length], [n, 0], e.id);
  }
});

test("one put there all the same is not solved further", async () => {
  const pot = await L.openPot(crowd[0].id);
  const like = { ...pot.streets[1], live: true, settled: true, over: false, times: 1 };
  const fake = { streets: [pot.streets[0], like] };
  assert.equal(S.canGoOn(fake, 1), false);
  L.TURNS.shown = true;
  assert.equal(S.canGoOn(fake, 1), true, "it is the switch that holds it back");
  L.TURNS.shown = false;
});

test("a river after a stored turn is solved as before, and found again by its key", async () => {
  const pot = await L.openPot(crowd[0].id);
  const k = pot.streets.find((s) => s.cards.length === 4).k;
  const w = lineTo(pot, k);
  const card = free(pot, k);
  const n = await S.solveStreet(pot, k, w.path, card, { ms: 60000 });
  assert.equal(pot.streets[n].cards.length, 5);
  assert.ok(pot.streets[n].settled);
  assert.equal((await S.placeAt(pot, pot.node(n).key)).street, 3);
});

test("a kept answer: replay and a similar hand say why, and its card shows no share", async () => {
  const e = crowd[0];
  const pot = await L.openPot(e.id);
  const w = lineTo(pot, 0);
  const card = free(pot, 0);
  const cards = C.deckWithout([...pot.cards, card]).slice(0, 2);
  const a = { t: 1, k: `mw|${e.id}|0.${w.path.join(".")}~${C.name(card)}`, d: "mw-late", s: 2, c: cards, b: [...pot.streets[0].cards, card], p: "BTN", a: 0, acts: ["x", "b3"], f: [37, 63], e: [1, 2], g: "best", l: 0, pot: 9, n: "Three players", np: 3 };
  await assert.rejects(D.replay(a), WHY);
  await assert.rejects(D.similar(a, { now: true }), WHY);
  assert.ok(L.shutTurn(a));
  assert.ok(L.shutTurn({ ...a, k: `mw|${e.id}|1.0` }), "a stored turn neither");
  for (const x of [{ ...a, s: 3 }, { ...a, k: "sr|x|0~2s", np: 2 }]) assert.ok(!L.shutTurn(x), x.k);
  assert.ok(L.shutTurn({ ...a, k: "play|1", here: 1 }), "nor one of the table with several players");
  const q = K.unpack(a);
  const said = K.spotSay(q, 0);
  assert.match(said, WHY);
  assert.doesNotMatch(said, /37|63|EV/);
  const text = K.spotCard(q, { chosen: 0 }).textContent;
  assert.match(text, WHY);
  assert.doesNotMatch(text, /37%|63%|Better/);
});

test("Practice plans no turn to be solved here", () => {
  for (const id of Object.keys(L.CROWD_DRILLS)) assert.ok(!L.gradedStreets(L.CROWD_DRILLS[id], { saw: [3], here: true }).includes(2), id);
  assert.ok(MW.stockMulti);
});

test("looking for the way to the next card leaves the places of a pot as they were", async () => {
  const pot = await L.openPot(crowd[0].id);
  const { path } = lineTo(pot, 0);
  for (let i = 0; i < path.length; i++) assert.deepEqual(pot.node(0, path.slice(0, i)).path, path.slice(0, i));
});

test("stored turns: no decision, no lesson question, no way into one in the tutor; their rivers stay", async () => {
  const T = await load("tutor-spot.js");
  for (const e of ix.filter((x) => x.streets?.length > 1)) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets) for (const n of s.nodes) assert.equal(pot.node(s.k, n.s).veiled, s.cards.length === 4 && s.worst > 0.015, `${e.id} ${s.k}`);
    const t = pot.node(1);
    const figure = new RegExp(`could still win ${(t.held * 100).toFixed(1)}`);
    assert.match(L.turnSay(t), figure);
    const c = [...t.hands.keys()].find((y) => t.reach[t.p][y] > 0.5);
    assert.throws(() => MW.decision(t, C.COMBOS[c]), figure);
    const r = pot.node(2);
    if (r) assert.ok(MW.decision(r, C.COMBOS[[...r.hands.keys()][0]]).freq.length, "the river behind it is a decision as before");
    const spot = await T.findSpot({ decision: { multi: { node: pot.node(0) }, key: `mw|${e.id}|0`, title: "A pot" } });
    await assert.rejects(T.dealCard(spot, pot.streets[1].cards[3]), figure);
  }
});

test("rivers solved here: four players are said to be tried on few, five not at all, three without a remark", () => {
  const say = (many) => L.exactness({ solvedHere: true, settled: true, street: 3, many, gain: 0.01, held: 0.01, start: 10, live: [], ref: 0 });
  assert.doesNotMatch(say(3), /tried|not been measured|graded/);
  assert.match(say(4), /With four only eight rivers were tried, all after the same flop and turn, so nothing is graded/);
  assert.match(say(5), /With five or more, how exact a river is has not been measured, so nothing is graded/);
});
