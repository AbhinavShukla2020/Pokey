// Most spots after the flop have a clear answer, a few are close on purpose, and the right play is spread as it was before.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

process.env.FLOPS = fileURLToPath(new URL("../tutor/claims/", import.meta.url));
globalThis.pokeyAllSpots = true;
const { drills, model: M, stop } = await import("../tutor/app.mjs");
const { seeded } = await import("../tutor/reasons.mjs");
after(stop);

const close = (d) => {
  const best = {};
  d.acts.forEach((a, i) => (best[M.kindOf(a)] = Math.max(best[M.kindOf(a)] ?? -1e9, d.ev[i])));
  const [x, y] = Object.values(best).sort((a, b) => b - a);
  return (x - y) / Math.max(1, d.pot) < M.margin(d);
};
async function deal(id, n, opt) {
  const l = [];
  for (let i = 0; i < n; i++) {
    seeded(i * 7919 + 5);
    l.push(await drills.drill(id).make({ stored: true, ...opt }));
  }
  return l;
}
const share = (l, f) => l.filter(f).length / l.length;

test("flop spots: few are close, and there are some", async () => {
  const l = await deal("vs-cbet", 120, { level: 2 });
  assert.ok(share(l, close) < 0.35 && share(l, close) > 0.02, String(share(l, close)));
  // Who wants close decisions gets more of them.
  assert.ok(share(await deal("vs-cbet", 120, { level: 3 }), close) > share(l, close));
});

test("no play becomes the answer every time", async () => {
  const tells = () => 1; // who chooses by the answer is dealt as before
  const [now, was] = [await deal("vs-cbet", 200), await deal("vs-cbet", 200, { tells })];
  const of = (l, k) => share(l, (d) => M.kindOf(d.acts[M.mainOf(d)]) === k);
  for (const k of ["fold", "call", "raise"]) assert.ok(Math.abs(of(now, k) - of(was, k)) < 0.2, `${k}: ${of(now, k)} now, ${of(was, k)} before`);
  assert.ok(share(was, close) > share(now, close));
});
