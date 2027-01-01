// node --test "trainer/test/play/*.test.mjs"   Bots stay legal and honest; the player's decisions get sound grades.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { deal, act, alive, legal, pot, publicLog, fromToken, shuffled, toChips, finalStacks } from "../../web/js/dealer.js";
import * as bot from "../../web/js/playbot.js";
import { NodeView, libraryIndex, openFlop } from "../../web/js/tree.js";
import { parse, names, classOf, COMBOS } from "../../web/js/cards.js";
import { counted, load, seeded } from "./engine.mjs";
import { install, stopWorkers } from "../core/shim.mjs";

install();
after(stopWorkers);

const call = await load();
const KINDS = ["balanced", "station", "nit", "maniac", "quick"];
const table = (h, hero = 0, id = "t") => ({ id: id + Math.random(), seed: 7, h, hero, notes: [], spots: [] });

/** A deck that deals these cards: hole cards by seat, then the board. */
function stacked(holes, board, r = seeded(1)) {
  const used = [...holes.flat(), ...board].filter((c) => c !== null);
  const rest = shuffled(r).filter((c) => !used.includes(c));
  return [...holes.flat(), ...board].map((c) => c ?? rest.pop()).concat(rest);
}

test("bots only ever make legal moves and never fold for free, whatever happens around them", () => {
  const r = seeded(21);
  let moves = 0;
  for (let k = 0; k < 260; k++) {
    const n = 2 + Math.floor(r() * 5);
    const h = deal(Array.from({ length: n }, () => (r() < 0.3 ? 200 + Math.floor(r() * 3000) : 10000 + Math.floor(r() * 12000))), { deck: shuffled(r) });
    const g = table(h);
    while (!h.done) {
      const l = legal(h);
      if (r() < 0.35) {
        // Somebody strange at the table, to get bots into odd spots.
        const x = r();
        act(h, x < 0.4 && l.canRaise ? { to: l.minTo + Math.floor(r() * r() * (l.maxTo - l.minTo)) } : l.toCall ? (x < 0.6 ? "f" : "c") : "x");
        continue;
      }
      const a = call(bot.askSeat(g, h.toAct, KINDS[Math.floor(r() * KINDS.length)], 15)).act;
      moves++;
      if (a === "f") assert.ok(l.canFold, "folded for free");
      else if (a === "x") assert.equal(l.toCall, 0);
      else if (a === "c") assert.ok(l.toCall > 0);
      else {
        assert.ok(l.canRaise || a === undefined, `${a} when raising is closed: ${publicLog(h)}`);
        const to = toChips(parseFloat(a.slice(1)));
        assert.ok(to >= l.minTo && to <= l.maxTo, `${a} outside ${l.minTo}..${l.maxTo}`);
      }
      act(h, fromToken(h, a));
    }
    assert.equal(finalStacks(h).reduce((a, b) => a + b, 0) + h.result.rake, h.start.reduce((a, b) => a + b, 0));
  }
  assert.ok(moves > 700, `${moves} moves`);
});

test("a bot is told nothing about other hands or cards to come", () => {
  const r = seeded(4);
  const h = deal(Array(6).fill(10000), { deck: shuffled(r) });
  while (h.street < 1 && !h.done) act(h, legal(h).toCall ? "c" : "x");
  const g = { ...table(h), id: "same" };
  const seat = h.toAct;
  const one = JSON.stringify(bot.askSeat(g, seat, "balanced", 20));
  const other = structuredClone(h);
  const left = shuffled(r).filter((c) => !h.board.includes(c) && !h.holes[seat].includes(c));
  other.holes = other.holes.map((x, p) => (p === seat ? x : [left.pop(), left.pop()]));
  other.deck = [...h.board, left.pop(), left.pop()];
  assert.equal(JSON.stringify(bot.askSeat({ ...g, h: other }, seat, "balanced", 20)), one);
});

