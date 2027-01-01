// The count of ../ONE-RAISE-SOURCES.md: today's grades before the flop against six other sources, by opener.   node count.mjs DATA [OUT.json]      DATA: bot/data of the main checkout, read only. Solves nothing.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { openGtop } from "../preflop-audit/gtop.mjs";
const T = new URL("../../../trainer/", import.meta.url).href;
globalThis.pokeyAllSpots = false; // an ordinary player
const shim = await import(T + "test/core/shim.mjs");
const { load, drills: D } = await import(T + "test/tutor/app.mjs");
const [S, M, C, O, B, E] = await Promise.all(["seats", "model", "cards", "close-opens", "bb-exact", "engine"].map((f) => load(f + ".js")));
await O.closeOpens();
await S.bigTables();
await B.loadBB();
const DATA = process.argv[2], RUN = "deep-runs/fourbet-agree-2027-01-01/";
const own = {};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "one-raise-"));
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
const gtop = openGtop(path.join(DATA, RUN + "gto/six.gtop"));
const KINDS = { fold: 0, check: 1, call: 1, raise: 2 };
const sum = (l) => l.reduce((a, b) => a + b, 0);
const mean = (l) => sum(l) / l.length;
const err = (l) => Math.sqrt(sum(l.map((x) => (x - mean(l)) ** 2)) / (l.length - 1) / l.length);
/** What every source does: [fold, check or call, raise] of class k, or null where the hand hardly gets there by its own play. */
function sources(line) {
  const out = {};
  for (const [name, ask] of Object.entries(own)) {
    const p = ask({ op: "preflop", line, players: 6, stack: 100 });
    if (!p.known || p.over) continue;
    out[name] = (k) => {
      const q = p.grid[k], t = q ? sum(q) : 0;
      if (t < 0.97 || E.untaught(q) || p.seats[p.seat].reach[k] < 0.02) return null;
      const o = [0, 0, 0];
      p.acts.forEach((a, i) => (o[KINDS[M.kindOf(a)]] += q[i] / t));
      return o;
    };
  }
  const g = gtop.at(line);
  if (g) out.gtopen = (k) => (g.reach(k) < 0.02 ? null : g.q(k));
  return out;
}
const CARDS = Array.from({ length: 169 }, (_, k) => C.COMBOS[C.COMBOS.findIndex((c) => C.classOf(...c) === k)]);
const LIMITS = { turned: 1.5, large: 0.3, false: 10, graded: 40, right: 50 };
const NAMES = ["long", "dec23", "s102", "s103", "next", "gtopen"];
const table = [];
async function decision(name, line) {
  const pf = await S.openingChart(line, {});
  const src = sources(line);
  const hands = [];
  for (let k = 0; k < 169; k++) {
    const w = pf.seats[pf.seat].reach[k] * C.classSize(k);
    if (!(w > 1e-4)) continue;
    const d = pf.grid[k] && (await D.preflopSpot(pf, line, 100, CARDS[k], "count"));
    if (!d) continue;
    const rec = O.openOf(d) || B.recordOf(d);
    const plays = M.byKind(d).map((x) => {
      const m = M.grade(d, x.i, { simple: true }), j = KINDS[x.kind];
      return { j, v: !M.counts(m) ? 0 : m.score === 100 ? 1 : -1, own: !!(j === 2 && line.some((t) => t[0] === "r") ? B.threeBetOf(d, x.i) : rec) };
    });
    hands.push({ k, w, plays, q: Object.fromEntries(Object.entries(src).map(([n, f]) => [n, f(k)])), app: pf.acts.reduce((a, t, i) => a + (M.kindOf(t) === "fold" ? pf.grid[k][i] : 0), 0) / sum(pf.grid[k]) });
  }
  for (const part of ["all", "solved", "chart"]) for (const which of ["every hand", "open"]) {
    const by = {};
    const worst = {};
    for (const s of NAMES) {
      const o = { hands: 0, plays: 0, graded: 0, seen: 0, turned: 0, large: 0, wrong: 0, off: 0, right: 0 };
      for (const h of hands) {
        if (which === "open" && h.app >= 0.95 && NAMES.every((n) => !h.q[n] || h.q[n][0] >= 0.95)) continue;
        o.hands += h.w;
        const on = h.plays.filter((p) => p.v && (part === "all" || p.own === (part === "solved")));
        o.right += h.w * on.some((p) => p.v > 0);
        o.plays += h.w * h.plays.length;
        const q = h.q[s];
        for (const p of on) {
          o.graded += h.w;
          if (!q) continue;
          const fav = q[p.j] >= Math.max(...q) - 1e-6;
          const turned = p.v > 0 ? q[p.j] < 0.15 && !fav : q[p.j] >= 0.15;
          const large = p.v > 0 ? q[p.j] < 0.05 && !fav : fav;
          o.seen += h.w;
          o.turned += h.w * turned;
          o.large += h.w * large;
          o.wrong += h.w * (p.v < 0);
          o.off += h.w * (turned && p.v < 0);
          if (turned) ((worst[`${C.className(h.k)} ${["fold", "call", "raise"][p.j]} ${p.v > 0 ? "right" : "wrong"}${p.own ? "" : "*"}`] ??= []).push(s + (large ? "!" : "")));
        }
      }
      by[s] = { turned: (100 * o.turned) / o.seen, large: (100 * o.large) / o.seen, false: o.wrong ? (100 * o.off) / o.wrong : 0, graded: (100 * o.graded) / o.plays, right: (100 * o.right) / o.hands };
    }
    const five = NAMES.slice(0, 5).map((s) => by[s]);
    const m = Object.fromEntries(Object.keys(LIMITS).map((x) => [x, mean(five.map((r) => r[x]))]));
    const e = { turned: err(five.map((r) => r.turned)), large: err(five.map((r) => r.large)) };
    const miss = [];
    const look = (who, r, a) => { for (const x in LIMITS) { const v = r[x] + (a?.[x] || 0); if (x === "graded" || x === "right" ? v < LIMITS[x] && part === "all" : v > LIMITS[x]) miss.push(`${who} ${x}`); } };
    look("mean", m, e);
    look("gtopen", by.gtopen);
    table.push({ name, part, which, by, mean: m, err: e, miss, worst });
  }
}
const SEATS = ["UTG", "HJ", "CO", "BTN"];
for (let i = 0; i < 4; i++) await decision(`BB against ${SEATS[i]}`, [...Array(i).fill("f"), "r2.5", ...Array(4 - i).fill("f")]);
for (let i = 0; i < 4; i++) await decision(`first in ${SEATS[i]}`, Array(i).fill("f"));
await decision("BTN against SB's 3-bet", ["f", "f", "f", "r2.5", "r10", "f"]);
await decision("BTN against BB's 3-bet", ["f", "f", "f", "r2.5", "f", "r10"]);
const f = (x) => x.toFixed(2);
console.log("| Decision | Grades | Hands | " + NAMES.join(" | ") + " | mean of our five | graded / right known | over a limit |\n|" + "---|".repeat(12));
for (const r of table) console.log(`| ${r.name} | ${r.part} | ${r.which} | ${NAMES.map((s) => `${f(r.by[s].turned)} / ${f(r.by[s].large)}`).join(" | ")} | ${f(r.mean.turned)} +-${f(r.err.turned)} / ${f(r.mean.large)} +-${f(r.err.large)} | ${r.mean.graded.toFixed(0)} / ${r.mean.right.toFixed(0)} | ${r.miss.join(", ") || "none"} |`);
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(table));
process.exit(0);
