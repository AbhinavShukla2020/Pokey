// "Play the hand out" in pots with a 3-bet: before the flop, then the flop, and there it ends. Nothing is solved.   node --test test/practice/whole-threebet.test.mjs
import "../core/own-chart.mjs"; // pots after a 3-bet to 10 by our chart: TSolver's goes to 11 and 8.5, and those pots have no stored flops
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
const [W, M, D, B, G, S, C, P, F] = await Promise.all(["whole-hand", "model", "drills", "bb-exact", "agree", "seats", "cards", "playout", "flop-pool"].map((f) => load(`${f}.js`)));
await D.flopsIn;
await B.loadBB();
await G.agreeIn();
globalThis.pokeyAllSpots = false; // as the player has it
after(stop);
const has = (d, t) => d.acts.findIndex((a) => a.t === t);
const reraise = (d) => d.acts.findIndex((a) => a.t === "r" && a.to === 10);
const sum = (l) => l.reduce((a, b) => a + b, 0);
const near = (a, b, e = 0.06) => Math.abs(a - b) < e;
/** The player's cards and the board, the same in all suits. */
const nameOf = (d, x) => `${d.hero.seat === 1 ? 1 : 5}|${F.canon(x.entry.board)}|${C.className(C.classOf(...d.hero.cards))}`;

/** One hand played as the solver plays it most: every decision, the entry and the end. */
async function play(x, choose = M.mainOf) {
  const way = [];
  let s = x.state;
  while (s.decision) {
    const d = s.decision;
    way.push(d);
    if (d.street && !d.view.agree) break; // a pot raised once: whole-hand.test.mjs
    s = await x.act(choose(d));
  }
  x.stop();
  return { way, s, entry: x.entry, x };
}

for (const [hard, n, hands] of [[false, 6, 700], [true, 6, 300], [false, 8, 200]]) test(`${hands} hands at ${n} seats${hard ? " on Hard" : ""}: those with a 3-bet fit their line, pot and stacks, have a grade, end on the flop and do not repeat`, { timeout: 600000 }, async () => {
  const [had, avoid, met] = [[], new Set(), new Map()];
  let found = 0;
  const seats = new Set();
  for (let h = 0; h < hands; h++) {
    const hand = await W.dealWhole({ n, flops: had, avoid, hard });
    avoid.add(hand.state.decision.sig);
    const { way, s, entry, x } = await play(hand);
    const flops = way.filter((d) => d.street);
    if (!flops[0]?.view.agree) { if (flops.length) had.push(entry.board); continue; }
    found++;
    had.push(entry.board);
    assert.ok(G.hasAgreed(entry.base || entry.id), entry.id);
    const line = entry.line.map(String);
    // Before the flop: the very same cards and seat, in the line of this pot, with plays the charts make.
    const pre = way.filter((d) => !d.street);
    assert.equal(pre.length, flops[0].hero.seat === 1 ? 1 : 2);
    for (const d of pre) {
      assert.ok(D.isSure({ k: d.key, c: d.hero.cards, acts: d.acts, s: 0 }), d.key);
      const at = S.readPreKey(d.key).line.map(String);
      assert.deepEqual(at, line.slice(0, at.length));
      const i = M.mainOf(d);
      assert.equal(d.acts[i].t, line[at.length][0]);
      if (d.acts[i].t === "r") assert.equal(d.acts[i].to, +line[at.length].slice(1));
      assert.ok(d.freq[i] >= W.REAL, `${d.sig} ${d.freq[i]}`);
      assert.ok(M.grade(d, i).grade !== "blunder" && !(M.counts(M.grade(d, i)) && M.grade(d, i).score < 100));
    }
    for (const d of flops) {
      seats.add(d.hero.seat);
      assert.equal(d.street, 1);
      assert.equal(d.board.length, 3);
      assert.deepEqual([...d.hero.cards].sort(), [...pre[0].hero.cards].sort());
      assert.equal(d.hero.seat, pre[0].hero.seat);
      assert.equal(new Set([...d.board, ...d.hero.cards]).size, 5);
      const g = M.grade(d, M.mainOf(d));
      assert.ok(M.counts(g) && g.score === 100, `${d.key} ${g.grade}`);
      // What went in is what the pot holds: two times 10, the dead blinds, and the bets of the flop.
      const dead = d.hero.seat === 1 || entry.seats.includes(1) ? 0.5 : 1;
      const bets = sum(d.seats.map((q) => q.bet));
      assert.ok(near(d.pot - bets, 20 + dead), `${d.pot} with ${bets}`);
      assert.ok(near(sum(d.seats.map((q) => q.stack)) + d.pot, 100 * n), "no chip is lost");
      for (const q of entry.seats) assert.ok(near(d.seats[q].stack + d.seats[q].bet, 90));
      assert.ok(P.playout(d), "the way here can be replayed");
    }
    assert.ok(["fold", "showdown"].includes(s.over) || (s.over === "off" && ["flop", "split", "thin"].includes(s.why)), `${s.over} ${s.why}`);
    if (s.over === "off") assert.match(s.say, { flop: /for the flop only/, split: /do not agree/, thin: /Few hands play this way/ }[s.why]);
    const id = nameOf(flops[0], x);
    met.set(id, (met.get(id) || 0) + 1);
  }
  // About 23 in 200 (24 runs of 200 hands: 16 to 34), fewer on Hard. A short run may have far fewer by luck alone.
  assert.ok(found > hands * (hard || hands < 500 ? 0.03 : 0.07) && found < hands * 0.35, `${found} of ${hands}`);
  assert.equal(seats.size, 2, "the big blind and the button");
  // None is chosen twice. One that comes as the cards fall may, once all flops of its pot were had with that hand.
  const twice = [...met].filter(([, k]) => k > 1);
  assert.ok(twice.length <= 0.02 * found, `twice: ${twice}`);
  console.log(`${found} of ${hands} hands came to a flop after a 3-bet, ${met.size} different ones`);
});

