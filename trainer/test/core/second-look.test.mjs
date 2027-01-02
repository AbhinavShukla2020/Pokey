// A stored answer looked at by the rules of today: a grade may go, none comes that was not there. The same in Progress, in the server's tally, in a run that is
// opened again (whole hands and the daily hands are kept that way) and in My hands.   node --test trainer/test/core/second-look.test.mjs
import "./late-on.mjs"; // its subject is rivers and turns with their grades
import test, { after } from "node:test";
import assert from "node:assert/strict";
import "./shim.mjs";
import { load, stop } from "../tutor/app.mjs";
const [M, Z, G, L, C, O, H, HR, S, P, B, A] = await Promise.all(["model", "size-mark", "guessed-answers", "leaks", "cards", "own-hands", "hand", "hand-results", "store", "practice-open", "playbot", "tutor-ask"].map((f) => load(f + ".js")));
const { tallyOf } = await import("../../server/src/tally.js");
after(stop);
S.status.state = "local";

const spot = (more = {}) => ({
  street: 2, board: C.parse("Kd8c5h2s"), pot: 10, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 3.3 }, { t: "b", to: 7.5 }, { t: "b", to: 13 }], freq: [0, 1, 0, 0], ev: [4, 6, 5.5, 4.6],
  key: "btn-bb-Kd8c5h|0.1.1.2s.0", drill: "turn-barrel", title: "Test", history: [], hero: { seat: 0, cards: C.parse("KhQh") }, seats: [{ name: "BTN", bet: 0, stack: 90 }, { name: "BB", bet: 0, stack: 90 }], view: { exploit: 0.001 }, ...more,
});
const river = { street: 3, board: C.parse("Kd8c5h2s7d"), key: "btn-bb-Kd8c5h|0.1.1.2s.0.0.7d.0" };
/** Stored as Practice stores it. */
const kept = (d, i, more = {}) => JSON.parse(JSON.stringify({ ...M.attempt(d, i, Z.sizeKept(d, i, Z.gradeAnswer(d, i))), t: 1, ...more }));
/** The same from before sizes were told apart. */
const old = (d, i, more) => { const { sz, sb, sl, sn, pg, ...a } = kept(d, i); return { ...a, ...more }; };
/** What each reader makes of it: points, or null for none. The tally knows right and wrong only. */
function read(a) {
  const app = L.flatten([{ start: 1, hands: [a] }])[0]?.score ?? null;
  const t = tallyOf("sessions", { hands: [a] });
  assert.deepEqual([t.good, t.wrong], [+(app === 100), +(app !== null && app < 100)], "the tally says the same");
  S.put("sessions", "run", { start: 1, drill: "full-hand", hands: [a] });
  const { g } = P.earlier({ ids: ["run"] }).all[0];
  assert.equal(M.counts(g) ? g.score : null, app, "a run opened again says the same");
  return app;
}

