// The plan of a Study page stays short, and nothing of it is lost.   node --test trainer/test/study/fold.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { leadOf } from "../../web/js/study-fold.js";
test("three sentences stay, the rest waits, nothing is lost", () => {
  const t = "Call with about half of your hands. BTN bets with good hands here. For 1.8 bb you can win 7.3 bb, so a call has to win about one time in five. Your strong hands mostly call. Your hands with nothing mostly fold.";
  const { lead, rest } = leadOf(t);
  assert.equal(lead.match(/\.( |$)/g).length, 3);
  assert.ok(lead.includes("1.8 bb you can win 7.3 bb"), "a number is no end of a sentence");
  assert.equal(`${lead} ${rest}`, t);
  assert.deepEqual(leadOf("One. Two. Three."), { lead: "One. Two. Three.", rest: "" });
});
