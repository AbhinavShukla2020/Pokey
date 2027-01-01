// What look.py needs beside the solves of stage 1: node facts.mjs SOLVES > FILE   Solves nothing.
// For each of the 40 turns: how far apart the ranges of any two sources are on the flop and when the turn comes ("a|b": [first player, second]: the share of a range that would have to be other hands), and what every hand of ours is on turn and river: [strength group, drawing?].
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { open } from "../../../../trainer/agree.mjs";
import { COMBOS, parse, read } from "../../../../trainer/web/js/cards.js";
const solves = process.argv[2];
const ALL = ["app", "long", "dec23", "s102", "s103", "next", "gtopen"];
const apart = (a, b) => { const [x, y] = [a, b].map((l) => l.reduce((s, v) => s + v, 0)); return x && y ? +(a.reduce((s, v, i) => s + Math.abs(v / x - b[i] / y), 0) / 2).toFixed(4) : null; };
const out = {};
for (const q of JSON.parse(fs.readFileSync(new URL("../test.json", import.meta.url), "utf8")).filter((x) => x.set === "choose")) {
  const at = {};
  for (const s of ALL) {
    const t = open(s === "app" ? fileURLToPath(new URL(`../../../../trainer/web/data/flops/${q.pot}-${q.flop}.bin`, import.meta.url)) : path.join(solves, `${q.pot}_${s}-${q.flop}.bin`));
    let [steps, v] = [[], await t.node([])];
    const flop = v.reach.map((r) => [...r]);
    let way = 1;
    for (const [k, a] of q.line.entries()) {
      const i = v.acts.findIndex((x) => x.t + (x.to ?? "") === a);
      way = Math.min(way, v.mix[i]);
      if (k === q.line.length - 1) { const c = parse(q.turn)[0]; at[s] = { flop, way, turn: v.reachAfter(i).map((r) => [...r].map((x, n) => (COMBOS[n].includes(c) ? 0 : x))) }; } else v = await t.node((steps = [...steps, i]));
    }
  }
  const o = (out[q.id] = { way: {}, flop: {}, turn: {}, hands: { turn: {}, river: {} } });
  for (const s of ALL) { o.way[s] = at[s].way; for (const u of ALL) if (s < u) for (const w of ["flop", "turn"]) o[w][`${s}|${u}`] = [0, 1].map((p) => apart(at[s][w][p], at[u][w][p])); }
  const boards = { turn: parse(q.flop + q.turn), river: parse(q.flop + q.turn + q.river) };
  for (const [k, b] of Object.entries(boards)) COMBOS.forEach((h, c) => { if (!h.some((x) => b.includes(x)) && (at.app.turn[0][c] || at.app.turn[1][c])) { const r = read(h, b); o.hands[k][c] = [r.group, r.draws.some((d) => d.k !== "backdoor") ? 1 : 0]; } });
}
console.log(JSON.stringify(out));
