// The three opening charts that Home can deal from before the solver has arrived, and shows on a first visit: node trainer/first-spots.mjs
// They are taken from the solver's own charts, never written by hand: run this after preflop.bin has changed. test/home/landing.test.mjs
// compares them with the charts.
// It also writes js/first-why.js: what the app itself says of these hands, so that the first answer has its reasons before the solver is there. Run it after the
// sentences of an answer before the flop have changed, too.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { install, stopWorkers } from "./test/core/shim.mjs";

const CLEAR = 0.95; // as in home-hand.js: only such hands are dealt first
/** What js/first-spots.js should say. */
export async function text() {
  install({ library: "bare" });
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.addEventListener ??= () => {};
  const [{ openingChart, preOpt }, { doubtful, preflopDecision }, { weigh }, { classCombos, COMBOS }] = await Promise.all(["seats", "model", "preflop-why", "cards"].map((m) => import(`./web/js/${m}.js`)));
  const out = [];
  for (const line of ["", "f f", "f f f"]) {
    const opt = preOpt(100, 6);
    const at = line.split(" ").filter(Boolean);
    const pf = await openingChart(at, opt);
    // Only hands whose answer the app itself does not doubt.
    let sure = "";
    for (let k = 0; k < 169; k++) {
      const cards = [...COMBOS[classCombos(k)[0]]].sort((a, b) => b - a);
      sure += !pf.grid[k] || doubtful(await weigh(preflopDecision(pf, at, cards), opt)) ? 0 : (pf.measured?.[k]?.how ?? "clear") !== "clear" ? 2 : 1;
    }
    const { grid: played, chart: grid = played, seats, measured, ...rest } = pf;
    // Where the play to learn is not the chart's own: what was measured there, by hand class.
    const turned = Object.fromEntries((measured || []).filter((o) => o.turned).map((o) => [o.k, o]));
    if (pf.acts.length !== 2) throw new Error(`${line || "first in"} has ${pf.acts.length} actions, not two`);
    out.push({ line, sure, fold: Array.from(grid, (q) => Math.round(q[0] * 1e5)), up: Array.from(grid, (q) => Math.round(q[1] * 1e5)), pf: { ...rest, ...(measured && { measured: turned }), seats: seats.map(({ reach, ...s }) => s) } });
  }
  return `// Written by trainer/first-spots.mjs from the solver's own charts: before anything else has loaded, Home can deal from these.
// fold, up: how often each of the 169 hands folds and raises, in 1 of 100000. sure: 1 for the hands whose answer is not in doubt, 2 where the two plays were measured to be close.
// measured: the hands whose play to learn is not the chart's own, by class (close-opens.js).
import { turnedRow } from "./close-opens.js";

export const FIRST = [
${out.map((x) => `  ${JSON.stringify(x)},\n`).join("")}];

/** The chart as the solver hands it over. Nobody still to act has done anything yet, so they hold every hand; who has folded is out. */
export function chartOf({ pf, fold, up }) {
  const chart = up.map((x, k) => [Math.fround(fold[k] / 1e5), Math.fround(x / 1e5)]);
  return { ...pf, chart, grid: chart.map((q, k) => (pf.measured?.[k] ? turnedRow(pf.measured[k], pf.acts) : q)), seats: pf.seats.map((s) => ({ ...s, reach: new Float32Array(169).fill(1) })) };
}
`;
}

/** What js/first-why.js holds, or only every `step`-th hand of it: the words under the first answer of somebody who has read nothing yet, by the very code that writes them later. */
export async function words(step = 1) {
  await text(); // the page's surroundings
  const [{ FIRST }, { openingChart, preOpt }, { preflopDecision }, { weigh }, { className, classCombos, COMBOS }, { why }, { lowStakes, meetLow }, { rangeEquity }, { forget }] = await Promise.all(["first-spots", "seats", "model", "preflop-why", "cards", "why", "low-stakes", "drills", "told"].map((m) => import(`./web/js/${m}.js`)));
  const out = {};
  let n = 0;
  for (const x of FIRST) {
    const at = x.line.split(" ").filter(Boolean);
    const opt = preOpt(100, 6);
    const pf = await openingChart(at, opt);
    const by = (out[x.line] = {});
    for (let k = 0; k < 169; k++) {
      if (x.sure[k] !== "1" || pf.grid[k].words || Math.max(...pf.grid[k]) < CLEAR || n++ % step) continue;
      const d = await weigh(preflopDecision(pf, at, [...COMBOS[classCombos(k)[0]]].sort((a, b) => b - a), { drill: "open" }), opt);
      await rangeEquity(d);
      await meetLow(d);
      by[className(k)] = d.acts.map((_, i) => {
        forget();
        d.told = undefined;
        const { plain } = why(d, i, { simple: false });
        return plain && !lowStakes(d, i, { simple: false }) ? [plain.text, plain.tip] : null; // a note on low stakes belongs beside the reason, so such a hand waits for all of it
      });
    }
  }
  forget();
  return out;
}
const reasons = async () => `// Written by trainer/first-spots.mjs with the app's own code: the reasons for the hands a first visit can be dealt, by line, hand and action.
export const WHY = ${JSON.stringify(await words()).replace(/("[2-9TJQKA]{2}[os]?":)/g, "\n$1")};
`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(new URL("./web/js/first-spots.js", import.meta.url), await text());
  fs.writeFileSync(new URL("./web/js/first-why.js", import.meta.url), await reasons());
  await stopWorkers();
}
