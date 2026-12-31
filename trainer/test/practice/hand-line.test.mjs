// A hand played on: which play it goes on from, and the one lesson at the end. No browser.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { nested, stopWorkers } from "../core/shim.mjs";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
nested.cores = 1;
await import("../tutor/app.mjs");
const L = await import("../../web/js/hand-line.js");
const D = await import("../../web/js/drills.js");
const M = await import("../../web/js/model.js");
after(stopWorkers);
await D.flopsIn;

const spot = (mix, over = {}) => ({ street: 1, acts: [{ t: "k" }, { t: "b", to: 2 }, { t: "b", to: 4 }, { t: "b", to: 7 }], view: { mix, next: () => "x" }, ...over });
test("a usual play goes on as it was made", () => {
  assert.deepEqual(L.goesOn(spot([0.5, 0.2, 0.2, 0.1]), 3), { i: 3 });
});
test("a rare size goes on as the nearest usual one, a rare bet without one as the quiet play", () => {
  assert.deepEqual(L.goesOn(spot([0.5, 0.3, 0.19, 0.01]), 3), { i: 2, instead: true });
  assert.deepEqual(L.goesOn(spot([0.97, 0.01, 0.01, 0.01]), 3), { i: 0, instead: true });
});
test("a fold ends the hand, and so does a rare play with nothing to go on from", () => {
  const face = (mix, next = ["fold", "x", "x"]) => ({ street: 1, acts: [{ t: "f" }, { t: "c", to: 2 }, { t: "r", to: 8 }], view: { mix, next: (i) => next[i] } });
  assert.equal(L.goesOn(face([0.4, 0.5, 0.1]), 0), null);
  assert.deepEqual(L.goesOn(face([0.4, 0.59, 0.01]), 2), { i: 1, instead: true });
  assert.equal(L.goesOn(face([0.98, 0.01, 0.01]), 2), null);
});
test("on the river the play is kept unless another size is usual", () => {
  assert.deepEqual(L.goesOn(spot([0.98, 0.01, 0.005, 0.005], { street: 3 }), 1), { i: 1 });
});

test("a play it goes on from is one the solver makes, on dealt flops", async () => {
  for (const { id, make } of D.DRILLS.filter((x) => x.street === 1 && x.available && !x.multi).slice(0, 4)) {
    const d = await make({});
    if (!d.view?.mix) continue;
    d.acts.forEach((_, i) => {
      const w = L.goesOn(d, i);
      if (w && d.view.next(w.i) !== "show") assert.ok(d.view.mix[w.i] >= M.RARE, `${id} ${i}`);
    });
  }
});

const x = (street, did, best = did, over = {}) => ({ street, did, best, bet: did === "raise", wants: best === "raise", facing: ["fold", "call"].includes(best), sure: true, wrong: did !== best, loss: did === best ? 0 : 1, small: false, beats: 0.5, group: 2, text: "pair", me: ["your top pair", false], foe: "BB", made: 0.4, aim: "", tip: "A rule.", ...over });
const id = (l, o) => L.lessonOf(l, o)?.id;
test("one decision needs no lesson", () => assert.equal(L.lessonOf([x(1, "call")]), null));
test("the lesson names what went wrong", () => {
  assert.equal(id([x(1, "raise", "check"), x(2, "raise", "check")]), "loose");
  assert.equal(id([x(1, "check", "raise"), x(2, "fold", "call")]), "timid");
  assert.equal(id([x(1, "call", "fold"), x(2, "check")]), "early");
  assert.equal(id([x(1, "call"), x(2, "call", "fold")]), "late");
  assert.equal(id([x(1, "call"), x(2, "raise", "check", { small: true })]), "slip");
});
test("a hand without a mistake is told by what carried it", () => {
  assert.equal(id([x(1, "call"), x(2, "fold")]), "letgo");
  assert.equal(id([x(1, "raise", "raise", { aim: "value" }), x(2, "raise", "raise", { aim: "value" })]), "value");
  assert.equal(id([x(1, "raise"), x(2, "check")]), "brake");
  assert.equal(id([x(1, "call"), x(2, "call")]), "calls");
  assert.equal(id([x(1, "check"), x(2, "check")]), "quiet");
  assert.equal(id([x(1, "check"), x(3, "raise", "raise", { aim: "bluff" })]), "bluff");
});
test("a play without a verdict keeps the head from saying the opposite", () => {
  const open = { sure: false };
  assert.equal(id([x(0, "raise"), x(1, "check"), x(2, "call", "call", open), x(3, "call", "call", open)]), "fine");
  assert.equal(id([x(0, "raise"), x(1, "check")]), "fine", "a raise before the flop is no bet that was stopped");
  assert.equal(id([x(1, "raise"), x(2, "check"), x(3, "call", "call", open)]), "fine");
  assert.equal(id([x(1, "raise"), x(2, "check"), x(3, "check", "check", open)]), "brake");
  assert.equal(id([x(1, "check"), x(2, "check"), x(3, "call", "call", open)]), "fine");
});
test("nothing is claimed where nothing was sure, and luck is called luck", () => {
  const none = L.lessonOf([x(1, "call", "call", { sure: false }), x(2, "call", "call", { sure: false })], { won: -40 });
  assert.equal(none.id, "none");
  assert.doesNotMatch(none.text, /nothing to do better|mistake/);
  assert.match(L.lessonOf([x(1, "call"), x(2, "call", "fold")], { won: 20 }).text, /luck/);
  assert.match(L.lessonOf([x(1, "call"), x(2, "call")], { won: -20 }).text, /nothing to do better/);
});
test("what moved is only told where it moved", () => {
  assert.equal(L.moved(x(1, "call"), x(2, "call", "call", { beats: 0.45 })), "");
  assert.match(L.moved(x(1, "call", "call", { beats: 0.7 }), x(2, "call", "call", { beats: 0.1, made: 0.7 })), /stayed the same, theirs got better/);
  assert.doesNotMatch(L.moved(x(1, "call", "call", { beats: 0.7 }), x(2, "call", "call", { beats: 0.1 })), /theirs got better/);
});