test("what the player does off the line is said, and nothing is made up after it", async () => {
  const seen = { lay: 0, up: 0, rare: 0, flop: 0 };
  for (let h = 0; h < 2500 && !(seen.lay > 2 && seen.up > 2 && seen.rare > 2 && seen.flop > 5); h++) {
    const x = await W.dealWhole();
    let d = x.state.decision;
    if (d.hero.seat === 1 && reraise(d) >= 0 && !(d.freq[reraise(d)] >= W.REAL)) {
      // A 3-bet the charts hardly ever make: it may win the pot at once, and never leads to a flop.
      const s = await x.act(reraise(d));
      assert.ok(s.over === "pre" || (s.over === "off" && ["seldom", "four", "three"].includes(s.why)), JSON.stringify([s.over, s.why]));
      seen.rare++;
    } else if (d.hero.seat === 5) {
      const s = await x.act(M.mainOf(d));
      d = s.decision;
      if (d?.street === 0) {
        const fold = h % 2;
        const t = await x.act(has(d, fold ? "f" : "r"));
        if (fold) assert.ok(t.over === "pre" && t.net === -2.5 && /fold/.test(t.say)), seen.lay++;
        else assert.ok(t.over === "off" && t.why === "up" && t.say), seen.up++;
      }
    } else if (d.hero.seat === 1 && reraise(d) >= 0 && M.mainOf(d) === reraise(d)) {
      const s = await x.act(reraise(d));
      if (s.decision) {
        // Every answer on that flop ends the hand there, or leads to one more decision on it.
        const t = await x.act(Math.floor(Math.random() * s.decision.acts.length));
        assert.ok(t.over || t.decision.street === 1);
        assert.ok(!t.went, "never another play than the player's own");
        seen.flop++;
      }
    }
    x.stop();
  }
  assert.ok(Object.values(seen).every((k) => k > 2), JSON.stringify(seen));
});

test("the button's answer to a 3-bet is not always the same, and a hand left open on such a flop goes on and ends there", async () => {
  const right = { f: 0, c: 0 };
  let back = 0;
  for (let h = 0; h < 700; h++) {
    const x = await W.dealWhole();
    if (x.state.decision.hero.seat !== 5) { x.stop(); continue; }
    const s = await x.act(M.mainOf(x.state.decision));
    if (s.decision?.street === 0) {
      right[s.decision.acts[M.mainOf(s.decision)].t]++;
      const t = await x.act(M.mainOf(s.decision));
      if (t.decision && back < 4) {
        const y = W.wholeFrom(t.decision);
        const end = (await play(y)).s;
        assert.ok(["fold", "showdown"].includes(end.over) || ["flop", "split", "thin"].includes(end.why));
        back++;
      }
    }
    x.stop();
  }
  assert.ok(back > 1);
  assert.ok(right.f >= 0.15 * (right.f + right.c) && right.c > right.f * 0.5, JSON.stringify(right));
});
