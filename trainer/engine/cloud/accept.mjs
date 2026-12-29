// Which new flops of a pot may go into the app:  node accept.mjs FOLDER [POT]     FOLDER/flops/*.bin with FOLDER/ledger.jsonl
// Each file by itself: the head is that of the pot's stored flops (bets, charts, line, seats, money), within 0.1% of the pot, hands and weights are those of
// preflop.bin on this board, its checksum is the container's, no flop twice (suits alike count as the same). Then check.mjs, bounds.mjs and mirror.mjs on all of
// them. Writes FOLDER/good.txt, the names that pass. Ends with code 1 if any fails.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { gunzipSync } from "node:zlib";
import { install, stopWorkers } from "../../test/core/shim.mjs";
import { key } from "../../flop-set.mjs";
install({ library: "bare" });
const { CLASS, COMBOS, parse } = await import("../../web/js/cards.js");
const { preflop } = await import("../../web/js/engine.js");
const [dir, pot = "btn-bb"] = process.argv.slice(2);
const app = new URL("../../web/data/flops/", import.meta.url).pathname;
const head = (f) => {
  const raw = fs.readFileSync(f);
  const b = gunzipSync(raw);
  const n = b.readUInt32LE(0);
  const h = JSON.parse(b.subarray(4, 4 + n));
  return { h, size: b.length - 4 - n, sum: createHash("sha256").update(raw).digest("hex") };
};
const of = (d) => fs.readdirSync(d).filter((f) => f.startsWith(pot + "-") && f.endsWith(".bin")).sort();
const model = head(app + of(app)[0]).h;
const mine = new Set(of(path.join(dir, "flops"))); // a flop of this folder may be in the app already
const seen = new Map(of(app).filter((f) => !mine.has(f)).map((f) => [key(parse(f.slice(pot.length + 1, -4))), "the app"]));
const sums = new Map(fs.readFileSync(path.join(dir, "ledger.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.row?.end === "done").map((r) => [r.name, r.row.sha256]));
const pf = await preflop(model.line, {});
await stopWorkers();
const SAME = ["line", "seats", "pot", "stack", "betting", "values", "charts", "menu", "match", "target", "players"];
const good = [];
const bad = [];
let furthest = 0;
for (const f of of(path.join(dir, "flops"))) {
  const { h, size, sum } = head(path.join(dir, "flops", f));
  const why = SAME.filter((k) => JSON.stringify(h[k]) !== JSON.stringify(model[k])).map((k) => `${k} ${JSON.stringify(h[k])}`);
  if (h.id !== f.slice(0, -4) || h.id !== `${pot}-${h.board}`) why.push("its name");
  if (!(h.exploit >= 0 && h.exploit <= 0.00100001)) why.push(`${h.exploit} from perfect`);
  if (h.turns) why.push("has turns");
  if (sums.get(h.id) !== sum) why.push("its checksum");
  if (size !== h.nodes.reduce((s, x) => s + 3 * x.acts.length * h.hands[x.p].length, 0)) why.push("its length");
  const board = parse(h.board);
  h.seats.forEach((s, p) => {
    const here = COMBOS.flatMap((c, i) => (c.some((k) => board.includes(k)) || pf.seats[s].reach[CLASS[i]] < 0.06 ? [] : [i]));
    if (JSON.stringify(here) !== JSON.stringify(h.hands[p])) why.push(`other hands for seat ${s}`);
    else if (here.some((c, i) => Math.abs(h.weights[p][i] / 1000 - pf.seats[s].reach[CLASS[c]]) > 0.00051)) why.push(`other weights for seat ${s}`);
  });
  const k = key(board);
  if (seen.has(k)) why.push(`the same as ${seen.get(k)}`);
  else seen.set(k, h.board);
  furthest = Math.max(furthest, h.exploit);
  if (why.length) bad.push(`${f}: ${why.join("; ")}`);
  else good.push(h.id);
}
console.log(`${good.length} good, ${bad.length} not; furthest from perfect ${(100 * furthest).toFixed(4)}% of the pot`);
if (bad.length) console.log(bad.slice(0, 20).join("\n"));
let all = !bad.length;
for (const f of ["check.mjs", "bounds.mjs", "mirror.mjs"]) {
  const r = spawnSync(process.execPath, [new URL(f, import.meta.url).pathname, path.join(dir, "flops")], { encoding: "utf8" });
  console.log(`${f}: ${r.stdout.trim() || r.stderr.slice(-400)}`);
  all &&= r.status === 0;
}
fs.writeFileSync(path.join(dir, "good.txt"), good.join("\n") + "\n");
process.exit(all ? 0 : 1);
