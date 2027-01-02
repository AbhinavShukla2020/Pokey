// What ../TSOLVER-TABLES.md needs from our side.   node tables.mjs DATA SCRATCH > ours.json      DATA: bot/data of the main checkout, read only. SCRATCH: an empty folder for a changed copy of the app's code. Solves nothing.
// {small: {"5": {first: {HJ: {hand: {raise, fold}}}, blind: {HJ: {hand: {fold, call, raise, value, error}}}}}, big: {app: {"8 first": {..}}, dec23: {..}}, ways: {"7 behind": {hand: ..}}, opens: {source: {"7 behind": {hand: share}}}, same: [..], first: {UTG: {source: {hand: share}}}}
//   grades as the app would give them with the seats in question switched on: 1 right, -1 wrong, 0 none. The copy differs in the three places given in the document, nothing else.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
const [DATA, SCRATCH] = process.argv.slice(2), web = fileURLToPath(new URL("../../../trainer/web", import.meta.url));
const copy = path.join(SCRATCH, "web");
fs.cpSync(path.join(web, "js"), path.join(copy, "js"), { recursive: true });
for (const f of fs.readdirSync(web)) if (f !== "js") fs.symlinkSync(path.join(web, f), path.join(copy, f));
const put = (f, pairs) => {
  const at = path.join(copy, "js", f);
  let t = fs.readFileSync(at, "utf8");
  for (const [a, b] of pairs) { if (t.split(a).length !== 2) throw new Error(`${f} reads differently now: ${a}`); t = t.replace(a, b); }
  fs.writeFileSync(at, t);
};
put("trust.js", [
  [`n < 6 ? "few" : early(me) ? "early" : null`, `null`],
  [`n < 6 ? "few" : early(first) ? "early" : line[first]`, `line[first]`],
  [`if (!(extra >= 0 && extra <= 2)`, `if (extra < 0 && n > 2) return [...Array(-extra).fill("f"), ...line];\n  if (!(extra >= 0 && extra <= 2)`],
]);
put("close-opens.js", [[`!list.seats[players]?.includes(players - 1 - line.length)`, `!(list.seats[players] || [5, 4, 3, 2]).includes(players - 1 - line.length)`]]);
process.env.WEB = pathToFileURL(path.join(copy, "js")).href + "/";
const { B, C, D, M, S, charts } = await import("../call-sources/charts.mjs"); // takes DATA from the command line as well
const shim = await import("../../../trainer/test/core/shim.mjs");
const NAMES = ["UTG", "HJ", "CO", "BTN", "SB", "BB"], H = Array.from({ length: 169 }, (_, k) => C.className(k));
const cards = H.map((_, k) => C.COMBOS[C.COMBOS.findIndex((c) => C.classOf(...c) === k)]);
const out = { small: {}, big: {}, ways: {}, opens: {}, same: [] };
const marks = async (line, n) => {
  const pf = await S.openingChart(line, n === 6 ? {} : { players: n }), t = {};
  for (let k = 0; k < 169; k++) {
    const d = pf.grid?.[k] && (await D.preflopSpot(pf, line, 100, cards[k], "count"));
    if (!d) continue;
    const o = line.length && line.some((x) => x !== "f") ? B.recordOf(d) : null, r = (t[H[k]] = { fold: 0, call: 0, raise: 0, ...(o && { value: o.value, error: o.error }) });
    for (const x of M.byKind(d)) { const g = M.grade(d, x.i, { simple: true }); r[x.kind] = !M.counts(g) ? 0 : g.score === 100 ? 1 : -1; }
  }
  return t;
};
for (const n of [6, 5, 4, 3]) {
  const t = (out.small[n] = { first: {}, blind: {} });
  for (let i = 0; i < n - 2; i++) {
    const seat = NAMES[i + 6 - n];
    t.first[seat] = await marks(Array(i).fill("f"), n);
    t.blind[seat] = await marks([...Array(i).fill("f"), "r2.5", ...Array(n - 2 - i).fill("f")], n);
    if (n < 6) for (const what of ["first", "blind"]) if (JSON.stringify(t[what][seat]) !== JSON.stringify(out.small[6][what][seat])) out.same.push(`${n} seats, ${what}, ${seat}: not the marks of six seats`);
  }
}
// how often each of our trainings and GTOpen opens, at six seats
out.first = Object.fromEntries(["UTG", "HJ", "CO", "BTN"].map((s, i) => [s, Object.fromEntries(Object.entries(charts).map(([name, chart]) => [name, Object.fromEntries(chart(Array(i).fill("f")).rows.map((q, k) => [H[k], q ? q[2] : 0]))]))]));
const EARLY = [[8, 0], [8, 1], [7, 0]];
out.big.app = {};
for (const [n, i] of EARLY) out.big.app[`${n} seats, ${n - 1 - i} behind`] = await marks(Array(i).fill("f"), n);

