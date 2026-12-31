// "5 to 30 minutes to go" while a flop is solved: does the true time lie in the range said, 9 times out of 10?
// flop-rounds.json holds whole solves, [rounds, distance, milliseconds] every 8 rounds, from engine/examples/rounds.rs on a busy Mac, three solves side by side: the time of a round changed up to twofold on the way.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import "../core/shim.mjs";
const { togo } = await import("../../web/js/flop-job.js");
const flops = JSON.parse(fs.readFileSync(new URL("flop-rounds.json", import.meta.url)));
const told = (x) => {
  const seen = x.seen.map(([iters, exploit, ms]) => ({ iters, exploit, ms }));
  return seen.slice(0, -1).flatMap((s, i) => {
    const t = togo(seen.slice(0, i + 1));
    const left = (seen.at(-1).ms - s.ms) / 60000;
    return t && !t.late ? [{ s, ok: left >= Math.floor(t.low) && left <= Math.ceil(t.high) }] : [];
  });
};

test("nothing is said before it is known", () => {
  assert.equal(togo([]), null);
  for (const x of flops) assert.ok(told(x).every(({ s }) => s.iters >= 60 && s.ms >= 45000), x.id);
});
test("the range holds 9 times out of 10", () => {
  // Every flop counts the same. One of them had not come to its end after 4,808 rounds, so whatever was said about it was wrong.
  const all = flops.map((x) => (x.seen.at(-1)[1] > 0.0014 ? 0 : ((l) => l.filter((y) => y.ok).length / l.length)(told(x))));
  assert.ok(all.reduce((a, b) => a + b, 0) / all.length >= 0.9, all.map((x) => x.toFixed(2)).join(" "));
  assert.ok(all.filter((x) => x >= 0.9).length >= 0.9 * all.length);
});
test("a flop that takes longer than any counted gets no number", () => {
  const x = flops.find((y) => y.seen.at(-1)[0] > 4000);
  assert.deepEqual(togo(x.seen.slice(0, 300).map(([iters, exploit, ms]) => ({ iters, exploit, ms }))), { late: true });
});
