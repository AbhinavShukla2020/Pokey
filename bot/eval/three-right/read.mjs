// Reads what is on disk of a three-way flop: both solutions of our own (play, costs by their own figures and by the exact judge) and, where there is one, GTOpen's.
// Folders by environment, nothing is written there:  OURS=<list of folders with <pot>-<flop>-<seed>/, by ":">  RANGES=<folder with ranges-<pot>.txt>  GT=<folder with <flop>-held.json, -free.json>
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { load } from "../../../trainer/test/tutor/app.mjs";
export const C = await load("cards.js");
const N = C.COMBOS.length;
const OURS = process.env.OURS.split(":"), { RANGES, GT } = process.env;
const names = new Map(Array.from({ length: 169 }, (_, k) => [C.className(k), k]));
const rangeCache = new Map();
function ranges(pot, board) {
  if (!rangeCache.has(pot)) rangeCache.set(pot, fs.readFileSync(path.join(RANGES, `ranges-${pot}.txt`), "utf8").split("\n").map((l) => /^(\d) (.*)$/.exec(l)).filter(Boolean).map((m) => {
    const r = new Float64Array(N);
    for (const part of m[2].split(",")) { const [name, w] = part.split(":"); for (const c of C.classCombos(names.get(name))) r[c] = +w; }
    return [+m[1], r];
  }));
  return rangeCache.get(pot).map(([seat, r]) => [seat, r.map((w, c) => (C.COMBOS[c].some((x) => board.includes(x)) ? 0 : w))]);
}
export const kind = (a) => (a.k === "Fold" ? 0 : a.k === "Call" ? 1 : 2);
/** As in trainer/three-flops.mjs, for any three seats in the order of the flop. */
function tree(lines, STACK) {
  const acts = lines.map((l) => [...l.slice(l.indexOf("[")).matchAll(/(Fold|Call|RaiseTo)(?:\((\d+)\))?/g)].map((m) => ({ k: m[1], to: +m[2] })));
  const nodes = [];
  const grow = (s, way) => {
    const id = nodes.length, n = { id, p: s.p, path: way, acts: acts[id], bets: [...s.bets], in: [...s.in], kids: [] };
    nodes.push(n);
    n.acts.forEach((a, i) => {
      const t = { ...s, bets: [...s.bets], in: [...s.in], acted: [...s.acted] };
      if (a.k === "Fold") t.in[s.p] = false; else if (a.k === "Call") t.bets[s.p] = Math.max(...s.bets); else (t.bets[s.p] = a.to), (t.acted = [false, false, false]);
      t.acted[s.p] = true;
      const top = Math.max(...t.bets), live = [1, 2].map((d) => (s.p + d) % 3).filter((q) => t.in[q] && t.bets[q] < STACK);
      const next = t.in.filter(Boolean).length < 2 ? undefined : live.find((q) => t.bets[q] < top || (!t.acted[q] && (top < STACK || t.bets[q] < top)));
      n.kids.push(next === undefined ? null : grow({ ...t, p: next }, [...way, i]));
    });
    return id;
  };
  grow({ p: 0, bets: [0, 0, 0], in: [true, true, true], acted: [false, false, false] }, []);
  if (nodes.length !== lines.length) throw new Error(`${nodes.length} decisions instead of ${lines.length}`);
  return nodes;
}
function unpack(file, nodes, hands) {
  const b = zlib.inflateSync(fs.readFileSync(file)), todo = [0];
  let at = 0;
  while (todo.length) {
    const n = nodes[todo.pop()], w = hands[n.p].length, last = n.acts.length - 1;
    n.kids.forEach((k) => k !== null && todo.push(k));
    n.freq = n.acts.map(() => new Float64Array(N));
    hands[n.p].forEach((c, i) => { let rest = 1; for (let a = 0; a < last; a++) { const x = Math.min(b[at + a * w + i] / 250, rest); n.freq[a][c] = x; rest -= x; } n.freq[last][c] = rest < 1e-3 ? 0 : rest; });
    at += last * w;
  }
  if (at !== b.length) throw new Error("the play belongs to another spot");
}
export const list = () => { const o = new Map(); for (const d of OURS) for (const f of fs.readdirSync(d)) { const m = /^(\w+-\w+-bb)-(\w+)-(\d)$/.exec(f); if (m && fs.existsSync(path.join(d, f, "costs-judged"))) { const k = `${m[1]}-${m[2]}`; (o.get(k) || o.set(k, { pot: m[1], flop: m[2], dirs: {} }).get(k)).dirs[m[3]] = path.join(d, f); } } return [...o.values()].filter((x) => Object.keys(x.dirs).length > 1); };
/** Per seed: nodes; at.get("id,c") = { w, f:[fold,call,raise], cost:{own,judged,first,last}: [[own later],[best later]] by kind (Infinity: no such play) }. A kind costs what its cheapest size costs. */
export function ours({ pot, flop, dirs }, seed) {
  const d = dirs[seed], R = ranges(pot, C.parse(flop)), hands = R.map(([, r]) => [...r.keys()].filter((c) => r[c] > 0));
  const nodes = tree(fs.readFileSync(path.join(d, "costs-nodes"), "utf8").trim().split("\n"), 9750);
  unpack(path.join(d, "play"), nodes, hands);
  const at = new Map(), raw = new Map();
  for (const x of ["own", "judged", "first", "last"]) for (const l of fs.readFileSync(path.join(d, `costs-${x}`), "utf8").split("\n")) {
    if (!l) continue;
    const [p, id, a, c, w, own, best] = l.split(" ").map(Number), n = nodes[id], k = `${id},${c}`;
    if (R[n.p][0] !== p && R.every(([s]) => s !== p)) throw new Error("seats");
    let h = at.get(k);
    if (!h) { h = { id, c, w, f: [0, 0, 0], cost: {} }; n.acts.forEach((q, j) => (h.f[kind(q)] += n.freq[j][c])); at.set(k, h); }
    const t = (h.cost[x] ??= [[Infinity, Infinity, Infinity], [Infinity, Infinity, Infinity]]), q = kind(n.acts[a]);
    t[0][q] = Math.min(t[0][q], own); t[1][q] = Math.min(t[1][q], best);
    if (x === "own" || x === "judged") { const r = raw.get(k) || raw.set(k, {}).get(k); ((r[x] ??= [])[a] = [own, best]); }
  }
  return { nodes, at, raw, hands };
}
/** GTOpen's figures in the same form: at.get("0.0.2,c") = { w, f, cost:[[own later],[best later]] }, % of the pot. Formulas of gtopen-three/cloud/judge_flop.py. */
export function gtopen(flop, what) {
  const file = path.join(GT, `${flop}-${what}.json`);
  if (!fs.existsSync(file)) return null;
  const d = JSON.parse(fs.readFileSync(file)), byPath = new Map(d.nodes.map((n) => [n.path.join("."), n]));
  const hs = d.hands.map((l) => l.map((h) => C.combo(...C.parse(h))));
  const down = (way, p, how, later) => {
    const n = byPath.get(way.join(".")); if (!n.play) return n[later][p];
    const k = hs[p].length, v = Array.from({ length: n.acts }, (_, a) => down([...way, a], p, how, later));
    return Array.from({ length: k }, (_, i) => n.player !== p ? v.reduce((t, x) => t + x[i], 0) : how === "best" ? Math.max(...v.map((x) => x[i])) : v.reduce((t, x, a) => t + n.play[a * k + i] * x[i], 0));
  };
  const at = new Map();
  for (const n of d.nodes) {
    if (!n.play) continue;
    const reach = d.weights.map((w) => Float64Array.from(w));
    n.path.forEach((a, i) => { const m = byPath.get(n.path.slice(0, i).join(".")), k = hs[m.player].length; for (let j = 0; j < k; j++) reach[m.player][j] *= m.play[a * k + j]; });
    const p = n.player, [q, r] = [0, 1, 2].filter((x) => x !== p), pair = new Float64Array(52 * 52), card = new Float64Array(52); let all = 0;
    hs[r].forEach((c, i) => { const w = reach[r][i], [a, b] = C.COMBOS[c]; all += w; card[a] += w; card[b] += w; pair[a * 52 + b] = pair[b * 52 + a] = w; });
    const own = Array.from({ length: n.acts }, (_, a) => down([...n.path, a], p, "own", "own")), best = Array.from({ length: n.acts }, (_, a) => down([...n.path, a], p, "best", "best")), k = hs[p].length;
    hs[p].forEach((c, i) => {
      const [a, b] = C.COMBOS[c]; let m = 0;
      hs[q].forEach((e, j) => { const w = reach[q][j], [x, y] = C.COMBOS[e]; if (!w || x === a || x === b || y === a || y === b) return; m += w * (all - card[a] - card[b] - card[x] - card[y] + pair[a * 52 + b] + pair[a * 52 + x] + pair[a * 52 + y] + pair[b * 52 + x] + pair[b * 52 + y] + pair[x * 52 + y]); });
      if (m <= 1e-9) return;
      at.set(`${n.path.join(".")},${c}`, { w: reach[p][i] * m / d.mass, n: n.acts, freq: Array.from({ length: n.acts }, (_, a) => n.play[a * k + i]), cost: [own, best].map((v) => { const top = Math.max(...v.map((x) => x[i])); return v.map((x) => (top - x[i]) / m / d.pot * 100); }) });
    });
  }
  return { at, last: d.run.rounds.at(-1), reached: d.run.reached };
}
/** From actions to fold, call, raise. */
export const kinds = (g, acts) => { const f = [0, 0, 0], cost = [[Infinity, Infinity, Infinity], [Infinity, Infinity, Infinity]]; acts.forEach((a, i) => { const q = kind(a); f[q] += g.freq[i]; for (const z of [0, 1]) cost[z][q] = Math.min(cost[z][q], g.cost[z][i]); }); return { w: g.w, f, cost }; };
