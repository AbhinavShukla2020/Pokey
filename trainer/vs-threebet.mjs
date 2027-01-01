// The opener's answers to a 3-bet: writes web/data/vs-threebet.json from the measured marks, for js/bb-exact.js.
//   node trainer/vs-threebet.mjs        reads bot/eval/vs-threebet-marks.tsv; the rule and how they were made: bot/eval/VS-THREEBET.md
//   and bot/eval/vs-threebet-sets.tsv: a mark that another set of ranges contradicts is withdrawn (bot/eval/VS-THREEBET-SETS.md)
// The marks belong to charts: every share in them must be that of the charts that are here, else nothing is written.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { install, stopWorkers } from "./test/core/shim.mjs";

export const POTS = [
  { id: "btn-bb3", foe: "BB", to: 10, line: ["f", "f", "f", "r2.5", "f", "r10"] },
  { id: "btn-sb3", foe: "SB", to: 10, line: ["f", "f", "f", "r2.5", "r10", "f"] },
  { id: "co-btn3", foe: "BTN", to: 7.5, line: ["f", "f", "r2.5", "r7.5", "f", "f"] },
];
const FIRM = 1.4; // as in bb-exact.mjs: against the chart's own play a mark has to hold by so much, else that play is not wrong
const FEW = 5; // a pot with fewer clear calls or clear folds is graded, but not dealt
const OFTEN = 10; // %: a hand the chart 4-bets so often is not dealt
/** {pot: {hand: [mark, value, error, value again (bb-exact.js: the call with the charts' own play, not counted here), fold %, call %, 4-bet %, note]}} */
export function readMarks(text, sets = "") {
  const table = (s) => s.split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));
  const [head, ...rows] = table(text);
  const back = new Set(table(sets).filter((r) => r[3] === "yes").map((r) => r[0] + r[1]));
  const out = {};
  for (const r of rows) {
    const x = Object.fromEntries(head.map((n, i) => [n, r[i]]));
    const [f, c, up, v, e] = [x.chart_fold, x.chart_call, x.chart_4bet, x.call_value_bb, x.error_bb].map(Number);
    if (back.has(x.pot + x.hand)) x.mark = "close";
    const just = x.mark !== "close" && up <= Math.max(f, c) && (x.mark === "call") !== c > f && Math.abs(v) < FIRM * e;
    (out[x.pot] ??= {})[x.hand] = [x.mark, v, e, v, f, c, up, ...(just ? ["borderline"] : [])];
  }
  return out;
}
const clear = (m, side) => Object.values(m).filter((x) => x[0] === side && !x[7] && x[6] < OFTEN).length;
export const dealt = (m) => clear(m, "call") >= FEW && clear(m, "fold") >= FEW;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  install();
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  const [{ openPrint }, { chartPreflop }, { className }] = await Promise.all(["seats", "engine", "cards"].map((f) => import(`./web/js/${f}.js`)));
  const marks = readMarks(...["marks", "sets"].map((n) => fs.readFileSync(new URL(`../bot/eval/vs-threebet-${n}.tsv`, import.meta.url), "utf8")));
  const bad = [];
  for (const p of POTS) {
    const pf = await chartPreflop(p.line, { players: 6, stack: 100 });
    pf.grid.forEach((q, k) => {
      const m = marks[p.id][className(k)];
      const now = [0, 0, 0];
      q.forEach((x, i) => (now[{ f: 0, c: 1 }[pf.acts[i].t] ?? 2] += 100 * x));
      if (m && now.some((x, i) => Math.abs(x - m[4 + i]) > 1.01)) bad.push(`${className(k)} in ${p.id}`);
    });
  }
  if (bad.length) console.error(`These marks were made for other charts (${bad.slice(0, 5).join(", ")}). Nothing written.`), (process.exitCode = 1);
  else {
    const pots = POTS.map((p) => ({ ...p, deal: dealt(marks[p.id]), marks: marks[p.id] }));
    fs.writeFileSync(new URL("./web/data/vs-threebet.json", import.meta.url), JSON.stringify({ charts: await openPrint(), source: "The opener (2.5 bb, 100 bb) against one 3-bet: hand -> [mark, value of a call over a fold in bb, error, value, fold %, call %, 4-bet %, note]. bot/eval/VS-THREEBET.md", pots }) + "\n");
    for (const p of pots) console.log(p.id, p.deal ? "dealt" : "graded only", "clear calls", clear(p.marks, "call"), "clear folds", clear(p.marks, "fold"));
  }
  await stopWorkers();
}