test("a decision without a verdict is named and never judged", () => {
  const l = L.lessonOf([x(1, "call", "", { sure: false, wrong: false }), x(2, "call", "fold", { why: "Calling is a mistake here. They bet with better hands." })]);
  assert.match(l.text, /Your play on the flop was not judged, so nothing here is about that\.$/);
  assert.match(l.text, /you chose the call\. They bet with better hands\./, "the reason is there, the verdict only once");
  assert.equal(l.head, "The mistake came on the turn");
  const two = L.lessonOf([x(1, "check"), x(1, "call", "", { sure: false, wrong: false }), x(2, "check")], { won: -9 });
  assert.match(two.text, /One of your two decisions on the flop was not judged/);
  assert.doesNotMatch(two.text, /nothing to do better/);
  // As storyOf makes it, nothing about such a decision is kept that could be said.
  const e = L.entry({ street: 1, did: "call", bet: false, d: { acts: [{ t: "f" }, { t: "c" }], freq: [1, 0], ev: [0, -3], street: 1, pot: 5 }, i: 1, g: { grade: "blunder", score: 0, loss: 3 }, sure: false, said: { text: "Folding is better." }, low: { text: "Fold." } });
  assert.deepEqual([e.best, e.wrong, e.loss, e.hangs, e.why, e.low], ["", false, 0, null, "", null]);
});
test("the note on low stakes stands only for $1/$2 and $2/$5 live, and under a mistake only when it is about that one", () => {
  assert.deepEqual([{ live: true, bb: 2 }, { live: true, bb: 5 }, { live: true, bb: 10 }, { live: false, bb: 2 }, { live: true, bb: 2, cur: "" }].map(L.lowGame), [true, true, false, false, false]);
  const low = { low: { text: "Fold more often." } };
  assert.equal(L.lessonOf([x(1, "call", "call", low), x(2, "call", "fold")]).low, null);
  assert.deepEqual(L.lessonOf([x(1, "call"), x(2, "call", "fold", low)]).low, { where: "On the turn", text: "Fold more often." });
});

test("a bet that is right at a wrong size is not told as a wrong play", () => {
  // The hand mostly checks, a small bet is as good, and the big one is too big.
  const d = { street: 2, pot: 10, toCall: 0, board: [], hero: { cards: [], seat: 0 }, acts: [{ t: "x" }, { t: "b", to: 3 }, { t: "b", to: 15 }], freq: [0.6, 0.4, 0], ev: [5, 5, 4.4], view: { exploit: 0.001 } };
  const size = { mark: "wrong", best: 1, loss: 0.6 };
  const first = L.entry({ street: 1, did: "call", bet: false, facing: true, sure: true, d: { ...d, street: 1, acts: [{ t: "f" }, { t: "c", to: 3 }], freq: [0, 1], ev: [0, 2] }, i: 1, g: { grade: "best", score: 100, loss: 0, share: 0 } });
  const tell = (g) => { const x = L.lessonOf([first, L.entry({ street: 2, did: "raise", bet: true, d, i: 2, sure: true, g })]); return `${x.head}. ${x.text}`; };
  for (const g of [{ grade: "mistake", score: 63, loss: 0.6, share: 0.06, size }, { grade: "mistake", score: 25, loss: 0.6, share: 0.06, wrongSize: true }, { grade: "inaccuracy", score: 80, loss: 0.2, share: 0.02, size }]) {
    assert.match(tell(g), /The bet (?:on the turn )?was right/);
    assert.doesNotMatch(tell(g), /would check|not the best play|better play/);
  }
  assert.match(tell({ grade: "mistake", score: 25, loss: 0.6, share: 0.06 }), /would check/);
});
