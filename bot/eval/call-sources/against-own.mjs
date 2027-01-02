// Plays the app calls right although its own measured value has the other one ahead by more than 0.05 bb: node against-own.mjs       One line each:
//   size seat hand play | value of the play against the other, its error | clear (beyond the error) or likely (within it) | cause | what stays graded: right/wrong
import fs from "node:fs";
import { load, drills as D } from "../../../trainer/test/tutor/app.mjs";
import { LEAN } from "../../../trainer/bb-exact.mjs";
import { famOf } from "../ranges-3bb/lib.mjs";
globalThis.pokeyAllSpots = false;
const [S, M, C, B, O] = await Promise.all(["seats", "model", "cards", "bb-exact", "close-opens"].map((f) => load(f + ".js")));
await S.bigTables();
await O.closeOpens();
const tsv = (f) => { const [h, ...r] = fs.readFileSync(new URL("../" + f, import.meta.url), "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.split("\t")); return r.map((x) => Object.fromEntries(h.map((n, i) => [n, x[i]]))); };
const raw = {};
for (const r of tsv("bb-live-marks.tsv")) raw[["2.5", r.opener, r.hand]] = r;
for (const r of tsv("bb-sizes-marks.tsv")) raw[[String(+(r.size ?? r.to)), r.opener, r.hand]] = r;
const n = {};
const look = async (to, seat, line) => {
  const pf = await S.openingChart(line, {});
  for (let k = 0; k < 169; k++) {
    const d = pf.grid[k] && (await D.preflopSpot(pf, line, 100, C.COMBOS[C.COMBOS.findIndex((c) => C.classOf(...c) === k)], "grades"));
    const o = d && (to === "first" ? O.openOf(d) : B.recordOf(d));
    if (!o) continue;
    const size = C.className(k).length === 2 ? 6 : C.className(k)[2] === "s" ? 4 : 12;
    const g = Object.fromEntries(M.byKind(d).map((x) => [x.kind, M.grade(d, x.i, { simple: true })]));
    const st = Object.entries(g).filter(([, x]) => M.counts(x)).map(([kind, x]) => kind + (x.score === 100 ? "+" : "-"));
    for (const [play, sign] of to === "first" ? [["raise", 1], ["fold", -1]] : [["call", 1], ["fold", -1]]) {
      if (!g[play] || !M.counts(g[play]) || g[play].score !== 100) continue;
      const t = (n[`${to} ${seat}`] ??= { right: 0, clear: 0, likely: 0 }); t.right += size;
      const v = sign * o.value;
      if (v >= -0.05) continue;
      const how = -v > o.error ? "clear" : "likely"; t[how] += size;
      const r = raw[[to, seat, C.className(k)]];
      const why = to === "first" ? o.how : r?.mark !== "close" && o.mark === "close" ? `small menu ${LEAN[famOf(C.className(k))]}` : o.weakly ? "listed by hand (EITHER)" : how === "clear" ? "turns with the other raiser or the weaker 3-bet" : o.how;
      console.log([to, seat, C.className(k), play, "|", v.toFixed(3), o.error, "|", how, "|", why, "|", st.join(" ")].join(" "));
    }
  }
};
const L = ["UTG", "HJ", "CO", "BTN"];
for (const to of ["2", "2.5", "3"]) for (const [i, s] of L.entries()) await look(to, s, [...Array(i).fill("f"), "r" + to, ...Array(4 - i).fill("f")]);
for (const [i, s] of L.entries()) await look("first", s, Array(i).fill("f"));
for (const [k, t] of Object.entries(n)) console.log(`# ${k}: of the combos called right ${(100 * t.clear / t.right).toFixed(1)}% clearly and ${(100 * t.likely / t.right).toFixed(1)}% likely worse`);
process.exit(0);
