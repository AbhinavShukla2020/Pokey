// On which hands the trainings differ in two decisions before the flop: the small blind after the button's raise, and the big blind after the small blind has called it.
//   node list.mjs GTOP.mjs      GTOP.mjs: the reader preflop-audit/gtop.mjs (GTOpen's saved solution, for comparison only). See ../THREE-CALLS.md.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
const T = new URL("../../../trainer/", import.meta.url).href;
const DATA = process.env.DATA || fileURLToPath(new URL("../../data", import.meta.url));
const RUN = "deep-runs/fourbet-agree-2027-01-01/";
const { openGtop } = await import(path.resolve(process.argv[2]));
const shim = await import(T + "test/core/shim.mjs");
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
shim.install();
const { className } = await import(T + "web/js/cards.js");
const C = { app: shim.rawEngine() };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "calls-"));
for (const [k, f] of Object.entries({ long: RUN + "charts/long.bin", dec23: "cache/preflop-2026-12-23/final-now.bin", s102: RUN + "charts/s102.bin", s103: RUN + "charts/s103.bin", next: "blueprint-next.bin" })) {
  const raw = fs.readFileSync(path.join(DATA, f));
  fs.writeFileSync(path.join(tmp, k), raw[0] === 0x1f ? gunzipSync(raw) : raw);
  shim.install({ data: { "preflop.bin": path.join(tmp, k) } });
  C[k] = shim.rawEngine();
}
fs.rmSync(tmp, { recursive: true });
const gt = openGtop(path.join(DATA, RUN + "gto/six.gtop"));
const SRC = [...Object.keys(C), "gtopen"];
const size = (k) => (k % 14 === 0 ? 6 : Math.floor(k / 13) > k % 13 ? 4 : 12);
const sum = (l) => l.reduce((a, b) => a + b, 0);
const kind = (a) => (a.t === "f" ? 0 : a.t === "r" ? 2 : a.t === "a" ? 2 : 1);
const pc = (x) => `${Math.round(100 * x)}`.padStart(3);
for (const [name, line] of [["SMALL BLIND after the button's raise", ["f", "f", "f", "r2.5"]], ["BIG BLIND after the button's raise and the small blind's call", ["f", "f", "f", "r2.5", "c"]], ["BIG BLIND, small blind folded (measured: bb-exact)", ["f", "f", "f", "r2.5", "f"]]]) {
  const P = Object.fromEntries(Object.entries(C).map(([k, e]) => [k, e({ op: "preflop", line, players: 6, stack: 100 })]));
  const g = gt.at(line);
  const q = (s, k) => {
    if (s === "gtopen") return g?.q(k) ?? null;
    const x = P[s].grid[k];
    const t = x && sum(x);
    if (!(t > 0.9)) return null;
    const o = [0, 0, 0];
    P[s].acts.forEach((a, i) => (o[kind(a)] += x[i] / t));
    return o;
  };
  const rows = Array.from({ length: 169 }, (_, k) => ({ k, n: size(k), q: SRC.map((s) => q(s, k)) }));
  console.log(`\n== ${name}`);
  SRC.forEach((s, i) => console.log(s.padEnd(7), ["fold", "call", "3-bet"].map((w, j) => `${w} ${(sum(rows.map((r) => r.n * (r.q[i]?.[j] ?? 0))) / 13.26).toFixed(1)}%`).join("  ")));
  // Without GTOpen: it is for comparison only and has no say in what counts as open.
  const own = rows.map((r) => ({ ...r, c: r.q.slice(0, -1).filter(Boolean).map((x) => x[1]), f: r.q.slice(0, -1).filter(Boolean).map((x) => x[0]) }));
  const state = (r) => (Math.min(...r.c) >= 0.7 ? "all call" : Math.max(...r.c) <= 0.15 ? (Math.min(...r.f) >= 0.85 ? "all fold" : Math.max(...r.f) <= 0.15 ? "all 3-bet" : "never a call, fold or 3-bet open") : Math.max(...r.f) <= 0.15 ? "call or 3-bet" : "call or fold");
  const by = {};
  for (const r of own) (by[state(r)] ??= []).push(r);
  for (const [s, l] of Object.entries(by)) console.log(`${s}: ${l.length} hands, ${sum(l.map((r) => r.n))} combinations; of the calls of the app ${pc(sum(l.map((r) => r.n * r.q[0][1])) / sum(own.map((r) => r.n * r.q[0][1])))}%`);
  // How much of the distance of the calling ranges comes from which hands.
  const share = (i) => { const t = sum(rows.map((r) => r.n * (r.q[i]?.[1] ?? 0))); return rows.map((r) => (r.n * (r.q[i]?.[1] ?? 0)) / t); };
  const mine = share(0);
  const far = SRC.slice(1).map((_, i) => share(i + 1).map((x, k) => Math.abs(x - mine[k]) / 2));
  console.log("apart from the app's calls, %:", SRC.slice(1).map((s, i) => `${s} ${Math.round(100 * sum(far[i]))}`).join(", "));
  console.log("of that, in the open hands, %:", SRC.slice(1).map((s, i) => `${s} ${Math.round((100 * sum(own.filter((r) => !/^all/.test(state(r))).map((r) => far[i][r.k]))) / sum(far[i]))}`).join(", "));
  // If the hands that carry most of the distance were settled, the same for everybody: how many until the sources are 25% apart?
  const mean = (k, l = SRC.slice(0, -1)) => sum(l.map((_, i) => rows[k].q[i]?.[1] ?? 0)) / l.length;
  const order = rows.map((r) => r.k).sort((x, y) => sum(far.slice(0, -1).map((f) => f[y])) - sum(far.slice(0, -1).map((f) => f[x])));
  const after = (n) => { const set = new Set(order.slice(0, n)); const sh = (i) => { const v = rows.map((r) => r.n * (set.has(r.k) ? mean(r.k) : r.q[i]?.[1] ?? 0)); const t = sum(v); return v.map((x) => x / t); }; const m = sh(0); return SRC.slice(1, -1).map((_, i) => 50 * sum(sh(i + 1).map((x, k) => Math.abs(x - m[k])))); };
  console.log("hands settled -> mean and largest distance:", [0, 10, 20, 30, 40, 60, 80, 100].map((n) => { const d = after(n); return `${n}: ${Math.round(sum(d) / d.length)} ${Math.round(Math.max(...d))}`; }).join(", "));
  // The same where chance decides which of the open hands get a clear answer.
  const open = own.filter((r) => !/^all/.test(state(r))).map((r) => r.k);
  let seed = 7;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const draw = (part) => { const l = Array.from({ length: 40 }, () => { const set = new Set(open.filter(() => rnd() < part)); const sh = (i) => { const v = rows.map((r) => r.n * (set.has(r.k) ? Math.round(mean(r.k)) : r.q[i]?.[1] ?? 0)); const t = sum(v); return v.map((x) => x / t); }; const m = sh(0); return SRC.slice(1, -1).map((_, i) => 50 * sum(sh(i + 1).map((x, k) => Math.abs(x - m[k])))); }); return [sum(l.map((d) => sum(d) / d.length)) / l.length, sum(l.map((d) => Math.max(...d))) / l.length]; };
  console.log("open hands with a clear answer -> mean and largest distance:", [0, 0.5, 0.65, 0.75, 0.9].map((x) => `${100 * x}%: ${draw(x).map(Math.round).join(" ")}`).join(", "));
  for (const s of ["call or fold", "call or 3-bet"]) if (by[s]) {
    console.log(`-- ${s}: share of calls by ${SRC.join(", ")}`);
    const l = by[s].sort((a, b) => b.n * (Math.max(...b.c) - Math.min(...b.c)) - a.n * (Math.max(...a.c) - Math.min(...a.c)));
    console.log(l.map((r) => `${className(r.k)} ${r.q.map((x) => (x ? Math.round(100 * x[1]) : "-")).join("/")}`).join("; "));
  }
}
process.exit();
