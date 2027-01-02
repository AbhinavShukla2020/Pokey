// Turns and rivers that another solver worked out from ranges of its own (bot/eval/late-ranges/tsolver.mjs), as streets of web/data/late/. late-add.mjs puts them there.
//   foreignStreets(record, R, flop) -> {steps, streets: [x]}   the turn and, where there is one, the river, in the form of packStreet() with `k` and ranges of their own (`o`, `q`)
// `record`: {flop: "Ac2d2c", streets: [the flop, the turn, the river]}, each as packStreet() writes it, every decision of the street, with `way` (["x", "b1.81", "c", "2h"], from the flop on, plays by name) and
// `ranges` ([[combo, how much of it is there]] for each player). `R`: js/late-ready.js. `flop`: the decisions of OUR stored flop, {steps: acts}: the way has to be there with the very same sizes.
// The flop street only tells how the turn is reached (how usual each play is, by those ranges). It is never written: our flops stay our own.
// What comes out has no grade by itself: parts are opened in trust.js after a test.
// batchStreets(record, R, flop) -> [x]   the same for the files of bot/eval/late-ranges/batch.mjs: {flop: "btn-bb-Ac2d2c", streets: [...]}, turns and rivers of one flop with `k`, no flop street; verdicts (`a`) stay.
// `q` ([oop, ip], the least usual play of each on the flop, by the ranges it was solved from) is taken where it is told, with the plays of the turn before a river; otherwise the app reads it from our flop and the turn.
const named = (a) => a.t + (a.to ?? "");
const isCard = (s) => /^[2-9TJQKA][cdhs]$/.test(s);
/** One street in the app's form: hands that its ranges do not have are left out, nobody is dealt them. */
function streetOf(s, k, R) {
  const open = R.openStreet(s);
  const there = s.ranges.map((l) => new Map(l.filter(([, w]) => w > 0)));
  const nodes = open.nodes.map((n) => ({ ...n, hands: new Map([...n.hands].filter(([c]) => there[n.player].has(c))) }));
  const held = [0, 1].map((p) => new Set(nodes.filter((n) => n.player === p).flatMap((n) => [...n.hands.keys()])));
  if (there.some((m, p) => [...m].some(([c, w]) => w > 0.01 && !held[p].has(c)))) throw new Error("a hand of the ranges has no answer");
  const sum = there.map((m) => [...m.values()].reduce((a, b) => a + b, 0));
  return R.withRanges({ k, ...R.packStreet({ exploit: open.exploit, value: open.value, sum, nodes }) }, there);
}
/** Play `i` at `n`: what is left of the range afterwards, in `reach`, and how usual it was, if less than what `q` has so far. */
function usual(n, i, reach, q) {
  const r = reach[n.player];
  let [made, all] = [0, 0];
  for (const [c, w] of r) { const f = n.hands.get(c)?.freq[i] ?? 0; made += w * f; all += w; r.set(c, w * f); }
  q[n.player] = Math.min(q[n.player], Math.round((1e5 * made) / all) / 1e5);
}
/** Whose charts a street was solved from, told in the street (`t`), `charts` of its decisions once it is open: the app can tell it from ours, which say nothing. */
export const CHARTS = "tsolver";
export function batchStreets({ flop: id, streets }, R, flop) {
  const board = id.split("-").at(-1);
  const turns = new Map();
  return [...streets].sort((a, b) => a.street - b.street).map((s) => {
    const steps = s.k.split(".");
    const cards = steps.filter(isCard);
    if (s.board !== board + cards.join("") || cards.length !== s.street - 1 || s.way.length !== steps.length || !isCard(steps.at(-1))) throw new Error(`another board or way: ${s.k}`);
    // The places are those of our flop and, behind it, of the turn that comes along.
    const cut = steps.findIndex(isCard);
    const turn = s.street === 3 && turns.get(steps.slice(0, cut + 1).join("."));
    if (s.street === 3 && !turn) throw new Error(`the turn before ${s.k} is missing`);
    steps.forEach((x, i) => {
      const acts = i < cut ? flop[steps.slice(0, i).join(".")] : i > cut && !isCard(x) ? turn.get(steps.slice(cut + 1, i).join(".")) : null;
      if (isCard(x) ? x !== s.way[i] : named(acts?.[+x] || {}) !== s.way[i]) throw new Error(`${s.way[i]} is not at place ${x} there`);
    });
    const nodes = s.street === 2 && R.openStreet(s).nodes;
    if (nodes) turns.set(s.k, Object.assign(new Map(nodes.map((n) => [n.s.join("."), n.acts])), { nodes: new Map(nodes.map((n) => [n.s.join("."), n])), ranges: s.ranges }));
    const q = s.q && [...s.q];
    if (q && turn) {
      const reach = turn.ranges.map((l) => new Map(l));
      const way = steps.slice(cut + 1, -1);
      way.forEach((x, i) => usual(turn.nodes.get(way.slice(0, i).join(".")), +x, reach, q));
    }
    return { ...streetOf(s, s.k, R), t: CHARTS, ...(q && { q }) };
  });
}
export function foreignStreets({ flop: board, streets }, R, flop) {
  if (streets[0].street !== 1 || streets.some((s, i) => s.street !== i + 1)) throw new Error("the streets are not in order");
  const steps = [];
  const q = [1, 1];
  const out = [];
  streets.forEach((s, k) => {
    const open = R.openStreet(s);
    const nodes = new Map(open.nodes.map((n) => [n.s.join("."), n]));
    const there = s.ranges.map((l) => new Map(l.filter(([, w]) => w > 0)));
    if (k) {
      if (s.board !== board + steps.filter((x) => typeof x === "string").join("")) throw new Error(`another board: ${s.board}`);
      out.push({ ...streetOf(s, steps.join("."), R), t: CHARTS, q: [...q] });
    }
    const next = streets[k + 1];
    if (!next) return;
    if (next.way.slice(0, s.way.length).join() !== s.way.join()) throw new Error("the streets do not follow each other");
    const reach = there.map((m) => new Map(m));
    const at = [];
    for (const word of next.way.slice(s.way.length)) {
      if (isCard(word)) { steps.push(word); continue; }
      const n = nodes.get(at.join("."));
      const i = n?.acts.findIndex((a) => named(a) === word) ?? -1;
      if (i < 0) throw new Error(`${word} is no play there`);
      if (!k && named(flop[at.join(".")]?.[i] || {}) !== word) throw new Error(`our flop has no ${word} there`);
      usual(n, i, reach, q);
      at.push(i);
      steps.push(i);
    }
  });
  return { steps, streets: out };
}
