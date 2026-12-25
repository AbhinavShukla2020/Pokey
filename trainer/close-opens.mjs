// Which opens are too close to call a mistake: writes web/data/close-opens.json from the measured marks, for js/close-opens.js.
//   node trainer/close-opens.mjs [MARKS.tsv]      without a name: bot/eval/opens-marks.tsv
// The marks and how they were made: bot/eval/PREFLOP-EXACT.md. Only "close" is taken over, as a reason for caution. "open" and "fold" are not:
// the app does not claim more than its grade does. The marks belong to charts, so their shares of opens must be those of the charts that are
// here, in one of the two columns; else this stops, and test/core/close-opens.test.mjs fails until marks for these charts are made.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { install, stopWorkers } from "./test/core/shim.mjs";

/** Players behind the opener -> the row of the marks. The small blind has no usable marks. */
export const ROWS = { 7: "8: UTG", 6: "8: UTG1; 7: UTG", 5: "8, 7: LJ; 6: UTG", 4: "HJ", 3: "CO", 2: "BTN" };
/** Table size -> players behind the seats that count. The first two seats of seven and eight are left out: marks there failed their own check. */
export const SEATS = { 6: [5, 4, 3, 2], 7: [4, 3, 2], 8: [5, 4, 3, 2] };
/** The check: hands that can never be close. */
export const CLEAR = ["AA", "KK", "QQ", "JJ", "TT", "72o", "83o", "94o", "J4o"];

/** {behind: {hand: {mark, value, shares: {column: per cent}}}} from the table. */
export function readMarks(text) {
  const [head, ...rows] = text.trim().split("\n").map((l) => l.split("\t"));
  const at = Object.fromEntries(head.map((x, i) => [x, i]));
  return Object.fromEntries(Object.entries(ROWS).map(([behind, name]) => [behind, Object.fromEntries(rows.filter((r) => r[at.seat] === name)
    .map((r) => [r[at.hand], { mark: r[at.mark], value: +r[at.value_bb], shares: { new: +r[at.new_chart_opens_pct], live: +r[at.live_chart_opens_pct] } }]))]));
}
/** The column whose shares are those of `charts` (openCharts() of seats.js), or null. */
export function columnOf(marks, charts, { className }) {
  const fits = (col) => charts.filter((c) => SEATS[c.n]?.includes(c.n - 1 - c.line.length)).every(({ n, line, usual }) => {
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
  const used = [...new Set(Object.values(SEATS).flat())];
  const bad = used.flatMap((b) => CLEAR.filter((h) => marks[b][h].mark === "close").map((h) => `${ROWS[b]} ${h}`));
  if (!col) console.error("These marks were made for other charts. Nothing written."), (process.exitCode = 1);
  else if (bad.length) console.error(`Marked close and cannot be: ${bad.join(", ")}. Nothing written.`), (process.exitCode = 1);
  else {
    const out = {
      charts: await openPrint(), stack: 100, to: 2.5,
      source: `Opens to 2.5 bb whose value over folding is within its own error or 0.05 bb, by number of players behind, in bb. Measured with ${col === "new" ? "these charts" : "the charts that followed these, so a hand that the chart here never or always opens is not called close"}. Not listed proves nothing. Left out: the small blind, the first two seats of seven and eight`,
      seats: SEATS,
      marks: Object.fromEntries(used.map((b) => [b, Object.fromEntries(Object.entries(marks[b]).filter(([, m]) => m.mark === "close").map(([h, m]) => [h, m.value]))])),
    };
    fs.writeFileSync(new URL("./web/data/close-opens.json", import.meta.url), JSON.stringify(out) + "\n");
    console.log(Object.entries(out.marks).map(([b, m]) => `${ROWS[b]}: ${Object.keys(m).length} close`).join("\n"));
  }
  await stopWorkers();
}
