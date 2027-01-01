// Which hands the raiser's flop bet has on every stored flop it is dealt from: node trainer/bet-kinds.mjs   (writes web/data/bet-kinds.json; KINDS_OF in js/drills.js says what the letters mean)
// It reads the stored flops and solves nothing. index.mjs runs it after hands.mjs, whose figures it uses. Run it again when a grade changes: test/practice/bet-kinds.test.mjs says so.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { install, stopWorkers } from "./test/core/shim.mjs";

const OUT = new URL("./web/data/bet-kinds.json", import.meta.url);
export async function kinds() {
  install();
  const D = await import("./web/js/drills.js");
  const { sharpBets } = await import("./web/js/hands.js");
  await D.flopsIn;
  const was = globalThis.pokeyAllSpots;
  globalThis.pokeyAllSpots = true; // those too that are dealt only to who asked for all spots
  const sides = D.sidesOf(D.drill("cbet-ip"));
  globalThis.pokeyAllSpots = was;
  const cells = await sharpBets(D.flops());
  const [on, off] = ["on", "off"].map((k) => D.sharpBoards(cells[k], sides));
  const out = {};
  for (const { entry, p } of sides) out[entry.base || entry.id] = await D.betKinds(entry, p, { on, off });
  return out;
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const data = await kinds();
  await stopWorkers();
  const about = "Which hands a flop has for the raiser's bet after a check. h: a hard one, t: one that looks like a hard one, p: the same, but easy for everybody, l: one that only some get wrong, x: any other that is not easy for everybody; a large letter where the answer is a bet. After the first bar, out of a thousand hands of the kinds for which checking is often wrong: for how many it is wrong, and for how many of those not everybody knows it. After the second bar the same for betting.";
  fs.writeFileSync(OUT, `{"about":${JSON.stringify(about)},"flops":{\n${Object.entries(data).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}}\n`);
  console.log(`${Object.keys(data).length} flops, ${(fs.statSync(OUT).size / 1024).toFixed(0)} kB`);
}