test("a stored flop is found in other suits, and grades and ranges come out in the real ones", async () => {
  const index = await libraryIndex();
  const entry = index[0];
  const swap = (c) => (c & ~3) | [2, 3, 1, 0][c & 3];
  const flop = parse(entry.board).map(swap).reverse();
  const holes = Array.from({ length: 6 }, () => [null, null]);
  const tree = await openFlop(entry.id);
  const root = await tree.node([]);
  // Any hand the big blind really gets here with, once per suit pattern.
  const held = [...root.hands.keys()].find((c) => COMBOS[c][0] % 4 !== COMBOS[c][1] % 4);
  holes[entry.seats[0]] = COMBOS[held].map(swap);
  const h = deal(Array(6).fill(10000), { deck: stacked(holes, [...flop, null, null]) });
  for (const t of entry.line) act(h, fromToken(h, t));
  assert.equal(h.street, 1);
  const g = table(h, entry.seats[0]);
  const m = bot.matchFlop(h, index);
  assert.equal(m?.entry.id, entry.id);
  const x = bot.note(g, "x");
  act(h, "x");
  act(h, "x");
  const w = await bot.walkFlop(h, m, tree);
  bot.gradeFlop(g, x, w, m, NodeView);
  assert.equal(x.state, "graded");
  assert.deepEqual(x.d.freq, root.at(held).freq);
  // The same flop after slightly bigger raises: bets and values are told in the money that was really bet.
  const big = deal(Array(6).fill(10000), { deck: stacked(holes, [...flop, null, null]) });
  for (const t of entry.line) act(big, fromToken(big, t.length > 1 ? "r" + parseFloat(t.slice(1)) * 1.1 : t));
  const gb = table(big, entry.seats[0]);
  const mb = bot.matchFlop(big, index);
  const xb = bot.note(gb, "x");
  act(big, "x");
  act(big, "x");
  bot.gradeFlop(gb, xb, await bot.walkFlop(big, mb, tree), mb, NodeView);
  const k = xb.d.pot / root.pot;
  assert.ok(k > 1.08 && k < 1.12);
  xb.d.acts.forEach((q, i) => {
    if (q.to && !q.allin) assert.ok(Math.abs(q.to / xb.d.pot - root.acts[i].to / root.pot) < 0.002);
    if (q.allin) assert.ok(Math.abs(q.to - xb.d.seats[xb.d.hero.seat].stack) < 0.02);
    assert.ok(Math.abs(xb.d.ev[i] - root.at(held).ev[i] * k) < 0.02);
  });
  g.known = bot.libraryRanges(w, m);
  const sizes = Object.values(g.known).map((v) => v.length);
  assert.ok(sizes.every((s) => s > 20), String(sizes));
  // The engine takes those ranges over and the next street is played from them.
  const a = call(bot.askSeat(g, h.toAct, "balanced", 60));
  assert.equal(a.from, "solver");
  // Another preflop line does not match.
  const o = deal(Array(6).fill(10000), { deck: stacked(holes, [...flop, null, null]) });
  while (o.street === 0) act(o, legal(o).toCall ? "c" : "x");
  assert.equal(bot.matchFlop(o, index), null);
});

/** Button raises, big blind calls, flop checks through, then `turn` and `river` words are played. */
function toTurn(holes, board) {
  const h = deal(Array(6).fill(10000), { deck: stacked([[null, null], holes[0], [null, null], [null, null], [null, null], holes[1]].map((x) => [...x]), board) });
  for (const t of ["f", "f", "f", "r2.5", "f", "c", "x", "x"]) act(h, fromToken(h, t));
  assert.equal(h.street, 2);
  return h;
}

