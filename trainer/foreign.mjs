// Turns and rivers that another solver worked out from ranges of its own (bot/eval/late-ranges/tsolver.mjs), as streets of web/data/late/. late-add.mjs puts them there.
//   foreignStreets(record, R, flop) -> {steps, streets: [x]}   the turn and, where there is one, the river, in the form of packStreet() with `k` and ranges of their own (`o`, `q`)
// `record`: {flop: "Ac2d2c", streets: [the flop, the turn, the river]}, each as packStreet() writes it, every decision of the street, with `way` (["x", "b1.81", "c", "2h"], from the flop on, plays by name) and
// `ranges` ([[combo, how much of it is there]] for each player). `R`: js/late-ready.js. `flop`: the decisions of OUR stored flop, {steps: acts}: the way has to be there with the very same sizes.
// The flop street only tells how the turn is reached (how usual each play is, by those ranges). It is never written: our flops stay our own.
// What comes out has no grade by itself: parts are opened in trust.js after a test.
const named = (a) => a.t + (a.to ?? "");
const isCard = (s) => /^[2-9TJQKA][cdhs]$/.test(s);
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
      // The solver was also told of hands that these ranges do not have, at next to nothing: nobody is dealt them.
      const only = open.nodes.map((n) => ({ ...n, hands: new Map([...n.hands].filter(([c]) => there[n.player].has(c))) }));
      const sum = there.map((m) => [...m.values()].reduce((a, b) => a + b, 0));
      const x = { k: steps.join("."), ...R.packStreet({ exploit: open.exploit, value: open.value, sum, nodes: only }) };
      const held = [0, 1].map((p) => new Set(only.filter((n) => n.player === p).flatMap((n) => [...n.hands.keys()])));
      if (there.some((m, p) => [...m].some(([c, w]) => w > 0.01 && !held[p].has(c)))) throw new Error("a hand of the ranges has no answer");
      out.push({ ...R.withRanges(x, there), q: [...q] });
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
      const r = reach[n.player];
      let [made, all] = [0, 0];
      for (const [c, w] of r) { const f = n.hands.get(c)?.freq[i] ?? 0; made += w * f; all += w; r.set(c, w * f); }
      q[n.player] = Math.min(q[n.player], Math.round((1e5 * made) / all) / 1e5);
      at.push(i);
      steps.push(i);
    }
  });
  return { steps, streets: out };
}
