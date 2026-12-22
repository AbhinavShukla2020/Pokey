// node --test "trainer/test/play/*.test.mjs"   The rules of the table, checked by thousands of random hands.
import test from "node:test";
import assert from "node:assert/strict";
import { deal, act, legal, settle, strength, finalStacks, publicLog, fromToken, shuffled, pot } from "../../web/js/dealer.js";
import { load, seeded } from "./engine.mjs";

const call = await load();
const sum = (a) => a.reduce((x, y) => x + y, 0);
const NONE = { pct: 0, cap: 0 };

/** A random legal action: any size between the smallest and the largest, with all-ins common. */
function wild(h, r) {
  const l = legal(h);
  const x = r();
  if (l.canRaise && x < 0.35) {
    const y = r();
    return { to: y < 0.3 ? l.maxTo : y < 0.5 ? l.minTo : l.minTo + Math.floor(r() * r() * (l.maxTo - l.minTo)) };
  }
  if (l.toCall === 0) return "x";
  return x < 0.55 ? "f" : "c";
}
const stacksFor = (r, n) => Array.from({ length: n }, () => (r() < 0.4 ? 100 + Math.floor(r() * 400) : 100 + Math.floor(r() * 20000)));

/** Who gets what, worked out one chip at a time from what each seat put in. */
function chipByChip(h) {
  const got = Array(h.n).fill(0);
  const put = [...h.total];
  const top = Math.max(...put);
  const strong = h.holes.map((c, p) => (h.folded[p] ? -1 : strength([...c, ...h.board])));
  let below = [];
  // Levels where nothing changes are taken together.
  const cuts = [...new Set([0, ...put])].sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const [lo, hi] = [cuts[i - 1], cuts[i]];
    const inn = put.map((x, p) => (x >= hi ? p : -1)).filter((p) => p >= 0);
    if (inn.length === 1) {
      got[inn[0]] += hi - lo; // nobody matched it
      continue;
    }
    const can = inn.filter((p) => !h.folded[p]);
    if (can.length) below = can;
    const best = Math.max(...below.map((p) => strong[p]));
    const win = h.folded.filter((f) => !f).length === 1 ? below : below.filter((p) => strong[p] === best);
    win.forEach((p) => (got[p] += ((hi - lo) * inn.length) / win.length));
  }
  assert.ok(top > 0);
  return got;
}

test("50,000 random hands keep every chip and pay side pots correctly", () => {
  const r = seeded(11);
  let side = 0, showdowns = 0;
  for (let k = 0; k < 50000; k++) {
    const n = 2 + Math.floor(r() * 5);
    const h = deal(stacksFor(r, n), { deck: shuffled(r), rake: k % 2 ? NONE : undefined });
    let steps = 0;
    while (!h.done) {
      const before = h.toAct;
      assert.ok(!h.folded[before] && h.stack[before] > 0);
      act(h, wild(h, r));
      assert.equal(sum(h.stack) + pot(h), sum(h.start));
      assert.ok(h.stack.every((x) => x >= 0));
      assert.ok(++steps < 300);
    }
    const end = finalStacks(h);
    assert.ok(end.every((x) => Number.isInteger(x) && x >= 0));
    assert.equal(sum(end) + h.result.rake, sum(h.start));
    assert.ok(h.result.rake <= 400 && (h.result.showdown || h.street > 0 || h.result.rake === 0));
    if (h.result.showdown) showdowns++;
    if (h.result.pots.length > 1) side++;
    if (k % 2) {
      const want = chipByChip(h);
      h.result.paid.forEach((x, p) => assert.ok(Math.abs(x - want[p]) <= h.result.pots.length * n, `${x} against ${want[p]}`));
    }
  }
  assert.ok(side > 1000 && showdowns > 5000, `${side} side pots, ${showdowns} showdowns`);
});

test("turn order, pot, raise limits and payouts agree with the engine", () => {
  const r = seeded(5);
  for (let k = 0; k < 1200; k++) {
    const n = 2 + Math.floor(r() * 5);
    const h = deal(stacksFor(r, n), { deck: shuffled(r) });
    const stacks = h.start.map((x) => x / 100);
    while (true) {
      const v = call({ op: "table", do: "state", hand: "h" + k, stacks, log: publicLog(h) });
      assert.equal(v.done, h.done);
      assert.equal(Math.round(v.pot * 100), pot(h));
      if (h.done) break;
      const l = legal(h);
      const at = `hand ${k} ${JSON.stringify(stacks)} ${publicLog(h)}`;
      assert.equal(v.toAct, l.seat, at);
      assert.equal(v.street, h.street, at);
      assert.equal(Math.round(v.toCall * 100), l.toCall, at);
      if (l.canRaise) assert.equal(Math.round(v.minTo * 100), l.minTo, at);
      act(h, wild(h, r));
    }
  }
});

