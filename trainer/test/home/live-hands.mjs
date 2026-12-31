// node test/home/live-hands.mjs [boards]   How many decisions of typical live 1/2 and 2/5 hands get a verdict in My hands, and why the others get none.
// The set is made, not counted at real tables: 30 ways a hand goes at eight seats, each on the same random boards (`boards`, 40 as given).
// Whether a decision is judged hangs on the betting, the sizes and the flop, so the cards only have to be plausible. What no solve can answer
// today is not solved here. A turn or river behind a stored flop is solved on the device when the hand is opened: those are counted as "judged once opened"
// without solving them, so that count is the most it can be. "After solving the flop" is what planOf() of own-flop.js allows once this device has solved the flop.
import { install, stopWorkers } from "../core/shim.mjs";
install();
const { HandSolve, unsure } = await import("../../web/js/hand-solve.js");
const { blank } = await import("../../web/js/hand.js");
const { toHistory } = await import("../../web/js/hand.js");
const { judgeFairly } = await import("../../web/js/hhparse.js");
const { preflop, sizeDoubt } = await import("../../web/js/engine.js");
const { libraryIndex } = await import("../../web/js/tree.js");
const { planOf } = await import("../../web/js/own-flop.js");
const { counts } = await import("../../web/js/model.js");
const { parse } = await import("../../web/js/cards.js");

// [name, seat of the player (SB 0, BB 1, UTG 2 ... BTN 7), cards, preflop, flop, turn, river]; sizes in bb.
export const HANDS = [
  ["open, one caller on the button", 5, "AhKd", "f f f r5 f c f f", "b7 c", "b16 f"],
  ["open 3 bb, big blind calls", 6, "AsQd", "f f f f r3 f f c", "x b4 c", "x x", "x b9 c"],
  ["open 2.5 bb on the button, big blind calls", 7, "KdQs", "f f f f f r2.5 f c", "x b2 c", "x b6 f"],
  ["open 5 bb, big blind calls", 6, "AhJh", "f f f f r5 f f c", "x b6 c", "x b15 c", "x x"],
  ["early open, two callers and the big blind", 7, "8h8c", "r5 f f c f c f c", "x x x b14 c f f", "x b30 f"],
  ["open, both blinds call", 7, "AdTd", "f f f f f r2.5 c c", "x x b4 c c", "x x x", "x x b8 f c"],
  ["open 5 bb, both blinds call", 7, "KhQh", "f f f f f r5 c c", "x x b9 f c", "x x", "b12 c"],
  ["one limper, raise behind, limper calls", 7, "AcQh", "f f c f f r6 f f c", "x b8 c", "x b20 f"],
  ["one limper, the player limps behind, blinds in", 7, "7h6h", "f f c f f c c x", "x x x b3 c f c", "x x x", "x x b10 f f"],
  ["two limpers, big blind checks", 1, "Jd6s", "f c f c f f c x", "x x b3 x f c f", "x x"],
  ["big blind against one limper and the small blind", 1, "9c5c", "f f f c f f c x", "x b2 c f", "b5 f"],
  ["small blind limps, big blind checks", 1, "Td7c", "f f f f f f c x", "x b1.5 c", "x x", "b4 c"],
  ["four limpers", 6, "5s5d", "c f c f c c c x", "x x x b5 f c f f f", "x x"],
  ["raise over two limpers, one calls", 6, "KsKd", "f c c f r8 f f f f c", "x b12 c", "x b28 c", "x b55 f"],
  ["raise over limpers, both call", 5, "AhAc", "c f c r8 f f f f c c", "x x b18 c f", "x b40 f"],
  ["cold call, heads-up in position", 7, "JhTh", "f f r4 f f c f f", "b5 c", "x x", "x b9 f"],
  ["call in the middle, three ways", 5, "9s9h", "r4 f f c f c f f", "b8 c f", "x x", "x b14 c"],
  ["small blind calls an open", 0, "AsJs", "f f f f r4 f c f", "x b5 c", "x x", "x b10 f"],
  ["big blind calls 3 bb", 1, "Qh9h", "f f f f r3 f f c", "x b4 c", "x b11 f"],
  ["big blind calls 5 bb", 1, "KcJd", "f f f r5 f f f c", "x b7 c", "x x", "x b12 f"],
  ["big blind, open and one caller", 1, "Ts8s", "f f f r4 f c f c", "x b7 c c", "x x x", "x x b15 f f"],
  ["3-bet from the button, opener calls", 7, "AsAd", "f f f f r4 r13 f f c", "x b12 c", "x b35 f"],
  ["the opener calls a 3-bet out of position", 5, "QsQc", "f f f r4 f r13 f f c", "x b14 c", "x x", "x b30 c"],
  ["fold to an open and a caller", 6, "KdTh", "f f r4 c f f f f"],
  ["fold early", 2, "Ac9d", "f r4 f f f f f f"],
  ["fold the button to a 4 bb open", 7, "QdTc", "f f f f r4 f f f"],
  ["open under the gun, all fold", 2, "AdKs", "r4 f f f f f f f"],
  ["steal, all fold", 7, "Kd8d", "f f f f f r3 f f"],
  ["short stacks all in before the flop", 6, "TsTd", "f f f f r3 f f a c"],
  ["straddled pot feel: limp, raise, three callers", 5, "AdQs", "c c f c r9 f f f f c c c".replace("c c f c r9", "c c f r9"), "x x x b20 f c f", "x x"],
];
const streets = (h) => [3, 4, 5, 6].map((k) => (h[k] ? h[k].split(" ") : []));

