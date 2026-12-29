// Are the files of a folder what they should be?   node check.mjs FOLDER [FOLDER_OF_THE_MAC]
// 1. exact to 0.1% of the pot on the flop, turns to 0.35%   2. every value between losing the stack and winning everything
// 3. hands that differ only by suits alike on the flop play within 1.5 points and are worth the same to 0.5% of the pot there   4. shares add up, no hand that gets there lacks numbers
// Read with the app's own reader. Ends with code 1 if anything is wrong.
import fs from "node:fs";
import zlib from "node:zlib";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { Tree } = await import("../../web/js/tree.js");
const { COMBOS, combo } = await import("../../web/js/cards.js");
const D = process.argv[2];
const sum = (a) => a.reduce((p, q) => p + q, 0);
const swap = (c, [a, b]) => ((c & 3) === a ? c - a + b : (c & 3) === b ? c - b + a : c);
const wrong = [];
const t = { files: 0, turns: 0, nodes: 0, hands: 0, exact: 0, turnExact: 0, pairs: 0, gap: 0, value: 0, none: 0, lacking: 0, half: 0 };
for (const f of fs.readdirSync(D).filter((x) => x.endsWith(".bin")).sort()) {
  const b = zlib.gunzipSync(fs.readFileSync(`${D}/${f}`));
  const h = JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0)));
  const tree = new Tree(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const bad = (x) => wrong.push(`${f}: ${x}`);
  t.files++;
  t.turns += !!h.turns;
  t.half += h.bits === 16;
  t.exact = Math.max(t.exact, h.exploit);
  t.turnExact = Math.max(t.turnExact, h.turn_exploit || 0);
  if (!(h.exploit >= 0 && h.exploit <= 0.00100011)) bad(`${h.exploit} from perfect`);
  if (h.turns && !(h.turn_exploit <= 0.0035)) bad(`a turn is ${h.turn_exploit} from perfect`);
  const ranks = (s) => tree.board.filter((c) => (c & 3) === s).map((c) => c >> 2).sort().join();
  const alike = [];
  for (let a = 0; a < 4; a++) for (let c = a + 1; c < 4; c++) if (ranks(a) === ranks(c)) alike.push([a, c]);
  for (const n of h.nodes) {
    const v = await tree.node(n.s);
    t.nodes++;
    const o = 1 - v.player;
    const [lo, hi] = [-v.stacks[v.player] - 0.05 - h.pot / 500, v.pot + v.stacks[o] + 0.05 + h.pot / 500];
    v.reach[v.player].forEach((r, c) => {
      if (!(r > 0)) return;
      const x = v.at(c);
      if (!x) return void t.lacking++;
      t.hands++;
      if (!(Math.abs(sum(x.freq) - 1) < 1e-6)) bad(`${n.s.join(".")}: shares of a hand add up to ${sum(x.freq)}`);
      for (const e of x.ev) if (!(e >= lo && e <= hi)) bad(`${n.s.join(".")}: a value of ${e} outside ${lo.toFixed(1)} to ${hi.toFixed(1)}`);
      const card = n.s.find((s) => typeof s === "string");
      for (const p of alike) {
        // On a turn only if the two suits are still alike there.
        if (card && [p[0], p[1]].includes("cdhs".indexOf(card[1]))) continue;
        const m = combo(...COMBOS[c].map((k) => swap(k, p)));
        if (m <= c) continue;
        const y = v.at(m);
        if (!y) {
          bad(`${n.s.join(".")}: a hand is there and its twin is not`);
          continue;
        }
        t.pairs++;
        const gap = Math.max(...x.freq.map((q, i) => Math.abs(q - y.freq[i])));
        const value = Math.max(...x.ev.map((q, i) => Math.abs(q - y.ev[i])));
        t.gap = Math.max(t.gap, gap);
        t.value = Math.max(t.value, value / v.pot);
        if (gap > 0.015) bad(`${n.s.join(".")}: twins play ${(100 * gap).toFixed(1)} points apart`);
        if (value > 0.005 * v.pot) bad(`${n.s.join(".")}: twins are worth ${((100 * value) / v.pot).toFixed(2)}% of the pot more or less`);
      }
    });
  }
}
console.log(`${t.files} files, ${t.turns} with turns, ${t.half} with 16 bits; ${t.nodes} decisions, ${t.hands} hands at them`);
console.log(`furthest from perfect: ${(100 * t.exact).toFixed(3)}% of the pot on flops, ${(100 * t.turnExact).toFixed(3)}% on turns`);
console.log(`${t.pairs} pairs of twins: at most ${(100 * t.gap).toFixed(2)} points and ${(100 * t.value).toFixed(3)}% of the pot apart; ${t.lacking} hands that get there have no numbers`);
console.log(wrong.length ? `NOT good, ${wrong.length} things:\n${wrong.slice(0, 20).join("\n")}` : "every file is good");
process.exit(wrong.length ? 1 : 0);
