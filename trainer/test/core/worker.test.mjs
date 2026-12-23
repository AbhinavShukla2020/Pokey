// A solver process that dies: what was asked of it fails, and the next question gets a new one.
import test from "node:test";
import assert from "node:assert/strict";

const made = [];
globalThis.Worker = class {
  constructor() {
    made.push(this);
    this.sent = [];
  }
  postMessage(m) {
    this.sent.push(m);
    if (this.deaf || m.stop) return;
    queueMicrotask(() => this.onmessage({ data: m.boot ? { id: 0 } : { id: m.id, res: { seats: [], n: made.indexOf(this) } } }));
  }
  terminate() {
    this.ended = true;
  }
};
globalThis.fetch = async () => ({ ok: true, json: async () => ({}) });
const E = await import("../../web/js/engine.js");

test("after a crash the next question starts another worker", async () => {
  assert.equal((await E.preflop(["f"])).n, 0);
  made[0].deaf = true;
  const lost = E.preflop(["f", "f"]);
  await new Promise((r) => setTimeout(r));
  made[0].onerror({ message: "out of memory" });
  await assert.rejects(lost, /out of memory/);
  assert.equal((await E.preflop(["f", "f"])).n, 1, "asked again of a new one");
  assert.ok(made[0].ended);
  assert.equal(made.length, 2);
});
test("a solver that crashed does not keep the next spot from being solved", async () => {
  const req = { op: "solveTo", board: "Td9d4h" };
  const first = E.solveSpot("a", req);
  await first;
  const w = made.at(-1);
  w.deaf = true;
  const lost = E.solveSpot("b", req);
  await new Promise((r) => setTimeout(r));
  w.onerror({ message: "out of memory" });
  await assert.rejects(lost, /out of memory/);
  await E.solveSpot("c", req);
  assert.notEqual(made.at(-1), w);
});
