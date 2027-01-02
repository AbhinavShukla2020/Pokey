// What each of our sources does against one raise to 2.5 bb when all between have folded, and today's grades of the big blind.   node raises.mjs DATA > raises.json     Solves nothing.
// {answers: {"UTG-HJ": {source: {hand: [fold, call, raise]}}}, grades: {UTG: {hand: {fold, call, raise, value, error}}}}     grades: 1 right, -1 wrong, 0 none; value: what a call earns over a fold, our own, where it was worked out
import { B, C, D, M, S, charts } from "../call-sources/charts.mjs";
const SEATS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"], answers = {}, grades = {};
const cards = (k) => C.COMBOS[C.COMBOS.findIndex((c) => C.classOf(...c) === k)];
for (const i of [0, 1, 2, 3]) {
  for (let j = i + 1; j < 6; j++) {
    const t = (answers[`${SEATS[i]}-${SEATS[j]}`] = {}), line = [...Array(i).fill("f"), "r2.5", ...Array(j - i - 1).fill("f")];
    for (const [name, chart] of Object.entries(charts)) t[name] = Object.fromEntries(chart(line).rows.map((q, k) => [C.className(k), q || [1, 0, 0]]));
  }
  const line = [...Array(i).fill("f"), "r2.5", ...Array(4 - i).fill("f")], pf = await S.openingChart(line, {}), t = (grades[SEATS[i]] = {});
  for (let k = 0; k < 169; k++) {
    const d = pf.grid[k] && (await D.preflopSpot(pf, line, 100, cards(k), "grades"));
    if (!d) continue;
    const o = B.recordOf(d), r = (t[C.className(k)] = { fold: 0, call: 0, raise: 0, ...(o && { value: o.value, error: o.error }) });
    for (const x of M.byKind(d)) { const g = M.grade(d, x.i, { simple: true }); r[x.kind] = !M.counts(g) ? 0 : g.score === 100 ? 1 : -1; }
  }
}
console.log(JSON.stringify({ answers, grades }));
process.exit(0);
