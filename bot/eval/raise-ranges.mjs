// Are the ranges after a flop raise exact enough to solve turns from? Flops solved twice, with other bets: node bot/eval/raise-ranges.mjs A_FOLDER B_FOLDER
// For every line bet, raise, call that both solutions take in at least 5% at each step: how often the bet is raised, and what both players hold after the call. Then the same for bet, call.
// Limit, set before looking (river-report-plan.md): the share of strong hands may not move by more than 5 points on average.
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { load, stop } from "../../trainer/test/tutor/app.mjs";
const [T, C, R, N, X] = await Promise.all(["tree", "cards", "range-score", "flop-notes", "engine"].map((f) => load(`${f}.js`)));
const [A, B] = process.argv.slice(2);
const open = (d, f) => { const r = fs.readFileSync(path.join(d, f)); const b = r[0] === 0x1f ? gunzipSync(r) : r; return { h: JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0))), t: new T.Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) }; };
const lines = async ({ h, t }) => {
  const v = await t.node([0]), out = {};
  for (let i = 1; i < v.acts.length; i++) {
    const face = await t.node([0, i]);
    const bet = Math.round((v.acts[i].to / h.pot) * 20) * 5;
    const add = async (k, share, n) => {
      const reach = n.reachAfter(1);
      const s = [0, 1].map((p) => N.strong(N.held(reach, p, v.board, R.kindOn)));
      const [a, b] = reach.map((r) => Array.from(r, (w, c) => [c, w]).filter(([, w]) => w > 0));
      out[k] = { share, bb: s[0], him: s[1], eq: (await X.equity({ a, b, board: h.board })).equity };
    };
    if (v.mix[i] < 0.05) continue;
    if (face.mix[1] >= 0.05) await add(`${bet} call`, face.mix[1], face);
    const up = face.acts.findIndex((a) => a.t === "r");
    if (up > 0 && face.mix[up] >= 0.05) { const n = await t.node([0, i, up]); if (n.mix[1] >= 0.05) await add(`${bet} raise`, face.mix[up], n); }
  }
  return out;
};
const dist = {}, menus = new Set();
for (const f of fs.readdirSync(A).filter((x) => /^(btn|co|hj|utg|sb)-bb-.*bin$/.test(x) && fs.existsSync(path.join(B, x)))) {
  const [a, b] = [open(A, f), open(B, f)];
  if (a.h.charts !== b.h.charts) continue;
  menus.add(JSON.stringify([a.h.betting, b.h.betting]));
  const [x, y] = [await lines(a), await lines(b)];
  for (const k of Object.keys(x)) if (y[k]) for (const kind of [k, k.replace(/^\d+/, "all")]) (dist[kind] ??= []).push({ f, ...Object.fromEntries(["share", "bb", "him", "eq"].map((q) => [q, y[k][q] - x[k][q]])) });
}
console.log([...menus].slice(0, 3).join("\n").slice(0, 900));
for (const [k, l] of Object.entries(dist).sort()) console.log(k.padEnd(11), l.length, "lines |", ["share", "bb", "him", "eq"].map((q) => { const v = l.map((o) => Math.abs(o[q]) * 100).sort((m, n) => m - n); return `${q} mean ${(v.reduce((m, n) => m + n, 0) / v.length).toFixed(1)}, shift ${((l.reduce((m, o) => m + o[q], 0) / l.length) * 100).toFixed(1)}, largest ${v.at(-1).toFixed(1)}`; }).join(" | "));
stop();
