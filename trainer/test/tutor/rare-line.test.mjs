// A line the solver seldom takes: hardly worked out, so nothing after it is graded, whoever asks (Practice, Play, own hands, Study, the tutor).
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards, decision, drills, load, model, stop } from "./app.mjs";
const { NodeView, Tree } = await load("tree.js");
const bot = await load("playbot.js");
const { because } = await load("because.js");
const { combo, parse } = cards;
const { counts, doubtful, grade } = model;
after(stop);

const range = (l) => { const r = new Float32Array(1326); l.forEach(([c, w]) => (r[combo(...parse(c))] = w)); return r; };
/** A river where the first player almost never bets, answered by hand: the figures say "call", by far. */
function river(bets) {
  const t = new Tree({ ranges: [range([["AhKd", 1], ["9h8h", 1]]), range([["QsQd", 1]])], board: parse("Td7c2s5h3c"), pot: 10, stacks: [50, 50] });
  const q = (acts, l) => ({ acts, hands: new Map(l.map(([c, freq, ev]) => [combo(...parse(c)), { freq, ev }])) });
  const root = { ...t.start, bets: [0, 0], board: t.board };
  const v = t.keep("", root, { player: 0, ...q([{ t: "x" }, { t: "b", to: 5 }], [["AhKd", [1 - bets, bets], [1, 0]], ["9h8h", [1 - bets, bets], [1, 0]]]) }, { exploit: 0.001 });
  return t.keep("1", { ...v.after(1), reach: v.reachAfter(1), board: t.board }, { player: 1, ...q([{ t: "f" }, { t: "c" }], [["QsQd", [0, 1], [0, 8]]]) }, { exploit: 0.001 });
}
const asked = (v) => ({ street: 3, pot: v.pot, toCall: v.toCall, acts: v.acts, freq: [0, 1], ev: [0, 8], exploit: v.exploit, view: v, seats: [0, 1].map((i) => ({ stack: v.stacks[i], bet: v.bets[i] })), hero: { seat: 1, cards: parse("QsQd") } });

