// What each kind of hand does on every stored flop of the pots in js/hands.js: node trainer/hands.mjs   (writes web/data/flop-hands.json)
// It reads the stored flops and solves nothing. index.mjs runs it after writing the list.
import fs from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { install, stopWorkers } from "./test/core/shim.mjs";

const OUT = new URL("./web/data/flop-hands.json", import.meta.url);
export async function figures(ids) {
  install();
  const { libraryIndex } = await import("./web/js/tree.js");
  const { spotAt } = await import("./web/js/range-spots.js");
  const { lineup } = await import("./web/js/range-score.js");
  const { POTS, countOf, stepsOf } = await import("./web/js/hands.js");
  const out = {};
  for (const x of await libraryIndex()) {
    if (!POTS.includes(x.match) || (ids && !ids.includes(x.id))) continue;
    out[x.id] = {};
    for (const s of stepsOf(x)) out[x.id][s.join(".")] = countOf(lineup(await spotAt(x, s)));
  }
  return out;
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const { KINDS } = await import("./web/js/range-score.js");
  const data = await figures();
  await stopWorkers();
  const about = `What each kind of hand does on the flop. Under the name of a flop and the actions that lead to the decision: six numbers for each of ${KINDS.map(([k]) => k).join(", ")}. The kind's share of all hands in thousandths, then in percent of the kind: check or fold, bet or raise, check or fold is wrong, everything else is wrong, both are right.`;
  fs.writeFileSync(OUT, `{"about":${JSON.stringify(about)},"flops":{\n${Object.entries(data).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}}\n`);
  console.log(`${Object.keys(data).length} flops, ${(fs.statSync(fileURLToPath(OUT)).size / 1024).toFixed(0)} kB`);
}
