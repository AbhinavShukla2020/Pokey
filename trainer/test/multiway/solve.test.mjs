// Turns and rivers with three or more players, solved while somebody waits.   node --test trainer/test/multiway/solve.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";

const L = await load("multiway-lib.js");
L.TURNS.shown = true; // turns solved on the device are not shown for now (hidden-turns.test.mjs); this is about how they are solved
const S = await load("multiway-solve.js");
const MW = await load("multiway.js");
const D = await load("drills.js");
const M = await load("model.js");
const C = await load("cards.js");
const Q = await load("why.js");
after(stop);
L.DOUBT.device[2][3] ??= 0.05; // this is about solving and what follows from it, whether or not such turns are graded in the app today
const ix = await L.multiIndex();
/** The first line of a street that ends it with everybody still in. */
function ends(pot, k) {
  for (const x of pot.streets[k].nodes) for (const i of x.acts.keys()) {
    const e = pot.ending(k, [...x.s, i]);
    if (e?.who.length === pot.names.length && x.odds * x.mix[i] > 0.02) return { path: [...x.s, i], e };
  }
  return null;
}
const free = (pot, k) => C.deckWithout(pot.streets[k].cards).find((c) => !pot.streets.some((s) => s.cards.includes(c)));

test("a line that ends its street leaves the right money and players", async () => {
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets.slice(1)) {
      // The stored street says how the table really looked.
      const z = pot.ending(s.from[0], s.from[1]);
      const x = s.nodes[0];
      assert.ok(Math.abs(z.pot - x.pot) < 0.02, `${e.id} pot`);
      assert.deepEqual(z.who, x.in.map((y, q) => (y ? q : -1)).filter((q) => q >= 0));
      z.who.forEach((q) => assert.ok(Math.abs(z.stacks[q] - x.stacks[q]) < 0.02, `${e.id} stack`));
      assert.ok(z.put.reduce((a, b) => a + b, 0) <= z.pot + 0.02);
    }
    for (const x of pot.streets[0].nodes) x.acts.forEach((a, i) => {
      if (a.t === "b" || a.t === "r") assert.equal(pot.ending(0, [...x.s, i]), null);
      if (pot.has(0, [...x.s, i])) assert.equal(pot.ending(0, [...x.s, i]), null);
    });
  }
});

test("a river after a stored turn is solved in seconds, graded, and found again by its key", async () => {
  const e = ix.find((x) => x.live > 2 && x.streets.some(([b]) => b.length === 8));
  const pot = await L.openPot(e.id);
  const k = pot.streets.find((s) => s.cards.length === 4).k;
  const { path } = ends(pot, k);
  const card = free(pot, k);
  const told = [];
  const n = await S.solveStreet(pot, k, path, card, { onProgress: (p) => told.push(p) });
  const s = pot.streets[n];
  assert.ok(s.settled && told.length && told.at(-1).settled);
  assert.equal(await S.solveStreet(pot, k, path, card), n, "not solved twice");
  const v = pot.node(n);
  assert.equal(v.street, 3);
  assert.equal(v.key, `${k}.${path.join(".")}~${C.name(card)}`);
  assert.equal(pot.place(v.key), v);
  assert.match(L.exactness(v), /Solved on this device/);
  const h = L.history(pot, n, []);
  assert.ok(h.at(-1).startsWith("River "));
  for (const x of s.nodes) {
    const v = pot.node(n, x.s);
    for (const [, y] of v.hands) assert.ok(Math.abs(y.freq.reduce((a, b) => a + b, 0) - 1) < 1e-6);
    assert.ok(Math.abs(v.eq.reduce((a, b) => a + (b ?? 0), 0) - 1) < 0.01);
  }
  const c = [...v.hands.keys()].find((c) => MW.sound(v, v.at(c)));
  const d = MW.decision(v, C.COMBOS[c]);
  const w = Q.why(d, 0);
  assert.doesNotMatch([...w.lines, w.tip, ...MW.facts(d)].join(" "), /NaN|undefined|Infinity/);
  // Another visit has only the key.
  const a = JSON.parse(JSON.stringify(M.attempt(d, 0)));
  const other = new L.Pot(pot.data.buffer);
  const again = await S.placeAt(other, v.key);
  assert.deepEqual(again.acts, v.acts);
  assert.equal((await D.replay(a)).key, d.key);
});

