// The opening hands of the four seats whose charts hold at six, seven and eight players, sorted for learning by heart. Nothing in here is
// typed by hand: it comes from the chart and from what was measured on it (close-opens.js). The page is js/opening-page.js.
//
//   openingSheet(n, names)  [{seat, name, behind, to, line, raise, either, unsure, fold, close, learn, text: {raise, either, unsure}, measured}] for a table of n
//
// Each of the 169 hands is in exactly one of four groups:
//   either  measured to be a tie, and the chart does both as well
//   unsure  the measurement is too rough to say, and the chart does both as well (each at least one time in five)
//   raise   the recommended play is a raise       fold  it is a fold
// `close` marks those of `raise` and `fold` where the other play cannot be called wrong. Where nothing was measured the chart alone sorts.
// `learn` is what the page prints under Raise: the hands of `raise`, and those of `either` that a run goes through on the way, since raising
// those is as good as folding. It never holds a hand of `fold` or `unsure`.
import { isAggro } from "./model.js";
import { preflop } from "./engine.js";
import { eitherWay, unsure as notSure } from "./close-opens.js";
import { eitherAt } from "./tsolver.js";
import { rangeText } from "./rangepicker.js";

/** The lojack, the hijack, the cutoff and the button. */
const LATE = 4;
/** Pairs, then suited and offsuit hands by their high card, each from the strongest down. */
export const ROWS = [
  Array.from({ length: 13 }, (_, i) => (12 - i) * 14),
  ...[1, 0].flatMap((suited) => Array.from({ length: 12 }, (_, i) => 12 - i).map((hi) => Array.from({ length: hi }, (_, j) => (suited ? hi * 13 + hi - 1 - j : (hi - 1 - j) * 13 + hi)))),
];

/** The shortest runs that hold every hand of `raise`, may hold any of `either`, and none of the rest. */
export function runsOf(raise, either) {
  const out = new Set();
  for (const row of ROWS) for (let i = 0; i < row.length; ) {
    let j = i;
    while (j < row.length && (raise.has(row[j]) || either.has(row[j]))) j++;
    const part = row.slice(i, j);
    const must = part.flatMap((k, x) => (raise.has(k) ? [x] : []));
    // From the top of a row on it is written "X+", which is shorter than a run that begins below.
    if (must.length) part.slice(i === 0 ? 0 : must[0], must.at(-1) + 1).forEach((k) => out.add(k));
    i = j + 1;
  }
  return out;
}
const spell = (set) => rangeText(Array.from({ length: 169 }, (_, k) => (set.has(k) ? 1 : 0)));

export async function openingSheet(n, names, ask = preflop) {
  return Promise.all(Array.from({ length: LATE }, async (_, i) => {
    const line = Array(n - 6 + i).fill("f");
    const conf = { players: n, stack: 100 };
    const pf = await ask(line, conf);
    const up = pf.acts.findIndex((a) => isAggro(a) && !a.allin);
    const [raise, either, unsure, fold, close] = Array.from({ length: 5 }, () => new Set());
    pf.grid.forEach((q, k) => {
      const o = pf.measured?.[k];
      if (eitherAt(pf, k)) return either.add(k);
      const own = !o || !(eitherWay(o) || notSure(o));
      (own ? (q[up] > 0.5 ? raise : fold) : eitherWay(o) ? either : unsure).add(k);
      if (o && own && o.how !== "clear") close.add(k);
    });
    const learn = runsOf(raise, either);
    return { seat: pf.seat, name: names[pf.seat], behind: n - 1 - line.length, to: pf.acts[up].to, line, raise, either, unsure, fold, close, learn, text: { raise: spell(learn), either: spell(either), unsure: spell(unsure) }, measured: !!pf.measured, standard: !!pf.standard };
  }));
}
