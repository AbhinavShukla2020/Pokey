// node --test trainer/test/multiway/small-bet.test.mjs     Several players: a small bet that is clearly behind is not "right" because only the big one cannot be told from a check.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
const [L, M, MW, C, Z] = await Promise.all(["multiway-lib", "model", "multiway", "cards", "size-mark"].map((f) => load(`${f}.js`)));
after(stop);
test("a size in doubt leaves the whole play without a grade, and nothing else changes", async () => {
  let [mixed, right] = [0, 0];
  for (const id of ["co-btn-bb-Kd8c5h", "limp3-Kd8c5h"]) {
    const pot = await L.openPot(id), k = pot.streets.findIndex((s) => s.cards.length === 5);
    for (const x of pot.streets[k].nodes) {
      const v = pot.node(k, x.s).priced();
      for (const [c] of v.hands) {
        const d = MW.decision(v, [...C.COMBOS[c]].reverse());
        for (const i of v.acts.keys()) {
          const g = M.grade(d, i, { simple: true }), same = v.acts.map((_, j) => j).filter((j) => M.kindOf(v.acts[j]) === M.kindOf(v.acts[i]) && !d.open?.includes(j));
          if (g.mixed) mixed++, assert.ok(!M.counts(g) && !M.counts(Z.gradeAnswer(d, i)) && !MW.gradable(v, v.at(c)), `${id} ${v.key} ${c}`);
          if (M.counts(g) && g.score === 100) right++, assert.ok(same.every((j) => M.rival(d, j) < 0), `${id} ${v.key} ${c}`);
        }
      }
    }
  }
  assert.ok(mixed > 400 && right > 5000, `${mixed} ${right}`);
});
