// The ways to the flop that are worked out without the charts (plainLine in flop-pool.js) are what the engine says, at every table, and every hand solved ahead begins with one of them.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install, stopWorkers } from "../core/shim.mjs";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
const { optAt, plainLine, tellAt } = await import("../../web/js/flop-pool.js");
const { preflop, sizeNote } = await import("../../web/js/engine.js");
const { entries } = await import("../../web/js/stored.js");
const R = await import("../../web/js/late-ready.js");
after(stopWorkers);
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../../web/data/${f}/index.json`, import.meta.url), "utf8"));
const all = entries(read("flops"));

test("a line told without the charts is the engine's, and has no size that was not trained", async () => {
  const some = new Map(all.flatMap((e) => [6, 7, 8].flatMap((n) => tellAt(e, n) || [])).map((e) => [JSON.stringify([e.line, optAt(e)]), e]));
  let own = 0;
  for (const [what, e] of some) {
    const x = plainLine(e);
    if (!x) continue;
    own++;
    const pf = await preflop(e.line.map(String), optAt(e));
    assert.deepEqual(x.log, pf.log.map(({ seat, a }) => ({ seat, a })), what);
    assert.deepEqual(x.seats.map((s) => s.stack), pf.seats.map((s) => s.stack), what);
    assert.equal(await sizeNote(e.line.map(String), optAt(e)), "", what);
  }
  assert.ok(own >= 4, `${own} lines`);
  assert.ok([...some.values()].some((e) => !plainLine(e)), "the others are asked of the engine");
});
test("every hand solved ahead begins with such a line", () => {
  const by = new Map(all.map((e) => [e.id, e]));
  const l = R.openList(read("late")).filter((x) => by.has(x.f));
  assert.ok(l.length > 500);
  for (const f of new Set(l.map((x) => x.f))) assert.ok(plainLine(by.get(f)), f);
});
test("other lines are left alone", () => {
  const e = all.find((x) => plainLine(x));
  for (const line of [["f", "f", "f", "r5", "f", "c"], ["f", "f", "r2.5", "c", "f", "f"], ["f", "f", "f", "f", "r2.5", "c"], ["f", "f", "f", "r2.5", "r10", "f", "c"], ["f", "f", "f", "f", "c", "x"]]) assert.equal(plainLine({ ...e, line }), null, line.join(" "));
});
