// The sentence on a filtered group (group-say.js) counted again the slow way. Used by group-say.test.mjs and says-more.test.mjs.
import { load } from "../tutor/app.mjs";
const [C, R, N] = await Promise.all(["cards", "range-score", "flop-notes"].map((f) => load(`${f}.js`)));

const STRONG = ["big", "set", "two", "over", "top"];
/** The same figures the slow way: every pair of hands dealt. */
function again(v, eq, fits, base, held) {
  const foes = [];
  v.reach[1 - v.player].forEach((w, d) => { if (w > 0 && !C.COMBOS[d].some((y) => v.board.includes(y))) foes.push([d, w, STRONG.includes(R.kindOn(C.COMBOS[d], v.board))]); });
  const l = [];
  for (const [c, q] of v.hands) {
    const mine = v.reach[v.player][c];
    if (!(mine > 0) || !eq.has(c)) continue;
    let [m, s] = [0, 0];
    for (const [d, w, x] of foes) if (!C.COMBOS[d].some((y) => C.COMBOS[c].includes(y))) (m += w), x && (s += w);
    if (!m) continue;
    const t = q.freq.reduce((x, y) => x + y, 0);
    l.push({ c, w: mine * m, foe: s / m, eq: eq.get(c), k: held ? R.kindOn(C.COMBOS[c], v.board) : "", go: q.freq.reduce((x, y, i) => x + ((v.toCall > 0 ? v.acts[i].t !== "f" : "br".includes(v.acts[i].t)) ? y : 0), 0) / t });
  }
  const g = l.filter((x) => fits(x.c));
  const r = l.filter((x) => !fits(x.c) && base(x.c));
  const kinds = [...new Set(g.map((x) => x.k))].filter((k) => r.some((x) => x.k === k));
  const W = (x) => x.reduce((t, y) => t + y.w, 0);
  const of = (x, key) => x.reduce((t, y) => t + y.w * y[key], 0) / W(x);
  const like = g.filter((x) => kinds.includes(x.k));
  const n = W(like);
  const mean = (key) => [of(like, key), kinds.reduce((t, k) => t + (W(g.filter((x) => x.k === k)) / n) * of(r.filter((x) => x.k === k), key), 0)];
  return { all: W(l), g: W(g), like: n, go: mean("go"), win: mean("eq"), strongs: mean("foe") };
}

/** What is wrong with the sentence, or "". */
export function groupFault(s, v, eq, fits, base, f) {
  const o = again(v, eq, fits, base, f.holds.length);
  if (!s) return o.g > 0 ? "nothing is said" : "";
  if (/undefined|NaN|null|\.\.|  /.test(s.text)) return "broken words";
  if (s.id === "few") return o.g < 0.0101 * o.all ? "" : "not few";
  if (s.id === "alone") return o.like >= 0.499 * o.g ? "there are others to compare with" : "";
  for (const key of ["go", "win", "strongs"]) for (const i of [0, 1]) if (!(Math.abs(s[key][i] - o[key][i]) < 0.004)) return `${key}: ${s[key]}, counted ${o[key]}`;
  const [d, e, k] = [o.go, o.win, o.strongs].map(([x, y]) => x - y);
  if (/^No clear difference/.test(s.text) !== (s.id === "same")) return "heading";
  if (s.id === "same" ? Math.abs(d) >= 0.205 : !(Math.abs(d) > 0.195 && / more often than/.test(s.text) === d > 0)) return "how much they differ";
  if (!s.text.includes(N.some(s.go[0])) || !s.text.includes(N.some(s.go[1]))) return "the two shares";
  const fit = /and that fits/.test(s.text);
  if (s.reason === "block" && !(Math.abs(k) > 0.017 && /fewer strong/.test(s.text) === k < 0 && (!fit || k * d < 0))) return "what the card blocks";
  if (s.reason === "eq" && !(Math.abs(e) > 0.037 && /win more/.test(s.text) === e > 0 && (!fit || e * d > 0))) return "how often they win";
  // Shares some way apart are not called unchanged.
  if (/hardly changes how often/.test(s.text) && Math.abs(d) > 0.085) return `hardly changes: ${o.go}`;
  if (/does not change how often/.test(s.text) && Math.abs(d) > 0.05) return `does not change: ${o.go}`;
  if (/shows only a little in the play/.test(s.text) && !(e * d > 0 && Math.abs(d) > 0.075)) return "shows a little";
  if (/, yet \S+ (?:bets|stays in) a little/.test(s.text) && !(e * d < 0 && Math.abs(d) > 0.075 && / a little more often/.test(s.text) === d > 0)) return "yet";
  if (s.reason === "bluff" && !(d > 0 && e < 0 && o.win[0] < 0.41 && v.toCall === 0)) return "bluffs";
  return "";
}
