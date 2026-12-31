// Equity with several players (study-multi-equity.js) and the cards to come (study-multi-runouts.js).   node --test trainer/test/multiway/equity.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
import { crowdPot } from "./crowd-pot.mjs";

const E = await load("study-multi-equity.js");
const C = await load("cards.js");
const L = await load("multiway-lib.js");
L.TURNS.shown = true; // turns solved on the device are not shown for now (hidden-turns.test.mjs); this is about how they are solved
const S = await load("multiway-solve.js");
const R = await load("study-multi-runouts.js");
const P = await load("rangepicker.js");
const V = await load("study-view.js");
const D = await load("dealer.js");
const { equity } = await load("engine.js");
after(stop);
const run = (j) => (j.step(1e9), j.read());
const open = (n) => {
  const { file } = crowdPot(n);
  return new L.Pot(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
};
const lists = (...t) => t.map((x) => P.parseRange(x).range);

test("against one opponent both ways agree with the engine, hand by hand", async () => {
  const board = C.parse("Kd8c5h2s");
  const r = lists("22+,A2s+,K9s+,QTs+,ATo+", "22-JJ,A5s+,K8s+,Q9s+,JTs,T9s,KTo+").map((x) => x.map((w, c) => (C.COMBOS[c].some((y) => board.includes(y)) ? 0 : w)));
  const side = (x) => Array.from(x, (w, c) => [c, w]).filter((y) => y[1] > 0);
  const e = await equity({ a: side(r[0]), b: side(r[1]), board: "Kd8c5h2s", combos: true });
  const a = run(E.crowdHands(r, [0, 1], board)).by[0];
  for (const [c, x] of e.combos) assert.ok(Math.abs(a.get(c) - x) < E.CROWD_OFF.hand, `${c}: ${a.get(c)} against ${x}`);
  assert.ok(Math.abs(run(E.crowdCards(r, [0, 1], board)).avg[0] - e.equity) < 0.002);
});

test("ties are shared, and what cannot be held together has no figure", () => {
  const board = C.parse("AsKsQsJsTs");
  const r = lists("22,33", "44,55", "66,77", "88,99");
  for (const m of Object.values(run(E.crowdHands(r, [0, 1, 2, 3], board, undefined, 500)).by)) for (const x of m.values()) assert.ok(Math.abs(x - 0.25) < 1e-9);
  for (const x of Object.values(run(E.crowdCards(r, [0, 1, 2, 3], board)).avg)) assert.ok(Math.abs(x - 0.25) < 1e-6);
  const same = lists("AhAd", "AhAd", "KK");
  const none = run(E.crowdHands(same, [0, 1, 2], C.parse("2c3c7d"), undefined, 50));
  assert.equal(none.by[2].size, 0);
});

test("with five and seven players the figures hold what is promised", () => {
  for (const n of [5, 7]) {
    const pot = open(n);
    const v = pot.node(0);
    for (const board of [v.board, [...v.board, ...C.parse("2s")], [...v.board, ...C.parse("2sTh")]]) {
      const a = run(E.crowdHands(v.reach, v.live, board, [1, 2]));
      const b = run(E.crowdHands(v.reach, v.live, board, [1, 2], 160000, 77));
      const mean = run(E.crowdCards(v.reach, v.live, board));
      assert.ok(Math.abs(Object.values(mean.avg).reduce((s, x) => s + x, 0) - 1) < 1e-9);
      for (const q of [1, 2]) {
        assert.ok(a.by[q].size > 100);
        for (const [c, x] of a.by[q]) assert.ok(Math.abs(x - b.by[q].get(c)) < E.CROWD_OFF.hand + 0.006, `${n} players, ${board.length} cards, hand ${c}: ${x} against ${b.by[q].get(c)}`);
      }
      // Averages after a card, against plain deals of whole tables.
      if (board.length === 4) near(v, board, mean);
    }
  }
});
/** Deals whole tables, and compares every player's average on the commonest kind of card. */
function near(v, board, mean) {
  let a = 9;
  const rnd = () => ((a = (a * 48271) % 2147483647) / 2147483647);
  const l = v.live.map((q) => C.COMBOS.map((_, c) => c).filter((c) => v.reach[q][c] > 0 && !C.COMBOS[c].some((x) => board.includes(x))));
  const won = v.live.map(() => 0);
  let n = 0;
  while (n < 60000) {
    const used = new Set(board);
    const held = [];
    for (const x of l) {
      const c = C.COMBOS[x[Math.floor(rnd() * x.length)]];
      if (used.has(c[0]) || used.has(c[1])) break;
      used.add(c[0]).add(c[1]);
      held.push(c);
    }
    if (held.length < l.length) continue;
    let r;
    do r = Math.floor(rnd() * 52); while (used.has(r));
    const s = held.map((c) => D.strength([...c, ...board, r]));
    const top = Math.max(...s);
    const k = s.filter((x) => x === top).length;
    s.forEach((x, i) => x === top && (won[i] += 1 / k));
    n++;
  }
  won.forEach((x, i) => assert.ok(Math.abs(x / n - mean.avg[v.live[i]]) < E.CROWD_OFF.card, `player ${i}: ${x / n} against ${mean.avg[v.live[i]]}`));
}

test("the stored averages of every pot agree", async () => {
  for (const e of await L.multiIndex()) {
    const pot = await L.openPot(e.id);
    const v = pot.node(pot.streets.length > 1 ? 1 : 0); // a pot with marks has its flop alone
    const m = run(E.crowdCards(v.reach, v.live, v.board));
    for (const q of v.live) assert.ok(Math.abs(m.avg[q] - v.eq[q]) < 0.02, `${e.id} ${q}: ${m.avg[q]} against ${v.eq[q]}`);
  }
});

test("the way to the next card, and how it is played there", async () => {
  const pot = await L.openPot("btn-sb-bb-Kd8c5h");
  const w = R.quietWay(pot, pot.node(0));
  assert.deepEqual(w.path, pot.streets[1].from[1]);
  const x = R.playedBy(pot, 1, 2);
  assert.ok(x.bet > 0 && x.bet < 1 && Math.abs(x.mix.reduce((a, b) => a + b, 0) - 1) < 0.01);
  const job = R.cardJob(pot, 0, w.path, w.end);
  assert.equal(job.known(C.parse("2s")[0]), 1);
  assert.equal(job.samples().length, 2, "three suits on the flop leave three kinds, and the stored card stands for its own");
  assert.ok(!job.todo().includes(C.parse("2s")[0]));
});

test("five players: a river is solved when it is asked for, can be stopped, and is never solved by itself", async () => {
  const pot = open(5);
  const turn = await S.solveStreet(pot, 0, [0, 0, 0, 0, 0], C.parse("2s")[0], { ms: 1500 });
  const v = pot.node(turn);
  assert.equal(v.live.length, 5);
  const w = R.quietWay(pot, v);
  assert.ok(w && w.end.who.length === 5);
  const job = R.cardJob(pot, turn, w.path, w.end);
  assert.ok(job.deck.every((c) => job.street(c) === undefined) && job.now === null);
  const [c, d] = job.samples();
  const going = job.run([c, d]);
  assert.equal(job.now, c);
  await new Promise((res) => (job.hear = (all) => all && job.known(c) !== undefined && res()));
  assert.ok(R.playedBy(pot, job.street(c), 4) || R.playedBy(pot, job.street(c), 0));
  R.stopCards(pot);
  await going;
  assert.equal(job.now, null);
  assert.equal(job.error, "");
  assert.equal(job.street(d), undefined);
});

test("strong and weak are measured by a fair share", () => {
  assert.equal(V.bucketsFor(2), V.BUCKETS);
  assert.deepEqual(V.bucketsFor(5).map((b) => b[2]), ["40% equity or more", "20% to 40%", "10% to 20%", "under 10%"]);
});
