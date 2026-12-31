// Where a play's gain comes from (web/js/why-parts.js): on rivers solved here the parts add up to what the solution itself says, a play the range hardly makes
// gives no reason, and a second way of working it out (parts-truth.mjs) finds the same parts.
import test, { after } from "node:test";
import assert from "node:assert/strict";
const { cards: C, load, stop } = await import("./app.mjs");
const { Tree } = await load("tree.js");
const { lateBook } = await load("late.js");
const { partsOf, split } = await load("why-parts.js");
const { against, playedOut } = await import("./parts-truth.mjs");
after(stop);

const rivers = [];
const starts = (await lateBook()).spots.flatMap((s) => s.starts).filter((s) => (typeof s.board === "string" ? C.parse(s.board) : s.board).length === 4);
for (const s of [0, 0.3, 0.6, 0.9].map((x) => starts[Math.floor(x * starts.length)])) {
  const four = typeof s.board === "string" ? C.parse(s.board) : s.board;
  const board = [...four, Array.from({ length: 52 }, (_, c) => (c * 17 + 5) % 52).find((c) => !four.includes(c))];
  const ranges = s.reach.map((t) => Float32Array.from(atob(t), (x, c) => (C.COMBOS[c].some((y) => board.includes(y)) ? 0 : x.charCodeAt(0) / 255)));
  const tree = new Tree({ ranges, board, pot: s.pot, stacks: s.stacks });
  await tree.node([]);
  for (const [key, v] of [...tree.cache]) {
    let j = 0;
    for (const [c, h] of v.hands) if (v.reach[v.player][c] > 0.05 && j++ % 40 === 0) rivers.push({ street: 3, view: v, tree, steps: key ? key.split(".").map(Number) : [], board, hero: { cards: C.COMBOS[c] }, ev: h.ev, acts: v.acts, pot: v.pot });
  }
}
const pairs = (d, f) => d.acts.forEach((_, a) => d.acts.forEach((_, b) => a !== b && f(a, b)));

test("the parts add up to what the solution says one play earns more than another", () => {
  let n = 0;
  for (const d of rivers) {
    const p = partsOf(d);
    pairs(d, (a, b) => {
      const s = split(p, a, b);
      if (!s) return;
      n++;
      const all = s.parts.reduce((t, x) => t + x.sum, 0);
      assert.ok(Math.abs(all - s.gap) < 1e-9 && s.parts.every((x) => Math.abs(x.hands.reduce((t, y) => t + y[1], 0) - x.sum) < 1e-9));
      assert.ok(Math.abs(s.gap - (d.ev[a] - d.ev[b])) <= 0.01 * d.pot + 0.04, `${s.gap} for ${d.ev[a] - d.ev[b]} in a pot of ${d.pot}`);
    });
  }
  assert.ok(n > 250, `${n} comparisons`); // 312 on the lesson turns of one build of the solver, 300 on those of the next
});

test("nothing is refused only because the sum is off", () => {
  let [n, off] = [0, 0];
  for (const d of rivers) {
    const p = partsOf(d);
    p?.acts.forEach((x, i) => { if (x && x.loose <= 0.05 && (p.mix[i] >= 0.05 || x.by.end)) { n++; if (Math.abs(p.ev[i] - d.ev[i]) > 0.002 * d.pot + 0.02) off++; } });
  }
  assert.ok(n > 150 && off <= 0.01 * n, `${off} of ${n}`);
});

test("a bet the range hardly makes gives no reason", () => {
  let n = 0;
  for (const d of rivers) d.acts.forEach((_, a) => { if (d.view.mix[a] < 0.05 && d.view.next(a) === "node") pairs(d, (x, y) => (x === a || y === a) && (assert.equal(split(partsOf(d), x, y), null), n++)); });
  assert.ok(n > 20, `${n}`);
});

test("another way of working it out finds the same parts", async () => {
  let n = 0;
  for (const d of rivers.filter((_, i) => i % 3 === 0)) {
    const [p, play] = [partsOf(d), await playedOut(d)];
    pairs(d, (a, b) => {
      const s = split(p, a, b);
      const t = s && against(d, play, a, b);
      if (!t) return;
      n++;
      for (const x of s.parts) assert.ok(Math.abs(x.sum - (t.of[`${x.reply} ${x.side}`]?.sum || 0)) <= 0.004 * d.pot + 0.02, `${x.reply} ${x.side}: ${x.sum} and ${t.of[`${x.reply} ${x.side}`]?.sum}`);
    });
  }
  assert.ok(n > 80, `${n}`);
});
