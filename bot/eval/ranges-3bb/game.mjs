// The game before the flop of ../RANGES-3BB.md: one opener and the big blind, a raise to 3, values of the pots from solved flops.
import fs from "node:fs";
import { className, name, parse } from "../../../trainer/web/js/cards.js";
import { key, weigh } from "../../../trainer/flop-set.mjs";
import { kindOf, sizeOf } from "./lib.mjs";

export const N = 169;
export const HANDS = Array.from({ length: N }, (_, k) => className(k));
export const CNT = Float64Array.from(HANDS, sizeOf);
const KIND = HANDS.map(kindOf);
export const OPENERS = ["utg", "hj", "co", "btn"];
/** The pots with a flop: what is in it, what is behind, what each has put in, when all-in is offered (flop_sizes in trainer/engine/src/lib.rs). */
export const POTS = { c: { pot: 6.5, stack: 97, in: 3, allinSpr: 1 }, r3: { pot: 24.5, stack: 88, in: 12, allinSpr: 2 }, r4: { pot: 53.3, stack: 73.6, in: 26.4, allinSpr: 3 } };
const ALLIN = 200.5 - 4; // with the rake
export const f64 = (f = 0) => new Float64Array(N).fill(f);
const sum = (l) => l.reduce((a, b) => a + b, 0);

/** Chance to win and pairs that can meet, flop by flop, from `pairs`. */
export function loadPairs(file) {
  const b = fs.readFileSync(file);
  const step = 6 + N * N * 4;
  const n = b.length / step;
  const P = { n, times: [], at: new Map(), E: new Uint16Array(n * N * N), W: new Uint16Array(n * N * N), all: new Float64Array(N * N), met: new Float64Array(N * N) };
  for (let f = 0; f < n; f++) {
    const o = f * step;
    P.at.set(key([b[o], b[o + 1], b[o + 2]]), f);
    const t = b.readUInt16LE(o + 3 + 1);
    P.times.push(t);
    for (let i = 0; i < N * N; i++) {
      const [e, w] = [b.readUInt16LE(o + 6 + 4 * i), b.readUInt16LE(o + 8 + 4 * i)];
      P.E[f * N * N + i] = e; P.W[f * N * N + i] = w;
      P.all[i] += (t * e * w) / 65535; P.met[i] += t * w;
    }
  }
  for (let i = 0; i < N * N; i++) P.all[i] = P.met[i] ? P.all[i] / P.met[i] : 0, P.met[i] /= 400 * 22100;
  // Pairs of combos before the flop, exactly.
  P.M = new Float64Array(N * N);
  const [r, s] = [(h) => ["23456789TJQKA".indexOf(h[0]), "23456789TJQKA".indexOf(h[1])], (h) => kindOf(h)];
  const combos = HANDS.map((h) => { const [x, y] = r(h); const out = []; for (let a = 0; a < 4; a++) for (let c = 0; c < 4; c++) if (s(h) === 0 ? a < c : s(h) === 1 ? a === c : a !== c) out.push([x * 4 + a, y * 4 + c]); return out; });
  for (let h = 0; h < N; h++) for (let q = 0; q < N; q++) { let k = 0; for (const a of combos[h]) for (const c of combos[q]) if (!a.includes(c[0]) && !a.includes(c[1])) k++; P.M[h * N + q] = k; }
  return P;
}
/** Chance to win of every hand against a range on one flop. */
function onFlop(P, f, r) {
  const out = f64(-1);
  const o = f * N * N;
  for (let h = 0; h < N; h++) { let [a, b] = [0, 0]; for (let q = 0; q < N; q++) if (r[q] > 0) { const w = r[q] * P.W[o + h * N + q]; a += w * P.E[o + h * N + q]; b += w; } if (b > 0) out[h] = a / b / 65535; }
  return out;
}
/** The same over all flops: the mean and the mean of its square, each flop as often as it comes and the hands can meet there. */
function overAll(P, r) {
  const [m, m2, n] = [f64(), f64(), f64()];
  const on = [...r.keys()].filter((q) => r[q] > 0);
  for (let f = 0; f < P.n; f++) {
    const [o, t] = [f * N * N, P.times[f]];
    for (let h = 0; h < N; h++) {
      let [a, b] = [0, 0];
      const k = o + h * N;
      for (const q of on) { const w = r[q] * P.W[k + q]; a += w * P.E[k + q]; b += w; }
      if (b > 0) { const e = a / b / 65535; m[h] += t * b * e; m2[h] += t * b * e * e; n[h] += t * b; }
    }
  }
  return [m.map((x, h) => (n[h] ? x / n[h] : 0)), m2.map((x, h) => (n[h] ? x / n[h] : 0))];
}

