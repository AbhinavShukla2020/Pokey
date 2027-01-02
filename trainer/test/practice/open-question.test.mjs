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
test("by TSolver's chart no two hands are compared before the flop: which is worth more only our own values can say", async () => {
  for (const part of [undefined, "big3", "open", "three"]) assert.ok(!(await W.whichQuestion({ avoid: new Set(), flops: [], part })), part);
  for (const id of ["open", "vs-3bet", "bb-defend"]) assert.equal(W.partFor(id), null);
  for (const c of ["pre", "both", "post"]) assert.equal(W.whichNow(c, () => 0), false);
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
  const close = await of(["f", "f"], "Ac5h");
  const graded = close.acts.map((_, i) => M.counts(M.grade(close, i)));
  assert.deepEqual(graded.slice(0, 2), [true, false], "A5o in the cutoff: folding has a grade, raising has none. If not, take another hand");
  const back = await again("hand", close);
  assert.deepEqual([back?.key, back && [...back.hero.cards].sort()], [close.key, [...close.hero.cards].sort()]);
  const d = await of(["r3", "f", "f", "f", "f"], "AsTh");
  assert.ok(d.acts.every((_, i) => !M.counts(M.grade(d, i))), "a raise to 3 bb has no grades");
  assert.ok(await again("hand", d), "asked without a grade it comes back without one");
  assert.equal(await O.openQuestion({ q: { a: { ...M.attempt(d, 0), g: "best" }, more: {} } }), null, "asked while it had one, it does not");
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
