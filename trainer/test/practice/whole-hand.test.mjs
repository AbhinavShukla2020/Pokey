// "Play the hand out" before the flop: what is dealt, and where a hand stops. No street is solved here.   node --test test/practice/whole-hand.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
const [W, M, D, B] = [await load("whole-hand.js"), await load("model.js"), await load("drills.js"), await load("bb-exact.js")];
await D.flopsIn;
await B.loadBB();
after(stop);
const has = (d, t) => d.acts.findIndex((a) => a.t === t);

test("the first decision is always one we are sure of, and some hands are there to be folded", async () => {
  let folds = 0;
  for (let i = 0; i < 120; i++) {
    const { decision: d } = (await W.dealWhole()).state;
    const a = { k: d.key, c: d.hero.cards, acts: d.acts, s: 0 };
    assert.ok(D.isSure(a), d.key);
    folds += d.acts[M.mainOf(d)].t === "f";
  }
  assert.ok(folds > 8 && folds < 50, `${folds} folds of 120`);
});
test("a fold ends the hand, and the right play leads to a flop with the player's own cards", async () => {
  let flops = 0;
  for (let i = 0; i < 24; i++) {
    const x = await W.dealWhole();
    const d = x.state.decision;
    if (i % 3 === 0) {
      const s = await x.act(has(d, "f"));
      assert.ok(s.over === "pre" && s.won === 0 && s.net === (d.hero.seat === 1 ? -1 : 0));
      continue;
    }
    let s = await x.act(M.mainOf(d));
    if (s.decision?.street === 0) s = await x.act(has(s.decision, "f"));
    if (s.decision) {
      flops++;
      assert.deepEqual([...s.decision.hero.cards].sort(), [...d.hero.cards].sort());
      assert.equal(s.decision.hero.seat, d.hero.seat);
      assert.ok(D.sureEntry(x.entry));
      assert.ok(!s.decision.board.some((c) => d.hero.cards.includes(c)));
    } else assert.ok(s.over === "pre" || (s.over === "off" && s.say));
    x.stop();
  }
  assert.ok(flops > 3);
});
test("after a play the solver hardly makes nobody can say, and no result is given", async () => {
  for (let go = 0; go < 60; go++) {
    const x = await W.dealWhole();
    const s = await x.act(M.mainOf(x.state.decision));
    const d = s.decision;
    const i = d?.street ? d.view.mix.findIndex((q, j) => q < M.RARE && d.view.next(j) !== "fold" && d.view.next(j) !== "show") : -1;
    if (i < 0) { x.stop(); continue; }
    const end = await x.act(i);
    assert.equal(end.over, "off");
    assert.equal(end.net, undefined);
    return;
  }
  assert.fail("no such play came up");
});
test("a hand left open goes on from its decision", async () => {
  const x = await W.dealWhole();
  const y = W.wholeFrom(x.state.decision);
  const s = await y.act(has(x.state.decision, "f"));
  assert.equal(s.over, "pre");
});
