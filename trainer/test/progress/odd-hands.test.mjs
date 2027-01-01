// Exceptions among the hands solved ahead: they are found again in stored answers, and no leak, share or average rests on them.
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import "../core/dom.mjs";
import { install } from "../core/shim.mjs";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
const O = await import("../../web/js/odd-hands.js");
const { ODD } = await import("../../web/js/odd-list.js");
const L = await import("../../web/js/leaks.js");
const { isException } = await import("../../web/js/habits.js");
const { attempt } = await import("../../web/js/model.js");
const { habitOf } = await import("../../web/js/lean.js");
const plan = await import("../../web/js/tutor-plan.js");

/** Hands of the list as answers stored before there was a mark, called where a fold was right. */
const two = (s) => s.match(/../g).map(Number);
const rivers = Object.entries(ODD).flatMap(([k, l]) => l.split(" ").map((x) => x.split(":")).filter(([b]) => b.length === 10).map(([b, c]) => ({ k: `btn-bb-Kd8c5h|${k}`, b: two(b), c: two(c) })));
const called = (x, i, o = {}) => ({ t: 1e12 + i, d: "river-call", s: 3, p: "BB", a: 1, acts: ["f", "c", "r60"], f: [100, 0, 0], e: [0, -6, -12], g: "blunder", l: 6, pot: 30, tc: 10, n: "BB vs BTN, raised pot", ...x, ...o });

test("a stored answer is known again in any suits, and only with its own cards and way", () => {
  assert.ok(rivers.length > 100);
  const swap = (l) => l.map((c) => (c & ~3) | [2, 0, 3, 1][c & 3]);
  for (const x of rivers.slice(0, 40)) {
    assert.ok(O.isOdd({ s: 3, ...x }));
    assert.ok(O.isOdd({ s: 3, k: x.k, b: swap(x.b), c: swap(x.c).reverse() }));
    assert.ok(!O.isOdd({ s: 3, ...x, k: `${x.k}.9` }));
  }
  assert.ok(!O.isOdd({ s: 1, k: "btn-bb-Kd8c5h|1", b: [46, 24, 13], c: [44, 16] }));
  for (const a of [{}, { s: 3 }, { s: 3, b: [1, 2, 3, 4], c: [5, 6] }]) assert.ok(!O.isOdd(a));
});

test("wrong calls with them make no leak, the same calls with other hands do", () => {
  const own = rivers.slice(0, 60).map((x, i) => called(x, i));
  const other = rivers.slice(0, 60).map((x, i) => called(x, i, { k: `${x.k}.9` })); // another way there: not in the list
  const right = Array.from({ length: 150 }, (_, i) => ({ t: 9e11 + i, k: "btn:o", d: "open", s: 0, c: [50, 46], b: [], p: "BTN", a: 1, acts: ["f", "r2.5"], f: [0, 100], g: "best", l: 0, pot: 1.5 }));
  const ids = (hands) => { const a = L.analyse([{ start: 1, hands: [...right, ...hands] }]); return [...a.leaks, ...a.signs].map((l) => l.id).filter((x) => /facing/.test(x)); };
  assert.deepEqual(ids(own), []);
  assert.ok(ids(other).length > 0);
  assert.ok(L.flatten([{ hands: own }]).every((h) => h.od && !L.rated(h)));
  assert.equal(habitOf(own.map((a) => ({ ...a, od: 1 }))), null);
  assert.ok(habitOf(own));
});

test("a plan made on them is left at once, and its weakness is not kept as one that was there", () => {
  const sessions = [{ start: 1, hands: rivers.slice(0, 60).map((x, i) => called(x, i)) }];
  const analysis = L.analyse(sessions);
  const x = { analysis, sessions, lessons: {}, now: 1e12 + 1e6, due: 0 };
  const old = { ...plan.makePlan(x), leak: "facing-call-river", leakTitle: "Calling bets too often on the river", made: 1e12 + 1e5 };
  delete old.wish;
  const why = plan.outdated(old, x);
  assert.match(why || "", /^“Calling bets too often on the river” was a false alarm/);
  assert.ok(!plan.focusesOf(plan.nextPlan(old, x, why)).some((f) => f.id === "facing-call-river"));
});

test("a hand is an exception when its kind mostly plays otherwise", () => {
  const view = { hands: new Map(), reach: [[], []], player: 0, acts: [{ t: "f" }, { t: "c" }] };
  const d = (freq, hand) => ({ street: 3, toCall: 5, acts: view.acts, freq, hero: { cards: hand }, board: [50, 33, 20, 7, 14], view });
  assert.ok(isException(d([1, 0], [51, 46]))); // top pair that folds a river
  assert.ok(!isException(d([0, 1], [51, 46])));
  assert.ok(!isException({ ...d([1, 0], [51, 46]), multi: true }));
});

test("a tutor note that rests on them is not told to the tutor, and stays where it is", async () => {
  const N = await import("../../web/js/coach-notes.js");
  const store = await import("../../web/js/store.js");
  const hands = (o) => rivers.slice(0, 8).map((x, i) => called(x, i, o?.(x)));
  const note = { id: "facing-c3", t: 1e12 + 100, text: "Calling bets you could let go or raise on the river: 8 of 8 spots in one run", drill: "river-call" };
  const other = (x) => ({ k: `${x.k}.9` });
  assert.ok(N.restsOnOdd(note, [{ start: 1, hands: hands() }]));
  assert.ok(!N.restsOnOdd(note, [{ start: 1, hands: hands(other) }]));
  assert.ok(!N.restsOnOdd({ ...note, id: "facing-f3" }, [{ start: 1, hands: hands() }]));
  assert.ok(!N.restsOnOdd(note, []));
  store.put("meta", "coach-notes", { kind: "coach-notes", list: [note], dropped: {} });
  store.put("sessions", "one", { start: 1, hands: hands() });
  assert.ok(!N.noteLines().some((l) => /could let go/.test(l)));
  assert.equal(N.notes().length, 1);
  store.put("sessions", "one", { start: 1, hands: hands(other) });
  assert.ok(N.noteLines().some((l) => /could let go/.test(l)));
});
