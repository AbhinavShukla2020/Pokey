// The list of hands solved ahead has several hands on one turn. No flop comes twice with the same turn, and no river with the same five cards, while the drill has another: not when it is dealt, not when a missed hand
// comes back, not in a re-test, and not after the page was opened again. Nothing is solved here. In the browser: turn-again.test.cjs.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, nested, rng, stopWorkers } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
Math.random = rng(+process.env.SEED || 41);
const at = process.env.WEB || new URL("../../web/js/", import.meta.url).href;
const [D, R, H, M, C, P, S, E] = await Promise.all(["drills", "late-ready", "habits", "model", "cards", "flop-pool", "store", "retest"].map((f) => import(`${at}${f}.js`)));
after(stopWorkers);
await D.listsIn;
const list = await R.readyList();
const textOf = (x) => x.f.slice(-6) + x.steps.filter((s) => typeof s === "string").join("");
const turnOf = (t) => D.turnName(t);
const nameOf = (b) => C.names(b).replace(/ /g, "");
const turnsFor = (id) => new Set(R.readyFor(list, id).map((x) => turnOf(textOf(x))));
const opt = (sigs, flops, more) => ({ level: 2, avoid: new Set(sigs), flops: flops.slice(-60), stored: true, ...more });

// What an earlier visit left behind: a hand on each of these turns. It has to be there before the first deal.
const before = R.readyFor(list, "turn-barrel").slice(0, 40);
S.put("sessions", "s1", { start: 1, drill: "turn-barrel", hands: before.map((x, i) => ({ k: `${x.f}|${x.steps.join(".")}`, s: 2, b: C.parse(textOf(x)), c: [...C.COMBOS[x.c]], t: i + 1, d: "turn-barrel", acts: ["x", "b5"], f: [100, 0], a: 0, g: "best" })) });

// First, while the list is whole: few rivers say something about a habit, and the tests below use many up. When none of them is new, a re-test takes one on old cards rather than have rivers solved.
test("a re-test brings no five cards twice", async () => {
  const { wants } = E.layout("first-check-river");
  const had = new Set();
  for (let i = 0; i < 20; i++) {
    const d = await D.drill("river-bet").make(opt([], [], { wide: false, tells: wants(i % 4 ? "tell" : "other") }));
    const t = P.canon(nameOf(d.board));
    assert.ok(d.ready && !had.has(t), nameOf(d.board));
    had.add(t);
  }
});

test("turns: none twice, with those of an earlier visit, until all were there; then another hand on one of them", async () => {
  const left = turnsFor("turn-barrel");
  const old = new Set(before.map((x) => turnOf(textOf(x))));
  const all = left.size - old.size;
  assert.ok(all > 60, String(all));
  const [had, sigs, flops] = [new Set(old), [], []];
  for (let i = 0; i < all - 5; i++) { // a few hands of the list are passed over when they are looked at again
    const d = await D.drill("turn-barrel").make(opt(sigs, flops));
    const t = turnOf(nameOf(d.board));
    assert.ok(d.ready && !had.has(t), `${i}: ${nameOf(d.board)}`);
    had.add(t);
    sigs.push(d.sig);
    flops.push(nameOf(d.board.slice(0, 3)));
  }
  let again = 0;
  for (let i = 0; i < 12; i++) {
    const d = await D.drill("turn-barrel").make(opt(sigs, flops));
    assert.ok(d.ready && !sigs.includes(d.sig));
    sigs.push(d.sig);
    again += had.has(turnOf(nameOf(d.board)));
    had.add(turnOf(nameOf(d.board)));
  }
  assert.ok(again > 4, "then the other hands on those turns come, in a mix that solves nothing");
});

test("what comes back after a miss is on another turn or river too", async () => {
  for (const id of ["river-bet", "river-call", "turn-defence"]) {
    const had = new Set();
    const [sigs, flops] = [[], []];
    const see = (d) => {
      const t = d.street === 3 ? P.canon(nameOf(d.board)) : turnOf(nameOf(d.board));
      assert.ok(!had.has(t), `${id}: ${nameOf(d.board)} again`);
      had.add(t);
      sigs.push(d.sig);
      flops.push(nameOf(d.board.slice(0, 3)));
    };
    for (let i = 0; i < 25; i++) {
      const d = await D.drill(id).make(opt(sigs, flops));
      see(d);
      const wrong = M.byKind(d).find((g) => H.lookOf(d).marks[g.kind] === false).i;
      see(await D.similar(M.attempt(d, wrong), { avoid: new Set(sigs), flops, other: true }));
    }
  }
});

test("hands fetched at the same moment do not take the same streets either", async () => {
  const l = (await Promise.all(Array.from({ length: 24 }, () => D.drill("turn-probe").make(opt([], []))))).map((d) => turnOf(nameOf(d.board)));
  assert.equal(new Set(l).size, l.length);
});
