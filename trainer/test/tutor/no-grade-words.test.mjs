// What the tutor is told where the flop, the turn or the river has no grades (trust.js): which way the solution leans, and nothing that amounts to a verdict.
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyLate = {};
globalThis.pokeyOpeners = {};
const { drills: D, load, stop } = await import("./app.mjs");
after(stop);
const [M, F, L, C] = await Promise.all(["model.js", "tutor-facts.js", "tutor-choices.js", "cards.js"].map(load));
await D.flopsIn;

test("a flop after a raise by the cutoff: a lean, no price of a mistake and no clear difference", async () => {
  let n = 0;
  for (const e of D.flops().filter((x) => x.match === "co-bb").filter((_, i) => i % 40 === 5)) for (const steps of ["0", "0.1"]) for (const c of ["AsQs", "9c9d", "7h6h"]) for (const p of Object.values(M.seatsOf(e))) {
    const d = await D.replay({ k: `${e.id}|${steps}`, c: C.parse(c), p, s: 1 }).catch(() => null);
    if (!d?.ev) continue;
    n++;
    const said = (await F.gather(d, 0)).join("\n");
    assert.doesNotMatch(said, /clear difference|real edge|either is fine/, `${d.key} ${c}`);
    assert.match(said, /So name no gap, and call neither of the two right or wrong/);
    assert.match(F.decisionFacts(d, 0).join("\n"), /NO GRADE FOR THIS KIND OF DECISION/);
    assert.match((await L.sideBySide(d, 0, 1)).verdict, /neither|Neither/);
  }
  assert.ok(n > 10, String(n));
});
test("the price of a river call settles nothing while rivers have no grades", () => {
  const all = new Float32Array(1326).fill(1);
  const some = new Float32Array(1326).fill(0.5);
  const d = { kind: "postflop", street: 3, pot: 20, toCall: 5, board: C.parse("Ks8c5h2s3d"), hero: { seat: 0, cards: C.parse("7h6d") }, seats: [{ stack: 50, bet: 0 }, { stack: 50, bet: 5 }], acts: [{ t: "f" }, { t: "c", to: 5 }], freq: [1, 0], ev: [0, -4], view: { player: 0, rare: 0.001, seldom: [0.001, 1], reach: [all, all], then: [all, some], mix: [0.5, 0.5], exploit: 0.001 } };
  globalThis.pokeyLate = "on";
  const was = M.byPrice(d);
  globalThis.pokeyLate = {};
  assert.ok(was, "with grades it does, else this tries nothing");
  assert.equal(M.byPrice({ ...d, view: { ...d.view } }), null);
});
