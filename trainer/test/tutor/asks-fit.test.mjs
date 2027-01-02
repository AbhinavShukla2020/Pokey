// What the tutor offers to be asked has to fit the spot: nothing about mixing where the solver does not mix or where nothing is graded, and
// nothing about sizes where they are not reliable.
//   node --test trainer/test/tutor/asks-fit.test.mjs
import "../core/late-on.mjs"; // its subject is graded streets, also while none are graded
import test, { after } from "node:test";
import assert from "node:assert/strict";
import "./library.mjs";
import { cards as C, drills, facts, load, model as M, stop } from "./app.mjs";
after(stop);

const MIX = "Why does the solver mix here?";
const asks = (d, chosen) => facts.suggestions({ kind: "decision", decision: d, chosen });
const base = { kind: "postflop", key: "x|", title: "BB vs BTN", street: 1, board: C.parse("Kd8c5h"), pot: 5.5, toCall: 0, seats: [{ name: "BB", stack: 97.5, bet: 0, hero: true }, { name: "BTN", stack: 97.5, bet: 0 }], hero: { seat: 0, cards: C.parse("AhQh") }, history: [], view: null, acts: [{ t: "x" }, { t: "b", to: 2 }, { t: "b", to: 5 }] };

test("mixing is asked about only where two different plays are mixed", () => {
  for (const [freq, ev, mixes] of [[[0.5, 0.5, 0], [2, 2, 1], true], [[0.02, 0.98, 0], [1, 2, 1], false], [[0, 0.5, 0.5], [1, 2, 2], false], [[0.1, 0.5, 0.4], [1, 2, 2], false], [[0.3, 0.4, 0.3], [2, 2, 2], true]]) {
    const d = { ...base, freq, ev };
    for (const i of [undefined, freq.indexOf(Math.max(...freq))]) assert.equal(asks(d, i).includes(MIX), mixes, `${freq} ${i}: ${asks(d, i)[0]}`);
  }
  assert.equal(asks({ ...base, freq: [0, 0.5, 0.5], ev: [1, 2, 2] })[0], "Why is betting right here?");
});
test("where nothing is graded it asks about that", () => {
  for (const view of [{ simple: true }, { ungraded: true }, { rare: 0.01 }]) {
    const d = { ...base, freq: [0.5, 0.5, 0], ev: [2, 2, 1], view };
    for (const i of [undefined, 0, 1]) {
      const l = asks(d, i);
      assert.equal(l[0], "Why is this answer uncertain?");
      assert.ok(!l.includes(MIX) && !l.some((t) => /right here|better than|What is wrong/.test(t)), l.join(" | "));
    }
  }
});
test("where sizes are not reliable no size is asked about", () => {
  const l = asks({ ...base, freq: [0.02, 0.98, 0], ev: [1, 2, 1], view: { close: 0.5 } });
  assert.equal(l[0], "Why is betting right here?");
  assert.ok(!l.includes("How do I pick a bet size here?"));
});
test("dealt spots: the first question agrees with the grade and the shares", async () => {
  let [n, mixed, open] = [0, 0, 0];
  const bad = [];
  for (const x of drills.DRILLS.filter((y) => y.available !== false && y.id !== "full-hand")) for (let k = 0; k < 4; k++) {
    const d = await x.make({ level: 1 + (k % 3) }).catch(() => null);
    if (!d) continue;
    for (const i of [undefined, ...d.acts.keys()]) {
      n++;
      const l = asks(d, i);
      const by = {};
      d.acts.forEach((a, j) => (by[M.kindOf(a)] = (by[M.kindOf(a)] || 0) + d.freq[j]));
      const g = i === undefined ? null : M.grade(d, i);
      const unsure = g ? g.grade === "unsure" && !g.tied : M.doubtful(d, M.mainOf(d));
      if (unsure) open++;
      if (l.includes(MIX)) {
        mixed++;
        if (unsure || Math.max(...Object.values(by)) >= 0.86 || d.freq.words) bad.push(`${d.key} ${i} ${d.freq.map((f) => f.toFixed(2))} ${g?.grade}`);
      }
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(n > 200 && mixed > 5, `${n} spots, ${mixed} mixed, ${open} uncertain`);
  console.log(`${n} spots, ${mixed} mixed, ${open} uncertain`);
});
