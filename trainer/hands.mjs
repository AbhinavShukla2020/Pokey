// What each kind of hand does on every stored flop of the pots in js/hands.js: node trainer/hands.mjs   (writes web/data/flop-hands.json)
// It reads the stored flops and solves nothing. index.mjs runs it after writing the list.
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { install, stopWorkers } from "./test/core/shim.mjs";
import { weigh } from "./flop-set.mjs";

const OUT = new URL("./web/data/flop-hands.json", import.meta.url);
/** The marks of pots without grades for now go in as well: js/hands.js leaves them out when it reads the file, so nothing has to be counted again when a pot comes back. */
export async function figures(ids) {
  const was = globalThis.pokeyOpeners;
  globalThis.pokeyOpeners = "on";
  try { return await count(ids); } finally { globalThis.pokeyOpeners = was; }
}
async function count(ids) {
  install();
  const { libraryIndex, openFlop } = await import("./web/js/tree.js");
  const { spotAt } = await import("./web/js/range-spots.js");
  const { lineup } = await import("./web/js/range-score.js");
  const { POTS, countOf, stepsOf } = await import("./web/js/hands.js");
  const { equity } = await import("./web/js/engine.js");
  const { SETS, nowOf, sharedBy } = await import("./web/js/openers.js");
  const out = {};
  for (const x of await libraryIndex()) {
    if (!POTS.includes(x.match) || (ids && !ids.includes(x.id))) continue;
    const { reach, board } = await (await openFlop(x.id)).node([]);
    const [a, b] = reach.map((r) => Array.from(r, (w, c) => [c, w]).filter(([, w]) => w > 0));
    out[x.id] = { now: nowOf(reach, board, 1 - (await equity({ a, b, board: x.board })).equity) };
    for (const s of stepsOf(x)) out[x.id][s.join(".")] = countOf(lineup(await spotAt(x, s)));
  }
  // The flops that several pots share stand for all flops with weights of their own (sharedBy in js/openers.js).
  if (!ids) for (const pots of SETS) {
    const rows = sharedBy(await libraryIndex(), out, pots);
    weigh(rows.map((r) => r.board)).forEach((w, i) => ((out[rows[i].seats[0].x.id].with ??= {})[pots.slice(1).join()] = Math.round(w * 1e4) / 1e4));
  }
  return out;
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const { KINDS } = await import("./web/js/range-score.js");
  const data = await figures();
  await stopWorkers();
  const about = `What each kind of hand does on the flop. Under the name of a flop and the actions that lead to the decision: six numbers for each of ${KINDS.map(([k]) => k).join(", ")}. The kind's share of all hands in thousandths, then in percent of the kind: check or fold, bet or raise, check or fold is wrong, everything else is wrong, both are right. now, before anybody acts, in thousandths: the raiser's equity, how many of the raiser's hands are a good top pair or better, and of the big blind's. with: how much this flop counts in a comparison of the same flops after raises from these other seats.`;
  fs.writeFileSync(OUT, `{"about":${JSON.stringify(about)},"flops":{\n${Object.entries(data).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}}\n`);
  console.log(`${Object.keys(data).length} flops, ${(fs.statSync(fileURLToPath(OUT)).size / 1024).toFixed(0)} kB`);
}
