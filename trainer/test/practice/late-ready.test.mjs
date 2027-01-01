// Hands of turns and rivers solved ahead (web/js/late-ready.js, late-pack.mjs): a stored street reads back as it was, in any suits, and is dealt without a solve.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install, nested, rng, stopWorkers, workers } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
Math.random = rng(9);
const R = await import("../../web/js/late-ready.js");
const D = await import("../../web/js/drills.js");
const { sizeMark } = await import("../../web/js/size-mark.js");
const { counts, grade } = await import("../../web/js/model.js");
after(stopWorkers);
await D.flopsIn;

test("a street as text and back", () => {
  const nodes = [{ s: [], player: 0, acts: [{ t: "x" }, { t: "b", to: 2.75 }], hands: new Map([[3, { freq: [0.4, 0.6], ev: [-1.25, 210.07] }], [900, { freq: [1, 0], ev: [0, -0.01] }]]) },
    { s: [1], player: 1, acts: [{ t: "f" }, { t: "c" }, { t: "r", to: 9 }], hands: new Map([[7, { freq: [0.2, 0.3, 0.5], ev: [0, 1, 2] }]]) }];
  const x = R.openStreet(JSON.parse(JSON.stringify(R.packStreet({ exploit: 0.001, value: 1, sum: [2, 3], nodes }))));
  assert.deepEqual(x.nodes.map((n) => [n.s, n.player, n.acts]), nodes.map((n) => [n.s, n.player, n.acts]));
  x.nodes.forEach((n, i) => nodes[i].hands.forEach((h, c) => {
    assert.deepEqual(n.hands.get(c).ev, h.ev);
    h.freq.forEach((f, k) => assert.ok(Math.abs(f - n.hands.get(c).freq[k]) < 1e-9));
  }));
});

test("one name in any suits", () => {
  const swap = (l) => l.map((c) => (c & ~3) | [2, 0, 3, 1][c & 3]);
  const [b, h] = [[50, 33, 20, 7, 14], [51, 32]];
  assert.equal(R.nameOf("x", b, [0, 1], h), R.nameOf("x", swap(b), [0, 1], swap(h).reverse()));
  assert.notEqual(R.nameOf("x", b, [0, 1], h), R.nameOf("x", [50, 33, 20, 14, 7], [0, 1], h));
});

test("ready hands are dealt at once, each once, sure and without a solve", { skip: !fs.existsSync(new URL("../../web/data/late/index.json", import.meta.url)) }, async () => {
  const solves = () => workers.reduce((n, w) => n + w.sent.filter((m) => m.req?.op === "solveTo").length, 0);
  const seen = new Set();
  for (const id of R.readyIds().size ? R.readyIds() : (await R.readyList(), R.readyIds())) for (const how of [{ level: 2 }, { hard: true }]) {
    const d = await D.drill(id).make(how);
    assert.ok(d.ready, `${id} came ready`);
    if (id === "how-much") { // that it is a bet is given: the size has one right answer among the buttons
      assert.ok(d.howMuch.length >= 3);
      assert.deepEqual(d.howMuch.map((i) => sizeMark(d, i).mark).sort().reverse().slice(0, -1), d.howMuch.slice(1).map(() => "wrong"));
      assert.equal(d.howMuch.filter((i) => sizeMark(d, i).mark === "fine").length, 1);
    } else assert.ok(d.look.clear && (!d.look.trivial || d.pack.easy), id);
    assert.ok(d.acts.some((_, i) => ((g) => counts(g) && g.score === 100)(grade(d, i))), id);
    const name = `${d.key}${d.hero.cards}`;
    assert.ok(!seen.has(name));
    seen.add(name);
  }
  assert.equal(solves(), 0);
});

test("a drill of ready hands only is hidden without them, and never searches", async () => {
  const solves = () => workers.reduce((n, w) => n + w.sent.filter((m) => m.req?.op === "solveTo").length, 0);
  const before = solves();
  for (const id of ["river-thin", "how-much"]) {
    const d = D.drill(id);
    assert.equal(d.available, R.readyIds().has(id));
    if (!d.available) {
      assert.ok(!D.lateDrills().includes(d) && d.name);
      await assert.rejects(d.make({ level: 2 }));
    }
  }
  assert.equal(solves(), before);
});

test("when all hands of such a drill were had they come again, the first one says so and nothing else is claimed", { skip: !fs.existsSync(new URL("../../web/data/late/index.json", import.meta.url)) }, async () => {
  const d = D.drill("river-thin");
  if (!d.available) return;
  const n = R.readyFor(await R.readyList(), d.id).length;
  let said = 0;
  for (let i = 0; i < n + 3; i++) {
    const x = await d.make({ level: 2 });
    if (x.allHad) said++;
    assert.ok(x.ready && x.again === undefined);
  }
  assert.equal(said, 1);
});

test("on Hard who acts first does not give away a thin bet: only some of the checks there are dealt, the others stay everywhere else", { skip: !fs.existsSync(new URL("../../web/data/late/index.json", import.meta.url)) }, async () => {
  const d = D.drill("river-thin");
  if (!d.available) return;
  const l = R.readyFor(await R.readyList(), d.id);
  const some = d.onHard(l);
  assert.ok(some.length > 40);
  const by = (p, best) => some.filter((x) => x.p === p && x.best === best).length;
  assert.ok(by(0, "check") >= 5 && by(0, "check") <= 7);
  assert.ok((by(0, "check") + by(1, "raise")) / some.length <= 0.65, "first: check, last: bet");
  assert.deepEqual(l.filter((x) => !some.includes(x)).filter((x) => x.p || x.best !== "check" || !x.ids.includes("river-bet")), [], "what is left out is a check of the first player, and river-bet has it");
  // One whole round on Hard, begun where the last one ends.
  let x;
  do x = await d.make({ hard: true }); while (!x.allHad);
  const names = new Set([x.pack.name]);
  for (let i = 1; i < some.length; i++) names.add((await d.make({ hard: true })).pack.name);
  assert.deepEqual([...names].sort(), some.map((y) => y.name).sort());
  // At the other levels those left out come and have a grade.
  const out = new Set(l.filter((y) => !some.includes(y)).map((y) => y.name));
  let met = 0;
  for (let i = 0; i < 2 * l.length && met < 5; i++) {
    const y = await d.make({ level: 2 });
    if (out.has(y.pack.name)) met++, assert.ok(y.acts.some((_, k) => grade(y, k, { simple: true }).score === 100));
  }
  assert.equal(met, 5);
});
