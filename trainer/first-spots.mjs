// The three opening charts that Home can deal from before the solver has arrived, and shows on a first visit: node trainer/first-spots.mjs
// They are taken from the solver's own charts, never written by hand: run this after preflop.bin has changed. test/home/landing.test.mjs
// compares them with the charts.
// It also writes data/first-why.json: what the app itself says of these hands, so that the first answer has its reasons before the solver is there. Run it after the
// sentences of an answer before the flop have changed, too.
//   node trainer/first-spots.mjs check [FOLDER]   writes nothing: ends with 1 if the two files in FOLDER (web/ or a copy of it) are not what its own code says today. hosted.sh asks this.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { install, stopWorkers } from "./test/core/shim.mjs";

let web = new URL("./web/", import.meta.url); // or another copy of the app, for `check`
const CLEAR = 0.95; // as in home-hand.js: only such hands are dealt first
/** What js/first-spots.js should say. */
export async function text() {
  install({ library: "bare" });
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.addEventListener ??= () => {};
  const [{ openingChart, preOpt }, { doubtful, preflopDecision }, { weigh }, { classCombos, COMBOS }] = await Promise.all(["seats", "model", "preflop-why", "cards"].map((m) => import(new URL(`js/${m}.js`, web))));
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
    const { grid: played, chart: grid = played, seats, measured, standard, ...rest } = pf;
    if (standard) delete rest.worth; // that chart gives none
    // Where the play to learn is not the chart's own: what was measured there, by hand class.
    const turned = Object.fromEntries((measured || []).filter((o) => o.turned).map((o) => [o.k, o]));
    if (pf.acts.length !== 2) throw new Error(`${line || "first in"} has ${pf.acts.length} actions, not two`);
    out.push({ line, sure, fold: Array.from(grid, (q) => Math.round(q[0] * 1e5)), up: Array.from(grid, (q) => Math.round(q[1] * 1e5)), pf: { ...rest, ...(measured && { measured: turned }), seats: seats.map(({ reach, ...s }) => s) } });
  }
  return `// Written by trainer/first-spots.mjs from the solver's own charts: before anything else has loaded, Home can deal from these.
// fold, up: how often each of the 169 hands folds and raises, in 1 of 100000. sure: 1 for the hands whose answer is not in doubt, 2 where the two plays were measured to be close.
// measured: the hands whose play to learn is not the chart's own, by class (close-opens.js).
import { turnedRow } from "./close-opens.js";
import { tsolverPre } from "./trust.js";

export const FIRST = [
${out.map((x) => `  ${JSON.stringify(x)},\n`).join("")}];

/** The chart as the solver hands it over. Nobody still to act has done anything yet, so they hold every hand; who has folded is out. */
export function chartOf({ pf, fold, up }) {
  const as = tsolverPre() ? (x) => x : Math.fround; // our solver's numbers are rounded to 32 bits, those of TSolver's chart are not
  const chart = up.map((x, k) => [as(fold[k] / 1e5), as(x / 1e5)]);
  return { ...pf, chart, grid: chart.map((q, k) => (pf.measured?.[k] ? turnedRow(pf.measured[k], pf.acts) : q)), seats: pf.seats.map((s) => ({ ...s, reach: new Float32Array(169).fill(1) })) };
}
`;
}

/** What data/first-why.json holds, or only every `step`-th hand of it: the words under the first answer of somebody who has read nothing yet, by the very code that writes them later. */
export async function words(step = 1, each = () => {}) {
  await text(); // the page's surroundings
  const [{ FIRST }, { openingChart, preOpt }, { preflopDecision }, { weigh }, { className, classCombos, COMBOS }, { why }, { lowStakes, meetLow }, { rangeEquity }, { forget }, { opened }] = await Promise.all(["first-spots", "seats", "model", "preflop-why", "cards", "why", "low-stakes", "drills", "told", "study-fold"].map((m) => import(new URL(`js/${m}.js`, web))));
  const out = {};
  let n = 0;
  for (const x of FIRST) {
    const at = x.line.split(" ").filter(Boolean);
    const opt = preOpt(100, 6);
    const pf = await openingChart(at, opt);
    const by = (out[x.line] = {});
    for (let k = 0; k < 169; k++) {
      if (x.sure[k] !== "1" || pf.grid[k].words || Math.max(...pf.grid[k]) < CLEAR) continue;
      if (n++ % step) {
        each(x.line, className(k)); // a hand of the file whose words are not made this time
        continue;
      }
      const d = await weigh(preflopDecision(pf, at, [...COMBOS[classCombos(k)[0]]].sort((a, b) => b - a), { drill: "open" }), opt);
      await rangeEquity(d);
      await meetLow(d);
      by[className(k)] = d.acts.map((_, i) => {
        forget();
        d.told = undefined;
        const { plain } = why(d, i, { simple: false });
        return plain && !lowStakes(d, i, { simple: false }) ? [opened(plain)[0], plain.tip, +opened(plain)[2]] : null; // a note on low stakes belongs beside the reason, so such a hand waits for all of it
      });
      each(x.line, className(k), by[className(k)]);
    }
  }
  forget();
  return out;
}
const reasons = async () => `${JSON.stringify(await words()).replace(/("[2-9TJQKA]{2}[os]?":)/g, "\n$1")}
`;

const HANDFUL = 37; // the check makes the words of every 37th hand again, always the same ones, from all three seats; test/home/landing.test.mjs looks at more
/** What is not today's in the copy at `web`, in words, or "": the charts, which hands have words, and the words of a handful. It stops at the first difference. */
async function stale() {
  const has = (f) => fs.readFileSync(new URL(f, web), "utf8");
  if (has("js/first-spots.js") !== (await text())) return "the first hands on Home (js/first-spots.js)";
  const kept = JSON.parse(has("data/first-why.json"));
  const count = (l) => Object.values(l).reduce((n, x) => n + Object.keys(x).length, 0);
  let hands = 0;
  try {
    await words(HANDFUL, (line, hand, said) => {
      hands++;
      const own = kept[line]?.[hand];
      if (!own || (said && JSON.stringify(own) !== JSON.stringify(said))) throw Object.assign(new Error("other words"), { hand });
    });
    return hands === count(kept) ? "" : "the hands in data/first-why.json";
  } catch (e) {
    if (!e.hand) throw e;
    return `the reasons under the first answer (data/first-why.json, ${e.hand} for one)`;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === "check") {
  if (process.argv[3]) web = pathToFileURL(path.resolve(process.argv[3]) + "/");
  const old = await stale();
  await stopWorkers();
  if (old) console.error(`Not today's: ${old}. Run this, then commit what it has written:\n  node trainer/first-spots.mjs`);
  process.exitCode = old ? 1 : 0;
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(new URL("./web/js/first-spots.js", import.meta.url), await text());
  fs.writeFileSync(new URL("./web/data/first-why.json", import.meta.url), await reasons());
  await stopWorkers();
}
