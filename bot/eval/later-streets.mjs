// Turns and rivers of a flop treated as not stored, from ranges made another way.   Plan and limits: LATER-STREETS.md; counting: later-streets-count.mjs
//   node bot/eval/later-streets.mjs ranges OLD                       how far the ranges at the turn are from the stored flop's. Solves nothing.
//   nice node bot/eval/later-streets.mjs solve OLD OUT [IDS] [LINES] [SOURCES]   the turns and rivers behind them. Refuses on battery and with the lid closed, but for one line of one flop.
// OLD holds what typed-flops.mjs wrote on 27 December: the lines that were dealt, and the decisions behind the stored flop (A), the device's own flop solve (D) and the exact one to 0.3% (X).
//   S  the play of the 3 most similar stored flops of the pot, carried over hand by hand
//   s, d  the same as S and D, with the strongest 15% of hands checking or calling half of the times they would have bet or raised on the flop
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { gunzipSync, gzipSync } from "node:zlib";
import { read as records } from "./later-streets-count.mjs";
const web = new URL("../../trainer/", import.meta.url);
const { install, nested, rng, stopWorkers } = await import(new URL("test/core/shim.mjs", web));
install({ library: "bare" });
nested.cores = +(process.env.CORES || 2); // at most 4
if (nested.cores > 4) throw new Error("at most 4 cores");
const { Tree, NodeView } = await import(new URL("web/js/tree.js", web));
const M = await import(new URL("web/js/model.js", web));
const { COMBOS, name, parse } = await import(new URL("web/js/cards.js", web));
const { strength } = await import(new URL("web/js/dealer.js", web));

const sum = (l) => l.reduce((a, b) => a + b, 0);
const FLOPS = new URL("web/data/flops/", web);
const say = (a) => a.t + (a.to ?? "") + (a.allin ? "!" : "");
const bookOf = (id) => { const b = fs.readFileSync(new URL(id + ".bin", FLOPS)); const r = b[0] === 0x1f ? gunzipSync(b) : b; return new Tree(r.buffer.slice(r.byteOffset, r.byteOffset + r.length)); };
/** A tree with the flop decisions of `t` and none of its later streets. */
const twin = (t) => { const x = Object.create(Object.getPrototypeOf(t)); return Object.assign(x, t, { cache: new Map([...t.cache].filter(([k]) => !/[cdhs]/.test(k))), stored: new Map([...t.stored].filter(([k]) => !/[cdhs]/.test(k))), busy: new Map() }); };
/** Every decision on the flop, first ones first: [[steps, view]]. */
async function flopOf(t, steps = []) {
  const v = await t.node(steps);
  const out = [[steps, v]];
  for (let i = 0; i < v.acts.length; i++) if (v.next(i) === "node" && t.stored.has([...steps, i].join("."))) out.push(...(await flopOf(t, [...steps, i])));
  return out;
}

/* ---------- S: similar flops ---------- */

