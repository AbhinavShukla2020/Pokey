// Writes down places after the flop as Practice deals them, with every hand the player may hold there and the grade of every kind of play, so that thousands of
// skill tests can be put together without solving anything again (simulate.mjs).
//   nice -n 15 node trainer/test/skill/nodes.mjs OUT.jsonl SEED MINUTES [drill,drill]
// One line a place: {d, k, at: name of the place, s, b, raiser, kinds, h: [[combo, reach in %, best kind, [loss as a share of the pot, or null where there is no grade; negative: right] by kind]]}
import fs from "node:fs";
import { nested, rng } from "../core/shim.mjs";
const [, , out, seed = "1", minutes = "10", only] = process.argv;
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
nested.cores = 2;
const random = rng(+seed);
Math.random = random;
const { load } = await import("../tutor/app.mjs");
const D = await load("drills.js");
const G = await import("../../web/js/skill-deal.js");
await D.flopsIn;
const ids = (only || "cbet-ip,vs-cbet,turn-barrel,turn-probe,turn-defence,river-bet,river-call").split(",");
const from = Date.now();
const lines = fs.createWriteStream(out, { flags: "a" });
const [avoid, flops, ms, n] = [[], [], {}, {}];
for (let i = 0; Date.now() - from < 6e4 * minutes; i++) {
  const id = ids[i % ids.length];
  const t = Date.now();
  let place;
  try {
    const d = await D.drill(id).make({ level: 2, wide: false, now: true, avoid: new Set(avoid.slice(-60)), flops: flops.slice(-8), tells: (h) => ((place = h.place), 1) });
    avoid.push(d.sig);
    flops.push(d.flop);
    place = { entry: d.entry, p: d.view.player, view: d.view };
    const look = G.gradedHands(place);
    lines.write(JSON.stringify({ d: id, k: d.key, at: d.sig.split(":").slice(0, -1).join(":"), s: d.street, b: d.board, raiser: look.raiser, kinds: look.kinds, h: look.hands.map((h) => [h.c, Math.round(h.w * 1000) / 10, h.best, h.cost.map((x) => (x === null ? null : Math.round(x * 1e4) / 1e4))]) }) + "\n");
  } catch (e) {
    console.log(id, e.message);
  }
  ms[id] = (ms[id] || 0) + Date.now() - t;
  n[id] = (n[id] || 0) + 1;
}
console.log(Object.keys(n).map((id) => `${id}: ${n[id]} places, ${Math.round(ms[id] / n[id])} ms each`).join("\n"));
lines.end(() => process.exit(0));
