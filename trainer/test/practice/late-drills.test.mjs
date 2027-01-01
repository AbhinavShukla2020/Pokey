// The turn and river drills by decision (web/js/late-drills.js): what they deal is sure, about that decision, and never mixed into the rest by itself.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, nested, rng, stopWorkers } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
Math.random = rng(5);
const D = await import("../../web/js/drills.js");
const { beaten } = await import("../../web/js/late-drills.js");
const { counts, grade, kindOf } = await import("../../web/js/model.js");
const { COMBOS, parse } = await import("../../web/js/cards.js");
const { SURE } = await import("../../web/js/trust.js");
after(stopWorkers);
await D.flopsIn;

test("what a hand beats on the river, ties half", () => {
  const board = parse("Ks8d5h3c2s");
  const at = (t) => COMBOS.findIndex((c) => { const p = parse(t); return c.includes(p[0]) && c.includes(p[1]); });
  const foe = new Float64Array(COMBOS.length);
  for (const t of ["QhJh", "KdQd", "8h8c", "AhKh"]) foe[at(t)] = 1;
  const v = { player: 0, board, reach: [[], foe] };
  assert.deepEqual(beaten(v, ["KhQh", "7h6h", "5d5c"].map(at)), [0.375, 0, 0.75]);
});

test("chosen by the player only", () => {
  const ids = D.lateDrills().filter((d) => !d.packed).map((d) => d.id); // "how-much" and "river-thin" are there only with hands solved ahead (late-ready.test.mjs)
  assert.deepEqual(ids, ["river-catch", "river-bluff", "turn-again"]);
  for (const id of ids) assert.ok(!D.DRILLS.some((d) => d.id === id) && SURE.has(id) && D.drill(id));
});

for (const d of D.lateDrills().filter((x) => !x.packed)) test(`${d.id}: a sure answer, and a habit gets it wrong`, async () => {
  const x = await d.make({ level: 2 });
  assert.equal(x.street, d.street);
  assert.equal(x.toCall > 0, d.plan.facing === "bet");
  const l = x.look;
  assert.ok(l.clear && !l.trivial);
  const g = x.acts.map((a, i) => [kindOf(a), grade(x, i, { simple: true })]);
  assert.ok(g.some(([k, y]) => k === l.best && counts(y) && y.score === 100), "the best play is graded right");
  assert.ok(g.some(([, y]) => counts(y) && y.score < 100), "another play is graded wrong");
});
