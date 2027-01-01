// Flops solved for practice: the file format, new suits, any seats and stacks, and hands played on to the river.
import { allow } from "../flops/solved.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";

allow();
install();
/** A disk that opens and lists what it has, but is too full to write to. */
const later = (o, k) => (setTimeout(() => o[k]?.()), o);
globalThis.indexedDB = {
  open: () => later({ result: { transaction: (_, mode) => {
    const t = { objectStore: () => ({ getAll: () => ({ result: [] }), get: () => ({ result: undefined }), put() {}, delete() {} }) };
    return later(t, mode === "readwrite" ? "onabort" : "oncomplete");
  } } }, "onsuccess"),
};
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const P = await import("../../web/js/flop-pool.js");
const D = await import("../../web/js/drills.js");
const M = await import("../../web/js/model.js");
const T = await import("../../web/js/tree.js");
const { COMBOS, combo, parse, name } = await import("../../web/js/cards.js");
after(stopWorkers);
const near = (a, b, tol, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);


test("flops that differ only in suits share a name", () => {
  assert.equal(P.canon("Kd8c5h"), P.canon("5sKh8d"));
  assert.equal(P.canon("KdQd5h"), P.canon("KsQs5c"));
  assert.notEqual(P.canon("KdQd5h"), P.canon("KdQh5d"));
  const seen = new Set();
  for (let i = 0; i < 200; i++) assert.match(P.anyBoard(), /^([2-9TJQKA][cdhs]){3}$/);
  for (let i = 0; i < 1000; i++) seen.add(P.recolour({ line: ["f", "f", "f", "r2.5", "f", "c"], board: "Kd8c5h", id: "x" }).board);
  assert.equal(seen.size, 24);
});

test("which pots have a 3-bet from a blind", () => {
  const wide = (m) => P.MATCHUPS.find((x) => x.match === m).wide;
  assert.deepEqual(["btn-bb", "btn-co3", "sb-btn3", "bb-btn3", "bb-sb3", "co-btn4", "sb-bb-limp"].map(wide), [false, false, true, true, true, false, false]);
  for (const m of P.MATCHUPS) assert.equal(m.seats.length, 2, m.match);
  assert.equal(P.blindThreeBet("f f f r2.5 f r11 r24 c".split(" ")), true);
});

test("a stored flop in other suits is the same problem", async () => {
  const [lib] = (await T.libraryIndex());
  const e = P.recolour(lib, () => 0.6);
  assert.notEqual(e.board, lib.board);
  assert.ok(P.onHand(e), "the library has it in other suits");
  const [a, b] = await Promise.all([T.openFlop(lib.id), P.openBook(e)]);
  for (const steps of [[], [0], [0, 1]]) {
    const [x, y] = await Promise.all([a.node(steps), b.node(steps)]);
    assert.deepEqual(y.acts, x.acts);
    x.mix.forEach((m, i) => near(y.mix[i], m, 1e-6));
    near(y.ev, x.ev, 1e-6);
    assert.equal(y.hands.size, x.hands.size);
    for (const c of y.hands.keys()) assert.ok(!COMBOS[c].some((q) => y.board.includes(q)));
  }
});

test("every matchup reaches the flop with two players", async () => {
  for (const m of P.MATCHUPS) {
    const line = await P.lineFor(m);
    assert.ok(line, m.match);
    const e = await P.entryFor(line, 100, "Kd8c5h");
    assert.deepEqual([e.seats, e.pot_type], [m.seats, m.pot_type], m.match);
    const again = await P.flopOf(e.id);
    assert.deepEqual(again, e);
  }
  const short = await P.lineFor(P.MATCHUPS[0], 40);
  assert.equal((await P.entryFor(short, 40, "Kd8c5h")).stack < 40, true);
});

test("a flop solved here deals decisions, is replayed and played on", { timeout: 400000 }, async () => {
  // The smallest pot there is, so that the solver is done soon.
  const m = P.MATCHUPS.find((x) => x.match === "co-btn4");
  const e = await P.entryFor(await P.lineFor(m), 100, "Kd8c5h");
  const kept = await P.solveFlop(e);
  assert.ok(kept.exploit <= P.WORST && kept.root.mix.length === kept.root.acts.length);
  assert.equal(P.kept().length, 1);
  assert.ok(P.onHand(P.recolour(e)));
  const drill = D.customDrill({ name: "x", street: "flop", pot: ["4bet"], hero: ["BTN"], villain: ["CO"], facing: "bet" });
  assert.ok(drill.quick);
  for (let i = 0; i < 12; i++) {
    const d = await drill.make({});
    assert.equal(d.title, "BTN vs CO, 4-bet pot");
    assert.ok(d.toCall > 0 && !d.wide && d.exploit > 0);
    const a = JSON.parse(JSON.stringify(M.attempt(d, 1)));
    const again = await D.replay(a);
    assert.deepEqual([again.key, again.sig, again.freq, again.ev, again.history], [d.key, d.sig, d.freq, d.ev, d.history]);
    assert.match(D.cardId(a), /^[A-Za-z0-9_-]{1,120}$/);
  }
  const s = await D.similar(M.attempt(await drill.make({}), 1), {});
  assert.equal(s.title, "BTN vs CO, 4-bet pot");
  // On from a call: the turn and the river come, no card twice, and the money adds up.
  let d;
  do d = await drill.make({}); while (d.freq[d.acts.findIndex((x) => x.t === "c")] < 0.5);
  const hand = D.playOn(d);
  let state = await hand.act(d.acts.findIndex((x) => x.t === "c"));
  let streets = 1;
  while (state.decision) {
    const q = state.decision;
    assert.deepEqual(q.hero.cards, d.hero.cards);
    assert.deepEqual(q.board.slice(0, 3), d.board);
    assert.equal(new Set([...q.board, ...q.hero.cards]).size, q.board.length + 2);
    assert.ok(q.street >= streets);
    streets = q.street;
    state = await hand.act(q.acts.findIndex((x) => x.t === "x" || x.t === "c"));
  }
  hand.stop();
  assert.equal(new Set([...state.board, ...state.villain, ...d.hero.cards]).size, state.board.length + 4);
  if (state.over === "showdown") assert.equal(state.board.length, 5);
  assert.ok(state.net >= -100 && state.net <= 101.5); // both blinds folded and are there to be won
  // The house takes its share, as it does in the solver: 5% of the pot, at most 4 bb.
  assert.ok(Math.abs(state.rake - Math.min(4, state.pot * 0.05)) < 1e-9 && state.rake > 0);
  if (state.won === 0) assert.ok(state.net < 0);
  if (state.won === 0.5) assert.ok(state.net < 1.5, "a split pot does not give back the rake");
});