const ranksOf = (b) => b.map((c) => c >> 2).sort((x, y) => y - x);
const suitsOf = (b) => new Set(b.map((c) => c & 3)).size;
/** The same flop in other suits has the same name here. */
export function shape(board) {
  const all = [];
  for (const p of [[0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3], [0, 2, 3, 1], [0, 3, 1, 2], [0, 3, 2, 1]]) for (let k = 0; k < 4; k++) { const q = p.map((x) => (x + k) % 4); all.push(board.map((c) => (c >> 2) * 4 + q[c & 3]).sort((x, y) => x - y).map((c) => String(c).padStart(2, "0")).join("")); }
  return all.sort()[0];
}
export function alike(id, k = 3) {
  const [pot, own] = [id.slice(0, -7), parse(id.slice(-6))];
  const kin = (r) => (r[0] === r[1] ? 1 : 0) + (r[1] === r[2] ? 2 : 0);
  const a = ranksOf(own);
  return fs.readdirSync(FLOPS).filter((f) => f.length === pot.length + 11 && f.startsWith(pot + "-") && f.endsWith(".bin")).map((f) => {
    const b = parse(f.slice(-10, -4));
    const r = ranksOf(b);
    return { id: f.slice(0, -4), far: 2 * Math.abs(a[0] - r[0]) + Math.abs(a[1] - r[1]) + Math.abs(a[2] - r[2]), fits: suitsOf(b) === suitsOf(own) && kin(r) === kin(a) && shape(b) !== shape(own) };
  }).filter((x) => x.fits).sort((x, y) => x.far - y.far || (x.id < y.id ? -1 : 1)).slice(0, k);
}
/** For each hand of player p what it is like: [chance over run-outs, its spread, strength now, cards towards a flush]. */
function traits(t, p, deals = 150) {
  const foe = [...t.start.reach[1 - p]].flatMap((w, c) => (w > 0 ? [[c, w]] : []));
  const r = rng(11);
  const boards = [t.board];
  while (boards.length <= deals) boards.push([...t.board, ...r.deal(2, t.board)]);
  const own = [...t.start.reach[p]].flatMap((w, c) => (w > 0 ? [c] : []));
  const at = new Map(own.map((c) => [c, []]));
  for (const b of boards) {
    const hit = (c) => b.includes(COMBOS[c][0]) || b.includes(COMBOS[c][1]);
    const l = foe.filter(([c]) => !hit(c)).map(([c, w]) => [strength([...COMBOS[c], ...b]), w]).sort((x, y) => x[0] - y[0]);
    const all = sum(l.map((x) => x[1]));
    const under = new Map();
    let run = 0;
    for (let i = 0; i < l.length; ) { let [j, w] = [i, 0]; while (j < l.length && l[j][0] === l[i][0]) w += l[j++][1]; under.set(l[i][0], run + w / 2); run += w; i = j; }
    for (const c of own) {
      if (hit(c)) { if (b === t.board) at.delete(c); continue; }
      const s = strength([...COMBOS[c], ...b]);
      let v = under.get(s);
      if (v === undefined) { let [lo, hi] = [0, l.length]; while (lo < hi) { const m = (lo + hi) >> 1; if (l[m][0] < s) lo = m + 1; else hi = m; } v = lo < l.length ? under.get(l[lo][0]) - half(l, lo) : all; }
      at.get(c)?.push(v / all);
    }
  }
  const flush = (c) => Math.max(...[0, 1, 2, 3].map((q) => (t.board.some((x) => (x & 3) === q) ? t.board.filter((x) => (x & 3) === q).length + COMBOS[c].filter((x) => (x & 3) === q).length : 0)));
  return new Map([...at].map(([c, [now, ...l]]) => { const m = sum(l) / (l.length || 1); return [c, [m, Math.sqrt(sum(l.map((x) => (x - m) ** 2)) / (l.length || 1)), now, flush(c)]]; }));
}
/** Half of the weight of the hands that are as strong as the one at `i`: what under() counted of them. */
function half(l, i) { let w = 0; for (let j = i; j < l.length && l[j][0] === l[i][0]; j++) w += l[j][1]; return w / 2; }
const FLUSH = 0.25; // one card more or less towards a flush counts as much as this much equity
/** The flop of `t` played as the similar ones are: a tree whose flop decisions hold their plays and values. */
export async function carried(t, id, k = 3, near = 5) {
  const books = alike(id, k).map((x) => bookOf(x.id));
  const mine = [0, 1].map((p) => traits(t, p));
  const kin = [];
  for (const b of books) kin.push({ b, flop: new Map((await flopOf(b)).map(([s, v]) => [s.join("."), v])), like: [0, 1].map((p) => {
    const theirs = [...traits(b, p)];
    return new Map([...mine[p]].map(([c, a]) => [c, theirs.map(([g, q]) => [g, Math.abs(a[0] - q[0]) + Math.abs(a[1] - q[1]) + 0.5 * Math.abs(a[2] - q[2]) + FLUSH * Math.abs(a[3] - q[3])]).sort((x, y) => x[1] - y[1]).slice(0, near).map((x) => x[0])]));
  }) });
  return replaced(t, (key, v) => {
    const from = kin.map((x) => ({ ...x, v: x.flop.get(key) })).filter((x) => x.v && x.v.acts.length === v.acts.length);
    if (!from.length) return null;
    return new Map([...v.hands.keys()].flatMap((c) => {
      const l = from.flatMap((x) => (x.like[v.player].get(c) || []).map((g) => x.v.at(g)).filter(Boolean));
      return l.length ? [[c, { freq: v.acts.map((_, i) => sum(l.map((h) => h.freq[i])) / l.length), ev: v.acts.map((_, i) => sum(l.map((h) => h.ev[i])) / l.length) }]] : [];
    }));
  });
}
/** `t` with other plays on the flop: hands(key, view) gives them, null where there are none; that line is then missing. */
async function replaced(t, hands) {
  const x = twin(t);
  x.cache = new Map();
  x.stored = new Map();
  const walk = async (steps, reach) => {
    const v = await t.node(steps);
    const h = hands(steps.join("."), v);
    if (!h) return;
    const u = new NodeView({ ...v, reach, hands: h });
    x.cache.set(steps.join("."), Object.assign(u, x.way(steps.join("."))));
    for (let i = 0; i < u.acts.length; i++) if (u.next(i) === "node" && t.has([...steps, i])) await walk([...steps, i], u.reachAfter(i));
  };
  await walk([], t.start.reach);
  return x;
}
/** The flop as the device solved it, out of the written rows. */
const written = (t, rows) => {
  const by = new Map(rows.map((r) => [r.at, new Map(r.hands.map((h) => [h[0], { freq: h[2], ev: h[3] }]))]));
  return replaced(t, (key) => by.get(sayAt(t, key)) || null);
};
/** Steps by number in the words of the rows. */
function sayAt(t, key) { const s = key ? key.split(".").map(Number) : []; return s.map((i, n) => say(t.cache.get(s.slice(0, n).join(".")).acts[i])).join(" "); }

