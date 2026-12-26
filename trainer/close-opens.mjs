// What every hand is worth first in, from four seats: writes web/data/close-opens.json from the measured marks, for js/close-opens.js.
//   node trainer/close-opens.mjs [MARKS.tsv]      without a name: bot/eval/opens-marks.tsv
// The marks and how they were made: bot/eval/PREFLOP-EXACT.md. The marks belong to charts, so their shares of opens must be those of the
// charts that are here, in one of the two columns; else this stops, and test/core/close-opens.test.mjs fails until marks for these charts are made.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { install, stopWorkers } from "./test/core/shim.mjs";

/** Players behind the opener -> the row of the marks. The small blind has no usable marks. */
export const ROWS = { 7: "8: UTG", 6: "8: UTG1; 7: UTG", 5: "8, 7: LJ; 6: UTG", 4: "HJ", 3: "CO", 2: "BTN" };
/** Table sizes the marks speak of. A seat with the same players behind it has the same chart at each of them, which the test proves. */
const TABLES = [6, 7, 8];
/** The check: hands that can never be close. A row where one of them is marked so is left out as a whole. */
export const CLEAR = ["AA", "KK", "QQ", "JJ", "TT", "72o", "83o", "94o", "J4o"];
/**
 * Marks that hold, but only just, or where one of the checks behind them leans the other way: a wrong play is never called worse than an
 * inaccuracy there. By players behind.
 */
export const WEAK = { 5: ["QJs", "99", "K4o", "K3o", "Q8o", "Q7o", "Q5o", "T7s"], 4: ["K4o", "Q6o", "Q5o", "T6s", "65o"] };
export const sound = (marks) => Object.keys(ROWS).map(Number).filter((b) => !CLEAR.some((h) => marks[b][h].mark === "close")).sort((a, b) => b - a);

/** {behind: {hand: {mark, value, error, shares: {column: per cent}}}} from the table. */
export function readMarks(text) {
  const [head, ...rows] = text.trim().split("\n").filter((l) => !l.startsWith("#")).map((l) => l.split("\t"));
  const at = Object.fromEntries(head.map((x, i) => [x, i]));
  return Object.fromEntries(Object.entries(ROWS).map(([behind, name]) => [behind, Object.fromEntries(rows.filter((r) => r[at.seat] === name)
    .map((r) => [r[at.hand], { mark: r[at.mark], value: +r[at.value_bb], error: +r[at.error_bb], shares: { new: +r[at.new_chart_opens_pct], live: +r[at.live_chart_opens_pct] } }]))]));
}
/** The column whose shares are those of `charts` (openCharts() of seats.js), or null. */
export function columnOf(marks, charts, { className }) {
  const fits = (col) => charts.filter((c) => TABLES.includes(c.n) && marks[c.n - 1 - c.line.length]).every(({ n, line, usual }) => {
    const out = usual.acts.findIndex((a) => a.t === "f");
    return usual.grid.every((q, k) => !q || Math.abs(100 * (1 - q[out]) - marks[n - 1 - line.length][className(k)].shares[col]) < 0.51);
  });
  return ["live", "new"].find(fits) || null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  install();
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  const { openCharts, openPrint } = await import("./web/js/seats.js");
  const marks = readMarks(fs.readFileSync(process.argv[2] || new URL("../bot/eval/opens-marks.tsv", import.meta.url), "utf8"));
  const col = columnOf(marks, await openCharts(), await import("./web/js/cards.js"));
  const used = sound(marks);
  if (!col) console.error("These marks were made for other charts. Nothing written."), (process.exitCode = 1);
  else {
    const out0 = Object.keys(ROWS).map(Number).filter((b) => !used.includes(b));
    if (out0.length) console.log(`Left out, because a hand is marked close there that cannot be: ${out0.map((b) => ROWS[b]).join(" / ")}`);
    const out = {
      charts: await openPrint(), stack: 100, to: 2.5,
      source: `First in, 100 bb, a raise to 2.5 bb against a fold, by number of players behind: hand -> [mark, value, error, weak]. Value: what raising earns over folding, in bb, with a rake of 5% up to 4 bb. Error: two standard errors already, not one, with an allowance for pots without exact values. Mark open or fold: the value is larger than its error and than 0.05 bb, and stays so when the correction for calls of the big blind is put in, a check whose result is not shown here. Close is everything else, so a close hand can have a larger value than an open one (A2s and K3s with three players behind). Close never means that a play is wrong. With an error of 0.05 or less it means that little hangs on it; with a larger one, mostly pairs, that we could not measure it well enough to say, which is no tie. weak = 1: the mark holds only just. Measured with ${col === "new" ? "these charts" : "the charts that followed these"}. Left out: the small blind${out0.length ? `, and by players behind ${out0.join(" and ")}, where marks failed their own check` : ""}`,
      seats: Object.fromEntries(TABLES.map((n) => [n, used.filter((b) => b < n)])),
      marks: Object.fromEntries(used.map((b) => [b, Object.fromEntries(Object.entries(marks[b]).map(([h, m]) => [h, [m.mark, m.value, m.error, ...(m.mark !== "close" && WEAK[b]?.includes(h) ? [1] : [])]]))])),
    };
    fs.writeFileSync(new URL("./web/data/close-opens.json", import.meta.url), JSON.stringify(out) + "\n");
    console.log(Object.entries(out.marks).map(([b, m]) => `${ROWS[b]}: ${["open", "close", "fold"].map((x) => `${Object.values(m).filter((r) => r[0] === x).length} ${x}`).join(", ")}`).join("\n"));
  }
  await stopWorkers();
}