test("turn and river decisions are graded with sensible values", async () => {
  // The button holds the nuts on the river: folding must cost the whole pot and more.
  const h = toTurn([parse("7c7d"), parse("AsKs")], parse("QsJsTs2d3c"));
  const g = table(h, 5);
  const spots = [];
  const begin = () => spots.push({ ...bot.startSpot(g, call({ ...bot.publicView(g), do: "ranges" }).ranges), known: true }); // as after a stored flop
  begin();
  const play = (t, mine) => {
    if (mine) g.notes.push(bot.note(g, t));
    act(h, fromToken(h, t));
  };
  play("x");
  play("x", true);
  begin();
  play("b4");
  const before = pot(h) / 100;
  play("f", true);
  for (const s of spots) await bot.gradeSpot(g, s, g.notes, async (q) => call({ ...q, ms: 20000 }), NodeView);
  const [turn, river] = g.notes;
  assert.equal(turn.state, "graded", turn.why);
  assert.equal(river.state, "graded", river.why);
  assert.ok(["mistake", "blunder"].includes(river.grade));
  assert.equal(river.d.ev[0], 0);
  assert.ok(river.loss >= before * 0.94 - 0.01, `${river.loss} of ${before}`);
  // Frequencies add up, the view agrees with the decision, and both ranges are there.
  for (const x of g.notes) {
    assert.ok(Math.abs(x.d.freq.reduce((a, b) => a + b, 0) - 1) < 0.01);
    assert.equal(x.d.freq.length, x.d.acts.length);
    assert.ok(x.d.view.reach.every((r) => r.some((w) => w > 0)));
    const a = bot.toAttempt(x, g.id);
    assert.ok(JSON.stringify(a).length < 900 && a.g === x.grade && a.d === "play");
  }
});

test("turns and rivers with several players are graded once they are settled, and not before", async () => {
  // Limped three ways. On the river the button has the nuts and folds them to a bet and a call.
  const h = deal(Array(6).fill(10000), { deck: stacked([parse("QdQh"), parse("7c6c"), [null, null], [null, null], parse("8d7d"), parse("AsKs")], parse("QsJsTs2d3c")) });
  for (const t of ["f", "f", "f", "c", "c", "x", "x", "x", "x"]) act(h, fromToken(h, t));
  const g = table(h, 5);
  const many = () => {
    assert.ok(bot.canCrowd(g));
    const s = bot.startCrowd(g, call({ ...bot.publicView(g), do: "ranges" }).ranges);
    assert.equal(s.req.seats.length, 3);
    g.spots.push({ ...s, known: true }); // as if the flop were stored
  };
  const play = (t) => (h.toAct === 5 && g.notes.push(bot.note(g, t)), act(h, fromToken(h, t)));
  many();
  ["x", "x", "x"].forEach(play);
  many();
  ["b3", "c", "f"].forEach(play);
  assert.equal(bot.canCrowd(g), false, "only from the beginning of a street");
  const ask = async (q) => call(q);
  await bot.gradeCrowd(g, g.spots[0], g.notes, ask, 1);
  await bot.gradeCrowd(g, g.spots[1], g.notes, ask, 60000);
  const [turn, river] = g.notes;
  const { DOUBT, CHECKING } = await import("../../web/js/multiway-lib.js");
  assert.equal(turn.state, "none");
  assert.match(turn.why, DOUBT.device[2][3] === null ? new RegExp(CHECKING) : /^Not graded: .* did not get far enough/);
  assert.equal(river.state, "graded", river.why);
  assert.equal(river.grade, "blunder");
  assert.equal(river.d.ev[0], 0);
  assert.ok(river.loss > pot(h) / 100 * 0.9, `${river.loss}`);
  assert.equal(river.d.limits.length, river.d.acts.length);
  assert.match(river.d.multi.exact(), /Solved on this device/);
  assert.doesNotMatch([...river.d.multi.facts(), ...river.d.multi.why(river.i).lines, river.d.multi.hint()].join(" "), /NaN|undefined|Infinity/);
  assert.ok(JSON.stringify(bot.toAttempt(river, g.id)).length < 900);
});

test("a street with too many players to grade is not even solved, and says so", async () => {
  const { DOUBT } = await import("../../web/js/multiway-lib.js");
  const h = deal(Array(6).fill(10000), { deck: stacked([parse("QdQh"), parse("7c6c"), [null, null], [null, null], parse("8d7d"), parse("AsKs")], parse("QsJsTs2d3c")) });
  for (const t of ["f", "f", "c", "c", "c", "x", "x", "x", "x", "x"]) act(h, fromToken(h, t));
  const g = table(h, 5);
  g.spots.push({ ...bot.startCrowd(g, call({ ...bot.publicView(g), do: "ranges" }).ranges), known: true });
  assert.equal(g.spots[0].req.seats.length, 4);
  for (const t of ["x", "x", "x", "x"]) (h.toAct === 5 && g.notes.push(bot.note(g, t)), act(h, fromToken(h, t)));
  const was = DOUBT.device[2][4];
  try {
    DOUBT.device[2][4] = null;
    let asked = 0;
    await bot.gradeCrowd(g, g.spots[0], g.notes, async () => asked++, 1000);
    assert.equal(asked, 0);
    assert.deepEqual([g.notes[0].state, g.notes[0].why], ["none", bot.TOO_MANY]);
  } finally {
    DOUBT.device[2][4] = was;
  }
});

