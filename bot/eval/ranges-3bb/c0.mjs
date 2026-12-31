// C0 of ../RANGES-3BB.md: are the values of single hands by the device's engine those of the exact stored flops?
//   node c0.mjs jobs > JOBS.jsonl      two flops for each opener: the first two of library.json whose stored file has three sizes
//   node c0.mjs judge DIR              DIR: what pairflops wrote for them
// SET=choose: Jh7s4s and 8c5s3h again for BTN and UTG, to choose a setting; SET=fresh: eight other flops, all different, to judge it. STEADY=150 and BUCKETS=128 go into the jobs.
import fs from "node:fs";
import { install, stopWorkers } from "../../../trainer/test/core/shim.mjs";
install({ library: "bare" });
const W = "../../../trainer/web/js/";
const { openFlop, libraryIndex } = await import(W + "tree.js");
const { plainFlop } = await import(W + "own-flop.js");
const { COMBOS, className, classOf, parse, name } = await import(W + "cards.js");
const { simplified, recorded } = await import(W + "menu.js");
const { famOf } = await import("./lib.mjs");
const lib = JSON.parse(fs.readFileSync(new URL("../../../trainer/library.json", import.meta.url)));
const index = await libraryIndex();
const plain = (b) => plainFlop(parse(b)).cards.map(name).join("");
const picked = ["utg-bb", "hj-bb", "co-bb", "btn-bb"].flatMap((m) => lib.flops.map((f) => index.find((e) => e.match === m && plain(e.board) === plain(f) && !simplified(recorded(e.betting)))).filter(Boolean).slice(0, 2));
const { SET, STEADY, BUCKETS } = process.env;
if (SET === "choose") picked.splice(0, picked.length, ...picked.filter((e) => /^(btn|utg)/.test(e.match)));
if (SET === "fresh") {
  const seen = new Set(picked.map((e) => plain(e.board)));
  picked.splice(0);
  // Down the list of library.json, each opener in turn takes the first flop nobody has that is stored for it.
  for (let i = 0; i < 8; i++) { const m = ["utg-bb", "hj-bb", "co-bb", "btn-bb"][i % 4]; const e = lib.flops.filter((f) => !seen.has(plain(f))).map((f) => index.find((x) => x.match === m && plain(x.board) === plain(f) && !simplified(recorded(x.betting)))).find(Boolean); seen.add(plain(e.board)); picked.push(e); }
}
const [, , what, dir] = process.argv;
let bad = 0;
const all = [];
for (const e of picked) {
  const t = await openFlop(e.id);
  const root = await t.node([]);
  if (what === "jobs") {
    console.log(JSON.stringify({ id: e.id, board: e.board, pot: e.pot, stack: e.stack, combos: true, ranges: root.reach.map((r) => [...r].map((x) => Math.round(x * 1e4) / 1e4)), allinSpr: e.betting.allin, target: 0.0014, ...(STEADY && { steady: +STEADY }), ...(BUCKETS && { buckets: +BUCKETS }) }));
    continue;
  }
  const mine = JSON.parse(fs.readFileSync(`${dir}/${e.id}.json`));
  const apart = (a, b) => !COMBOS[a].some((x) => COMBOS[b].includes(x));
  const v = [new Map(), new Map()];
  const put = (p, c, x, m, w) => { const k = classOf(...COMBOS[c]); const o = v[p].get(k) || [0, 0, 0]; v[p].set(k, [o[0] + x * m * w, o[1] + m * w, 0]); };
  const live = [0, 1].map((p) => [...root.reach[p]].map((w, c) => [c, w]).filter(([c, w]) => w > 0 && !COMBOS[c].some((x) => root.board.includes(x))));
  const met = (c, foe) => foe.reduce((s, [d, w]) => s + (apart(c, d) ? w : 0), 0);
  for (const [c, w] of live[0]) { const h = root.at(c); if (h) put(0, c, h.freq.reduce((s, q, i) => s + q * h.ev[i], 0), met(c, live[1]), w); }
  const sums = new Map();
  for (let a = 0; a < root.acts.length; a++) {
    const foe = live[0].map(([c, w]) => [c, w * (root.at(c)?.freq[a] || 0)]).filter((x) => x[1] > 0);
    if (!foe.length) continue;
    const n = await t.node([a]);
    for (const [c] of live[1]) { const h = n.at(c); if (!h) continue; const m = met(c, foe); const s = sums.get(c) || [0, 0]; sums.set(c, [s[0] + m * h.freq.reduce((z, q, i) => z + q * h.ev[i], 0), s[1] + m]); }
  }
  for (const [c, w] of live[1]) { const s = sums.get(c); if (s?.[1]) put(1, c, s[0] / s[1], met(c, live[0]), w); }
  for (const p of [0, 1]) {
    const rows = [...v[p]].map(([k, [x, n]]) => ({ k, w: n, d: mine.v[p][k] - x / n, fam: famOf(className(k)), p })).filter((r) => mine.v[p][r.k] !== null);
    const tot = rows.reduce((s, r) => s + r.w, 0);
    rows.forEach((r) => (r.w /= tot));
    all.push(...rows.map((r) => ({ ...r, id: e.id })));
    const mean = (f) => rows.reduce((s, r) => s + r.w * f(r.d), 0);
    console.log(`${e.id} ${p ? "opener" : "BB    "} ${rows.length} hands: apart ${mean(Math.abs).toFixed(3)} bb on average, ${mean((x) => x) >= 0 ? "+" : ""}${mean((x) => x).toFixed(3)} in one direction, furthest ${rows.reduce((a, b) => (Math.abs(b.d) > Math.abs(a.d) ? b : a)).d.toFixed(2)}; ${(mine.exploit * 100).toFixed(3)}%, ${mine.iters} rounds, ${Math.round(mine.secs)} s, ${mine.mb} MB`);
  }
}
if (what === "judge") {
  const mean = (l, f) => l.reduce((s, r) => s + r.w * f(r.d), 0) / l.reduce((s, r) => s + r.w, 0);
  const a = mean(all, Math.abs);
  console.log(`all: ${a.toFixed(3)} bb on average (limit 0.05)`);
  if (a > 0.05) bad++;
  for (const p of [0, 1]) for (const f of [...new Set(all.map((r) => r.fam))].sort()) {
    const l = all.filter((r) => r.p === p && r.fam === f);
    if (!l.length) continue;
    const m = mean(l, (x) => x);
    if (Math.abs(m) > 0.05) bad++;
    console.log(`  ${p ? "opener" : "BB    "} ${f.padEnd(14)} ${m >= 0 ? "+" : ""}${m.toFixed(3)}${Math.abs(m) > 0.05 ? "  OVER 0.05" : ""}  (${(l.reduce((s, r) => s + r.w, 0) / picked.length * 100).toFixed(1)}% of the hands)`);
  }
  console.log(bad ? "NOT PASSED" : "PASSED");
}
await stopWorkers();
process.exit(0);
