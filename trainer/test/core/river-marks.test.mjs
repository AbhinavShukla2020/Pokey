// A river is solved far enough that a play is not called wrong when it costs nothing. The rivers in river-marks.json are three that Practice
// dealt (test/practice/served.mjs, seed 2612), chosen because plays the solver seldom makes were among the worst off there: UTG with
// AhJh on Jc Ts 3s 7h 4d, for one, had a bet of a third of the pot called an inaccuracy of 1.2% that costs 0.25%.
import "../core/late-on.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { rawEngine } from "./shim.mjs";
import * as M from "../../web/js/model.js";
import { LATE } from "../../web/js/tree.js";

const call = rawEngine({ preflop: false });
const spots = JSON.parse(fs.readFileSync(new URL("river-marks.json", import.meta.url)));

/** Every hand at the decision after a solve to `target`, and how far the solve came. */
function solve(s, target) {
  call({ op: "solve", board: s.board, pot: s.pot, stack: s.stack, ranges: s.ranges, maxMb: 700 });
  let r;
  do r = call({ op: "more", iters: 40, ms: 1e6 }); while (r.exploit > target);
  return { exploit: r.exploit, hands: call({ op: "node", steps: s.steps }).hands };
}

test("a river play is seldom called wrong when a solve ten times finer says it costs next to nothing", () => {
  let marks = 0;
  let wrong = 0;
  for (const s of spots) {
    const now = solve(s, LATE.river.target);
    const fine = new Map(solve(s, 0.00001).hands.map((h) => [h[0], h[3]]));
    const margin = M.margin({ street: 3, exploit: now.exploit });
    for (const [c, , freq, ev] of now.hands) {
      const best = Math.max(...ev);
      const real = fine.get(c);
      ev.forEach((x, i) => {
        if (freq[i] >= 0.15 || (best - x) / s.win < margin) return;
        marks++;
        wrong += (Math.max(...real) - real[i]) / s.win < 0.0025;
      });
    }
  }
  assert.ok(marks > 500, `${marks} marks`);
  assert.ok(wrong / marks < 0.03, `${wrong} of ${marks} plays called wrong cost less than a quarter of a percent of the pot`);
});
