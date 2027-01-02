// Today's grades of the big blind against one raise, for judge.py: node grades.mjs > grades.json     {"2.5": {"btn": {"AA": {fold: 1 | 0 | -1, call, raise, solved}}}}     1 right, -1 wrong, 0 no grade
import { load, drills as D } from "../../../trainer/test/tutor/app.mjs";
globalThis.pokeyAllSpots = false;
const [S, M, C, B] = await Promise.all(["seats", "model", "cards", "bb-exact"].map((f) => load(f + ".js")));
await S.bigTables();
await B.loadBB();
const out = {};
for (const to of ["2", "2.5", "3"]) for (const [i, o] of ["utg", "hj", "co", "btn"].entries()) {
  const line = [...Array(i).fill("f"), "r" + to, ...Array(4 - i).fill("f")];
  const pf = await S.openingChart(line, {});
  const t = ((out[to] ??= {})[o] = {});
  for (let k = 0; k < 169; k++) {
    const d = pf.grid[k] && (await D.preflopSpot(pf, line, 100, C.COMBOS[C.COMBOS.findIndex((c) => C.classOf(...c) === k)], "grades"));
    if (!d) continue;
    const r = (t[C.className(k)] = { fold: 0, call: 0, raise: 0, solved: !!B.recordOf(d) });
    for (const x of M.byKind(d)) { const g = M.grade(d, x.i, { simple: true }); r[x.kind] = !M.counts(g) ? 0 : g.score === 100 ? 1 : -1; }
  }
}
console.log(JSON.stringify(out));
process.exit(0);
