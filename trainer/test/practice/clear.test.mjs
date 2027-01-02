// Most spots after the flop have a clear answer, a few are close on purpose, and the right play is spread as it was before.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

process.env.FLOPS = fileURLToPath(new URL("../tutor/claims/", import.meta.url));
globalThis.pokeyAllSpots = true;
const { drills, model: M, stop } = await import("../tutor/app.mjs");
const { seeded } = await import("../tutor/reasons.mjs");
after(stop);

/** Nothing to get wrong: no kind of play is graded as a mistake. Two right plays and a wrong one make a fair question. */
const close = (d) => !M.byKind(d).some((g) => ((x) => M.counts(x) && x.score < 100)(M.grade(d, g.i, { simple: true })));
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
  const l = await deal("vs-cbet", 600, { level: 2 }); // 4.4% of 1,000 are close: among 120 it was 2 or 3
  assert.ok(share(l, close) < 0.35 && share(l, close) > 0.005, String(share(l, close))); // 1.7% since only the button's flops are dealt
});

test("no play becomes the answer every time", async () => {
  const tells = () => 1; // who chooses by the answer is dealt as before
  const [now, was] = [await deal("vs-cbet", 200), await deal("vs-cbet", 200, { tells })];
  const of = (l, k) => share(l, (d) => M.kindOf(d.acts[M.mainOf(d)]) === k);
  for (const k of ["fold", "call", "raise"]) assert.ok(Math.abs(of(now, k) - of(was, k)) < 0.2, `${k}: ${of(now, k)} now, ${of(was, k)} before`);
  assert.ok(share(was, close) > share(now, close));
});