test("after a flop that is not stored a turn is shown as an estimate and not graded; with several players it is not even solved", async () => {
  const { HINT_SAY } = await import("../../web/js/model.js");
  const h = toTurn([parse("7c7d"), parse("AsKs")], parse("QsJsTs2d3c"));
  for (const known of [false, true]) {
    const k = JSON.parse(JSON.stringify(h));
    const g = table(k, 5);
    const spot = bot.startSpot(g, call({ ...bot.publicView(g), do: "ranges" }).ranges);
    assert.equal(spot.known, false);
    g.spots.push({ ...spot, known });
    act(k, fromToken(k, "b4"));
    g.notes.push(bot.note(g, "f"));
    act(k, fromToken(k, "f"));
    await bot.gradeSpot(g, g.spots[0], g.notes, async (q) => call({ ...q, ms: 20000 }), NodeView);
    const x = g.notes[0];
    const a = bot.toAttempt(x, g.id);
    if (known) {
      assert.deepEqual([x.grade, x.hint, a.g, a.x.rg, a.hint], ["blunder", undefined, "blunder", 1, undefined], "a royal flush was folded");
      continue;
    }
    assert.deepEqual([x.state, x.grade, x.loss, x.hint, x.why], ["graded", "unsure", null, true, HINT_SAY]);
    assert.ok(x.d.freq[0] < 0.01, "the figures are there");
    assert.deepEqual([a.g, a.l, a.x.rg, a.hint], ["unsure", null, undefined, 1]);
  }
  const m = deal(Array(6).fill(10000), { deck: stacked([parse("QdQh"), parse("7c6c"), [null, null], [null, null], parse("8d7d"), parse("AsKs")], parse("QsJsTs2d3c")) });
  for (const t of ["f", "f", "f", "c", "c", "x", "x", "x", "x"]) act(m, fromToken(m, t));
  const g = table(m, 5);
  g.spots.push(bot.startCrowd(g, call({ ...bot.publicView(g), do: "ranges" }).ranges));
  for (const t of ["x", "x", "x"]) (m.toAct === 5 && g.notes.push(bot.note(g, t)), act(m, fromToken(m, t)));
  await bot.gradeCrowd(g, g.spots[0], g.notes, () => assert.fail("nothing is solved"), 1000);
  assert.deepEqual([g.notes[0].state, g.notes[0].why], ["none", bot.CROWD_HINT]);
});

test("a call with exactly known odds is priced correctly", async () => {
  // River, villain all-in, both ranges given: 1 combo that beats us and 1 that loses.
  const r = call({
    op: "table", do: "review", board: "2c3d8h9sKd", pot: 10, stacks: [0, 10], bets: [10, 0], toAct: 1, raises: 1, rake: "none",
    ranges: ["AcAd, 7c6c", "KsQs"], hero: 1, cards: "KsQs", line: ["c"], ms: 500,
  });
  const n = r.nodes[0];
  assert.deepEqual(n.acts.map((a) => a.t), ["f", "c"]);
  // Pot 20 after the bet, call 10: half the time +20, half -10.
  assert.ok(Math.abs(n.hands[0][3][1] - 5) < 0.02, String(n.hands[0][3]));
  assert.ok(n.hands[0][2][1] > 0.99);
});

