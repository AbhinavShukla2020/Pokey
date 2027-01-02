// A question that was open when the app was closed comes back, whatever kind it is.   node --test trainer/test/practice/open-question.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const [O, W, store] = [await load("practice-open.js"), await load("which-hand.js"), await load("store.js")];
await D.flopsIn;
after(stop);
const again = async (mode, q) => {
  O.keepOpen({ mode, ids: [], count: 1 }, q);
  return O.openQuestion(JSON.parse(JSON.stringify(O.openRun(mode))));
};
for (const part of [undefined, "big3", "open"]) test(`two hands to compare (${part || "any"}): the same two`, async () => {
  for (let i = 0; i < 5; i++) {
    const q = await W.whichQuestion({ avoid: new Set(), flops: [], part });
    if (!q) return assert.fail("no question");
    const back = await again("which-hand", q);
    assert.ok(back, `${q.title} did not come back`);
    assert.deepEqual([back.title, back.options, back.right], [q.title, q.options, q.right]);
  }
});
test("no two hands are compared against a blind's 3-bet while that has no grade", async () => {
  assert.ok(D.drill("vs-3bet").shut || !(await load("trust.js")).SURE.has("vs-3bet"), "it has a grade again: put three back in the list above");
  assert.ok(!(await W.whichQuestion({ avoid: new Set(), flops: [], part: "three" })));
});
test("two hands to compare on a flop: the same two", async () => {
  for (const id of ["vs-cbet", "cbet-ip"]) {
    const q = await (await load("two-flop.js")).flopQuestion(D.drill(id), { avoid: new Set(), flops: [], wide: false, stored: true });
    if (!q) continue;
    const back = await again("endless", q);
    assert.ok(back, `${q.title} did not come back`);
    assert.deepEqual(back.options, JSON.parse(JSON.stringify(q.options)));
  }
});
test("a hand of each drill that practice deals", async () => {
  for (const id of ["open", "bb-defend", "cbet-ip", "vs-cbet"]) for (let i = 0; i < 4; i++) {
    const d = await D.drill(id).make({});
    const back = await again("endless", d);
    assert.ok(back, `${id}: ${d.title} did not come back`);
    assert.deepEqual([back.key, [...back.hero.cards].sort()], [d.key, [...d.hero.cards].sort()]);
  }
});
test("a close hand comes back though folding it has no grade, a hand whose every play has lost its grade does not", async () => {
  const [M, C, G] = [await load("model.js"), await load("cards.js"), await load("guessed-answers.js")];
  const of = (line, cards) => D.replay({ k: M.preKey(line, 100, 6), c: cards.match(/../g).map(C.parseCard ?? ((x) => C.parse(x)[0])), d: "open" });
  const close = await of(["f", "f", "f"], "Ac6h");
  assert.ok(G.noLonger(M.attempt(close, 0)) && !G.noLonger(M.attempt(close, 1)), "on the button: folding has no grade, raising has one. If not, take another close hand");
  const back = await again("hand", close);
  assert.deepEqual([back?.key, back && [...back.hero.cards].sort()], [close.key, [...close.hero.cards].sort()]);
  const d = await of(["r2.5", "f", "f", "f", "f"], "AsTh");
  assert.ok(d.acts.every((_, i) => G.noLonger(M.attempt(d, i))), "the big blind's ATo against the first seat has no grade: " + d.acts.map((_, i) => G.noLonger(M.attempt(d, i))));
  assert.ok(await again("hand", d), "asked without a grade it comes back without one");
  assert.equal(await O.openQuestion({ q: { a: M.attempt(d, 0), more: {} } }), null, "asked while it had one, it does not");
});
test("a hand played on to a turn that has no grade comes back on that turn", async () => {
  const [M, G] = [await load("model.js"), await load("guessed-answers.js")];
  const W2 = await load("whole-hand.js");
  let hand = null;
  for (let i = 0; i < 40 && !hand; i++) {
    const w = await W2.dealWhole({ n: 6, flops: [], avoid: new Set(), hard: false });
    for (let k = 0; k < 8 && w.state.decision && !hand; k++) {
      const d = w.state.decision;
      if (d.street === 2) hand = d;
      else await w.act([/^[xc]$/, /^r$/, /./].map((t) => d.acts.findIndex((a) => t.test(a.t))).find((x) => x >= 0));
    }
    w.stop();
  }
  assert.ok(hand, "no hand came to a turn");
  assert.ok(G.lateGone(M.attempt(hand, 0)));
  const back = await again("hand", hand);
  assert.deepEqual([back?.key, back?.board], [hand.key, hand.board]);
});
