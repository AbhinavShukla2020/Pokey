// Do flops solved on another machine give the grades that the Mac's own files give? Reads both, changes nothing.
//   node compare.mjs MAC_FOLDER OTHER_FOLDER      OTHER_FOLDER is searched with its subfolders
//   ... --any-target                                for two solves that stopped at different exactness on purpose
//
// The limits were set on 26 December 2026, before any flop had been solved in the cloud. Two solutions of this solver that are equally exact
// differ by one step in 2% of the grades on the flop and in 4 to 5% on the turn (trainer/HANDOFF.md). "As close as two good solves" is:
export const LIMITS = {
  other: { 1: 0.03, 2: 0.06 }, // share of the answers with another grade, over all flops together; a single flop may have twice that
  flip: { 1: 0.005, 2: 0.01 }, // right on one machine and wrong on the other; a single flop may have twice that
  value: 0.001, // the value of the whole pot to each player, as a share of the pot
  exact: 0.001, // distance from perfect play: every flop as exact as was asked for
};
// An answer is one hand with one action, counted as often as the hand gets there. Lines a player takes less than one time in twenty have no
// grade in the app and are left out. The same questions are asked of both files, along the lines of the Mac's.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { Tree } = await import("../../web/js/tree.js");
const { grade, toneOf, RARE } = await import("../../web/js/model.js");

function open(file) {
  const b = zlib.gunzipSync(fs.readFileSync(file));
  return { tree: new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), head: JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0))) };
}
const ask = (v, h, i) => grade({ street: v.street, pot: v.pot, toCall: v.toCall, acts: v.acts, freq: h.freq, ev: h.ev, exploit: v.exploit, view: v, player: v.player, stacks: v.stacks, bets: v.bets }, i);

/** Sums for each street: answers, other grades, right against wrong, change of value in pots. */
export async function compare(a, b) {
  const [x, y] = [open(a), open(b)];
  for (const k of ["line", "seats", "pot", "stack", "board", "hands", "weights", "betting", "charts", "bits", "target", "values"]) {
    if (k === "target" && process.argv.includes("--any-target")) continue;
    if (JSON.stringify(x.head[k]) !== JSON.stringify(y.head[k])) return { error: `not the same question: ${k} differs (${JSON.stringify(x.head[k])?.slice(0, 60)} and ${JSON.stringify(y.head[k])?.slice(0, 60)})` };
  }
  const out = { 1: { all: 0, other: 0, flip: 0, off: 0 }, 2: { all: 0, other: 0, flip: 0, off: 0 }, missing: 0 };
  const there = new Set(y.head.nodes.map((n) => n.s.join(".")));
  for (const n of x.head.nodes) {
    const v = await x.tree.node(n.s);
    if ((v.rare ?? 1) < RARE) continue;
    if (!there.has(n.s.join("."))) {
      out.missing++;
      continue;
    }
    const w = await y.tree.node(n.s);
    const s = out[v.street];
    const reach = v.reach[v.player];
    const total = reach.reduce((p, q) => p + q, 0);
    for (const [c, h] of v.hands) {
      const o = w.at(c);
      if (!o || !(reach[c] > 0)) continue;
      const share = reach[c] / total / v.acts.length;
      v.acts.forEach((_, i) => {
        const [g, k] = [ask(v, h, i), ask(w, o, i)];
        const [p, q] = [toneOf(g), toneOf(k)];
        s.all += share;
        if (g.grade !== k.grade) s.other += share;
        if ((p === "ok" && (q === "warn" || q === "bad")) || (q === "ok" && (p === "warn" || p === "bad"))) s.flip += share;
        s.off += (share * Math.abs(h.ev[i] - o.ev[i])) / v.pot;
      });
    }
  }
  out.value = Math.max(...[0, 1].map((p) => Math.abs(x.head.ev[p] - y.head.ev[p]) / x.head.pot));
  out.exact = [x.head.exploit, y.head.exploit];
  out.rounds = [x.head.iters, y.head.iters];
  out.same = zlib.gunzipSync(fs.readFileSync(a)).subarray(4 + JSON.stringify(x.head).length).equals(zlib.gunzipSync(fs.readFileSync(b)).subarray(4 + JSON.stringify(y.head).length));
  return out;
}

const find = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? find(path.join(d, f.name)) : f.name.endsWith(".bin") ? [path.join(d, f.name)] : []));
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [mac, other] = process.argv.slice(2);
  const pc = (x) => (100 * x).toFixed(2) + "%";
  const sum = { 1: { all: 0, other: 0, flip: 0 }, 2: { all: 0, other: 0, flip: 0 } };
  let [bad, waiting, n] = [0, 0, 0];
  for (const f of find(other).sort()) {
    const own = path.join(mac, path.basename(f));
    if (!fs.existsSync(own)) {
      waiting++;
      console.log(`${path.basename(f, ".bin")}: the Mac has not solved it yet`);
      continue;
    }
    const r = await compare(own, f);
    n++;
    if (r.error) {
      bad++;
      console.log(`${path.basename(f)}: ${r.error}`);
      continue;
    }
    const wrong = [];
    const say = [];
    for (const s of [1, 2]) {
      if (!r[s].all) continue;
      const [o, l] = [r[s].other / r[s].all, r[s].flip / r[s].all];
      for (const k of ["all", "other", "flip"]) sum[s][k] += r[s][k];
      say.push(`${s === 1 ? "flop" : "turn"} ${pc(o)} other grades, ${pc(l)} right against wrong, values off by ${pc(r[s].off / r[s].all)} of the pot`);
      if (o > 2 * LIMITS.other[s] || l > 2 * LIMITS.flip[s]) wrong.push("grades");
    }
    if (r.value > LIMITS.value) wrong.push("value");
    if (r.exact.some((e) => e > LIMITS.exact * 1.001)) wrong.push("not exact enough");
    if (r.missing) wrong.push(`${r.missing} decisions missing`);
    bad += wrong.length > 0;
    console.log(`${path.basename(path.dirname(f))}/${path.basename(f, ".bin")}: ${say.join("; ")}; value ${pc(r.value)}; ${r.rounds.join(" and ")} rounds, ${r.exact.map(pc).join(" and ")} from perfect${r.same ? "; the same numbers" : ""} -> ${wrong.length ? "FAIL: " + wrong.join(", ") : "good"}`);
  }
  for (const s of [1, 2]) {
    if (!sum[s].all) continue;
    const [o, l] = [sum[s].other / sum[s].all, sum[s].flip / sum[s].all];
    const ok = o <= LIMITS.other[s] && l <= LIMITS.flip[s];
    bad += !ok;
    console.log(`all ${s === 1 ? "flops" : "turns"}: ${pc(o)} other grades (limit ${pc(LIMITS.other[s])}), ${pc(l)} right against wrong (limit ${pc(LIMITS.flip[s])}) -> ${ok ? "good" : "FAIL"}`);
  }
  console.log(!n ? "nothing to compare" : bad ? "FAIL" : `as close as two good solves${waiting ? `, but ${waiting} still to be compared` : ""}`);
  process.exit(!n || bad ? 1 : 0);
}
