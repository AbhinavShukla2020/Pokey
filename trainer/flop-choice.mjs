// What every graded flop has to ask, by what habits make of it, and how often each of these questions should come: node trainer/flop-choice.mjs   (writes web/data/flop-choice.json, read by js/drills.js; js/choose-flop.js says what the types mean)
// It reads the stored flops and solves nothing. index.mjs runs it. Run it again when a grade changes: test/practice/choosing-flops.test.mjs says so.
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { install, stopWorkers } from "./test/core/shim.mjs";

const OUT = new URL("./web/data/flop-choice.json", import.meta.url);
export const DRILLS = ["cbet-ip", "vs-cbet", "vs-raise", "draws", "3bet-pots", "4bet-pots"];
/** By level: how often a habit may be right at the most, and how much more it counts that a habit is wrong. */
const LEVELS = { 2: { most: 0.53 }, 3: { most: 0.49, lure: 1.1, easy: 0.25 }, hard: { most: 0.45, lure: 1.25, easy: 0.15 } };
export async function choice(ids = DRILLS) {
  install();
  const D = await import("./web/js/drills.js");
  const F = await import("./web/js/choose-flop.js");
  const { classOf } = await import("./web/js/cards.js");
  await D.listsIn;
  const was = globalThis.pokeyAllSpots;
  globalThis.pokeyAllSpots = false; // only what has a grade
  const out = {};
  for (const id of ids) {
    const d = D.drill(id);
    const [flops, supply] = [{}, {}];
    for (const { entry, p } of D.sidesOf(d)) for (const x of await D.asksOn(d, entry, p)) {
      const seen = new Map();
      for (const [look, y] of x.looks) {
        const t = F.typeOf(look, y.hero.cards, x.n.board);
        if (t) seen.set(t, (seen.get(t) || new Set()).add(classOf(...y.hero.cards)));
      }
      const mine = (flops[`${entry.base || entry.id}${p}`] ??= new Set());
      for (const [t, s] of seen) mine.add(t), (supply[t] = (supply[t] || 0) + s.size);
    }
    const w = Object.entries(LEVELS).map(([, o]) => F.weigh(supply, o));
    const types = Object.keys(supply).filter((t) => w.some((x) => x[t] > 0.0008)).sort((a, b) => w[0][b] - w[0][a]);
    const letter = (i) => String.fromCharCode(i + (i < 57 ? 35 : 36)); // no quote and no backslash
    if (types.length > 85) types.length = 85;
    out[id] = { types: types.map((t) => [t, ...w.map((x) => +(1000 * (x[t] || 0)).toFixed(1))]), flops: Object.fromEntries(Object.entries(flops).map(([k, s]) => [k, types.flatMap((t, i) => (s.has(t) ? [letter(i)] : [])).join("")])) };
  }
  globalThis.pokeyAllSpots = was;
  return out;
}
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const data = await choice();
  await stopWorkers();
  const about = "What each stored flop can ask, for whom (0 first to act, 1 last): a letter per type. types: the hand and what is right (1), wrong (0) or without a grade (?) of fold, check, call and raise, then how many of a thousand questions on levels 2, 3 and Hard.";
  const lines = (o) => Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n");
  fs.writeFileSync(OUT, `{"about":${JSON.stringify(about)},"drills":{\n${Object.entries(data).map(([id, x]) => `${JSON.stringify(id)}:{"types":[\n${x.types.map((t) => JSON.stringify(t)).join(",\n")}],"flops":{\n${lines(x.flops)}}}`).join(",\n")}\n}}\n`);
  for (const [id, x] of Object.entries(data)) console.log(id, Object.keys(x.flops).length, "flops", x.types.length, "types");
  console.log(`${(fs.statSync(OUT).size / 1024).toFixed(0)} kB`);
}