test("an open to 4 or 5 bb is graded by the chart for big opens, and opens again the same way", async () => {
  const { replay, withAnswer } = await import("../../web/js/drills.js");
  const pf = async (line, opt) => call({ op: "preflop", line, ...opt });
  const line = ["f", "f", "f"];
  const chart = await pf(line, { players: 6, big: true });
  const size = chart.acts.find((x) => x.t === "r").to;
  assert.ok(size > 3.5, "the big size");
  for (const to of [400, 500]) {
    const h = deal(Array(6).fill(10000), { deck: stacked([[null, null], [null, null], [null, null], [null, null], [null, null], parse("AhKd")], []) });
    line.forEach(() => act(h, "f"));
    const x = bot.note(table(h, 5), `r${to / 100}`);
    act(h, { to });
    await bot.gradePreflop(table(h, 5), x, pf);
    assert.equal(x.state, "graded", `${to}: ${x.why}`);
    assert.equal(x.d.acts[x.i].to, size);
    const k = classOf(...parse("AhKd"));
    assert.ok(Math.abs(x.d.freq[x.i] - chart.grid[k][x.d.acts.findIndex((y) => y.t === "r")]) < 0.01);
    const a = bot.toAttempt(x, "h");
    const d = withAnswer(await replay(a), a);
    assert.deepEqual([d.acts.length, d.acts[d.did].to, d.note, d.then], [x.d.acts.length, size, undefined, undefined], "opened again");
  }
});

test("preflop decisions follow the charts, and odd ones are left ungraded", async () => {
  const pf = async (line, opt) => call({ op: "preflop", line, ...opt });
  const open = async (cards, word, size) => {
    const holes = Array.from({ length: 6 }, () => [null, null]);
    holes[2] = parse(cards);
    const h = deal(Array(6).fill(10000), { deck: stacked(holes, []) });
    const g = table(h, 2);
    const x = bot.note(g, word);
    act(h, size ? { to: size } : word);
    return bot.gradePreflop(g, x, pf);
  };
  assert.ok(["mistake", "blunder"].includes((await open("AsAh", "f")).grade));
  assert.equal((await open("AsAh", "r2.5", 250)).grade, "best");
  assert.equal((await open("7s2h", "f")).grade, "best");
  assert.ok(["mistake", "blunder"].includes((await open("AsAh", "c")).grade));
  assert.equal((await open("AsAh", "r40", 4000)).state, "none");
});

test("a raise far from the charts' size grades the choice to raise; after a huge open only clear folds are graded", async () => {
  const pf = async (line, opt) => call({ op: "preflop", line, ...opt });
  const spot = async (before, seat, cards, word) => {
    const holes = Array.from({ length: 6 }, () => [null, null]);
    holes[seat] = parse(cards);
    const h = deal(Array(6).fill(14000), { deck: stacked(holes, []) }); // deeper than that nothing is graded (test/practice/alone.test.mjs)
    before.forEach((a) => act(h, a));
    const g = table(h, seat);
    const x = bot.note(g, word);
    act(h, word.length > 1 ? { to: Math.round(parseFloat(word.slice(1)) * 100) } : word);
    return bot.gradePreflop(g, x, pf);
  };
  // $15 at $1/$2, as an open: the big chart raises to about 4.
  const open = await spot(["f"], 3, "AsAh", "r7.5");
  assert.equal(open.state, "graded", open.why);
  assert.equal(open.grade, "best");
  assert.match(open.why, /raise to 7\.5 bb was graded as 4\.\d bb.*choice to raise, not the size/);
  assert.ok(["mistake", "blunder", "inaccuracy"].includes((await spot(["f"], 3, "7s2h", "r7.5")).grade));
  // The same money from somebody else.
  const fold = await spot(["f", { to: 750 }, "f"], 5, "7s2h", "f");
  assert.equal(fold.grade, "best", fold.why);
  assert.ok(["mistake", "blunder"].includes((await spot(["f", { to: 750 }, "f"], 5, "7s2h", "c")).grade));
  const call99 = await spot(["f", { to: 1200 }, "f"], 5, "QsJs", "c");
  assert.ok(call99.state === "none" ? /much bigger/.test(call99.why) : call99.d.freq[0] >= 0.85);
  const aces = await spot(["f", { to: 1200 }, "f"], 5, "AsAh", "f");
  assert.equal(aces.state, "none");
  assert.match(aces.why, /much bigger/);
});

