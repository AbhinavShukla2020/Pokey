// A run goes on after every hand of a small drill has been dealt: the oldest come again, never one of the last few, and it is said that it was there.   node --test trainer/test/practice/run-on.test.mjs
globalThis.pokeyThrees = "on"; // the small drill among them is closed now (BLIND_THREES in trust.js); running on stays tested
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { drills: D, stop } = await import("../tutor/app.mjs");
const { lately } = await import("../../web/js/pre-sheet.js");
await D.flopsIn;
after(stop);
for (const id of ["vs-3bet", "open", "bb-defend"]) test(`${id}: 150 hands without an end`, async () => {
  const had = []; // as the feed in js/practice.js keeps them
  let again = 0;
  for (let i = 0; i < 150; i++) {
    const d = await D.drill(id).make({ avoid: lately(had) });
    assert.ok(!had.slice(-8).includes(d.sig), `${d.sig} was there a moment ago`);
    assert.equal(!!d.before, had.includes(d.sig));
    again += !!d.before;
    had.push(d.sig);
    if (had.length > 60) had.shift();
  }
  assert.equal(again > 0, id === "vs-3bet", `${again} hands came again`);
});
