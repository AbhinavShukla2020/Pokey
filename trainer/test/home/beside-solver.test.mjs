// "Your table beside the solver": what is counted out of the player's own hands, and what is said.   node --test trainer/test/home/beside-solver.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import "../core/shim.mjs";
import { load, stop } from "../tutor/app.mjs";
const [O, H, C, S, N] = await Promise.all(["own-hands", "hand", "cards", "store", "notes"].map((f) => load(f + ".js")));
after(stop);
S.status.state = "local";

let id = 0;
/** Decisions of one kind of spot: `did` of the n folded, called or raised, the solver's shares the same each time. */
const spots = (n, did, act, f = [40, 50, 10], o = {}) => Array.from({ length: n }, (_, i) => ({ own: "h" + id++, at: 5, s: 0, place: "blinds", told: false, x: [{ t: "f" }, { t: "c" }, { t: "r", to: 9 }], f, kind: i < did ? act : act === "fold" ? "call" : "fold", ...o }));

test("a clear gap is said in one sentence, with the reason and the hands", () => {
  const { lines, next } = O.besideSolver(spots(30, 27, "fold"));
  assert.equal(lines.length, 1);
  assert.equal(lines[0].say, "In the big blind against a raise you folded 27 of 30 hands. With the same cards the chart folds about 12.");
  assert.match(lines[0].why, /^[A-Z][^\d%]*\.$/);
  assert.equal(lines[0].hands.length, 27);
  assert.equal(next, null);
});
test("below the limits nothing is said: too few hands, a small gap, a gap that chance explains", () => {
  const few = O.besideSolver(spots(19, 19, "fold"));
  assert.deepEqual([few.lines.length, few.next], [0, { where: "In the big blind against a raise", n: 19, need: 1 }]);
  assert.equal(O.besideSolver(spots(60, 36, "fold")).lines.length, 0, "20 in 100 more often");
  assert.equal(O.besideSolver(spots(20, 13, "fold")).lines.length, 0, "chance");
  assert.deepEqual(O.besideSolver([]).next, { where: null, n: 0, need: 20 });
  assert.equal(O.besideSolver(spots(40, 16, "fold")).enough, true);
});
test("that somebody calls too much is never told from hands entered from memory, that they fold too much is", () => {
  const calls = (told) => O.besideSolver(spots(30, 29, "call", [60, 35, 5], { told })).lines;
  assert.equal(calls(true).length, 0);
  assert.match(calls(false)[0].say, /you called 29 of 30 hands/);
  assert.match(O.besideSolver(spots(30, 29, "fold", [40, 50, 10], { told: true })).lines[0].say, /you folded 29 of 30/);
  const mixed = O.besideSolver([...spots(30, 29, "call", [60, 35, 5]), ...spots(10, 10, "call", [60, 35, 5], { told: true })]).lines[0];
  assert.deepEqual([mixed.n, mixed.told], [30, 10]);
});
test("one street comes before all streets together, and bets are called bets", () => {
  const free = (n, s, did) => spots(n, did, "raise", [70, 30], { s, place: "first", x: [{ t: "x" }, { t: "b", to: 3 }] }).map((h) => (h.kind === "fold" ? { ...h, kind: "check" } : h));
  const one = O.besideSolver([...free(30, 1, 29), ...free(5, 2, 1)]).lines;
  assert.deepEqual(one.map((l) => l.id), ["first-raise-flop"]);
  assert.match(one[0].say, /^With no bet yet on the flop you bet 29 of 30 hands\. .* the solver bets about 9\.$/);
  const all = O.besideSolver([...free(12, 1, 12), ...free(12, 2, 12)]).lines;
  assert.deepEqual(all.map((l) => l.id), ["first-raise"]);
  assert.match(all[0].say, /all 24 times\./, "two streets of one hand are two decisions, not two hands");
});
test("a pattern and a line about the same thing are one", () => {
  const line = { act: "fold", place: "blinds", street: null };
  assert.ok(O.sameThing({ focus: { act: "fold", place: "pre", spot: "blinds" } }, line));
  assert.ok(!O.sameThing({ focus: { act: "fold", place: "pre", spot: "open" } }, line));
  assert.ok(O.sameThing({ focus: { act: "fold", place: "facing", street: 2 } }, { act: "fold", place: "facing", street: 2 }));
  assert.ok(!O.sameThing({ focus: { act: "call", place: "facing", street: 2 } }, { act: "fold", place: "facing", street: 2 }));
});

