// The sources' charts before the flop, for ways.mjs and ../tsolver/raises.mjs. Needs bot/data of the main checkout as the first word of the command line, read only.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { openGtop } from "../preflop-audit/gtop.mjs";
const T = new URL("../../../trainer/", import.meta.url).href;
globalThis.pokeyAllSpots = false;
const shim = await import(T + "test/core/shim.mjs");
const { load, drills } = await import(T + "test/tutor/app.mjs");
export const D = drills;
export const [S, M, C, O, B] = await Promise.all(["seats", "model", "cards", "close-opens", "bb-exact"].map((f) => load(f + ".js")));
await O.closeOpens();
await S.bigTables();
await B.loadBB();
const DATA = process.argv[2], RUN = "deep-runs/fourbet-agree-2027-01-01/";
const own = {};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ways-"));
for (const [k, f] of Object.entries({ long: RUN + "charts/long.bin", dec23: "cache/preflop-2026-12-23/final-now.bin", s102: RUN + "charts/s102.bin", s103: RUN + "charts/s103.bin", next: "blueprint-next.bin" })) {
  let b = fs.readFileSync(path.join(DATA, f));
  if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  const at = path.join(tmp, k + ".bin");
  fs.writeFileSync(at, b);
  shim.install({ data: { "preflop.bin": at } });
  own[k] = shim.rawEngine();
}
fs.rmSync(tmp, { recursive: true });
shim.install();
globalThis.pokeyAllSpots = false;
own.app = shim.rawEngine();
const gtop = openGtop(path.join(DATA, RUN + "gto/six.gtop"));
const KIND = { fold: 0, check: 1, call: 1, raise: 2 };
export const sum = (l) => l.reduce((a, b) => a + b, 0);
/** [fold, call, raise] per class of whoever acts after `line`, and the act of the usual raise; null where the source has nothing there. */
export const charts = Object.fromEntries(Object.entries(own).map(([name, ask]) => [name, (line) => {
  const p = ask({ op: "preflop", line, players: 6, stack: 100 });
  if (!p.known || p.over) return null;
  const rows = p.grid.map((q) => {
    const t = q ? sum(q) : 0, o = [0, 0, 0];
    if (!(t > 0)) return null;
    p.acts.forEach((a, i) => (o[KIND[M.kindOf(a)]] += q[i] / t));
    return o;
  });
  const up = p.acts.find((a) => M.kindOf(a) === "raise");
  return { rows, up: up && up.t + (up.to ?? "") };
}]));
charts.gtopen = (line) => { const g = gtop.at(line); return g && { rows: Array.from({ length: 169 }, (_, k) => g.q(k)) }; };