test("a turn that was cut short says so, is not graded, and goes on when asked", async () => {
  const pot = new L.Pot((await L.openPot(ix.find((x) => x.live === 3).id)).data.buffer);
  const { path } = ends(pot, 0);
  const card = free(pot, 0);
  const n = await S.solveStreet(pot, 0, path, card, { ms: 500 });
  const v = pot.node(n);
  assert.equal(v.settled, false);
  assert.match(L.exactness(v), /too rough to grade/);
  const before = v.gain;
  assert.equal(await S.solveStreet(pot, 0, path, card, { ms: 500, more: true }), n);
  assert.ok(pot.node(n).gain < before && pot.streets[n].iters > v.iters);
  await assert.rejects(S.placeAt(new L.Pot(pot.data.buffer), v.key, { ms: 300 }), new RegExp(S.ROUGH));
});

test("a computer goes on after its time until the turn is settled, but not while the page is out of sight", async () => {
  const pot = new L.Pot((await L.openPot(ix.find((x) => x.live === 3).id)).data.buffer);
  const { path } = ends(pot, 0);
  let n = 0;
  let still = 0;
  const run = S.solveStreet(pot, 0, path, free(pot, 0), { ms: 500, patient: true, onProgress: () => ++n === 4 && ((document.hidden = true), setTimeout(() => ((still = n), (document.hidden = false)), 2000)) });
  const k = await run;
  assert.ok(pot.streets[k].settled);
  assert.equal(still, 4, "nothing was solved for a page nobody sees");
});

test("a solve can be given up", async () => {
  const pot = new L.Pot((await L.openPot(ix.find((x) => x.live === 3).id)).data.buffer);
  const { path } = ends(pot, 0);
  const stop = new AbortController();
  await assert.rejects(S.solveStreet(pot, 0, path, free(pot, 0), { signal: stop.signal, onProgress: () => stop.abort() }), { stopped: true });
  assert.equal(pot.streets.filter((s) => s.live).length, 0);
});

test("practice deals from what it solved ahead", async () => {
  const d = D.drill("mw-late");
  assert.equal(await D.stock({ ...D.drill("mw-bet"), plan: { facing: "check", street: [1] } }, {}), false, "flops are never solved here");
  assert.equal(await D.stock(d, {}), true);
  let live = 0;
  for (let i = 0; i < 25; i++) {
    const x = await d.make({});
    if (!x.key.includes("~")) continue;
    live++;
    assert.ok(x.multi.node.settled && x.street > 1);
  }
  assert.ok(live > 0 && live <= 3, `${live} deals from one street`);
});

/* ---------- going on after the first answer ---------- */

const turnPot = async (many = 3) => {
  const pot = new L.Pot((await L.openPot(ix.find((x) => x.live === many && x.kind !== "limped pot").id)).data.buffer);
  const { path } = ends(pot, 0);
  const card = free(pot, 0);
  return { pot, path, card, k: await S.solveStreet(pot, 0, path, card, { ms: 240000 }) };
};
let one; // a settled turn, used by the tests below one after another

test("a settled turn is gone on with, up to three times the work; the better figure counts for three players once all of it is done", async () => {
  one = await turnPot();
  const { pot, k } = one;
  const v = pot.node(k);
  assert.ok(v.settled && S.canGoOn(pot, k));
  const c = [...v.hands.keys()].find((c) => MW.sound(v, v.at(c)));
  const [open, answered] = [MW.decision(v, C.COMBOS[c]), MW.decision(v, C.COMBOS[c])];
  const before = JSON.stringify([answered.freq, answered.ev, answered.limits]);
  const at = [];
  const helds = [];
  assert.equal(await S.goOn(pot, k, { onProgress: (x) => at.push(x), onBetter: () => (at.push("better"), helds.push(pot.node(k).held)) }), true);
  assert.equal(at.filter((x) => x === "better").length, 2);
  assert.ok(at.at(-2) >= S.FURTHER || at.at(-1) >= S.FURTHER);
  const w = pot.node(k);
  assert.ok(w.data !== v.data && w.data.times >= S.FURTHER && w.gain < 0.7 * v.gain, `${v.iters} to ${w.iters} rounds, ${v.gain} to ${w.gain}`); // the first answer runs over by part of a slice
  assert.deepEqual(helds, [v.gain, v.gain], "the first figure stays");
  assert.ok(L.exactness(w).includes(`${(v.gain * 100).toFixed(1)}%`) && /solved further/.test(L.exactness(w)), L.exactness(w)); // no better figure is promised than was measured
  assert.equal(S.canGoOn(pot, k), false);
  assert.equal(await S.goOn(pot, k), false, "not a second time");
  // A grade stays, an open question takes the better solution.
  assert.equal(JSON.stringify([answered.freq, answered.ev, answered.limits]), before);
  open.multi.latest();
  assert.equal(open.multi.node, pot.node(k));
  assert.deepEqual(open.freq, w.at(c).freq);
});

