// How often each two-player 3-bet pot reaches a flop when six players with 100 bb play the charts: the first half of trainer/table-rates.mjs, which does not keep its counts by pot.
//   node bot/eval/queue-order/pots.mjs [hands] > pots.json      shares of all hands dealt at the table
import { engine, load, stop } from "../../../trainer/test/tutor/app.mjs";
const HANDS = +process.argv[2] || 300000;
const C = await load("cards.js");
const SEATS = ["sb", "bb", "utg", "hj", "co", "btn"]; // as the engine numbers them
let seed = 11;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const charts = new Map();
const chart = async (line) => { const k = line.join(" "); if (!charts.has(k)) charts.set(k, await engine.chartPreflop(line)); return charts.get(k); };
const deck = Array.from({ length: 52 }, (_, i) => i);
const pots = {};
for (let g = 0; g < HANDS; g++) {
  for (let i = 0; i < 12; i++) { const j = i + Math.floor(rnd() * (52 - i)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const line = [];
  const raisers = [];
  for (;;) {
    const pf = await chart(line);
    if (!pf || pf.over || !pf.grid) {
      const inn = pf.seats.map((s, i) => (s.folded ? -1 : i)).filter((i) => i >= 0);
      if (inn.length === 2 && raisers.length === 2 && raisers.every((r) => inn.includes(r)) && !line.includes("a")) { const k = `${SEATS[raisers[0]]}-${SEATS[raisers[1]]}3`; pots[k] = (pots[k] || 0) + 1; }
      break;
    }
    const s = pf.seat;
    const row = pf.grid[C.classOf(deck[2 * s], deck[2 * s + 1])];
    if (!row) break;
    let u = rnd() * row.reduce((a, b) => a + b, 0);
    let i = row.findIndex((x) => (u -= x) < 0);
    if (i < 0) i = row.indexOf(Math.max(...row));
    const a = pf.acts[i];
    if (a.t === "r") raisers.push(s);
    line.push(a.allin && a.t === "r" ? "a" : a.t === "r" ? "r" + a.to : a.t);
  }
}
console.log(JSON.stringify({ about: `Share of all hands dealt in which two players see the flop of this 3-bet pot; ${HANDS} hands, six players, 100 bb, everybody plays the charts. Opener first.`, pots: Object.fromEntries(Object.entries(pots).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, +(n / HANDS).toFixed(5)])) }, null, 1));
await stop();
process.exit(0);
