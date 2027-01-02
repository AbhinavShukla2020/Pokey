// "Your three biggest leaks": what is named, with which hands, and that nothing is named on too little.
//   node --test trainer/test/progress/top-leaks.test.mjs
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import "../core/shim.mjs";
import { load, stop } from "../tutor/app.mjs";
const three = createRequire(import.meta.url)("./three-habits.cjs");
const [T, L, P] = await Promise.all(["top-leaks", "leaks", "lean"].map((f) => load(f + ".js")));
after(stop);
const top = (sessions) => T.topLeaks(L.analyse(sessions), L.flatten(sessions), L.flatten(sessions, { all: true }));
const docs = (n) => Object.values(three(n));

test("three habits: dearest first, each with a reason and two hands of its own", () => {
  const s = docs(720);
  const a = L.analyse(s);
  const l = top(s);
  assert.equal(l.length, 3, a.leaks.map((x) => x.id).join());
  assert.deepEqual(l.filter((x) => x.leak).map((x) => x.id), a.leaks.slice(0, 3).map((x) => x.id), "the order of the rest of the app");
  assert.equal(T.headOf(3), "Your biggest proven leak");
  for (const x of l) {
    assert.ok(x.title && x.what && x.why && x.fix, x.id);
    assert.doesNotMatch(x.what + x.why, /\d/, "reasons, not numbers");
    assert.equal(x.hands.length, 2, x.id);
    assert.notEqual(String(x.hands[0].c), String(x.hands[1].c));
    for (const m of x.hands) assert.ok(m.lost > 0, "a hand that went wrong");
    assert.ok(T.drillsOf(x).length > 0);
  }
  const i = l.findIndex((x) => /fold/.test(x.id) && !x.id.startsWith("pre"));
  assert.deepEqual((({ did, right }) => [did, right])(T.playSays(l[i].hands[0])), ["folded", "calls"]);
});
test("too few answers name nothing", () => {
  for (const n of [0, 4, 12, 24]) assert.deepEqual(top(docs(n)), [], String(n));
});
test("early signs are not named", () => {
  const sign = { id: "pre-fold", title: "x", sure: "early", focus: {} };
  assert.deepEqual(T.topLeaks({ leaks: [], signs: [sign], lean: null }, []), []);
});
test("answers that count no more are no example: a seldom river play under the line of today", () => {
  const s = docs(720);
  for (const m of s[0].hands) if (m.s === 3 && m.a === 0) m.l = 0.05 * m.pot; // under lateLine(3), over that of turns
  assert.ok(!top(s).some((x) => x.hands.some((m) => m.s === 3)));
});
test("a lean comes last, not beside a leak that says the same, and its hands are ones the solver plays the other way", () => {
  const hand = (i) => ({ t: 1e12 + i * 1000, k: `btn-bb-q|${i}`, d: "cbet-ip", s: 1, off: 5e-4, c: [48 - (i % 5), 30 + (i % 6)], b: [26, 24, 3], p: "BTN", a: 1, acts: ["x", "b3"], f: [60 + (i % 20), 40 - (i % 20)], e: [2, 2], g: "good", l: 0, pot: 6, n: "BTN vs BB" });
  const s = [{ id: "a", start: 1e12, drill: "cbet-ip", hands: Array.from({ length: 40 }, (_, i) => hand(i)) }];
  const [x, ...more] = top(s);
  assert.equal(x.id, "lean");
  assert.equal(more.length, 0);
  assert.equal(x.hands.length, 2);
  for (const m of x.hands) assert.deepEqual([T.playSays(m).did, T.playSays(m).right], ["bet", "checks"]);
  assert.equal(x.why, P.leanSay(x.lean).reason);
  const a = L.analyse(s);
  assert.ok(!T.topLeaks({ ...a, leaks: [{ id: "first-raise-flop", title: "x", focus: { place: "first", act: "raise" }, drills: [] }] }, [], L.flatten(s, { all: true })).some((y) => y.id === "lean"));
});
test("hands of the bot table are not offered, and the surest come first", () => {
  const m = (k, c) => ({ k, c });
  assert.deepEqual(T.twoOf([m("play|1", [1, 2]), m("a", [3, 4]), m("a", [5, 6]), m("b", [7, 8]), m("c", [9, 10])], (x) => x.k === "c").map((x) => x.k), ["c", "a"]);
});
test("a drill keeps to the habit: any seat, the kind of pot it is about", () => {
  const x = { leak: { focus: { pot: "3bet" } } };
  assert.deepEqual(T.onlyThis({ name: "a", street: "flop", hero: ["BB"], facing: "bet" }, x), { name: "a", street: "flop", facing: "bet", pot: ["3bet"] });
  assert.deepEqual(T.onlyThis({ name: "a", street: "preflop", hero: ["BB"], spots: ["vs_open"] }, x), { name: "a", street: "preflop", hero: ["BB"], spots: ["vs_open"] });
  for (const [spec, pot] of [[{ name: "a", street: "preflop", hero: ["BB"] }, null], [{ name: "a", street: "turn" }, null]]) assert.equal(T.onlyThis(spec, { leak: { focus: { pot } } }), null, "a whole street is no drill on one habit");
});
