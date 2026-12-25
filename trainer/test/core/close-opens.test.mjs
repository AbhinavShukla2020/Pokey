// The list of opens too close to call a mistake belongs to the charts it names. Other charts: make the marks again, then node trainer/close-opens.mjs.
//   node --test trainer/test/core/close-opens.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install, stopWorkers } from "./shim.mjs";
install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const own = JSON.parse(fs.readFileSync(new URL("../../web/data/close-opens.json", import.meta.url)));
const [S, C, M] = await Promise.all(["seats.js", "close-opens.js", "model.js"].map((f) => import(`../../web/js/${f}`)));
const { parse, className, CLASS } = await import("../../web/js/cards.js");
const { SEATS } = await import("../../close-opens.mjs");
after(stopWorkers);
const q = (hand, line, i, fold, n = 6, to = 2.5) => ({ k: M.preKey(line, 100, n), c: parse(hand), acts: ["f", "r" + to], f: [fold, 100 - fold], e: null });

test("the marks were made for the charts that are here", async () => {
  assert.equal(own.charts, await S.openPrint(), "the charts have changed: measure the opens again and run trainer/close-opens.mjs");
  assert.deepEqual(own.seats, Object.fromEntries(Object.entries(SEATS)), "the seats that failed their check stay out");
  assert.ok(own.source.length > 100);
});

test("no hand that is clear to everybody is on the list", () => {
  for (const [behind, l] of Object.entries(own.marks)) {
    for (const h of ["AA", "KK", "QQ", "JJ", "TT", "AKs", "72o", "83o", "94o", "J4o"]) assert.ok(!(h in l), `${h}, ${behind} behind`);
    for (const h of Object.keys(l)) assert.ok(CLASS.some((k) => className(k) === h), h);
  }
});

test("nothing is close before the list is there, and then only what was measured", async () => {
  const btn = ["f", "f", "f"];
  assert.equal(C.closeness(q("Qc6d", btn, 1, 98), 1), null, "not loaded yet");
  await C.closeOpens();
  assert.equal(C.closeness(q("Qc6d", btn, 1, 98), 1).say, "The chart mostly folds this hand, but it is close: as far as we can measure, opening it costs next to nothing.");
  assert.equal(C.closeness(q("Ac6d", btn, 0, 10), 0).say, "The chart mostly opens this hand, but it is close, too close to call the fold wrong.");
  assert.equal(C.closeness(q("Qc6d", btn, 1, 100), 1).v, "maybe", "the chart never does it");
  assert.equal(C.closeness(q("Qc6d", btn, 1, 98), 0), null, "the chart's own play");
  for (const [x, why] of [
    [q("7c2d", btn, 1, 98), "not marked"], [q("Qc6d", btn, 1, 98, 6, 4.2), "another size"], [{ ...q("Qc6d", btn, 1, 98), k: M.preKey(btn, 40) }, "other stacks"],
    [q("Qc6d", ["f", "f", "c"], 1, 98), "somebody limped"], [q("Qc6d", ["f", "f", "r2.5"], 1, 98), "somebody raised"], [q("Qc6d", [...btn, "f"], 1, 98), "small blind"],
    [q("Ac8d", [], 1, 98, 7), "first of seven"], [q("Ac8d", ["f"], 1, 98, 7), "second of seven"], [q("Ac8d", [], 1, 98, 8), "first of eight"], [q("Ac8d", ["f"], 1, 98, 8), "second of eight"],
    [{ ...q("Qc6d", btn, 1, 98), opened: 4 }, "the player made it bigger"], [{ ...q("Qc6d", btn, 1, 98), e: [0, -0.01] }, "a value is known"],
  ]) assert.equal(C.closeness(x, 1), null, why);
  assert.ok(C.closeness(q("Qc6d", ["f", "f", "f", "f", "f"], 1, 98, 8), 1), "the button of eight");
});