/* ---------- the shift ---------- */

const COST = 0.0025;
/** Strong hands held back on the flop, as in typed-flops.mjs, where that costs a hand at most 0.25% of the pot by the source's own values. */
export function shifted(t) {
  return replaced(t, (key, v) => {
    const calm = v.acts.findIndex((a) => a.t === "x" || a.t === "c");
    if (calm < 0) return v.hands;
    const foe = v.reach[1 - v.player];
    const all = COMBOS.flatMap((c, k) => (foe[k] > 0 ? [[strength([...c, ...v.board]), foe[k]]] : []));
    const tot = sum(all.map((x) => x[1]));
    const memo = new Map();
    const over = (s) => memo.get(s) ?? (memo.set(s, sum(all.map(([y, q]) => (y < s ? q : 0))) / tot), memo.get(s));
    return new Map([...v.hands].map(([c, h]) => (over(strength([...COMBOS[c], ...v.board])) < 0.85 || (Math.max(...h.ev) - h.ev[calm]) / v.pot > COST ? [c, h] : [c, { ...h, freq: h.freq.map((q, i) => (i === calm ? q + (1 - q) / 2 : q / 2)) }])));
  });
}

/* ---------- what is written ---------- */

/** The decisions `only` (words of the way there) of a street. */
async function dump(t, start, only) {
  const rows = [];
  const walk = async (steps, said) => {
    const v = await t.node([...start, ...steps]);
    if (only.has(said.join(" "))) rows.push({ at: said.join(" "), p: v.player, acts: v.acts.map(say), pot: v.pot, call: v.toCall, stacks: v.stacks, bets: v.bets, came: 1, rare: +(v.rare ?? 1).toFixed(4), exploit: v.exploit,
      hands: [...v.hands].filter(([c]) => v.reach[v.player][c] > 1e-4).map(([c, h]) => [c, +v.reach[v.player][c].toFixed(4), h.freq.map((f) => Math.round(f * 1e3) / 1e3), h.ev.map((e) => Math.round(e * 1e3) / 1e3)]) });
    for (let i = 0; i < v.acts.length; i++) if (v.next(i) === "node") { const next = [...said, say(v.acts[i])]; if ([...only].some((k) => `${k} `.startsWith(next.join(" ") + " "))) await walk([...steps, i], next); }
  };
  await walk([], []);
  return rows;
}
const step = (v, a) => v.acts.findIndex((b) => say(b) === a || (b.t === a[0] && b.to && Math.abs(b.to / parseFloat(a.slice(1)) - 1) < 0.06));
/** The steps of a line in a tree, or null where it has none. */
async function way(t, start, acts) {
  const s = [...start];
  for (const a of acts) { if (!t.cache.has(s.join(".")) && !start.length) return null; const i = step(await t.node(s), a); if (i < 0) return null; s.push(i); }
  return ends(t, s).every((r) => sum([...r]) > 0.01) ? s : null; // a line one of the two never takes by these ranges
}
const ends = (t, s) => { const v = t.cache.get(s.slice(0, -1).join(".")); return v.reachAfter(s.at(-1)); };
/** Half of the sum of the differences between two ranges, each made to add up to 1: 0 the same, 1 nothing in common. */
export const apart = (a, b) => { const [x, y] = [sum([...a]), sum([...b])]; return 0.5 * sum([...a].map((w, c) => Math.abs(w / x - b[c] / y))); };