/**
 * Values of one side of one pot, for any range of the other. `flops`: [{board, v: [[..], [..]], n, w}], as pairflops writes them.
 * v = own part of the hand + b1 x chance + b2 x chance squared on that flop; the slopes are shared by pairs, by suited and by offsuit hands.
 * `drop`: a flop to leave out, for the error.
 */
export function valuesOf(P, flops, side, cache = new Map()) {
  const X = flops.map((x) => {
    const id = `${x.id}:${side}`;
    if (!cache.has(id)) cache.set(id, onFlop(P, P.at.get(key(parse(x.board))), Float64Array.from(x.w[1 - side])));
    return cache.get(id);
  });
  const fit = (use) => {
    const w = weigh(use.map((i) => flops[i].board));
    const S = [0, 1, 2].map(() => [0, 0, 0, 0, 0]); // xx, xz, zz, xy, zy
    const mean = Array.from({ length: N }, () => null);
    for (let h = 0; h < N; h++) {
      let [t, y, x, z] = [0, 0, 0, 0];
      const rows = [];
      use.forEach((i, j) => {
        const v = flops[i].v[side][h];
        if (v === null || X[i][h] < 0) return;
        const k = w[j] * flops[i].n[side][h] / meetAll(flops[i], side);
        rows.push([k, v, X[i][h], X[i][h] ** 2]);
        t += k; y += k * v; x += k * X[i][h]; z += k * X[i][h] ** 2;
      });
      if (rows.length < 3 || !t) continue;
      [y, x, z] = [y / t, x / t, z / t];
      mean[h] = [y, x, z, rows.length];
      const held = (use.reduce((s, i) => s + flops[i].w[side][h], 0) / use.length + 0.02) * CNT[h];
      for (const [k, a, b, c] of rows) { const m = (held * k) / t; const s = S[KIND[h]]; s[0] += m * (b - x) ** 2; s[1] += m * (b - x) * (c - z); s[2] += m * (c - z) ** 2; s[3] += m * (b - x) * (a - y); s[4] += m * (c - z) * (a - y); }
    }
    const slope = S.map(([a, b, c, d, e]) => { const q = a * c - b * b; return q > 1e-12 ? [(d * c - e * b) / q, (a * e - b * d) / q] : a ? [d / a, 0] : [0, 0]; });
    return { mean, slope };
  };
  return { fit, all: fit(flops.map((_, i) => i)), n: flops.length };
}
const meets = new WeakMap();
const meetAll = (x, side) => { let m = meets.get(x); if (!m) meets.set(x, (m = [0, 1].map((p) => Math.max(...x.n[p])))); return m[side]; };
/** The value of every hand against a range whose chances over all flops are [m, m2]; null where nothing was solved. */
const read = ({ mean, slope }, [m, m2]) => mean.map((a, h) => (a ? a[0] + slope[KIND[h]][0] * (m[h] - a[1]) + slope[KIND[h]][1] * (m2[h] - a[2]) : null));

/**
 * Solves the game. `V`: {c, r3, r4: [big blind's fit, opener's fit]}; `other`: {A, p}: what an open earns when somebody in between comes in, times how often, and how often nobody does.
 * Goes on until neither player can gain `goal` bb, at most `rounds`. Every `fresh` rounds the values are read again for the ranges played by then.
 * Returns the plays by hand and what each player could still gain.
 */
