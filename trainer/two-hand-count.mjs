// How simple players do on the questions with two hands (two-flop.js): bot/eval/HARD-LATE.md. Prints a table, writes nothing.
//   node trainer/two-hand-count.mjs SEED N [VISIT] [QUESTIONS]   N of each kind; VISIT: how many one visit has before the counts of the mix start again (0: never); QUESTIONS: only these, as in ASKS
import { install, nested, rng, stopWorkers } from "./test/core/shim.mjs";
const [, , seed, n = 100, visit = 0, only] = process.argv;
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
Math.random = rng(+seed);
const [D, T, C] = await Promise.all(["drills", "two-flop", "cards"].map((x) => import(`./web/js/${x}.js`)));
await D.flopsIn;
const pct = (x, y) => `${Math.round((100 * x) / (y || 1))}% of ${y}`;
for (const id of ["vs-cbet", "vs-raise", "turn-probe", "turn-barrel"]) {
  const asks = T.asksOf(id).filter((a) => !only || only.split(",").includes(a));
  const by = Object.fromEntries(asks.map((a) => [a, []]));
  const ms = [];
  let [none, count, flops] = [0, {}, []];
  for (let i = 0; asks.some((a) => by[a].length < +n) && i < n * 5; i++) {
    if (+visit && i % visit === 0) [count, flops] = [{}, []];
    const t = Date.now();
    const q = await T.flopQuestion(D.drill(id), { count, flops: flops.slice(-8) });
    ms.push(Date.now() - t);
    if (!q) none++;
    else if (flops.push(q.flop) && by[q.about.ask]?.length < +n) by[q.about.ask].push(q);
  }
  ms.sort((a, b) => a - b);
  for (const [ask, l] of Object.entries(by)) {
    const v = {};
    for (const q of l) for (const [k, x] of Object.entries(q.about.votes)) if ((v[k] ??= [0, 0], x)) v[k][x > 0 ? 0 : 1]++;
    const codes = {};
    for (const q of l) ((k) => (codes[k] = (codes[k] || 0) + 1))(`${q.about.code} ${q.about.hard ? "hard" : "easier"}`);
    const pairs = new Set(l.map((q) => `${C.names(q.board)}${[...q.hands].sort()}`));
    const boards = new Set(l.map((q) => q.d.key.split("|")[1] + C.names(q.board).replace(/[cdhs]/g, "")));
    console.log(`${ask}: ${l.length} asked, ${l.filter((q) => q.about.hard).length} hard, ${pairs.size} pairs on ${boards.size} boards, none ${none}, ms ${ms[ms.length >> 1]} (95%: ${ms[Math.floor(ms.length * 0.95)]})`);
    console.log(`  ${Object.entries(v).map(([k, [r, w]]) => `${k} ${pct(r, r + w)}`).join(", ")}\n  ${Object.entries(codes).map(([k, x]) => `${k} ${x}`).join(", ")}`);
    if (only) for (const q of l.slice(0, 10)) console.log(`   ${q.about.hard ? "HARD" : "easier"} ${C.names(q.board)} ${q.title} | ${q.hands[q.right]} over ${q.hands[1 - q.right]} | ${q.after.join(" ")}`);
  }
}
await stopWorkers();
process.exit(0);
