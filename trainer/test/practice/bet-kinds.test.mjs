// Flop bet, acting last: the list of what each stored flop has (data/bet-kinds.json) is the one the flops give, and with it a hand takes one or two flops, where a phone loaded up to 160 before.
//   node --test trainer/test/practice/bet-kinds.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import fs from "node:fs";
globalThis.pokeyAllSpots = false;
const { drills: D, stop } = await import("../tutor/app.mjs");
const { seeded } = await import("../tutor/reasons.mjs");
const { kinds } = await import("../../bet-kinds.mjs");
after(stop);
await D.listsIn;
const plain = globalThis.fetch;
let opened = new Set();
let away = false;
globalThis.fetch = (u, ...x) => {
  const m = /flops\/(.+)\.bin/.exec(String(u));
  if (m) opened.add(m[1]);
  return away && String(u).includes("bet-kinds.json") ? Promise.reject(new TypeError("Failed to fetch")) : plain(u, ...x);
};
const avoid = [];
const flops = [];
const deal = async (seed, opt) => {
  seeded(seed);
  opened = new Set();
  const d = await D.drill("cbet-ip").make({ level: 2, wide: false, stored: true, avoid: new Set(avoid), flops, ...opt });
  avoid.push(d.sig);
  flops.push(d.flop);
  return opened.size;
};
test("without the list a hand is dealt all the same", async () => {
  away = true;
  for (let i = 0; i < 3; i++) await deal(i * 7919 + 5);
  away = false;
});
test("a hand takes one or two flops", async () => {
  for (const [opt, most] of [[{}, 3], [{ hard: true }, 1.5]]) {
    const n = [];
    for (let i = 0; i < 40; i++) n.push(await deal(i * 7919 + 77, opt));
    const mean = n.reduce((a, b) => a + b, 0) / n.length;
    assert.ok(mean <= most && Math.max(...n) <= 20, `${opt.hard ? "Hard" : "Adapts"}: ${mean} flops a hand, ${Math.max(...n)} at most`);
  }
});
test("the list is what the stored flops give", async () => {
  const file = JSON.parse(fs.readFileSync(new URL("../../web/data/bet-kinds.json", import.meta.url))).flops;
  assert.ok(isDeepStrictEqual(file, await kinds()), "run node trainer/bet-kinds.mjs"); // no list of the differences: for big files node needs gigabytes for it
});
