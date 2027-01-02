// Flops whose file cannot be loaded: Practice deals another stored one and never solves here instead.
//   node --test trainer/test/practice/missing-flop.test.mjs
import "../core/late-on.mjs"; // its flops are of 4-bet pots on boards that have no grades
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install, stopWorkers, workers } from "../core/shim.mjs";

install();
after(stopWorkers);
// Three flops in the list: one that loads, one of the same pot that does not, and one of another pot that does not either.
const [one] = JSON.parse(fs.readFileSync(new URL("../flops/index.json", import.meta.url)));
const list = [one, { ...one, id: "btn-bb4-Ks7d2c", board: "Ks7d2c" }, { ...one, id: "co-btn4-Kd8c5h", match: "co-btn4", who: "BTN vs CO", line: ["f", "f", "r2.5", "r8", "f", "f", "r21", "c"], seats: [4, 5] }];
const real = globalThis.fetch;
const lost = [];
globalThis.fetch = (u) => {
  if (/flops\/index\.json/.test(String(u))) return Promise.resolve({ ok: true, status: 200, json: async () => list });
  if (/flops\/.*\.bin/.test(String(u)) && !String(u).includes(one.id)) return lost.push(String(u)), Promise.reject(new TypeError("offline"));
  return real(u);
};
const D = await import("../../web/js/drills.js");
await D.flopsIn;
assert.equal(D.flops().length, 3);

test("another stored flop is dealt in its place", { timeout: 60000 }, async () => {
  const drill = D.customDrill({ name: "x", street: "flop", pot: ["4bet"], hero: ["BB"], villain: ["BTN"] });
  for (let i = 0; i < 12; i++) assert.match((await drill.make({})).key, /K.8.5./);
  for (let i = 0; i < 6; i++) (await D.fullHand()).stop();
  assert.ok(lost.length > 0, "the others were asked for");
});

test("with none left a sentence says so, and nothing is solved", { timeout: 60000 }, async () => {
  const drill = D.customDrill({ name: "x", street: "flop", pot: ["4bet"], hero: ["BTN"], villain: ["CO"] });
  const says = (e) => e.unsolved === true && /could not be loaded\. Check your connection/.test(e.message);
  await assert.rejects(drill.make({}), says);
  await assert.rejects(D.fullHand({ entry: D.flops()[1] }), says);
  for (const w of workers) for (const m of w.sent) if (m.req?.op === "solveTo") assert.ok(m.req.board.length >= 8);
});

test("a page whose flops went with a new version says so at once, instead of asking for one after the other", { timeout: 60000 }, async () => {
  const says = (e) => e.newer === true && /new version of Pokey\. Load the page again/.test(e.message);
  const more = Array.from({ length: 30 }, (_, i) => ({ ...list[2], id: `co-btn4-gone${i}` }));
  D.flops().push(...more);
  globalThis.pokeyNewer = async () => true;
  lost.length = 0;
  const drill = D.customDrill({ name: "x", street: "flop", pot: ["4bet"], hero: ["BTN"], villain: ["CO"] });
  await assert.rejects(drill.make({}), says);
  assert.equal(lost.length, 1);
  await assert.rejects(D.fullHand({ entry: D.flops()[1] }), says);
  delete globalThis.pokeyNewer;
});
