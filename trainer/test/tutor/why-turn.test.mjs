// Where a turn play's gain comes from: one request to the engine ("why"), asked while the turn is in it. The parts add up to the values the engine gives, asking it
// decision by decision finds the same parts, the request changes no other answer, and once another spot is in the solver nothing is said.
import test, { after } from "node:test";
import assert from "node:assert/strict";
const { cards: C, engine, load, stop } = await import("./app.mjs");
const { Tree } = await load("tree.js");
const { lateBook } = await load("late.js");
const { turnParts, split } = await load("why-parts.js");
const { give, openStreet, packStreet, packWhy } = await load("late-ready.js");
const { against, turnPlayedOut } = await import("./parts-truth.mjs");
after(stop);

const parse = (b) => (typeof b === "string" ? C.parse(b) : b);
const starts = (await lateBook()).spots.flatMap((s) => s.starts).filter((s) => parse(s.board).length === 4);
const weights = (s) => s.reach.map((t) => Float32Array.from(atob(t), (x) => x.charCodeAt(0) / 255));
const real = [0.2, 0.4, 0.6, 0.8].map((x) => starts[Math.floor(x * starts.length)]).map((s) => ({ ...s, board: parse(s.board), ranges: weights(s) }));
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
  all.push({ spots, same, played, ahead: ahead(s, tree, spots) });
}
/** The same hands from a street stored with its parts and read back in other suits: [[in the solver, from the text]]. */
function ahead(s, tree, spots) {
  const root = tree.cache.get("");
  const to = [2, 0, 3, 1];
  const suit = (c) => (c & ~3) | to[c & 3];
  const hold = (c) => C.combo(...C.COMBOS[c].map(suit));
  const nodes = [...tree.cache].map(([k, v]) => ({ s: k ? k.split(".").map(Number) : [], player: v.player, acts: v.acts.map(({ t, to }) => (to === undefined ? { t } : { t, to })), hands: v.hands })).sort((a, b) => a.s.length - b.s.length);
  const text = packStreet({ exploit: root.exploit, value: root.value, sum: root.reach.map((r) => r.reduce((x, y) => x + y, 0)), nodes });
  const range = text.h.map((l) => ((t) => l.map((d) => (t += d)))(0));
  // Each hand comes with a street of its own, as two hands of one street do in the files.
  const ranges = s.ranges.map((r) => r.reduce((o, w, c) => ((w && (o[hold(c)] = w)), o), new Float32Array(1326)));
  const other = new Tree({ ranges, board: s.board.map(suit), pot: s.pot, stacks: s.stacks });
  const mine = spots.filter((d) => d.parts);
  for (const d of mine) {
    const c = C.combo(...d.hero.cards);
    const y = packWhy(d.parts, c, range[1 - d.view.player], d.view.mix);
    give(other, [{ steps: [], ...openStreet(JSON.parse(JSON.stringify({ ...text, ...(y && { y: { [`${d.steps.join(".")}:${c}`]: y } }) }))) }], to);
  }
  return { n: mine.length, read: async () => {
    await other.node([]);
    const l = [];
    for (const d of mine) {
      const view = other.cache.get(d.steps.join("."));
      const e = { ...d, view, tree: other, board: other.board ?? s.board.map(suit), hero: { cards: d.hero.cards.map(suit) } };
      l.push([d, await turnParts(e)]);
    }
    return l;
  } };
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
    // Asking cannot follow every bet: a node leaves out hands that hardly get there, and where too many are missing the bet is skipped (`blind`), even one that this hand always makes. Then a play
    // comes out worth less than the solution says, and its parts prove nothing. Each play has to be right by itself: what both lack does not show in the difference.
    if ([a, b].some((i, k) => Math.abs(t.own[k] - d.ev[i]) > 0.002 * d.pot + 0.02)) return void lacking++;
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

test("a turn solved ahead brings its parts along, in any suits", async () => {
  let [n, most] = [0, 0];
  for (const { ahead } of all) for (const [d, parts] of await ahead.read()) {
    // Said the other way round too: nothing is lost on the way, and nothing is added.
    pairs(d, (a, b) => {
      const [x, y] = [split(d.parts, a, b), split(parts, a, b)];
      assert.equal(!y, !x, `${d.steps} ${d.hero.cards} ${a} ${b}`);
      if (!x) return;
      n++;
      const of = Object.fromEntries(y.parts.map((q) => [`${q.reply} ${q.side}`, q.sum]));
      for (const q of x.parts) most = Math.max(most, Math.abs(q.sum - (of[`${q.reply} ${q.side}`] ?? 0)) / d.pot);
    });
  }
  assert.ok(n > 20 && most < 0.01, `${n} comparisons, the furthest part ${most} of the pot off`);
});
