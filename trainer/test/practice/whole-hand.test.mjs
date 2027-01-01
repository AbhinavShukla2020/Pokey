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
  let plain = 0;
  for (let i = 0; i < 120; i++) {
    const { decision: d } = (await W.dealWhole()).state;
    const a = { k: d.key, c: d.hero.cards, acts: d.acts, s: 0 };
    assert.ok(D.isSure(a), d.key);
    folds += d.acts[M.mainOf(d)].t === "f";
    plain += d.acts[M.mainOf(d)].t === "f" && !!d.look?.trivial;
  }
  assert.ok(plain < 0.65 * folds, `${plain} of ${folds} folds are ones nobody thinks about`);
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
      assert.ok(D.sureEntry(x.entry) || D.agreedFlop(x.entry)); // after a 3-bet: whole-threebet.test.mjs
      assert.ok(!s.decision.board.some((c) => d.hero.cards.includes(c)));
    } else assert.ok(s.over === "pre" || (s.over === "off" && s.say));
    x.stop();
  }
  assert.ok(flops > 3);
});
test("after a play the solver hardly makes the hand goes on with one it does make, and says so", async () => {
  for (let go = 0; go < 60; go++) {
    const x = await W.dealWhole();
    const s = await x.act(M.mainOf(x.state.decision));
    const d = s.decision;
    const i = d?.street ? d.view.mix.findIndex((q, j) => q < M.RARE && d.view.next(j) !== "fold" && d.view.next(j) !== "show") : -1;
    if (i < 0) { x.stop(); continue; }
    const next = await x.act(i);
    if (next.over === "off") { assert.ok(next.say && next.net === undefined); continue; } // nothing at all follows it
    assert.equal(next.went.i, i);
    assert.notEqual(next.went.on, i);
    assert.ok(d.view.mix[next.went.on] >= M.RARE);
    assert.ok(next.turned, "the result is not the player's own");
    x.stop();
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

test("on Hard a chosen flop has one right kind of play, a habit goes wrong there, and no answer is right most of the time", async () => {
  const right = {};
  let n = 0;
  let folds = 0;
  for (let k = 0; k < 70; k++) {
    const x = await W.dealWhole({ hard: true });
    const first = x.state.decision;
    if (first.acts[M.mainOf(first)].t === "f") folds++;
    const d = (await x.act(M.mainOf(first))).decision;
    if (d?.street === 1 && d.picked) {
      n++;
      const kind = (d.toCall > 0 ? "facing " : "") + M.kindOf(d.acts[M.mainOf(d)]);
      right[kind] = (right[kind] || 0) + 1;
      assert.equal(M.grade(d, M.mainOf(d)).score, 100);
      assert.ok(M.byKind(d).some((g) => ((y) => M.counts(y) && y.score < 100)(M.grade(d, g.i))), d.key);
      assert.ok(D.sureEntry(x.entry) || D.agreedFlop(x.entry)); // after a 3-bet: whole-threebet.test.mjs
    }
    x.stop();
  }
  assert.ok(n > 25, `${n} chosen`);
  // About 13 in 100 are ones to fold. Over 70 hands luck alone went under four once, so more of them are dealt for this.
  for (let k = 0; k < 230; k++) {
    const x = await W.dealWhole({ hard: true });
    const d = x.state.decision;
    if (d.acts[M.mainOf(d)].t === "f") folds++;
    x.stop();
  }
  assert.ok(folds >= 18 && folds <= 75, `${folds} folds of 300`);
  assert.ok(Math.max(...Object.values(right)) <= 0.6 * n, JSON.stringify(right));
});
