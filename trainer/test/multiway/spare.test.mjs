// What a phone and a computer do for a solution nobody waits for.   node --test trainer/test/multiway/spare.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

let clock = 0;
let phone = false;
const heard = {};
const battery = { charging: false };
globalThis.performance.now = () => clock;
globalThis.matchMedia = () => ({ matches: phone });
globalThis.addEventListener = (t, f) => (heard[t] = f);
globalThis.document = { hidden: false };
Object.defineProperty(globalThis, "navigator", { value: { getBattery: async () => battery }, configurable: true });
const S = await import("../../web/js/spare.js");

test("a computer goes on as long as the page is in front", () => {
  clock = 1e6;
  assert.equal(S.resting(), false);
  assert.equal(S.spent(1e6), false);
  document.hidden = true;
  assert.equal(S.resting(), true);
  document.hidden = false;
});
test("a phone rests half a minute after the last tap, plugged in or not", () => {
  phone = true;
  heard.pointerdown();
  clock += S.IDLE - 1;
  assert.equal(S.resting(), false);
  clock += 2;
  assert.equal(S.resting(), true);
  battery.charging = true;
  assert.equal(S.resting(), true);
  heard.pointerdown();
  assert.equal(S.resting(), false);
});
test("a phone gives a spot a short time, unless it says that it is plugged in", () => {
  battery.charging = true;
  assert.equal(S.spent(1e6), false);
  battery.charging = false;
  assert.equal(S.spent(S.SHORT - 1), false);
  assert.equal(S.spent(S.SHORT), true);
});
