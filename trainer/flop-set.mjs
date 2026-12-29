// A small set of flops that stands for all 1,755 (22,100 with suits), and the weights that make their average honest.
//
//   node trainer/flop-set.mjs            choose the set again and print it; paste it into library.json
//   weigh(boards)                        weights for any set of flops, adding up to 1 (index.mjs uses it for what is solved)
//
// Method. Every flop is described by facts about its cards alone: the ranks on it, the top, middle and low card, a pair
// or trips, how many of a suit, how many straights are possible. Two flops are alike when their facts are near each
// other (a Gaussian of the distance). The set, and its weights, are those for which the weighted likeness to every flop is
// closest to the likeness that all flops together have, each counted as often as it is dealt (kernel mean matching). The
// shares of the kinds that Study sorts by (ace-high, two-tone, paired and so on) are matched along with it.
// Then averages of anything that changes smoothly with those facts come out nearly right. The set is nested: the first
// 6, 12, 18, 24 and 36 are each chosen as well as possible with the earlier ones kept, so a build stopped early is useful too.
// Nothing here depends on ranges, so the set stays when the strategy before the flop changes.
import { pathToFileURL } from "node:url";
import { name, parse, rank, suit } from "./web/js/cards.js";

/** Facts of a flop, scaled so that a difference of 1 is a clearly different flop. */
export function facts(b) {
  const r = b.map(rank).sort((x, y) => y - x);
  const suits = new Set(b.map(suit)).size;
  const kinds = new Set(r).size;
  let straights = 0;
  // Five ranks in a row that hold all three cards; the ace also counts low.
  if (kinds === 3) for (let low = -1; low <= 8; low++) if (r.every((x) => (x >= low && x < low + 5) || (low === -1 && x === 12))) straights++;
  // Big cards differ more from each other than small ones do: an ace is not like a queen.
  const height = (x) => [0, 0.12, 0.24, 0.36, 0.5, 0.65, 0.8, 1, 1.25, 1.55, 1.95, 2.45, 3.1][x];
  return [
    1.0 * height(r[0]), 0.8 * height(r[1]), 0.5 * height(r[2]),
    suits === 1 ? 1.8 : 0, suits === 2 ? 0.9 : 0,
    kinds === 2 ? 1.6 : 0, kinds === 2 && r[0] === r[1] ? 0.7 : 0, kinds === 1 ? 2.5 : 0,
    0.45 * straights,
    r[0] === 12 ? 0.8 : 0,
  ];
}

/** The kinds of flop that Study and the lessons sort by. Their shares are matched one by one. */
const KINDS = {
  "ace-high": (r) => r[0] === 12, "king-high": (r) => r[0] === 11, "queen or jack-high": (r) => r[0] === 10 || r[0] === 9, "ten-high or lower": (r) => r[0] < 9,
  rainbow: (r, s) => s === 3, "two-tone": (r, s) => s === 2, monotone: (r, s) => s === 1,
  paired: (r) => new Set(r).size < 3, "straight possible": (r) => new Set(r).size === 3 && (r[0] - r[2] < 5 || (r[0] === 12 && r[1] < 4)),
};
const kindsOf = (b) => {
  const r = b.map(rank).sort((x, y) => y - x);
  const s = new Set(b.map(suit)).size;
  return Object.values(KINDS).map((f) => +f(r, s));
};

export const key = (b) => {
  // The same name for flops that differ only in their suits.
  const r = [...b].sort((x, y) => y - x);
  let best = "";
  for (const p of PERMS) {
    const s = r.map((c) => (c & ~3) | p[c & 3]).sort((x, y) => y - x).join();
    if (!best || s < best) best = s;
  }
  return best;
};
const PERMS = [];
for (let i = 0; i < 256; i++) {
  const p = [i & 3, (i >> 2) & 3, (i >> 4) & 3, i >> 6];
  if (new Set(p).size === 4) PERMS.push(p);
}

let every;
/** Every kind of flop once: {b, n (how many of the 22,100), f (facts), k (kinds)}. */
export function allFlops() {
  if (every) return every;
  const m = new Map();
  for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let c = b + 1; c < 52; c++) {
    const k = key([a, b, c]);
    if (m.has(k)) m.get(k).n++;
    else m.set(k, { b: [c, b, a], n: 1, ...described([a, b, c]) });
  }
  return (every = [...m.values()]);
}

const described = (b) => ({ f: facts(b), k: kindsOf(b) });
export const alike = (a, b) => {
  let d = 0;
  for (let i = 0; i < a.f.length; i++) d += (a.f[i] - b.f[i]) ** 2;
  let same = 0;
  for (let i = 0; i < a.k.length; i++) same += a.k[i] * b.k[i];
  return Math.exp(-d / 2) + 0.25 * Math.exp(-d / 12) + 0.5 * same; // near, further off, and of one kind
};
/** Likeness of a flop to all flops as they are dealt. */
export const toAll = (y) => {
  let s = 0;
  for (const x of allFlops()) s += x.n * alike(y, x);
  return s / 22100;
};