test("a better solution gives way: to a stop, to another solve, and to a street solved on top of it", async () => {
  const { pot, path } = one;
  const card = C.deckWithout(pot.streets[0].cards).filter((c) => !pot.streets.some((s) => s.cards.includes(c)))[3];
  const k = await S.solveStreet(pot, 0, path, card, { ms: 240000 });
  const first = pot.streets[k];
  const stop = new AbortController();
  let t = 0;
  const run = S.goOn(pot, k, { signal: stop.signal, onProgress: (x) => x > 1.1 && !t && ((t = performance.now()), stop.abort()) });
  await assert.rejects(run, { stopped: true });
  assert.equal(pot.streets[k], first, "nothing was replaced");
  // Somebody waits for a river: it does not stand in line behind the turn.
  const again = S.goOn(pot, k, { onProgress: () => (t = performance.now()) });
  again.catch(() => {});
  await new Promise((r) => setTimeout(r, 1500));
  const e = ends(pot, k);
  const river = await S.solveStreet(pot, k, e.path, free(pot, k));
  assert.ok(pot.streets[river].settled);
  await assert.rejects(again, { stopped: true });
  assert.equal(S.canGoOn(pot, k), false, "its ranges are in use");
});

test("values shown early are as rough as the first ones, and no answer is graded by them", async () => {
  const { pot, path } = one;
  const card = C.deckWithout(pot.streets[0].cards).filter((c) => !pot.streets.some((s) => s.cards.includes(c)))[7];
  const k = await S.solveStreet(pot, 0, path, card, { ms: 240000 });
  const v = pot.node(k);
  const c = [...v.hands.keys()].find((c) => MW.sound(v, v.at(c)));
  const stop = new AbortController();
  let seen;
  await assert.rejects(S.goOn(pot, k, { draft: true, signal: stop.signal, onBetter: () => ((seen = pot.node(k)), stop.abort()) }), { stopped: true });
  assert.ok(seen.data !== v.data && seen.iters > 1.9 * v.iters && seen.data.full === v.data);
  const d = MW.decision(seen, C.COMBOS[c]);
  assert.deepEqual([d.ev, d.freq], [v.at(c).ev, v.at(c).freq]);
  assert.equal(d.key.split("|")[2], v.key);
  // Coming back finishes it, with values that count again.
  assert.equal(await S.goOn(pot, k, { draft: true }), true);
  const w = pot.node(k);
  assert.ok(!w.data.full && w.data.times >= S.FURTHER);
  assert.deepEqual(MW.decision(w, C.COMBOS[c]).ev, w.at(c).ev);
});

test("practice goes on with the turn on the table, and stops when it is answered", async () => {
  const late = D.drill("mw-late");
  // Rooms for turns only, so that the first thing solved is one. What the tests above left ready is used up first.
  const turns = { ...late, plan: { street: [2] } };
  const feed = new AbortController();
  let d;
  for (let i = 0; i < 6 && !d; i++) {
    await D.stock(turns, { signal: feed.signal });
    for (let j = 0; j < 12 && !d; j++) {
      const x = await late.make({});
      if (x.key.includes("~") && x.street === 2 && S.canGoOn(x.multi.node.from, x.multi.node.k)) d = x;
    }
  }
  assert.ok(d, "a turn solved here is dealt");
  const { from, k, iters } = d.multi.node;
  // Whatever goes first, the turn on the table gets better before long.
  for (let i = 0; i < 6 && !(from.streets[k].times > 1); i++) assert.equal(await D.stock(turns, { signal: feed.signal }), true);
  assert.ok(from.streets[k].times > 1 && d.multi.node.iters === iters, "the spot itself waits for its answer");
  d.multi.latest();
  assert.ok(d.multi.node.iters > iters);
  const was = d.multi.node;
  d.multi.latest();
  assert.equal(d.multi.node, was);
  // Leaving ends it at once.
  const more = D.stock(turns, { signal: feed.signal });
  more.catch(() => {});
  await new Promise((r) => setTimeout(r, 700));
  const t = performance.now();
  feed.abort();
  await more.catch(() => {});
  assert.ok(performance.now() - t < 5000, `stopped after ${performance.now() - t} ms`);
});