test("no grade when it was played, none afterwards", () => {
  for (const view of [{ exploit: 0.001, rare: 0.02 }, { exploit: 0.001, ungraded: true }]) for (const more of [{}, river]) for (const drill of ["turn-barrel", "full-hand", "cbet-ip"]) for (const i of [0, 1, 2, 3]) {
    const d = spot({ ...more, view, drill });
    assert.ok(!M.counts(Z.gradeAnswer(d, i)));
    assert.equal(read(kept(d, i)), null, `${drill}, street ${d.street}, play ${i}`);
  }
});
test("only the size was open: the record says so itself, and the play counts", () => {
  const d = spot(river);
  for (const a of [kept(d, 2), JSON.parse(JSON.stringify({ ...M.attempt(d, 2), t: 1 }))]) assert.deepEqual([a.g, a.sz, a.pg, read(a)], ["unsure", "u", "best", 100]);
  assert.equal(read(old(d, 2)), null, "without that word it stays without a grade");
});
test("a mistake that has no grade today loses it, and does not turn into a right answer", () => {
  assert.equal(read(old(spot(river), 3, { g: "blunder", l: 1.4 })), null, "the size of a river bet");
  assert.equal(read(old(spot({ ev: [4, 6, 5.7, 4.6] }), 2, { g: "inaccuracy", l: 0.3 })), null, "3% of the pot on a turn");
  assert.equal(read(old(spot({ ...river, freq: [1, 0, 0, 0], ev: [6, 5, 3, 2] }), 1, { g: "blunder", l: 1 })), null, "10% on a river");
  assert.equal(read(old(spot({ ...river, freq: [0.8, 0.2, 0, 0], ev: [6, 6, 5, 2] }), 1, { g: "good", l: 0 })), null, "a river play made too seldom to be right");
  assert.equal(read({ ...old(spot({ ...river, freq: [0.8, 0.2, 0, 0], ev: [6, 6, 5.9, 5.8] }), 2, { g: "unsure", l: null }), sz: "u", pg: "best" }), null, "the same, kept as right with an open size");
});
test("what is wrong today as well stays wrong", () => {
  assert.equal(read(kept(spot(), 3)), Z.gradeAnswer(spot(), 3).score);
  assert.equal(read(old(spot(), 3)), Z.gradeAnswer(spot(), 3).score);
  assert.equal(read(kept(spot(), 0)), 0);
});
test("the bot table: a river counts only where the answer says that its turn leaves no doubt", () => {
  const x = (more) => ({ d: "play", k: "play|Kd8c5h2s7d", x: { hand: "h", line: [], did: "x", rg: 1, ...more } });
  const d = spot(river);
  assert.deepEqual([read(kept(d, 0, x())), read(kept(d, 0, x({ tq: 1 })))], [null, 0]);
  assert.equal(read(kept(spot(), 0, { ...x(), k: "play|Kd8c5h2s" })), 0, "turns have no such doubt");
  const note = (led) => B.toAttempt({ state: "graded", street: 3, line: [], did: "x", i: 0, d: { ...d, key: "play|Kd8c5h2s7d", ...(led && { led }) } }, "h");
  assert.deepEqual([note(false).x.tq, note(true).x.tq, read({ ...note(false), t: 1 }), read({ ...note(true), t: 1 })], [1, undefined, 0, null]);
});