test("a hand that only one of the two opening charts plays is not graded by either", async () => {
  const pf = async (line, opt) => call({ op: "preflop", line, ...opt });
  const k = classOf(...parse("9h9d"));
  // The charts of the day may agree everywhere, so one is bent for a single hand.
  const bent = async (line, opt) => {
    const x = structuredClone(await pf(line, opt));
    if (opt.big && !line.length) x.grid[k] = x.acts.map((a) => (a.t === "f" ? 1 : 0));
    else if (!line.length) x.grid[k] = x.acts.map((a) => (a.t === "r" && !a.allin ? 1 : 0));
    return x;
  };
  const open = async (cards) => {
    const holes = Array.from({ length: 6 }, () => [null, null]);
    holes[2] = parse(cards);
    const h = deal(Array(6).fill(10000), { deck: stacked(holes, []) });
    const g = table(h, 2);
    const x = bot.note(g, "r5");
    act(h, { to: 500 });
    return bot.gradePreflop(g, x, bent);
  };
  assert.equal((await open("9h9d")).grade, "unsure");
  assert.equal((await open("AhAd")).grade, "best");
});

test("a hand saved as JSON carries on exactly where it was", () => {
  const r = seeded(9);
  for (let k = 0; k < 300; k++) {
    let h = deal(Array(6).fill(10000), { deck: shuffled(r) });
    const moves = [];
    const twin = structuredClone(h);
    while (!h.done) {
      const l = legal(h);
      const a = l.canRaise && r() < 0.2 ? { to: l.minTo } : l.toCall ? (r() < 0.3 ? "f" : "c") : "x";
      moves.push(a);
      act(h, a);
      h = JSON.parse(JSON.stringify(h));
    }
    moves.forEach((a) => act(twin, a));
    assert.deepEqual(h.result.net, twin.result.net);
    assert.ok(alive(h).length >= 1);
  }
});

test("the player's decisions are noted again when a saved hand is opened", async () => {
  const r = seeded(77);
  let n = 0;
  for (let k = 0; k < 60; k++) {
    const h = deal(Array.from({ length: 2 + (k % 5) }, () => 2000 + Math.floor(r() * 9000)), { deck: shuffled(r) });
    const g = table(h, k % h.n);
    while (!h.done && h.log.length < 14) {
      const l = legal(h);
      const x = r();
      const a = x < 0.3 && l.canRaise ? { to: l.minTo + Math.floor(r() * 0.3 * (l.maxTo - l.minTo)) } : l.toCall ? (x < 0.45 ? "f" : "c") : "x";
      if (h.toAct === g.hero) g.notes.push(bot.note(g, a.to ? (h.cur ? "r" : "b") + a.to / 100 : a));
      act(h, a);
    }
    const saved = JSON.parse(JSON.stringify(g));
    const back = bot.renote(saved, g.notes.slice(0, 1).map((x) => x.at));
    n += back.length;
    back.forEach((x, i) => assert.equal(x.counted, i === 0));
    assert.deepEqual(back.map(({ again, counted, ...x }) => x), g.notes);
  }
  assert.ok(n > 60);
});

test("bots beat a caller and a random player", async () => {
  const { match } = await import("./arena.mjs");
  // By a counted clock, so the same match every time, on any computer: every solve gets the fewest rounds the engine allows, as on the slowest
  // phone (64 where hands are dealt out, 12 for a turn or river of two). Against callers with three players: at a table of six the luck is so
  // large that 960 hands came out between 1.8 and 3.7 standard errors, and one run in a few failed.
  // Three-handed it is 2.7 to 3.7. Another engine deals the bots other luck: should this fail then, look at more seeds and longer matches (arena.mjs).
  for (const [foe, players] of [["caller", 3], ["random", 2]]) {
    const m = match(await load({ clock: counted(10) }), { foe, hands: 960, players, ms: 10, seed: 1 });
    assert.ok(m.bb100 > 2 * m.error, `${foe}: ${m.bb100} +- ${m.error}`);
  }
});