// The chart of December 23, the only one trained for the extra seats: how often it opens, and what comes after an open to 2.5 bb, as in ../call-sources/ways.mjs
let b = fs.readFileSync(path.join(DATA, "cache/preflop-2026-12-23/final-now.bin"));
if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
fs.writeFileSync(path.join(SCRATCH, "dec23.bin"), b);
shim.install({ data: { "preflop.bin": path.join(SCRATCH, "dec23.bin") } });
const ask = shim.rawEngine();
const KIND = { fold: 0, check: 1, call: 1, raise: 2 };
const rows = (line, n) => {
  const p = ask({ op: "preflop", line, players: n, stack: 100 });
  if (!p.known || p.over || !p.grid) return null;
  return p.grid.map((q) => { const s = q ? q.reduce((a, x) => a + x, 0) : 0, o = [0, 0, 0]; if (!(s > 0)) return null; p.acts.forEach((a, i) => (o[KIND[M.kindOf(a)]] += q[i] / s)); return o; });
};
const of = C.COMBOS.map((c) => C.classOf(...c));
const LEFT = H.map((_, h) => { const [a, c] = cards[h], n = new Array(169).fill(0); C.COMBOS.forEach((x, i) => { if (!x.includes(a) && !x.includes(c)) n[of[i]]++; }); return n; });
const meet = (r, h) => { const o = [0, 0, 0]; for (let k = 0; k < 169; k++) { const q = r[k] || [1, 0, 0]; for (const j of [0, 1, 2]) o[j] += (LEFT[h][k] * q[j]) / 1225; } return o; };
out.lacking = {};
for (const [n, i] of [[8, 0], [8, 1], [6, 0]]) {
  const name = `${n - 1 - i} behind`, by = (out.ways[name] = Object.fromEntries(H.map((h) => [h, {}]))), seats = [...Array(n - 6).fill(0).map((_, j) => "E" + j), ...NAMES];
  out.opens[name] = Object.fromEntries(rows(Array(i).fill("f"), n).map((q, k) => [H[k], q ? q[2] : 0]));
  const walk = (line, callers, p) => {
    const seat = seats[line.length];
    if (!seat) { const way = !callers.length ? "ff" : callers.length > 1 ? "more" : callers[0] === "BB" ? "bb" : "one"; p.forEach((x, h) => (by[H[h]][way] = (by[H[h]][way] || 0) + x)); return; }
    const c = rows(line, n);
    if (!c) { out.lacking[name] = (out.lacking[name] || 0) + p.reduce((a, x) => a + x, 0) / 169; if (!callers.length) throw new Error(`no chart after ${line}`); }
    const q = p.map((_, h) => (c ? meet(c, h) : [1, 0, 0])), r3 = callers.length ? "more" : "3b:" + seat;
    p.forEach((x, h) => (by[H[h]][r3] = (by[H[h]][r3] || 0) + x * q[h][2]));
    walk([...line, "f"], callers, p.map((x, h) => x * q[h][0]));
    if (callers.length < 1) walk([...line, "c"], [...callers, seat], p.map((x, h) => x * q[h][1]));
    else p.forEach((x, h) => (by[H[h]].more += x * q[h][1]));
  };
  walk([...Array(i).fill("f"), "r2.5"], [], new Array(169).fill(1));
}
console.log(JSON.stringify(out));
process.exit(0);
