// node --test trainer/test/playbook/stored.test.mjs   Which stored flops a plan may be tested on. The list is made up; no flop is opened.
import test, { after } from "node:test";
import assert from "node:assert/strict";

globalThis.pokeyOneRiver = false; // as if flops with one river size were not graded (js/menu.js)
const { install, stopWorkers } = await import("../core/shim.mjs");
await import("../core/dom.mjs");
install();
const FULL = { bet: [[0.33, 0.75], [0.5, 1], [0.75, 1.3]], raise: [[0.75], [0.75], [0.75]] };
const ONE = { ...FULL, bet: [[0.33, 0.75], [0.5, 1], [0.75]] };
const OLD = { bet: [[0.33, 0.75], [0.75], [0.75]], raise: [[0.75], [], []] };
const mix = { acts: [{ t: "x" }, { t: "b", to: 1.81 }, { t: "b", to: 4.12 }], mix: [0.6, 0.2, 0.2], ev: 2.5 };
const entry = (board, betting, more = {}) => ({ id: `btn-bb-${board}`, match: "btn-bb", who: "BTN vs BB", pot_type: "raised pot", line: ["f", "f", "f", "r2.5", "f", "c"], seats: [1, 5], board, betting, pot: 5.5, stack: 97.5, exploit: 0.001, root: mix, reply: mix, ...more });
const ACES = ["AsKd4c", "Ah9s4s", "Ad7c2h", "AcTd6s"];
const LOW = ["9s5d2c", "8h6s3s", "7d5c2h", "Tc6d4s", "9h8d3c", "8s4d2h"];
const list = [...ACES.map((b) => entry(b, FULL)), entry("AcJd8h", ONE), entry("AhQd5c", ONE), entry("As8d3h", OLD), ...LOW.map((b) => entry(b, FULL)), entry("4h4d2c", FULL, { root: undefined })];
const plain = globalThis.fetch;
globalThis.fetch = async (u) => (/flops\/index\.json/.test(String(u)) ? { ok: true, json: async () => structuredClone(list) } : /data\/flops\//.test(String(u)) ? { ok: false, status: 404 } : plain(u));
const load = (f) => import("../../web/js/" + f);
const B = await load("playbook.js");
const C = await load("playbook-check.js");
const drills = await load("drills.js");
after(stopWorkers);
const plan = (high, x) => ({ ...B.blank(8), hero: "BTN", foe: "BB", flop: { high }, does: Object.fromEntries(B.HANDS.map(([k]) => [k, "small"])), ...x });

test("too few flops: how many there are, and no verdict", async () => {
  const p = plan("ace");
  const f = await C.flopsFor(p);
  assert.deepEqual([f.n, f.coarse], [4, false], "neither the simplified flop nor those with one river size, at a table of eight");
  assert.deepEqual(f.all.map((x) => x.from.board).sort(), [...ACES].sort());
  await assert.rejects(C.checkPlan(p), /Only 4 of our solved flops fit this plan, and it takes 6/);
  await assert.rejects(C.checkPlan(plan("ace", { flop: { high: "ace", suits: "mono" } })), /None of our solved flops fits/);
  assert.match(C.tooFew(1), /Only 1 of our solved flops fits/);
  assert.equal(C.tooFew(6), "");
});
test("enough of them, but none can be loaded: an error, not a verdict, and nothing solved instead", async () => {
  const p = plan("low");
  assert.equal((await C.flopsFor(p)).n, 6, "a flop without its overview is not used");
  const steps = [];
  await assert.rejects(C.checkPlan(p, { onStep: (x) => steps.push(x) }), /could not be loaded/);
  assert.ok(!steps.some((x) => x.solving || x.sum));
});
test("a drill needs a stored flop of its kind", async () => {
  await drills.flopsIn;
  assert.equal(drills.planDrill(plan("ace")).available, true);
  assert.equal(drills.planDrill(plan("ace", { flop: { suits: "mono" } })).available, false);
});