/** The player on the button bets the turn: what My hands counts of a decision that was kept with this grade. */
async function mine(g, more = {}) {
  const x = { id: "t1", site: "PokerStars", source: "PokerStars", when: 1000, n: 6, sb: 0.5, bb: 1, notes: [], hero: 5, cards: C.parse("KhQh"), board: C.parse("Kd8c5h2s"), stacks: [100, 100, 100, 100, 100, 100], net: 5,
    acts: [[2, "f"], [3, "f"], [4, "f"], [5, "r", 2.5], [0, "f"], [1, "c"]].map(([p, t, to]) => ({ p, s: 0, t, to })).concat([[1, 1, "x"], [5, 1, "b", 2], [1, 1, "c"], [1, 2, "x"], [5, 2, "b", 12], [1, 2, "f"]].map(([p, s, t, to]) => ({ p, s, t, to }))) };
  const h = H.fromHistory(x).hand;
  assert.ok(h, "the hand is read");
  const at = H.follow(h).steps.findIndex((s) => s.street === 2 && s.act?.t === "b");
  assert.ok(at > 0, "the turn bet is found");
  const s = (o) => ({ from: "library", exploit: 0.0002, why: "", ...o });
  const flop = s({ at: H.follow(h).steps.findIndex((q) => q.street === 1 && q.act?.t === "b"), chosen: 1, g: { grade: "best", score: 100, loss: 0, share: 0 }, d: { pot: 5.5, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 2 }], freq: [0.1, 0.9], ev: [2, 3], street: 1 } });
  const turn = s({ at, from: "solver", chosen: 3, g, d: { pot: 9.5, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 3.3 }, { t: "b", to: 7.5 }, { t: "b", to: 12 }], freq: [0, 1, 0, 0], ev: [4, 6, 5.5, 4.6], street: 2 }, ...more });
  S.put("meta", "hs-PokerStarst1", { kind: "solved", v: "3|", over: true, of: JSON.stringify([h.n, h.hero, h.cards, h.board, h.acts, h.stacks.map((q) => Math.round(q * 100))]), spots: [flop, turn].map(HR.short) });
  const { list } = await O.answersOf(x);
  const [a] = list.filter((q) => q.s === 2);
  return { flop: list.some((q) => q.s === 1), a, score: a ? L.flatten([{ start: 1, hands: [a] }])[0]?.score ?? null : null };
}
test("My hands: the same, and a right bet with an open size is among the counted ones", async () => {
  const none = { grade: "unsure", loss: null, share: null, score: 100 };
  const r = await mine(none);
  assert.ok(r.flop, "the hand itself is found");
  assert.equal(r.score, null, "no grade then, none now");
  const wrong = await mine({ grade: "blunder", loss: 1.4, share: 0.147, score: 0 });
  assert.ok(wrong.score >= 50 && wrong.score < 100, "a wrong size, as in Practice");
  const mild = { d: { pot: 9.5, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 3.3 }, { t: "b", to: 7.5 }, { t: "b", to: 12 }], freq: [0, 1, 0, 0], ev: [4, 6, 5.5, 5.7], street: 2 } };
  assert.equal((await mine({ grade: "inaccuracy", loss: 0.3, share: 0.03, score: 60 }, mild)).score, null, "called wrong once, no grade today");
});
test("My hands: a kept river bet after a turn that the first player bet opens and has no grade", () => {
  const h = H.blank({ n: 6, hero: 5, cards: C.parse("KhQh"), board: C.parse("Kd8c5h2s7d"), acts: ["f", "f", "f", "r2.5", "f", "c", "x", "b2", "c", "b4", "c", "x", "b6", "f"] });
  const at = H.follow(h).steps.findIndex((s) => s.street === 3 && s.act?.t === "b");
  const river = { at, from: "solver", chosen: 1, g: { grade: "blunder", loss: 4, share: 0.24, score: 0 }, exploit: 0.0002, why: "", d: { pot: 17, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 6 }, { t: "b", to: 13 }], freq: [1, 0, 0], ev: [9, 5, 1], street: 3 } };
  const flop = { at: 7, from: "library", chosen: 1, g: { grade: "best", score: 100, loss: 0, share: 0 }, exploit: 0.0002, why: "", d: { pot: 5.5, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 2 }], freq: [0.1, 0.9], ev: [2, 3], street: 1 } };
  S.put("meta", "hs-led1", { kind: "solved", v: "3|", over: true, of: JSON.stringify([h.n, h.hero, h.cards, h.board, h.acts, h.stacks.map((q) => Math.round(q * 100))]), spots: [flop, river].map(HR.short) });
  const l = HR.known(h, "led1");
  assert.deepEqual(l.map((y) => y.street), [1, 3]);
  assert.deepEqual([l[1].g.grade, l[1].g.led], ["unsure", true]);
});
test("lists and cards of stored answers say Wrong size, and still do after flatten()", () => {
  for (const a of [kept(spot(), 3), old(spot(), 3), L.flatten([{ start: 1, hands: [kept(spot(), 3)] }])[0]]) assert.deepEqual([M.labelOf(Z.storedAs(a)), M.toneOf(Z.storedAs(a))], ["Wrong size", "warn"]);
  assert.equal(M.labelOf(Z.storedAs(kept(spot(), 0))), "Blunder");
  assert.match(L.mistakeText(L.flatten([{ start: 1, hands: [kept(spot(), 3)] }])[0]), /only the size is wrong/);
});
test("one bet, one name: Wrong size in grade(), on the bot table's note and for the coach", () => {
  const g = M.grade(spot(), 3);
  assert.deepEqual([M.labelOf(g), M.toneOf(g), M.labelOf(Z.gradeAnswer(spot(), 3))], ["Wrong size", "warn", "Wrong size"]);
  assert.deepEqual(A.flopSize(spot(), 3), { is: "big", better: 1 });
  assert.equal(M.grade(spot(), 0).wrongSize, undefined);
});