test("specs after the flop: any two seats, boards and stacks, and what is not there", () => {
  const ok = (s) => D.validateSpec({ name: "x", street: "flop", ...s });
  assert.match(ok({ hero: ["HJ"], villain: ["BB"], texture: ["monotone"], stacks: [60] }).error, /No flop like that is solved yet/);
  assert.deepEqual(ok({ pot: ["4bet"], hero: ["BTN"], villain: ["BB"] }).spec.hero, ["BTN"]);
  assert.equal(ok({ stacks: [100] }).spec.stacks, undefined);
  assert.match(ok({ stacks: [10] }).error, /between 20 and 200/);
  assert.match(ok({ hero: ["SB"], villain: ["UTG"], pot: ["limped"] }).error, /no pot like that/);
});

test("flops solved in one visit stay when the device refuses to store them", async () => {
  const [lib] = await T.libraryIndex();
  const solved = await T.openFlop(lib.id);
  await solved.node([]);
  // Every pot gets the answer of the stored flop at once: what counts here is what is kept of it.
  const quickly = async (tree) => {
    solved.stored?.forEach((v, k) => tree.stored?.set(k, v));
    await solved.node([]);
    solved.cache.forEach((v, k) => tree.cache.set(k, v));
    return { exploit: 0.004, acts: [], mix: [], ev: 0 };
  };
  const depths = [101, 102, 103, 104, 105, 106, 107, 108];
  const made = [];
  for (const depth of depths) {
    const e = { ...(await P.flopOf(P.recolour(lib).id)), depth, id: `f:${lib.line.join("-")}:${depth}:${lib.board}`, board: lib.board, live: true };
    made.push(await P.solveFlop(e, quickly));
  }
  for (const e of made) await P.openBook(e);
});

test("a board rests until a third of all boards have been dealt since", () => {
  const all = ["Kd8c5h", "9s8s6d", "Ah7h2c", "7c5d2h", "QdTc3h", "Jc6d4s"].map((board) => ({ board }));
  const left = (...seen) => all.filter(D.unseen(all, seen)).map((e) => e.board);
  assert.equal(left().length, 6);
  // In other suits, and in another pot, it is the same board.
  assert.deepEqual(left("btn-bb-Ks8d5c"), ["9s8s6d", "Ah7h2c", "7c5d2h", "QdTc3h", "Jc6d4s"]);
  assert.deepEqual(left("Kd8c5h", "9s8s6d", "Ah7h2c"), ["Kd8c5h", "7c5d2h", "QdTc3h", "Jc6d4s"]);
  // Boards of other pots, and one dealt twice, do not count.
  assert.deepEqual(left("Kd8c5h", "9s8s6d", "9h8h6d", "AsKsQs"), ["Ah7h2c", "7c5d2h", "QdTc3h", "Jc6d4s"]);
});

test("a missed hand does not come back as itself in other suits", async () => {
  const { parse } = await import("../../web/js/cards.js");
  const same = (hand, board, hand2, board2) => P.sameQuestion({ hero: { cards: parse(hand) }, board: parse(board) }, { c: parse(hand2), b: parse(board2) });
  assert.ok(same("AsKd", "Qh7c2s", "AsKd", "Qh7c2s"));
  assert.ok(same("AhKd", "Qh7c2s", "AsKd", "Qh7c2s"), "another ace of the same rank");
  assert.ok(same("AhKd", "7dQc2s", "AsKd", "Qh7c2s"), "the board in other suits, and in another order");
  assert.ok(!same("AhKh", "Qh7c2s", "AsKd", "Qh7c2s"), "suited is another hand");
  assert.ok(!same("AhKd", "Qh7h2s", "AsKd", "Qh7c2s"), "two of a suit are another board");
  assert.ok(!same("AhKd", "Qh7c3s", "AsKd", "Qh7c2s"));
  assert.ok(same("9h8h", "Qh7c2s5d", "9s8s", "Qs7c2h5d"));
  assert.ok(!same("9h8h", "Qh7c2s5d", "9s8s", "Qh7c5s2d"), "the turn is another card");
  assert.ok(!same("9h8h", "Qh7c2s", "9h8h", "Qh7c2s5d"), "nor is a turn a flop");
  assert.ok(!same("9h8h", "", "9h8h", ""), "before the flop seat and price decide, not the board");
});