test("hand strength agrees with the engine", () => {
  const r = seeded(8);
  const name = (c) => "23456789TJQKA"[c >> 2] + "cdhs"[c & 3];
  for (let k = 0; k < 20000; k++) {
    // Few ranks or few suits, so that rare hands come up often.
    const pool = shuffled(r).filter((c) => (k % 3 === 0 ? c >> 2 < 6 : k % 3 === 1 ? (c & 3) < 2 : true));
    const [a, b, bd] = [pool.slice(0, 2), pool.slice(2, 4), pool.slice(4, 9)];
    const [x, y] = [strength([...a, ...bd]), strength([...b, ...bd])];
    const e = call({ op: "equity", a: a.map(name).join(""), b: b.map(name).join(""), board: bd.map(name).join("") }).equity;
    assert.equal(e, x > y ? 1 : x === y ? 0.5 : 0, [a, b, bd].map((q) => q.map(name).join("")).join(" "));
  }
});

test("minimum raises", () => {
  const h = deal([10000, 10000, 10000], { deck: shuffled(seeded(1)) });
  assert.deepEqual([legal(h).minTo, legal(h).toCall], [200, 100]);
  assert.throws(() => act(h, { to: 199 }));
  assert.throws(() => act(h, "x"));
  act(h, { to: 300 });
  assert.equal(legal(h).minTo, 500);
  assert.throws(() => act(h, { to: 450 }));
  act(h, { to: 900 });
  assert.equal(legal(h).minTo, 1500);
  act(h, "f");
  act(h, "c");
  assert.equal(h.street, 1);
  assert.throws(() => act(h, "f"), /free/);
  assert.equal(legal(h).minTo, 100);
  assert.throws(() => act(h, { to: 50 }));
  assert.throws(() => act(h, { to: 9101 }));
});

test("a short all-in does not reopen the betting, several together can", () => {
  // Small blind 100 bb, big blind 100 bb, button 7 bb.
  let h = deal([10000, 10000, 700], { deck: shuffled(seeded(2)) });
  act(h, { to: 200 });
  act(h, { to: 500 });
  act(h, "c");
  act(h, { to: 700 }); // all-in, 200 more, a full raise would be 300
  assert.equal(legal(h).seat, 0);
  assert.equal(legal(h).canRaise, false);
  assert.throws(() => act(h, { to: 3000 }), /not allowed/);
  act(h, "c");
  assert.equal(legal(h).canRaise, false);

  // The raiser may raise again once two short all-ins add up to a full raise.
  h = deal([500, 650, 10000, 10000], { deck: shuffled(seeded(2)) });
  act(h, { to: 300 }); // a raise of 200
  act(h, "c");
  act(h, { to: 500 }); // full raise of 200: reopens
  act(h, { to: 650 }); // 150 more, short
  assert.equal(legal(h).seat, 2);
  assert.equal(legal(h).canRaise, true);
  assert.equal(legal(h).minTo, 850);

  h = deal([10000, 450, 550, 10000], { deck: shuffled(seeded(2)) });
  act(h, "f");
  act(h, { to: 300 });
  act(h, "f");
  act(h, { to: 450 }); // short by 50
  assert.equal(legal(h).canRaise, false);

  // A checked player facing an all-in below the minimum bet can only call or fold.
  h = deal([10000, 10000, 150], { deck: shuffled(seeded(2)) });
  act(h, "c"), act(h, "c"), act(h, "x");
  act(h, "x"), act(h, "x");
  act(h, { to: 50 });
  assert.equal(legal(h).toCall, 50);
  assert.equal(legal(h).canRaise, false);
});

test("heads-up blinds and order", () => {
  const h = deal([10000, 10000], { deck: shuffled(seeded(3)) });
  assert.deepEqual(h.bet, [100, 50]);
  assert.equal(h.toAct, 1);
  act(h, "c");
  assert.equal(h.toAct, 0);
  act(h, "x");
  assert.deepEqual([h.street, h.toAct], [1, 0]);
  // An all-in blind: the other player only has to cover it.
  const s = deal([40, 5000], { deck: shuffled(seeded(3)) });
  assert.ok(s.done);
  assert.equal(s.result.back.amount, 10);
});

test("no flop, no rake; a walk pays the small blind", () => {
  const h = deal(Array(6).fill(10000), { deck: shuffled(seeded(4)) });
  for (let i = 0; i < 5; i++) act(h, "f");
  assert.ok(h.done);
  assert.deepEqual(h.result.net, [-50, 50, 0, 0, 0, 0]);
});

test("the engine's words always become legal actions", () => {
  const r = seeded(6);
  for (let k = 0; k < 3000; k++) {
    const h = deal(stacksFor(r, 2 + Math.floor(r() * 5)), { deck: shuffled(r) });
    while (!h.done) act(h, fromToken(h, ["f", "c", "x", "b0.1", "r3", "r999", "b7.35"][Math.floor(r() * 7)]));
  }
});

test("the public log up to a decision holds the card that was dealt just before it", () => {
  const h = deal([10000, 10000], { deck: shuffled(() => 0.4) });
  for (const t of ["c", "x", "x", "x", "x", "x", "x", "x"]) act(h, t);
  const full = publicLog(h);
  assert.equal(full.filter((t) => /^[2-9TJQKA]/.test(t)).length, 3);
  h.log.forEach((e, i) => assert.equal(publicLog(h, i).filter((t) => /^[2-9TJQKA]/.test(t)).length, e.street, `before action ${i}`));
});