let seed = 20261230;
const rnd = () => ((seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0), ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32);
function board(dead) {
  const deck = Array.from({ length: 52 }, (_, i) => i).filter((c) => !dead.includes(c));
  return Array.from({ length: 5 }, () => deck.splice(Math.floor(rnd() * deck.length), 1)[0]);
}
const reasons = new Map();
const tally = {};
const stops = new Map(); // why this device's own solve of the flop would not help, by hand
let opened = 0;
let device = 0;
const index = await libraryIndex();
const N = +(process.argv[2] || 40);
const bad = new Set();
for (const h of HANDS) {
  const s = streets(h);
  for (let k = 0; k < (s[1].length ? N : 1); k++) {
    const cards = parse(h[2]);
    const all = board(cards);
    const last = s.findLastIndex((x) => x.length);
    const hand = blank({ n: 8, hero: h[1], cards, stacks: Array(8).fill(100), live: true, sb: 1, bb: 2, board: last ? all.slice(0, last + 2) : [], acts: s.flat() });
    let solve;
    try { solve = new HandSolve(hand, () => {}); } catch (e) { bad.add(h[0] + ": " + e.message); continue; }
        solve.exact = function (street) {
      const why = this.ranges ? "behind" : "two players, flop not stored";
      this.spots.filter((x) => x.street === street && x.state === "wait").forEach((x) => this.none(x, why));
      return Promise.resolve();
    };
    solve.estimate = async function (x) { this.none(x, `${x.step.seats.filter((q) => !q.folded).length} players`); };
    await solve.run();
    const plan = last && solve.small.hand ? planOf(solve.small.hand, index) : { can: [] };
    if (last) { const w = plan.ok ? (plan.not[0]?.why || "nothing in the way") : plan.why || "no decision after the flop"; stops.set(w, (stops.get(w) || 0) + 1); }
    const can = new Set((plan.ok ? plan.can : []).map((i) => i + solve.shift));
    const story = toHistory(hand, { id: "x" });
    for (const x of solve.spots) {
      let yes, why;
      if (!x.street) {
        const v = await judgeFairly(story, x.at, preflop, sizeDoubt);
        yes = !!v.grade && counts(v.grade);
        why = v.grade ? `the charts answer, but the grade is held back (${v.grade.tied || "in doubt"})` : v.why;
      } else {
        if (x.why === "behind") opened++;
        else if (can.has(x.at) && x.street > 1) device++;
        yes = x.why === "behind" || x.state === "done" && counts(x.g) && !unsure(x);
        const live = x.step.seats.filter((q) => !q.folded).length;
        const pre = s[0];
        const limp = !pre.some((t) => t[0] === "r");
        const kind = limp ? "limped pot" : pre.slice(0, pre.findIndex((t) => t[0] === "r")).includes("c") ? "raise over limpers" : pre.filter((t) => t[0] === "r").length > 1 ? "3-bet pot" : "raised pot";
        const saw = solve.steps.find((q) => q.street === 1).seats.filter((q) => !q.folded).length;
        why = x.state === "done" ? `answered, no grade: ${x.why || x.g?.tied || "in doubt"}` : `${live === 2 && saw > 2 ? "two left of a pot three or more saw" : live > 2 ? "three or more players" : "two players"}, ${kind}`;
      }
      const t = (tally[x.street] ??= [0, 0]);
      t[1]++;
      if (yes) t[0]++;
      else { const key = `${["preflop", "flop", "turn", "river"][x.street]} | ${why}`; const r = reasons.get(key) || { n: 0, eg: new Set() }; r.n++; r.eg.add(h[0]); reasons.set(key, r); }
    }
  }
}
const sum = (i) => Object.values(tally).reduce((a, t) => a + t[i], 0);
console.log("judged / decisions:", Object.entries(tally).map(([k, t]) => `${["preflop", "flop", "turn", "river"][k]} ${t[0]}/${t[1]}`).join(", "), `, all ${sum(0)}/${sum(1)}`);
console.log(`of them turns and rivers behind a stored flop, judged once the hand is opened: ${opened}; more after solving the flop on this device: ${device}`);
for (const [k, r] of [...reasons].sort((a, b) => b[1].n - a[1].n)) console.log(String(r.n).padStart(4), k, " e.g.", [...r.eg].slice(0, 3).join("; "));
console.log("\nWhat stops a solve of the flop on this device, by hands:");
for (const [w, n] of [...stops].sort((a, b) => b[1] - a[1])) console.log(String(n).padStart(4), w);
if (bad.size) console.log("NOT READ:", [...bad].join("\n"));
stopWorkers();
process.exit(0);