async function sources(r, which) {
  const app = twin(bookOf(r.id));
  await flopOf(app);
  const out = { A: app };
  if (/[Ss]/.test(which)) out.S = await carried(app, r.id);
  if (/[Dd]/.test(which)) out.D = await written(app, r.flop.D);
  if (/X/.test(which)) out.X = await written(app, r.flop.X);
  if (/s/.test(which)) out.s = await shifted(out.S);
  if (/d/.test(which)) out.d = await shifted(out.D);
  for (const t of Object.values(out)) t.patience = 90000; // a busy machine must not end a solve by the clock
  return out;
}
function power() {
  const on = /AC Power/.test(execFileSync("pmset", ["-g", "batt"], { encoding: "utf8" }));
  const shut = /"AppleClamshellState" = Yes/.test(execFileSync("ioreg", ["-r", "-k", "AppleClamshellState", "-d", "1"], { encoding: "utf8" }));
  return on && !shut;
}

const [, , job, old, out, ids = "", lines = "4", which = "SsdD"] = process.argv;
if (job === "ranges") {
  const far = {};
  for (const r of records(old)) {
    const T = await sources(r, "SsDdX");
    const root = await T.A.node([]);
    const was = new Map(r.flop.A[0].hands.map((h) => [h[0], h[2]]));
    const off = Math.max(...[...root.hands].map(([c, h]) => (was.has(c) ? Math.max(...h.freq.map((f, i) => Math.abs(f - was.get(c)[i]))) : 0)));
    if (off > 0.011) console.log(r.id, "is another solution today, off by", off);
    for (const L of r.lines) {
      const s = await way(T.A, [], L.flop);
      const real = ends(T.A, s);
      for (const [k, t] of Object.entries(T)) {
        if (k === "A") continue;
        const z = await way(t, [], L.flop);
        const e = z && ends(t, z);
        (far[k] ??= []).push(e ? { id: r.id, d: [0, 1].map((p) => apart(real[p], e[p])) } : { id: r.id, none: true });
      }
    }
  }
  for (const [k, l] of Object.entries(far)) {
    const d = l.filter((x) => x.d).map((x) => (x.d[0] + x.d[1]) / 2).sort((a, b) => a - b);
    const pots = Object.entries(Object.groupBy(l.filter((x) => x.d), (x) => x.id.slice(0, -7))).map(([p, q]) => `${p} ${(100 * sum(q.map((x) => (x.d[0] + x.d[1]) / 2)) / q.length).toFixed(1)}`);
    if (d.length) console.log(`${k}  ${d.length} lines, ${l.length - d.length} without  mean ${(100 * sum(d) / d.length).toFixed(1)}%  middle ${(100 * d[d.length >> 1]).toFixed(1)}%  nine in ten under ${(100 * d[Math.floor(0.9 * d.length)]).toFixed(1)}%  | ${pots.join(", ")}`);
  }
} else if (job === "solve") {
  const list = records(old).filter((r) => !ids || ids.split(",").includes(r.id));
  const free = () => (list.length === 1 && +lines === 1) || power();
  if (!free()) throw new Error("On battery or with the lid closed nothing is solved, but for one line of one flop.");
  fs.mkdirSync(out, { recursive: true });
  for (const r of list) {
    const to = path.join(out, r.id + ".json.gz");
    if (fs.existsSync(to)) continue;
    if (!free()) { console.log("no power any more, stopped before", r.id); break; }
    const t0 = Date.now();
    const T = await sources(r, which);
    const rec = { id: r.id, lines: [] };
    for (const L of r.lines.slice(0, +lines)) {
      const o = { flop: L.flop, turn: L.turn, river: L.river, t: { A: L.t.A }, r: { ...(L.r.A && { A: L.r.A }) }, missed: [] };
      for (const k of which) {
        const z = await way(T[k], [], L.flop);
        if (!z) { o.missed.push(k + " flop"); continue; }
        const from = [...z, L.turn];
        o.t[k] = await dump(T[k], from, new Set(L.t.A.map((x) => x.at)));
        if (!L.river || !L.r.A) continue;
        const y = await way(T[k], from, L.turnActs);
        if (!y) { o.missed.push(k + " turn"); continue; }
        o.r[k] = await dump(T[k], [...y, L.river], new Set(L.r.A.map((x) => x.at)));
      }
      rec.lines.push(o);
    }
    rec.ms = Date.now() - t0;
    fs.writeFileSync(to + ".part", gzipSync(JSON.stringify(rec)));
    fs.renameSync(to + ".part", to);
    console.log(r.id, rec.lines.length, "lines", Math.round(rec.ms / 1000) + " s", rec.lines.flatMap((l) => l.missed).join());
  }
}
await stopWorkers();
process.exit(0);
