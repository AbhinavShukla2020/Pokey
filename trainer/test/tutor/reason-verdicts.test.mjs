// The reasons a player can give for a choice (web/js/reasons.js): each verdict against facts worked out apart from it, nothing about
// the answer in what is offered, and the sums over many answers.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
process.env.FLOPS ??= fileURLToPath(new URL("./claims/", import.meta.url));
const { stop } = await import("./app.mjs");
const { R, survey } = await import("./reason-verdicts.mjs");
after(stop);

const s = await survey(+process.env.PER || 2, +process.env.SEED || 21);

test("every verdict holds against facts worked out apart from it", () => {
  assert.ok(s.answers > 100, `${s.answers} answers`);
  assert.deepEqual(s.faults, []);
});
test("a right play mostly finds its main reason on offer, and always wrong ones somewhere", () => {
  assert.ok(s.right.main / s.right.n > 0.7, JSON.stringify(s.right));
  assert.ok(s.right.wrong / s.right.n > 0.5, JSON.stringify(s.right));
});
test("neither place nor length gives the main reason away", () => {
  const by = {};
  for (const [k, n] of Object.entries(s.place)) by[k[0]] = (by[k[0]] || 0) + n;
  for (const k of "12345") assert.ok(by[k] / s.mains > 0.05 && by[k] / s.mains < 0.4, `${k}: ${by[k]} of ${s.mains}`);
  assert.ok(s.long / s.mains < 0.4, `${s.long} of ${s.mains} are the longest`);
});
test("the reasons on offer are the same whatever the solver says", () => {
  for (const { d, o } of s.shown) {
    const other = { ...d, freq: [...d.freq].reverse(), ev: d.ev && d.ev.map((x) => -x), meet: null, eq: null };
    assert.deepEqual(R.offered(other, o.i), R.offered(d, o.i));
  }
});
test("several reasons in one word", () => {
  const v = (...l) => R.sumUp(l.map((x) => ({ v: x })));
  assert.equal(v(), "none");
  assert.equal(v("main", "wrong"), "mixed");
  assert.equal(v("main", "minor"), "main");
  assert.equal(v("minor", "wrong"), "wrong");
  assert.equal(v("unknown", "minor"), "minor");
  assert.equal(v("unknown"), "unknown");
});
const a = (g, i, v, more) => ({ g, why: { r: [{ i, v, x: i === "protect" ? "behind" : undefined }], v, ...more } });
test("right plays with a wrong reason are counted, late and unjudged ones are not", () => {
  const t = R.tally([a("best", "price", "main"), a("good", "price", "wrong"), a("best", "protect", "minor"), a("best", "price", "unknown"), a("best", "price", "wrong", { late: 1 }), a("mistake", "ahead", "minor"), a("unsure", "price", "unknown"), { g: "best" }, { g: "best", why: { r: "x" } }, { g: "best", why: null }]);
  assert.deepEqual([t.plays, t.slips.length, t.beside.length, t.sound.length], [3, 1, 1, 1]);
});
test("a habit takes five cases, and fewer are called too few", () => {
  const n = (k) => R.tally(Array.from({ length: k }, () => a("mistake", "protect", "wrong"))).habit;
  assert.equal(n(1), null);
  assert.equal(n(4).sure, false);
  assert.match(R.reasonFacts(Array.from({ length: 4 }, () => a("mistake", "protect", "wrong"))).join(" "), /can be chance/);
  assert.equal(n(5).sure, true);
  assert.match(n(5).text, /to protect/);
  // Five wrong among many right uses is no habit.
  assert.equal(R.tally([...Array(5).fill(a("mistake", "price", "wrong")), ...Array(20).fill(a("best", "price", "main"))]).habit.sure, false);
  assert.deepEqual(R.reasonFacts([{ g: "best" }]), []);
});
