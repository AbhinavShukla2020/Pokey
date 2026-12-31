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
const alike = (b) => new Set(b.map((c) => c & 3)).size < 3; // two suits that are not on the board: most rivers are solved as another
const chosen = [starts.find((s) => alike(parse(s.board))), starts.find((s) => !alike(parse(s.board)))].filter(Boolean);
const pairs = (d, f) => d.acts.forEach((_, a) => d.acts.forEach((_, b) => a !== b && f(a, b)));
const all = [];
/** Everything that needs the turn in the solver is asked here, one turn after the other. */
for (const s of chosen) {
  const board = parse(s.board);
  const tree = new Tree({ ranges: s.reach.map((t) => Float32Array.from(atob(t), (x) => x.charCodeAt(0) / 255)), board, pot: s.pot, stacks: s.stacks });
  await tree.node([]);
  const spots = [];
  for (const [key, v] of [...tree.cache]) {
    let j = 0;
    for (const [c, h] of v.hands) if (v.reach[v.player][c] > 0.05 && j++ % 60 === 0) spots.push({ street: 2, view: v, tree, steps: key ? key.split(".").map(Number) : [], board, hero: { cards: C.COMBOS[c] }, ev: h.ev, acts: v.acts, pot: v.pot, toCall: v.toCall });
  }
  const said = JSON.stringify(await engine.solvedNode([]));
  for (const d of spots) d.parts = await turnParts(d);
  const same = JSON.stringify(await engine.solvedNode([])) === said;
  const root = spots.find((d) => !d.steps.length && d.parts);
  all.push({ tree, spots, same, root, play: root && (await turnPlayedOut(root)) });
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
  let n = 0;
  for (const { root: d, play } of all) pairs(d, (a, b) => {
    const s = split(d.parts, a, b);
    const t = s && against(d, play, a, b);
    if (!t) return;
    n++;
    for (const x of s.parts) assert.ok(Math.abs(x.sum - (t.of[`${x.reply} ${x.side}`]?.sum || 0)) <= 0.006 * d.pot + 0.02, `${x.reply} ${x.side}: ${x.sum} and ${t.of[`${x.reply} ${x.side}`]?.sum}`);
  });
  assert.ok(n > 1, `${n}`);
});

test("the request changes no other answer", () => assert.ok(all.every((x) => x.same)));

test("once another spot is in the solver nothing is said, and that spot stays there", async () => {
  const { spots } = all[0];
  const key = engine.live.key;
  assert.equal(await turnParts({ ...spots[0] }), null);
  assert.equal(engine.live.key, key);
  assert.ok(engine.live.info);
});
