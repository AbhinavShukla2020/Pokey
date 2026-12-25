// The opening hands of the four seats whose charts hold at six, seven and eight players, sorted for learning by heart. Nothing in here is
// typed by hand: it comes from the chart and from what was measured on it (close-opens.js). The page is js/opening-page.js.
//
//   openingSheet(n, names)  [{seat, name, behind, to, line, raise, either, fold, learn, text: {raise, either}, measured}] for a table of n
//
// Each of the 169 hands is in exactly one of three groups:
//   either  measured: opening and folding come out about the same, and the chart does both
//   raise   the chart opens it more often than not       fold  all others
// `learn` is what the page prints under Raise: the hands of `raise`, and those of `either` that a run goes through on the way ("A4s+" with A5s
// and A6s in it), since raising those is as good as folding. It never holds a hand of `fold`.
import { isAggro } from "./model.js";
import { preflop } from "./engine.js";
import { closeOpens, evenHands } from "./close-opens.js";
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
  await closeOpens();
  return Promise.all(Array.from({ length: LATE }, async (_, i) => {
    const line = Array(n - 6 + i).fill("f");
    const conf = { players: n, stack: 100 };
    const pf = await ask(line, conf);
    const up = pf.acts.findIndex((a) => isAggro(a) && !a.allin);
    const close = evenHands(pf, line, conf);
    const [raise, either, fold] = [new Set(), new Set(), new Set()];
    pf.grid.forEach((q, k) => (close.get(k) === "even" ? either : q[up] > 0.5 ? raise : fold).add(k));
    const learn = runsOf(raise, either);
    return { seat: pf.seat, name: names[pf.seat], behind: n - 1 - line.length, to: pf.acts[up].to, line, raise, either, fold, learn, text: { raise: spell(learn), either: spell(either) }, measured: close.size > 0 };
  }));
}
