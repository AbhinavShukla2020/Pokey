// What keeps our flop play from GTOpen's own solution (0.28% left, all 49 turn cards, from nothing): too few rounds, the luck of a seed, or something both seeds share?
//   node rounds.mjs FLOP [NAME=PLAYFILE ..]     extra plays of the same spot (solved with other settings) are put beside those on disk
// loss: what our play gives up at a decision by GTOpen's prices, % of the pot, going on as well as possible; apart: share of the mix that lies elsewhere. Mean over all decisions that come up at least 1% of the time.
import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";
import { list, ours, gtopen, C } from "./read.mjs";
const [flop, ...extra] = process.argv.slice(2), s = list().find((x) => x.flop === flop), A = [1, 2].map((z) => ours(s, z)), G = gtopen(flop, "free"), N = C.COMBOS.length;
const { nodes, hands } = A[0];
function orderOf(how) { if (how === "last first") { const o = [], todo = [0]; while (todo.length) { const i = todo.pop(); o.push(i); nodes[i].kids.forEach((k) => k !== null && todo.push(k)); } return o; } if (how === "by number") return nodes.map((n) => n.id); const o = [0]; for (let i = 0; i < o.length; i++) nodes[o[i]].kids.forEach((k) => k !== null && o.push(k)); return o; }
function read(file, how) {
  const b = zlib.inflateSync(fs.readFileSync(file)), out = []; let at = 0;
  for (const id of orderOf(how)) { const n = nodes[id], w = hands[n.p].length, last = n.acts.length - 1, f = n.acts.map(() => new Float64Array(N)); hands[n.p].forEach((c, i) => { let rest = 1; for (let a = 0; a < last; a++) { const x = Math.min(b[at + a * w + i] / 250, rest); f[a][c] = x; rest -= x; } f[last][c] = rest; }); at += last * w; out[id] = f; }
  return at === b.length ? out : null;
}
const odds = new Map(); for (const h of A[0].at.values()) odds.set(h.id, (odds.get(h.id) || 0) + h.w);
const places = (want) => nodes.filter((n) => odds.get(n.id) >= 0.01 && want(n)).map((n) => n.id);
function score(f, want) { let W = 0, l = 0, d = 0; for (const h of A[0].at.values()) { if (!want.has(h.id)) continue; const g = G.at.get(`${nodes[h.id].path.join(".")},${h.c}`); if (!g) continue; W += h.w; f[h.id].forEach((x, a) => { l += h.w * x[h.c] * g.cost[1][a]; d += h.w * Math.abs(x[h.c] - g.freq[a]) / 2; }); } return [l / W, 100 * d / W]; }
const apart = (f, g, want) => { let W = 0, d = 0; for (const h of A[0].at.values()) if (want.has(h.id)) { W += h.w; f[h.id].forEach((x, a) => (d += h.w * Math.abs(x[h.c] - g[h.id][a][h.c]) / 2)); } return 100 * d / W; };
const all = new Set(places(() => true)), bet = new Set(places((n) => n.acts[0].k === "Fold" && n.in.every(Boolean))), fin = A.map((a) => a.nodes.map((n) => n.freq));
const mean = (...l) => l[0].map((n, id) => n.map((x, a) => x.map((_, c) => l.reduce((t, f) => t + f[id][a][c], 0) / l.length)));
const show = (name, f) => console.log(name.padEnd(34), [all, bet].map((w) => { const [l, d] = score(f, w); return `loss ${l.toFixed(3)}  apart ${d.toFixed(1)}%`; }).join("   |   "));
console.log(flop, "all decisions".padStart(40), "|   three in, facing a bet");
let how; const at = {};
for (const z of [1, 2]) for (const n of [8500, 12750]) { const file = path.join(s.dirs[z], `play_at${n}`); if (!fs.existsSync(file)) continue; how ??= ["by number", "last first", "by width"].map((h) => [h, apart(read(file, h), fin[z - 1], all)]).sort((a, b) => a[1] - b[1]).map((x) => (console.log("  order", ...x), x[0]))[0]; show(`seed ${z}, ${n} rounds`, (at[`${z} ${n}`] = read(file, how))); }
show("seed 1, 17000 rounds", fin[0]); show("seed 2, 17000 rounds", fin[1]); show("mean of both seeds", mean(...fin));
if (at["1 8500"]) { show("mean of both seeds at 8500", mean(at["1 8500"], at["2 8500"])); // the average grows with the round's number: what rounds 8501 to 17000 alone played is (4 x17000 - x8500) / 3
  for (const z of [1, 2]) show(`seed ${z}, rounds 8501-17000 alone`, fin[z - 1].map((n, id) => { const o = n.map((x, a) => x.map((v, c) => Math.max(0, (4 * v - at[`${z} 8500`][id][a][c]) / 3))); return o.map((x) => x.map((v, c) => v / (o.reduce((t, y) => t + y[c], 0) || 1))); })); }
console.log("the two seeds lie", apart(fin[0], fin[1], all).toFixed(1), "% apart; facing a bet", apart(fin[0], fin[1], bet).toFixed(1), "%");
for (const x of extra) { const [name, file] = x.split("="), f = read(file, "by number"), g = read(file, "last first"); const pick = apart(f, fin[0], all) < apart(g, fin[0], all) ? f : g; show(name, pick); }
process.exit();
