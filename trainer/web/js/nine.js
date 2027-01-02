// The first seats of a table of seven or eight, in Study and in what the tutor looks up: TSolver's opening chart in place of ours, which was made for six seats and opens too much there (bot/eval/TSOLVER-TABLES.md).
// For reading only. Nothing here is a grade: Practice, Play, drills, scores and the judging of hands ask engine.js and never this file, and aloneIn() in trust.js keeps these seats without grades as before.
// data/tsolver-nine.json is another program's chart for nine seats, taken by players left behind. It is always named as that, with what it assumes, and never called correct.
//
//   early(line, n)          has a seat that six players do not have done more than fold? No chart, ours or theirs, answers that
//   inPlace(pf, line, at)   -> the same decision with what may be shown: `nine` {seat, behind, share} with TSolver's shares as its grid (100 bb, everybody before folded), `noChart` after an open from such a seat (an
//                           empty grid, nobody's range may be shown), else `pf` itself, also when the file did not arrive. at: {players, stack, stacks}
//   nineSay(x), nineWhy(x, hand)   what stands over the chart, and the reasons below it. NO_CHART: what stands there after an open
import { className, classSize } from "./cards.js";
import { isAggro } from "./model.js";
import { ask } from "./files.js";

let asked;
const file = () => (asked ??= ask(new URL("../data/tsolver-nine.json", import.meta.url)).then((r) => (r.ok ? r.json() : null)).then((m) => m?.behind && { ...m, by: Object.fromEntries(Object.entries(m.behind).map(([n, x]) => [n, byClass(x.open)])) }).catch(() => ((asked = undefined), null)));
const byClass = (t) => { const w = new Map(t.split(",").map((x) => x.split(":")).map(([h, x]) => [h, x === undefined ? 1 : +x])); return Array.from({ length: 169 }, (_, k) => w.get(className(k)) ?? 0); };

export const early = (line, n) => n > 6 && line.slice(0, n - 6).some((t) => t !== "f");
export async function inPlace(pf, line, { players: n = 6, stack = 100, stacks } = {}) {
  if (early(line, n)) return pf.over ? { ...pf, noChart: true } : { ...pf, grid: Array(169).fill(null), flat: 0, worth: null, measured: undefined, chart: undefined, ups: undefined, noChart: true };
  if (n <= 6 || line.length >= n - 6 || pf.over || (stacks || [stack]).some((x) => Math.abs(x - 100) > 0.5)) return pf;
  const m = await file();
  const behind = n - 1 - line.length;
  const p = m?.by[behind];
  if (!p || pf.acts?.length !== 2 || pf.acts[0].t !== "f" || !isAggro(pf.acts[1]) || Math.abs(pf.acts[1].to - m.to) > 0.01) return pf;
  const nine = { seat: m.behind[behind].seat, behind, share: p.reduce((t, x, k) => t + x * classSize(k), 0) / 1326 };
  return { ...pf, grid: p.map((x) => [1 - x, x]), flat: 0, worth: null, measured: undefined, chart: undefined, ups: undefined, nine };
}

const NUM = { 6: "six", 7: "seven", 8: "eight", 9: "nine" };
export const nineSay = (x) => `TSolver's chart, not ours: its seat with ${NUM[x.behind]} players behind. It assumes nine seats, a rake of at most 0.6 big blinds and only one caller. We have no chart of our own for this seat to hold it against, so nothing is graded here.`;
export function nineWhy(x, hand = null, opens = 0) {
  const what = hand ? `TSolver's chart ${opens > 0.995 ? `always opens ${hand}` : opens < 0.005 ? `never opens ${hand}` : `opens ${hand} ${Math.round(opens * 100)}% of the time`} from here.` : `TSolver's chart opens about one hand in ${NUM[Math.round(1 / x.share)]} from here.`;
  return `${what} ${NUM[x.behind][0].toUpperCase() + NUM[x.behind].slice(1)} players are still to act, and each of them can have a strong hand. At a table of six the first seat has only five behind it, so our chart for that seat opens more than fits here.`;
}
export const NO_CHART = "We have no chart that fits here. Ours was made for six seats, and a raise from one of these first seats means a stronger hand than it expects. TSolver's chart is shown for the open only, and only at 100 big blinds.";
export const NINE_TALK = 'This is TSolver\'s chart, another program\'s, not ours and not checked by us. Say "TSolver\'s chart opens" or "TSolver\'s chart folds". Never call a play here correct, right, wrong or a mistake.';
