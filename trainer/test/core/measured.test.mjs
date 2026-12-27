// The solve loop measures how far it is from the end only when it can be near. What it reports has to be measured all the same.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, rawEngine, stopWorkers } from "./shim.mjs";

install();
const { COMBOS, name, parse } = await import("../../web/js/cards.js");
const { LATE } = await import("../../web/js/tree.js");
const E = await import("../../web/js/engine.js");
after(stopWorkers);

const spot = (board) => {
  const dead = parse(board);
  const hands = COMBOS.map((c, i) => [i, c]).filter(([, c]) => !c.some((x) => dead.includes(x)));
  const range = (k) => hands.filter(([i]) => i % 7 === k || i % 5 === k).map(([i]) => [i, 1]);
  return { board, pot: 12, stack: [60, 60], ranges: [range(1), range(3)] };
};

for (const [street, board] of [["turn", "Kd8c5h2s"], ["river", "Kd8c5h2sJs"]]) {
  test(`a ${street} ends at its goal, and the distance it reports is the one measured at its last round`, async () => {
    const { target } = LATE[street];
    const seen = [];
    const r = await E.solveSpot(street, { op: "solveTo", ...spot(board), target, maxMs: 1e6 }, (p) => seen.push(p));
    assert.ok(r.exploit <= target, `${r.exploit} is not within ${target}`);
    // The same rounds in another engine that is asked once, at the end.
    const plain = rawEngine({ preflop: false });
    plain({ op: "solve", ...spot(board) });
    const m = plain({ op: "more", iters: r.iters, ms: 1e7 });
    assert.equal(m.iters, r.iters);
    assert.ok(Math.abs(m.exploit - r.exploit) < 1e-6 + 0.01 * r.exploit, `${r.exploit} reported, ${m.exploit} measured`);
    // Rounds without a measurement repeat the last one, and never pass for a new one.
    assert.ok(seen.every((p, i) => !i || p.iters > seen[i - 1].iters));
    assert.ok(new Set(seen.map((p) => p.exploit)).size < seen.length, "nothing was left unmeasured: this test then shows little");
  });
}

test("a turn that runs out of time still reports a measured distance", async () => {
  const q = { ...spot("Kd8c5h2s"), stack: [200, 200] };
  const r = await E.solveSpot("short", { op: "solveTo", ...q, target: 1e-7, maxMs: 300 });
  const plain = rawEngine({ preflop: false });
  plain({ op: "solve", ...q });
  const m = plain({ op: "more", iters: r.iters, ms: 1e7 });
  assert.ok(Math.abs(m.exploit - r.exploit) < 1e-6 + 0.01 * r.exploit, `${r.exploit} reported, ${m.exploit} measured`);
});