test("after an action taken 1% of the time nothing is graded, after one taken 12% it is", () => {
  const [seldom, usual] = [0.01, 0.12].map((x) => asked(river(x)));
  assert.ok(Math.abs(seldom.view.rare - 0.01) < 1e-6);
  for (const i of [0, 1]) {
    assert.equal(grade(seldom, i).grade, "unsure");
    assert.ok(!counts(grade(seldom, i)) && doubtful(seldom, i));
  }
  assert.equal(grade(usual, 0).grade, "blunder");
  assert.equal(grade(usual, 1).grade, "best");
});
test("a rare step stays rare on what follows, and a rebuilt node is told the same", () => {
  const t = new Tree({ ranges: [range([["AhKd", 1]]), range([["QsQd", 1]])], board: parse("Td7c2s"), pot: 10, stacks: [50, 50] });
  const at = (mix) => ({ acts: [{ t: "x" }, { t: "b", to: 5 }], player: 0, hands: new Map([[combo(...parse("AhKd")), { freq: mix, ev: [0, 0] }]]) });
  const from = { ...t.start, bets: [0, 0], board: t.board };
  t.keep("", from, at([0.99, 0.01]), {});
  t.keep("1", from, at([0.5, 0.5]), {});
  assert.ok(Math.abs(t.keep("1.0.5h", { ...from, board: parse("Td7c2s5h") }, at([1, 0]), {}).rare - 0.01) < 1e-6);
  assert.equal(t.keep("0.5h", { ...from, board: parse("Td7c2s5h") }, at([1, 0]), {}).rare, 0.99);
});
test("the text under it says so in plain words and explains nothing by the figures", () => {
  const d = asked(river(0.01));
  d.meet = { foe: "Seat 1", bets: [], need: 0.25, equity: 0.9, river: true, later: false };
  assert.match(because(d, 0).lead, /seldom takes this line/);
  assert.match(because(d, 0).lead, /uncertain/);
});
/** The player calls a turn with a hand that almost never calls there; then the opponent bets the river as usual. `foe`: [[hand, weight now, weight then]]. */
function called(foe, { bet = 5, mine = "QsQd", foeRare = 1, street = 3, ev = 8, raise = false } = {}) {
  const now = range(foe.map(([c, w]) => [c, w])), then = range(foe.map(([c, , w]) => [c, w]));
  const acts = [{ t: "f" }, { t: "c" }, ...(raise ? [{ t: "r", to: 20 }] : [])];
  const v = { rare: 0.01, seldom: [0.01, foeRare], then: [range([[mine, 1]]), then], reach: [range([[mine, 1]]), now], player: 0, exploit: 0.001, acts, mix: acts.map(() => 0.5) };
  return { street, board: parse("Td7c2s5h3c"), pot: 40 + bet, toCall: bet, acts, freq: ev > 0 ? [0, 1, 0].slice(0, acts.length) : [1, 0, 0].slice(0, acts.length), ev: [0, ev, 1].slice(0, acts.length), exploit: 0.001, view: v, seats: [{ stack: 50, bet: 0 }, { stack: 45, bet }], hero: { seat: 0, cards: parse(mine) } };
}
test("a call that the price settles is graded all the same, and only then", () => {
  // 5 to win 45: one time in ten. Queens beat most of what is there, and still enough if every better hand had stayed and most of the worse had gone.
  const far = called([["AhKd", 1, 1], ["9h8h", 1, 1], ["AsAh", 0.2, 1]]);
  assert.equal(grade(far, 0).grade, "blunder");
  assert.equal(grade(far, 1).grade, "best");
  assert.ok(doubtful(far), "nothing to deal on purpose");
  // The same shares now, but there were far more better hands before the doubt began: they may be here as well.
  const near = called([["AhKd", 0.1, 1], ["AsAh", 0.05, 1], ["KsKh", 0.05, 1]]);
  assert.equal(grade(near, 0).grade, "unsure");
  // The other player did something rare too, or it is not the river: nobody knows what they hold, or what comes.
  assert.equal(grade(called([["AhKd", 1, 1], ["AsAh", 0.2, 1]], { foeRare: 0.02 }), 0).grade, "unsure");
  assert.equal(grade(called([["AhKd", 1, 1], ["AsAh", 0.2, 1]], { street: 2 }), 0).grade, "unsure");
  // With a raise left the fold is wrong, and whether the call is right is open.
  const more = called([["AhKd", 1, 1], ["AsAh", 0.2, 1]], { raise: true });
  assert.equal(grade(more, 0).grade, "blunder");
  assert.deepEqual([1, 2].map((i) => grade(more, i).grade), ["unsure", "unsure"]);
});
test("a call that loses against any range is wrong too", () => {
  const d = called([["AhAs", 1, 1], ["KsKh", 1, 1], ["9h8h", 0.02, 0.02]], { bet: 30, mine: "6s6d", ev: -20 });
  assert.equal(grade(d, 1).grade, "blunder");
  assert.equal(grade(d, 0).grade, "best");
  assert.equal(grade(called([["AhAs", 1, 1], ["9h8h", 0.02, 1]], { bet: 30, mine: "6s6d", ev: -20 }), 1).grade, "unsure", "they may still have every bluff they began with");
});
test("top pair at 14% on a line the solver seldom takes: the fold is called wrong", async () => {
  const d = await decision("btn-bb4-Kd8c5h|0.1.1.2s.0.1.1.3h.0.1", "AhKh");
  await drills.rangeEquity(d);
  assert.ok(d.view.rare < 0.05 && d.view.seldom[1 - d.view.player] >= 0.05);
  assert.equal(grade(d, 0).grade, "blunder");
  assert.match(because(d, 0).lead, /two out of three of the worse ones/);
});
test("three or more players are judged by their own table", () => {
  assert.ok(!model.offLine({ ...asked(river(0.01)), limits: [1, 1] }));
});
test("Play works out from both ranges how seldom a line is taken", () => {
  const hand = (w, f) => [0, w, f];
  // The player bets 60%, the opponent raises with 1 of 100, the player goes on.
  const nodes = [{ chosen: 1, hands: [hand(10, [0.4, 0.6])], foe: [[1, 100]] }, { chosen: 0, hands: [hand(6, [1, 0])], foe: [[1, 1]] }, { chosen: 0, hands: [hand(6, [1, 0])], foe: [[1, 1]] }];
  assert.deepEqual(bot.rarity(nodes, 100).map((x) => Math.round(x * 100) / 100), [1, 0.01, 0.01]);
  assert.equal(bot.rarity([{ chosen: 0, hands: [], foe: [[1, 2]] }], 40)[0], 0.05);
});
test("Play: a river bet that is almost never made is not graded, a usual one is", async () => {
  const board = "Td7c2s5h3c";
  const all = cards.COMBOS.map((_, c) => c).filter((c) => !cards.COMBOS[c].some((x) => parse(board).includes(x)));
  const mine = parse("QsQd");
  for (const [weight, want] of [[0.01, "unsure"], [0.4, "best"]]) {
    const x = { street: 3, at: 1, state: "wait", did: "c", d: { street: 3, hero: { cards: mine, seat: 1 }, board: parse(board), pot: 15, toCall: 5, seats: [{ bet: 5, stack: 45 }, { bet: 0, stack: 50 }] } };
    const spot = { street: 3, from: 0, seats: [0, 1], known: true, req: { board, hero: 1, ranges: [all.map((c) => [c, 1]), [[combo(...mine), 1]]] } };
    const solve = async () => ({ exploit: 0.001, nodes: [{ at: 1, chosen: 1, acts: [{ t: "f" }, { t: "c" }], hands: [[combo(...mine), 1, [0, 1], [0, 8]]], foe: all.map((c) => [c, weight]) }] });
    await bot.gradeSpot({ h: { log: [{ street: 3, t: "b", to: 500 }, { street: 3, t: "c" }] }, hero: 1 }, spot, [x], solve, NodeView);
    assert.equal(x.state, "graded", x.why);
    assert.equal(x.grade, want);
    assert.equal(/seldom takes/.test(x.why), want === "unsure");
  }
});