export function play(P, V, other, { rounds = 60000, fresh = 500, goal = 0.0009, start } = {}) {
  const { M, all: E } = P;
  const mv = (r) => { const o = f64(); for (let h = 0; h < N; h++) { let s = 0; for (let q = 0; q < N; q++) s += M[h * N + q] * r[q]; o[h] = s; } return o; };
  const me = (r) => { const o = f64(); for (let h = 0; h < N; h++) { let s = 0; for (let q = 0; q < N; q++) s += M[h * N + q] * r[q] * E[h * N + q]; o[h] = s; } return o; };
  const one = f64(1);
  const base = mv(one);
  // Decisions: who, how many answers.
  const D = { open: 2, bb: 3, v3: 4, v4: 3, vj: 2, jv: 2 }; // open: fold, raise. bb: fold, call, 3-bet. v3: fold, call, 4-bet, all-in. v4: fold, call, all-in. vj: opener against BB's all-in. jv: BB against the opener's
  const R = {}, A = {};
  for (const k in D) { R[k] = Array.from({ length: D[k] }, () => f64()); A[k] = Array.from({ length: D[k] }, () => f64()); }
  const strat = (T) => { const n = T.length; const o = T.map(() => f64(1 / n)); for (let h = 0; h < N; h++) { let s = 0; for (let a = 0; a < n; a++) s += Math.max(0, T[a][h]); if (s > 0) for (let a = 0; a < n; a++) o[a][h] = Math.max(0, T[a][h]) / s; } return o; };
  const times = (...l) => { const o = f64(1); for (const x of l) for (let h = 0; h < N; h++) o[h] *= x[h]; return o; };
  let val = null;
  const learn = (s) => { // values of the pots against the average ranges
    const r = { c: [s.bb[1], s.open[1]], r3: [s.bb[2], times(s.open[1], s.v3[1])], r4: [times(s.bb[2], s.v4[1]), times(s.open[1], s.v3[2])] };
    val = Object.fromEntries(Object.entries(r).map(([k, [b, o]]) => {
      const trace = (x) => { const top = Math.max(...x, 1e-9); return x.map((y) => Math.max(y, V[k].floor || 0) / 1 + (top < 1e-6 ? 1e-6 : 0)); };
      return [k, [read(V[k][0], overAll(P, trace(o))), read(V[k][1], overAll(P, trace(b)))]];
    }));
  };
  const NO = -1e3;
  const net = (k, side, h) => (val[k][side][h] === null ? NO : val[k][side][h] - POTS[k].in);
  /** Values of every answer, in bb over what was lost already counted in; times the chance of getting there by the other's doing. */
  const worth = (s) => {
    const o1 = s.open[1];
    const w = {};
    // the big blind
    const met = mv(o1);
    const oc = mv(times(o1, s.v3[1])), o4 = times(o1, s.v3[2]), oj = times(o1, s.v3[3]), of = mv(times(o1, s.v3[0]));
    const m4 = mv(o4), m4f = mv(times(o4, s.vj[0])), m4c = times(o4, s.vj[1]), m4cm = mv(m4c), m4ce = me(m4c), mj = mv(oj), ej = me(oj);
    w.v4 = [f64(), f64(), f64()]; w.jv = [f64(), f64()]; w.bb = [f64(), f64(), f64()];
    for (let h = 0; h < N; h++) {
      w.v4[0][h] = -12 * m4[h]; w.v4[1][h] = net("r4", 0, h) * m4[h]; w.v4[2][h] = 26.9 * m4f[h] + ALLIN * m4ce[h] - 100 * m4cm[h];
      w.jv[0][h] = -12 * mj[h]; w.jv[1][h] = ALLIN * ej[h] - 100 * mj[h];
      w.bb[0][h] = -met[h]; w.bb[1][h] = net("c", 0, h) * met[h];
      w.bb[2][h] = 3.5 * of[h] + net("r3", 0, h) * oc[h] + sum([0, 1, 2].map((a) => s.v4[a][h] * w.v4[a][h])) + s.jv[0][h] * w.jv[0][h] + s.jv[1][h] * w.jv[1][h];
      if (val.r3[0][h] === null) w.bb[2][h] = NO * met[h];
    }
    // the opener
    const b3 = s.bb[2], bf = mv(s.bb[0]), bc = mv(s.bb[1]), b3m = mv(b3);
    const b4f = mv(times(b3, s.v4[0])), b4c = mv(times(b3, s.v4[1])), b4j = times(b3, s.v4[2]), b4jm = mv(b4j), b4je = me(b4j), jf = mv(times(b3, s.jv[0])), jc = times(b3, s.jv[1]), jcm = mv(jc), jce = me(jc);
    w.vj = [f64(), f64()]; w.v3 = [f64(), f64(), f64(), f64()]; w.open = [f64(), f64()];
    for (let h = 0; h < N; h++) {
      w.vj[0][h] = -26.4 * b4jm[h]; w.vj[1][h] = ALLIN * b4je[h] - 100 * b4jm[h];
      w.v3[0][h] = -3 * b3m[h]; w.v3[1][h] = net("r3", 1, h) * b3m[h];
      w.v3[2][h] = 12.5 * b4f[h] + net("r4", 1, h) * b4c[h] + s.vj[0][h] * w.vj[0][h] + s.vj[1][h] * w.vj[1][h];
      w.v3[3][h] = 12.5 * jf[h] + ALLIN * jce[h] - 100 * jcm[h];
      if (val.r4[1][h] === null) w.v3[2][h] = NO * b3m[h];
      const here = 1.5 * bf[h] + net("c", 1, h) * bc[h] + sum([0, 1, 2, 3].map((a) => s.v3[a][h] * w.v3[a][h]));
      w.open[1][h] = (other.A[h] + other.p[h] * here / base[h]) * base[h];
      if (val.c[1][h] === null) w.open[1][h] = NO * base[h];
    }
    return w;
  };
  const avg = () => strat(A.open) && Object.fromEntries(Object.keys(D).map((k) => [k, strat(A[k])]));
  let s = start || Object.fromEntries(Object.keys(D).map((k) => [k, strat(R[k])]));
  if (start) for (const k in D) start[k].forEach((x, a) => x.forEach((q, h) => (A[k][a][h] = q * 1e-3)));
  learn(s);
  // What a player's own play before a decision weighs in the average.
  const reach = (s) => ({ open: one, v3: s.open[1], vj: times(s.open[1], s.v3[2]), bb: one, v4: s.bb[2], jv: s.bb[2] });
  // What the best answers would add, from the last decisions back.
  const gains = (out) => {
    const w = worth(out);
    const top = structuredClone(out);
    const greedy = (k, w) => { for (let h = 0; h < N; h++) { let b = 0; for (let a = 1; a < D[k]; a++) if (w[k][a][h] > w[k][b][h]) b = a; for (let a = 0; a < D[k]; a++) top[k][a][h] = +(a === b); } };
    const gain = (last, mid, first) => { const mix = { ...out }; for (const k of [...last, mid, first]) { greedy(k, worth(mix)); mix[k] = top[k]; } const b = worth(mix); let g = 0, n = 0; for (let h = 0; h < N; h++) { n += CNT[h]; g += (CNT[h] * (sum(b[first].map((x, a) => x[h] * mix[first][a][h])) - sum(w[first].map((x, a) => x[h] * out[first][a][h])))) / base[h]; } return g / n; };
    return [gain(["vj"], "v3", "open"), gain(["v4", "jv"], "bb", "bb")];
  };
  let done = 0;
  for (let t = 1; t <= rounds; t++) {
    const w = worth(s);
    for (const k in D) for (let h = 0; h < N; h++) {
      let e = 0;
      for (let a = 0; a < D[k]; a++) e += s[k][a][h] * w[k][a][h];
      for (let a = 0; a < D[k]; a++) R[k][a][h] = Math.max(0, R[k][a][h] + (w[k][a][h] - e) / base[h]);
    }
    s = Object.fromEntries(Object.keys(D).map((k) => [k, strat(R[k])]));
    const r = reach(s);
    for (const k in D) for (let a = 0; a < D[k]; a++) for (let h = 0; h < N; h++) A[k][a][h] += t * t * (r[k][h] + 1e-9) * s[k][a][h];
    if (t % fresh === 0 && t < rounds) { const now = avg(); learn(now); done = t; if (t >= 4 * fresh && Math.max(...gains(now)) < goal) break; }
  }
  const out = avg();
  learn(out);
  const w = worth(out);
  const each = Object.fromEntries(Object.keys(D).map((k) => [k, w[k].map((x) => x.map((y, h) => y / base[h]))]));
  return { play: out, gain: gains(out), rounds: done, worth: each, val, base };
}
/** The ranges of the three pots out of a play: {c, r3, r4: [big blind, opener]}. */
export const rangesOf = (s) => {
  const x = (...l) => HANDS.map((_, h) => l.reduce((p, y) => p * y[h], 1));
  return { c: [x(s.bb[1]), x(s.open[1])], r3: [x(s.bb[2]), x(s.open[1], s.v3[1])], r4: [x(s.bb[2], s.v4[1]), x(s.open[1], s.v3[2])] };
};
export const combosOf = (r) => sum(r.map((x, h) => x * CNT[h]));
/** Sum of the smaller weights over the mean of both sums, each range taken as shares of itself. */
export function overlap(a, b) {
  const [x, y] = [combosOf(a), combosOf(b)];
  return x && y ? sum(a.map((v, h) => CNT[h] * Math.min(v / x, b[h] / y))) : 0;
}
export { name };
