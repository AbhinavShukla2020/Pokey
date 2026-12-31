// How often a player meets each kind of spot, per 100 hands dealt: six players, 100 bb, everybody plays the charts and the solver. Writes web/js/table-rates.js.
//   node table-rates.mjs [hands before the flop] [raised flops played on to the river]
// Before the flop every hand is dealt and played by the charts. A pot of two players goes on with the stored flops of that pot: the flop is counted
// whole, then one turn and one river on the way are drawn and solved. Pots with three or more players and limped ones are not counted.
import fs from "node:fs";
import { engine, load, stop } from "./test/tutor/app.mjs";
const [HANDS, FLOPS] = [+process.argv[2] || 200000, +process.argv[3] || 90];
const [T, C, M, L] = [await load("tree.js"), await load("cards.js"), await load("model.js"), await load("table-cost.js")];
await (await load("close-opens.js")).closeOpens();
let seed = 11;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const NAMES = ["UTG", "HJ", "CO", "BTN", "SB", "BB"];
const sum = {};
const put = (k, v) => (sum[k] = (sum[k] || 0) + v);
const info = { decisions: 0, measured: 0, flops: 0, stored: 0, crowd: 0 };

/* before the flop */
const charts = new Map();
const chart = async (line) => { const k = line.join(" "); if (!charts.has(k)) charts.set(k, await engine.chartPreflop(line)); return charts.get(k); };
const list = await T.libraryIndex();
const byLine = new Map();
for (const e of list) byLine.set(e.line.join(" "), [...(byLine.get(e.line.join(" ")) || []), e]);
const pots = new Map();
const lost = new Map();
const deck = Array.from({ length: 52 }, (_, i) => i);
for (let g = 0; g < HANDS; g++) {
  for (let i = 0; i < 12; i++) { const j = i + Math.floor(rnd() * (52 - i)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const line = [];
  for (;;) {
    const pf = await chart(line);
    if (!pf || pf.over || !pf.grid) {
      const inn = pf.seats.filter((s) => !s.folded).length;
      if (inn > 2) info.crowd++;
      if (inn === 2) { info.flops++; const k = line.join(" "); if (byLine.has(k)) { info.stored++; pots.set(k, (pots.get(k) || 0) + 1); } else lost.set(k, (lost.get(k) || 0) + 1); }
      break;
    }
    const s = typeof pf.seat === "number" ? pf.seat : NAMES.indexOf(pf.seat);
    const c = [deck[2 * s], deck[2 * s + 1]];
    const row = pf.grid[C.classOf(...c)];
    if (!row) { info.none = (info.none || 0) + 1; break; } // too rare here for the charts to say anything
    const acts = pf.acts.map((a) => a.t + (a.t === "r" ? a.to : "") + (a.allin ? "!" : ""));
    const m = L.measured({ k: `pf|${line.join(" ")}`, c, acts, s: 0, p: NAMES[s], pot: pf.pot });
    info.decisions++;
    if (m) (info.measured++, put(m.cell, 1));
    let u = rnd() * row.reduce((a, b) => a + b, 0);
    let i = row.findIndex((x) => (u -= x) < 0);
    if (i < 0) i = row.indexOf(Math.max(...row));
    line.push(acts[i].endsWith("!") && acts[i][0] === "r" ? "a" : acts[i].replace("!", ""));
  }
}
const per = 100 / (HANDS * 6);
for (const k of Object.keys(sum)) sum[k] *= per;
console.log("before", sum, info, [...lost].sort((a, b) => b[1] - a[1]).slice(0, 12), charts.size, "charts");

/* after it */
const kindOfPot = (e) => (/4-bet/.test(e.pot_type) ? "4bet" : /3-bet/.test(e.pot_type) ? "3bet" : "raised");
const pick = (l, w) => { let t = rnd() * l.reduce((a, x) => a + w(x), 0); return l.find((x) => (t -= w(x)) < 0) || l.at(-1); };
/** Counts one street from `steps` on with `share` of all hands, and returns the ways to the next card: [{steps, p}]. */
async function street(tree, steps, share, pot) {
  const ways = [];
  const walk = async (at, p) => {
    if (p < 0.003 * share) return;
    const v = await tree.node(at).catch(() => null);
    if (!v) return;
    let all = 0;
    for (const c of v.hands.keys()) all += v.reach[v.player][c];
    const facing = v.acts.some((a) => a.t === "f");
    for (const [c, h] of v.hands) put(L.lateCell(v.street, facing, pot, L.gapOf(v.acts, h.ev), v.pot), (p * v.reach[v.player][c]) / all);
    for (const [i, q] of v.mix.entries()) {
      const n = v.next(i);
      if (n === "node") await walk([...at, i], p * q);
      else if (n === "card") ways.push({ steps: [...at, i], p: p * q });
    }
  };
  await walk(steps, share);
  return ways;
}
const solved = { flop: 0, turn: 0, river: 0 };
const spots = [];
// Each kind of pot has flops enough of its own, spread over its pots by how often they come up, and counts for as much as it is played.
for (const [kind, n] of [["raised", FLOPS], ["3bet", Math.ceil(FLOPS / 2)], ["4bet", Math.ceil(FLOPS / 8)]]) {
  const mine = [...pots].filter(([k]) => kindOfPot(byLine.get(k)[0]) === kind);
  const total = mine.reduce((a, [, x]) => a + x, 0);
  if (total) for (let i = 0; i < n; i++) { let t = ((i + rnd()) / n) * total; spots.push({ e: pick(byLine.get((mine.find(([, x]) => (t -= x) < 0) || mine.at(-1))[0]), (y) => y.w || 1), share: (total * per) / n, kind }); }
}
for (const { e, share, kind } of spots) {
  const tree = await T.openFlop(e.id);
  let ways = await street(tree, [], share, kind);
  solved.flop++;
  for (const s of ["turn", "river"]) {
    const p = ways.reduce((a, w) => a + w.p, 0);
    if (!(p > 0)) break;
    const w = pick(ways, (y) => y.p);
    const board = [...C.parse(e.board), ...w.steps.filter((y) => typeof y === "string").flatMap((y) => C.parse(y))];
    const card = pick(C.deckWithout(board), () => 1);
    ways = await street(tree, [...w.steps, C.name(card)], p, kind);
    solved[s]++;
  }
  if (solved.flop % 10 === 0) console.log(solved);
}
stop();
const out = Object.fromEntries(Object.entries(sum).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, +v.toPrecision(3)]));
const known = info.measured / info.decisions;
fs.writeFileSync(new URL("web/js/table-rates.js", import.meta.url), `// Made by trainer/table-rates.mjs, do not edit: decisions of one player per 100 hands dealt, by kind of spot (table-cost.js).
// ${HANDS} hands dealt before the flop, ${solved.flop} flops, ${solved.turn} turns and ${solved.river} rivers of the pots they lead to. Six players, 100 bb.
// Of the decisions before the flop ${Math.round(100 * known)}% have a measured value.
export const KNOWN_BEFORE = ${known.toFixed(2)};
export const RATES = ${JSON.stringify(out, null, 1)};
`);
console.log(out, info, solved);
process.exit();
