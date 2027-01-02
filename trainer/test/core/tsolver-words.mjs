// Reads every answer before the flop by TSolver's chart and says which words do not fit: a solver, a check, a cost that nobody knows, "either is fine" where it is not. Long: to be run before the switch goes on.
//   node trainer/test/core/tsolver-words.mjs [FROM] [SECONDS] [TO]     goes on from hand number FROM and prints where it stopped
import { install, stopWorkers } from "./shim.mjs";
globalThis.pokeyTsolver = "on";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
const [S, M, C, D, W, Y] = await Promise.all(["seats", "model", "cards", "drills", "preflop-why", "why"].map((f) => import(`../../web/js/${f}.js`)));
const f = (n) => Array(n).fill("f");
const LINES = [...[0, 1, 2, 3].map(f), ...[0, 1, 2].map((i) => [...f(i), "r2.5", ...f(2 - i)]), ...[0, 1, 2, 3].map((i) => [...f(i), "r2.5", ...f(4 - i)]), ...[0, 1, 2].map((i) => [...f(i), "r2.5", ...f(2 - i), "r8.5", "f", "f"]), ...[0, 1, 2, 3].map((i) => [...f(i), "r2.5", ...f(4 - i), "r11"])];
const all = LINES.flatMap((line) => Array.from({ length: 169 }, (_, k) => ({ line, k: (k * 37) % 169 })));
// Mixed up, so that a part of them is a part of every spot.
const order = Array.from({ length: all.length }, (_, i) => all[(i * 1009) % all.length]);
const from = +process.argv[2] || 0;
const end = Date.now() + 1000 * (+process.argv[3] || 1e6);
let i = from;
let [read, bad] = [0, 0];
const to = Math.min(order.length, +process.argv[4] || Infinity);
for (; i < to && Date.now() < end; i++) {
  const { line, k } = order[i];
  const pf = await S.openingChart(line, S.preOpt(100, 6));
  const d = pf.grid[k] && (await D.preflopSpot(pf, line, 100, C.COMBOS[C.classCombos(k)[0]], "test"));
  if (!d || !(pf.seats[pf.seat].reach[k] >= 0.03)) continue;
  await D.rangeEquity(d);
  await W.meetPre(d);
  for (const simple of [false, true]) for (const y of d.acts.map((a, i) => ({ i, kind: a.allin ? "all-in" : M.kindOf(a) }))) {
    const g = M.grade(d, y.i, { simple });
    const w = Y.why(d, y.i, { simple });
    const t = [w.plain?.text, w.plain?.tip, ...w.lines, w.tip].join(" ");
    const no = [
      !w.plain?.text && "nothing said", /solver|our chart|\bour own chart|checked|proven|undefined|NaN/i.test(t) && "a word",
      /either is fine/i.test(t) !== !!g.also && "either", !M.counts(g) && !/^Not sure\. /.test(w.plain?.text) && "sure of itself",
      M.counts(g) && /^Not sure/.test(w.plain?.text) && "unsure", !g.slip && /\bcosts? about [\d.]+ bb/.test(t) && "a cost",
      M.counts(g) && g.score === 100 && /is a mistake here/.test(w.plain.text) && "called wrong", y.kind === "all-in" && M.counts(g) && g.score === 100 && "an all-in called right", g.grade === "mistake" && !/mistake/.test(w.plain?.text) && "not called wrong",
      /\b(?:raises?|reraises?) it (\d+)%.*\b100%/.test(w.plain?.text) && "shares",
      simple && /^(?:Not sure|More than one|\w+ is right here)\. The chart .*%/.test(w.plain?.text) && "a percentage for a new player",
    ].filter(Boolean);
    read++;
    if (no.length) bad++, console.log(`${no.join(", ")} | ${line.join(" ")} ${C.className(k)} ${y.kind} ${g.grade}: ${t.slice(0, 600)}`);
  }
}
console.log(`hands ${from} to ${i} of ${order.length}, ${read} answers read, ${bad} do not fit`);
await stopWorkers();
process.exit(bad ? 1 : 0);