/** Every flop also has quirks that its likeness to others does not explain, so no average should lean on a few of them. */
const QUIRK = 0.3;
/** Weights >= least with sum 1 that minimise w'Kw - 2w'p; also returns that minimum. */
function fit(K, p, least) {
  const n = p.length;
  K = K.map((r, i) => r.map((x, j) => (i === j ? x + QUIRK : x)));
  let w = Array(n).fill(1 / n);
  // Coordinate pairs: move weight from one flop to another as long as it helps.
  const g = (i) => K[i].reduce((s, k, j) => s + k * w[j], 0) - p[i];
  for (let turn = 0; turn < 400; turn++) {
    const gs = w.map((_, i) => g(i));
    let lo = 0;
    let hi = -1;
    for (let i = 0; i < n; i++) {
      if (gs[i] < gs[lo]) lo = i;
      if (w[i] > least + 1e-9 && (hi < 0 || gs[i] > gs[hi])) hi = i;
    }
    if (hi < 0 || gs[hi] - gs[lo] < 1e-7) break;
    const t = Math.min(w[hi] - least, (gs[hi] - gs[lo]) / (K[hi][hi] + K[lo][lo] - 2 * K[hi][lo] || 1e-9));
    w[hi] -= t;
    w[lo] += t;
  }
  let v = 0;
  for (let i = 0; i < n; i++) v += w[i] * (K[i].reduce((s, k, j) => s + k * w[j], 0) - 2 * p[i]);
  return [w, v];
}

/** Weights for flops given as text. None gets less than a quarter of an even share, so that no single flop is ignored or rules. */
export function weigh(boards) {
  if (!boards.length) return [];
  const f = boards.map((b) => described(parse(b)));
  return fit(f.map((x) => f.map((y) => alike(x, y))), f.map(toAll), 0.25 / f.length)[0];
}

/** How a weighted set compares with all flops: share of each kind, [all, set]. */
export function shares(boards, w = weigh(boards)) {
  const set = boards.map((b) => kindsOf(parse(b)));
  return Object.fromEntries(Object.keys(KINDS).map((k, j) => [k, [allFlops().reduce((s, x) => s + x.n * x.k[j], 0) / 22100, set.reduce((s, x, i) => s + w[i] * x[j], 0)]]));
}

/** Choose nested sets of these sizes. */
export function choose(stages) {
  const all = allFlops().filter((x) => new Set(x.b.map(rank)).size > 1); // trips: one flop in 425
  const n = all.length;
  const p = all.map((x) => toAll(x));
  const memo = new Map();
  const K = (i, j) => {
    const k = i < j ? i * n + j : j * n + i;
    if (!memo.has(k)) memo.set(k, alike(all[i], all[j]));
    return memo.get(k);
  };
  const score = (l) => fit(l.map((i) => l.map((j) => K(i, j))), l.map((i) => p[i]), 0.25 / l.length)[1];
  const kept = [];
  for (const size of stages) {
    const fresh = [];
    // One at a time, then swap as long as a swap helps.
    while (kept.length + fresh.length < size) {
      let best = [Infinity];
      for (let i = 0; i < n; i++) if (!kept.includes(i) && !fresh.includes(i)) {
        const v = score([...kept, ...fresh, i]);
        if (v < best[0]) best = [v, i];
      }
      fresh.push(best[1]);
    }
    for (let better = true; better; ) {
      better = false;
      for (let a = 0; a < fresh.length; a++) {
        const now = score([...kept, ...fresh]);
        let best = [now - 1e-6];
        for (let i = 0; i < n; i++) if (!kept.includes(i) && !fresh.includes(i)) {
          const v = score([...kept, ...fresh.map((x, b) => (a === b ? i : x))]);
          if (v < best[0]) best = [v, i];
        }
        if (best.length > 1) (fresh[a] = best[1]), (better = true);
      }
    }
    kept.push(...fresh);
  }
  // The suits are free to choose; turn them so that not every flop shows the same ones.
  return kept.map((i, k) => {
    const turn = PERMS[(k * 7) % PERMS.length];
    return all[i].b.map((c) => (c & ~3) | turn[c & 3]).sort((x, y) => y - x || x - y).map(name).join("");
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const stages = [6, 12, 18, 24, 36];
  const set = choose(stages);
  console.log(JSON.stringify(set));
  for (const n of stages) {
    const l = set.slice(0, n);
    const w = weigh(l);
    console.log(`\n${n} flops, as good as ${(1 / w.reduce((s, x) => s + x * x, 0)).toFixed(1)} of even weight: ` + l.map((b, i) => `${b} ${(100 * w[i]).toFixed(1)}`).join(", "));
    console.log(Object.entries(shares(l, w)).map(([k, [a, b]]) => `${k} ${(100 * a).toFixed(1)}/${(100 * b).toFixed(1)}`).join(", "));
  }
}