test("a slow device gives the bots the time that enough rounds take, at once", () => {
  const { nextPace, paceFor } = bot;
  // 25 rounds in 650 ms on a turn of two: 60 are wanted, so the next one gets 60 / 25 times as long.
  assert.equal(nextPace(650, { street: 2, many: false, iters: 25, exploit: 0.03 }), 1560);
  assert.equal(nextPace(650, { street: 3, many: false, iters: 25, exploit: 0.003 }), 617.5, "it stopped because it was exact, not for time");
  assert.equal(nextPace(650, { street: 1, many: false, iters: 64, exploit: null }), 2600, "never longer than this");
  assert.equal(nextPace(650, { street: 2, many: true, iters: 250, exploit: null }), 1300, "with three players hands are dealt out, which takes more rounds");
  assert.equal(nextPace(560, { street: 1, many: true, iters: 4000, exploit: null }), 550);
  assert.equal(nextPace(900, {}), 900, "nothing was solved");
  assert.deepEqual([paceFor(2600, 2, true), paceFor(2600, 2, false), paceFor(2600, 3, true), paceFor(650, 2, true)], [1300, 2600, 2600, 650]);
});

/** What a balanced bot does with these cards at the end of a line before the flop: {act: share}. */
function plan(line, hand, kind = "balanced") {
  const h = deal(Array(6).fill(10000), {});
  for (const t of line.split(" ")) act(h, /^r/.test(t) ? { to: Math.min(10000, parseFloat(t.slice(1)) * 100) } : t);
  const seat = legal(h).seat;
  const v = call({ op: "table", do: "decide", hand: `u-${line}`, seed: 5, stacks: Array(6).fill(100), log: publicLog(h), seat, cards: hand, kind, ms: 5 });
  const of = (t) => v.mix.filter((x) => x[0][0] === t).reduce((n, x) => n + x[1], 0);
  return { from: v.from, act: v.act, f: of("f"), c: of("c"), r: of("r"), to: v.mix.filter((x) => x[0][0] === "r").map((x) => parseFloat(x[0].slice(1))) };
}
const UNTRAINED = ["c f f f r4 f", "f f c r4 f f", "f c f r4 f f", "c c f f r6 f", "c f f r5 r15 f", "c f f r4 f f r14", "f f c f r4.5 f r14", "f f c r3.5 f f r100", "c f f r4 f f r14 r35", "c f f r12", "r100"];
test("where nobody trained, a bot never folds a big pair or ace-king, and never raises or calls with nothing", () => {
  for (const line of UNTRAINED) {
    for (const hand of ["AsAh", "KsKh", "QsQh", "AsKs", "AsKh"]) {
      const p = plan(line, hand);
      assert.notEqual(p.from, "blueprint", `${line} was not trained`);
      assert.ok(p.f < 0.001 && p.act !== "f", `${hand} after ${line}: folds ${p.f}`);
    }
    for (const hand of ["7s2h", "Ts2h", "8s3h", "6s2h"]) {
      const p = plan(line, hand);
      assert.ok(p.r < 0.03 && p.f > 0.9 && p.act === "f", `${hand} after ${line}: raises ${p.r}, folds ${p.f}`);
    }
  }
});
test("there it plays as after the nearest trained line, with a raise as many times the bet", () => {
  const near = plan("f f f f c r4", "8s8h");
  const p = plan("c f f f r4 f", "8s8h");
  assert.equal(p.from, "akin");
  assert.deepEqual([p.f, p.c, p.r], [near.f, near.c, near.r]);
  const up = plan("c f f f r5 f", "AsAh");
  assert.ok(up.to.some((x) => x >= 15 && x <= 25), `a raise to 5 is raised to ${up.to}`);
});
test("aces are not folded before the flop anywhere, and a trained line is played as trained", () => {
  assert.ok(plan("r2.5 r8 r20 r48", "AsAh").f === 0);
  for (const [line, hand] of [["f f f", "Ks9h"], ["f f f r2.5 f", "7s6s"], ["f f f r2.5 f r10", "AsQh"]]) {
    const p = plan(line, hand);
    assert.equal(p.from, "blueprint");
    const pf = call({ op: "preflop", line: line.split(" "), players: 6, stack: 100 });
    const q = pf.grid[classOf(...parse(hand))];
    pf.acts.forEach((a, i) => assert.ok(a.t === "r" || Math.abs(q[i] - p[a.t]) < 0.002, `${line} ${hand}`));
  }
});
