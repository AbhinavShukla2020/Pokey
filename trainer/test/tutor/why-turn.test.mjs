// Where a turn play's gain comes from: one request to the engine ("why"), asked while the turn is in it. The parts add up to the values the engine gives, asking it
// decision by decision finds the same parts, the request changes no other answer, and once another spot is in the solver nothing is said.
import test, { after } from "node:test";
import assert from "node:assert/strict";
const { cards: C, engine, load, stop } = await import("./app.mjs");
const { Tree } = await load("tree.js");
const { lateBook } = await load("late.js");
const { turnParts, split } = await load("why-parts.js");
const { against, turnPlayedOut } = await import("./parts-truth.mjs");
after(stop);

const parse = (b) => (typeof b === "string" ? C.parse(b) : b);
const starts = (await lateBook()).spots.flatMap((s) => s.starts).filter((s) => parse(s.board).length === 4);
const weights = (s) => s.reach.map((t) => Float32Array.from(atob(t), (x) => x.charCodeAt(0) / 255));
const real = [0.2, 0.6].map((x) => starts[Math.floor(x * starts.length)]).map((s) => ({ ...s, board: parse(s.board), ranges: weights(s) }));
// None of them leaves two suits alike, where most rivers are solved as the mirror image of another. So one more, on a board of one suit, every suit of a hand as likely as the next.
const board = C.parse("Th9h4h2h");
const even = (r) => {
  const sort = (c) => { const [a, b] = C.COMBOS[c]; return `${a >> 2} ${b >> 2} ${(a & 3) === (b & 3)}`; };
  const by = {};
  r.forEach((w, c) => { const x = (by[sort(c)] ??= [0, 0]); x[0] += w; x[1]++; });
  return r.map((_, c) => (C.COMBOS[c].some((x) => board.includes(x)) ? 0 : by[sort(c)][0] / by[sort(c)][1]));
};
const chosen = [{ ...real[0], board, ranges: real[0].ranges.map(even) }, ...real];
const pairs = (d, f) => d.acts.forEach((_, a) => d.acts.forEach((_, b) => a !== b && f(a, b)));
const all = [];
/** Everything that needs the turn in the solver is asked here, one turn after the other. */
for (const s of chosen) {
  const { board, ranges } = s;
  const tree = new Tree({ ranges, board, pot: s.pot, stacks: s.stacks });
  await tree.node([]);
  const spots = [];
  for (const [key, v] of [...tree.cache]) {
    let j = 0;
    for (const [c, h] of v.hands) if (v.reach[v.player][c] > 0.05 && j++ % 60 === 0) spots.push({ street: 2, view: v, tree, steps: key ? key.split(".").map(Number) : [], board, hero: { cards: C.COMBOS[c] }, ev: h.ev, acts: v.acts, pot: v.pot, toCall: v.toCall });
  }
  const said = JSON.stringify(await engine.solvedNode([]));
  for (const d of spots) d.parts = await turnParts(d);
  const same = JSON.stringify(await engine.solvedNode([])) === said;
  // Two hands of each turn are played out: hundreds of questions.
  const most = (d) => { let n = 0; pairs(d, (a, b) => split(d.parts, a, b) && n++); return n; };
  const some = spots.filter(most).sort((x, y) => most(y) - most(x)).filter((_, i, l) => i === 0 || i === l.length >> 1);
  const played = [];
  for (const d of some) played.push([d, await turnPlayedOut(d), await turnPlayedOut(d, { second: true })]);
  all.push({ spots, same, played });
}

test("the parts of a turn play add up to what the engine says it is worth", () => {
  let [n, off, known] = [0, 0, 0];
  for (const { spots } of all) for (const d of spots) {
    d.parts?.acts.forEach((x, i) => { if (x) { n++; if (Math.abs(d.parts.ev[i] - d.ev[i]) > 0.003 * d.pot + 0.02) off++; } });
    pairs(d, (a, b) => split(d.parts, a, b) && known++);
  }
  assert.ok(n > 60 && off <= 0.01 * n, `${off} of ${n}`);
  assert.ok(known > 20, `${known} comparisons are said`);
});

test("asked decision by decision, the engine gives the same parts", () => {
  let [n, lacking] = [0, 0];
  for (const { played } of all) for (const [d, play, other] of played) pairs(d, (a, b) => {
    const s = split(d.parts, a, b);
    const t = s && against(d, play, a, b);
    if (!t) return;
    // A node leaves out hands that hardly get there, so an answer asked for can lack some: then the asked sum is off as a whole, and its parts prove nothing.
    if (Math.abs(t.gap - s.gap) > 0.002 * d.pot + 0.02) return void lacking++;
    n++;
    const u = against(d, other, a, b);
    // Between the two, where the player could as well go on in another way.
    for (const x of s.parts) {
      const l = [t, u].map((y) => y.of[`${x.reply} ${x.side}`]?.sum || 0);
      const far = Math.max(Math.min(...l) - x.sum, x.sum - Math.max(...l));
      assert.ok(far <= 0.006 * d.pot + 0.02, `${x.reply} ${x.side}: ${x.sum} and ${l}, in all ${s.gap} and ${t.gap}, ${u.gap}`);
    }
  });
  assert.ok(n > 8 && lacking < n && all.every((x) => x.played.length && x.played.every(([, y]) => y)), `${n} comparisons, ${lacking} lacking`);
});

test("the request changes no other answer", () => assert.ok(all.every((x) => x.same)));

test("once another spot is in the solver nothing is said, and that spot stays there", async () => {
  const { spots } = all[0];
  const key = engine.live.key;
  assert.equal(await turnParts({ ...spots[0] }), null);
  assert.equal(engine.live.key, key);
  assert.ok(engine.live.info);
});