const hand = (o, more = {}) => ({ ...H.toHistory(H.blank({ n: 6, hero: 5, cards: C.parse("9h7h"), acts: ["f", "f", "f", "r2.5", "f", "f"], sb: 1, bb: 2, cur: "$", live: true, ...o }), { id: "b" + id++, when: id }), ...more });
test("only spots the solver is sure of count, 100 bb deep in effect", async () => {
  const bb = (o, more) => hand({ hero: 1, acts: ["f", "f", "f", "r2.5", "f", "f"], ...o }, more);
  // Seats run from the small blind: the big blind is 1, the button 5.
  const [x] = await O.countedOf(bb());
  assert.equal(x?.place, "blinds");
  assert.equal(x.kind, "fold");
  assert.ok(Math.abs(x.f.reduce((a, b) => a + b, 0) - 100) < 1);
  assert.equal((await O.countedOf(bb({ acts: ["f", "f", "f", "r5", "f", "f"] }))).length, 0, "a raise to 5 bb");
  const stacks = (l) => bb({ stacks: l });
  assert.equal((await O.countedOf(stacks([100, 100, 100, 40, 100, 180]))).length, 1, "nobody can lose more than 100 here");
  const short = await O.countedOf(stacks([100, 60, 100, 100, 100, 100]));
  assert.deepEqual([short.length, short.deep], [0, 1]);
  assert.equal((await O.countedOf(bb({}, { notes: ["ante"] }))).length, 0);
  assert.equal((await O.countedOf(bb({}, { unsure: ["BTN's raise before the flop"] }))).length, 0, "a guessed size");
});
test("each decision stands with its own kind of spot, whoever raised", async (t) => {
  const at = async (o, from = 0) => (await O.countedOf(hand(o))).filter((y) => y.at >= from).map((y) => y.place);
  // The big blind against a raise from every seat: under the gun is 2, the button 5.
  for (const acts of [["r2.5", "f", "f", "f", "f", "f"], ["f", "r2.5", "f", "f", "f", "f"], ["f", "f", "r2.5", "f", "f", "f"], ["f", "f", "f", "r2.5", "f", "f"]]) {
    const l = await at({ hero: 1, cards: C.parse("9h7h"), acts });
    assert.ok(l.every((p) => p === "blinds"), acts.join(" ") + ": " + l);
  }
  // The button opens and a blind raises again. Only some hands may be counted there (mayDeal), so one of these has to be.
  // Since 1 January 2027 none of it is graded (BLIND_THREES in trust.js), so none counts; with the switch on it does.
  // By TSolver's chart a 3-bet to its own size counts, and one to another size does not.
  for (const to of [10, 11]) for (const c of ["AhAd", "KsKd", "AhKh", "7c7d", "Kh8h"]) {
    const l = await at({ hero: 5, cards: C.parse(c), acts: ["f", "f", "f", "r2.5", "f", `r${to}`, "f"] }, 5);
    assert.ok(l.every((p) => p === "vs-3bet") && (to === 11 || !l.length), `${to} ${c}: ${l}`);
    if (c === "AhAd") assert.equal(l.length, to === 11 ? 1 : 0);
  }
  globalThis.pokeyTsolver = "off"; // and by our own
  t.after(() => delete globalThis.pokeyTsolver);
  for (const on of [false, true]) for (const acts of [["f", "f", "f", "r2.5", "r10", "f", "f"], ["f", "f", "f", "r2.5", "f", "r10", "f"]]) {
    globalThis.pokeyThrees = on ? "on" : "off";
    const l = [];
    for (const c of ["AhAd", "KsKd", "QhQc", "AhKh", "AsJd", "Ts9s", "7c7d", "5h4h", "Kh8h", "Ad5c"]) l.push(...(await at({ hero: 5, cards: C.parse(c), acts }, 5)));
    delete globalThis.pokeyThrees;
    assert.ok(l.length > 0 === on && l.every((p) => p === "vs-3bet"), acts.join(" ") + ": " + l);
  }
});
test("calls and raises from memory alone are not looked at, and that is known", () => {
  assert.equal(O.besideSolver(spots(40, 40, "call", [50, 50, 0], { told: true })).half, true);
  assert.equal(O.besideSolver(spots(40, 20, "call", [50, 50, 0])).half, false);
});
test("a hand of the running session is left out until it has ended", async () => {
  const x = hand({ hero: 1 });
  assert.equal((await O.countedOf(x)).length, 1);
  const live = N.saveSession({ start: Date.now() - 1000, sb: 1, bb: 2, cur: "$", n: 6, in: 200 });
  assert.equal(N.current()?.id, live, "a session runs");
  const mine = { ...x, session: live };
  assert.equal((await O.countedOf(mine)).length, 0);
  N.saveSession({ id: live, start: Date.now() - 1000, end: Date.now(), sb: 1, bb: 2, cur: "$", n: 6, in: 200, out: 200 });
  assert.equal((await O.countedOf(mine)).length, 1);
});
test("after the flop a decision too close for a grade counts, an estimate or a doubt does not", async () => {
  const { known, short } = await load("hand-results.js");
  const x = hand({ hero: 1, board: C.parse("Kc8d5s2h"), cards: C.parse("KhQd"), acts: ["f", "f", "f", "r2.5", "f", "c", "x", "b2", "c", "x", "b6", "f"] });
  const put = (g, more = {}) => {
    const h = H.fromHistory(x).hand;
    const spot = { at: 8, from: "library", chosen: 1, g, exploit: 0.0002, why: "", d: { pot: 7.5, toCall: 2, acts: [{ t: "f" }, { t: "c", to: 2 }, { t: "r", to: 7 }], freq: [0.05, 0.85, 0.1], ev: [0, 2, 1.9], street: 1 }, ...more };
    S.put("meta", "hs-" + (x.site + x.id).replace(/[^\w-]/g, ""), { kind: "solved", v: "3|", over: true, of: JSON.stringify([h.n, h.hero, h.cards, h.board, h.acts, h.stacks.map((q) => Math.round(q * 100))]), spots: [short(spot)] });
    return known(h, x.site + x.id);
  };
  const flop = async () => (await O.countedOf(x)).filter((y) => y.s === 1).map((y) => [y.kind, y.place, Math.round(y.f[1])]);
  assert.equal(put({ grade: "best", score: 100, loss: 0 }).length, 1);
  assert.deepEqual(await flop(), [["call", "facing", 85]]);
  put({ grade: "unsure", score: 100, loss: null, near: 0.05 });
  assert.equal((await flop()).length, 1);
  put({ grade: "unsure", score: 100, loss: null });
  assert.equal((await flop()).length, 0);
  // A right bet whose size nobody can judge is a bet all the same: without it only the checks would be left, and look like a habit.
  put({ grade: "unsure", score: 100, loss: null, anySize: true });
  assert.equal((await flop()).length, 1);
  put({ grade: "best", score: 100, loss: 0 }, { from: "sampled", players: 2 });
  assert.equal((await flop()).length, 0);
});
test("from kept hands to the sentence: imported hands of somebody who gives up the big blind", async () => {
  const cards = ["9h7h", "KdTc", "Ac6c", "JsTs", "8d8c", "QhJd", "Kh9h", "Ad9c", "7s6s", "QcTc"];
  const hands = Array.from({ length: 30 }, (_, i) => hand({ hero: 1, cards: C.parse(cards[i % 10]) }, { site: "PokerStars", when: 1000 + i, net: -1 - i / 100, stacks: [100, 100, 100, 100, 100, 100 + i] }));
  const { beside } = await O.ownLeaks(hands);
  assert.equal(beside.lines.length, 1);
  assert.equal(beside.lines[0].id, "pre-blinds-fold");
  assert.match(beside.lines[0].say, /^In the big blind against a raise you folded all 2\d hands\. With the same cards the chart folds (about \d+|hardly any)\.$/);
  assert.ok(beside.lines[0].hands.length > 0 && beside.lines[0].hands.every((y) => y.grade === undefined || typeof y.grade === "string"));
  assert.equal(beside.deep, 0);
});
