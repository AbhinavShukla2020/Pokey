// What the cards of the players who folded in front could matter at a table of eight. The charts are made without them, at any table, so
// same.test.mjs cannot show it. This is an estimate, not a solution. It answers one question: how much does the big blind's equity against
// an open change once the opener's cards are drawn from a deck that two folded hands were taken out of?
//   node --test trainer/test/eight/folded.test.mjs          a few hands of every kind, some seconds
//   ALL=1 node --test trainer/test/eight/folded.test.mjs    all 169 hands, minutes; prints the figures
// Assumed: eight players, 100 bb, an open to 2.5. The two extra players fold just as the chart of their seat says, and each is looked at
// alone (that they cannot both hold the same card is left out). The opener's range stays the one of the chart. Equity is a showdown with
// no more bets: how the best play would change is not measured, nor what the players between the opener and the big blind folded, which
// six-handed charts leave out as well.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";
install({ data: { ...(process.env.PREFLOP && { "preflop.bin": process.env.PREFLOP }), ...(process.env.ENGINE && { "engine.wasm": process.env.ENGINE }) } });
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const [E, C] = await Promise.all(["engine", "cards"].map((f) => import(`../../web/js/${f}.js`)));
after(stopWorkers);

const f = (k) => Array(k).fill("f");
/** How often each pair of cards folds as the first to act, after `line`. */
const folds = async (line) => {
  const p = await E.preflop(line, { players: 8 });
  const i = p.acts.findIndex((a) => a.t === "f");
  return C.COMBOS.map((_, c) => p.grid[C.CLASS[c]]?.[i] ?? 0);
};
const extra = [await folds([]), await folds(["f"])];
/** How likely both extra players fold when the cards in `dead` are elsewhere. */
const bothFold = (dead) => extra.reduce((x, w) => {
  let [sum, n] = [0, 0];
  C.COMBOS.forEach((c, i) => dead.includes(c[0]) || dead.includes(c[1]) || ((sum += w[i]), n++));
  return (x * sum) / n;
}, 1);

test("the folded cards move the big blind's equity by a fraction of a percent, against every opener", async () => {
  const some = new Set(["AA", "TT", "55", "AKs", "AJo", "A5s", "KQs", "K8o", "QTo", "T9s", "86s", "72o"]);
  const hands = [...Array(169).keys()].filter((k) => process.env.ALL || some.has(C.className(k)));
  assert.ok(hands.length >= some.size);
  for (const [i, who] of ["lojack", "hijack", "cutoff", "button"].entries()) {
    const p = await E.preflop([...f(i + 2), "r2.5", ...f(4 - i)], { players: 8 });
    const { reach } = p.seats[i + 4];
    let [worst, sum, name] = [0, 0, ""];
    for (const k of hands) {
      const hero = C.classCombos(k)[0];
      const mine = C.COMBOS[hero];
      const plain = [];
      C.COMBOS.forEach((c, x) => reach[C.CLASS[x]] > 1e-3 && !c.some((y) => mine.includes(y)) && plain.push([x, reach[C.CLASS[x]]]));
      const real = plain.map(([x, w]) => [x, w * bothFold([...mine, ...C.COMBOS[x]])]);
      const top = Math.max(...real.map((x) => x[1]));
      const [a, b] = await Promise.all([plain, real.map(([x, w]) => [x, w / top])].map((r) => E.equity({ a: [[hero, 1]], b: r })));
      const d = 100 * (b.equity - a.equity);
      sum += Math.abs(d);
      if (Math.abs(d) > Math.abs(worst)) [worst, name] = [d, C.className(k)];
    }
    console.log(`     ${who} opens: ${(sum / hands.length).toFixed(3)} percentage points on average, at most ${worst.toFixed(3)} (${name}), ${hands.length} hands`);
    assert.ok(worst !== 0 && Math.abs(worst) < 0.4, `${who}: ${name} moves by ${worst.toFixed(3)}`);
  }
});

test("after two folds the others hold an ace a little more often, and not by much", () => {
  let [all, aces, w, wAces] = [0, 0, 0, 0];
  C.COMBOS.forEach((c, x) => {
    const p = bothFold(c);
    const ace = C.className(C.CLASS[x])[0] === "A";
    all++, (w += p);
    if (ace) aces++, (wAces += p);
  });
  const [before, now] = [(100 * aces) / all, (100 * wAces) / w];
  console.log(`     an ace: ${before.toFixed(2)}% of hands without the folds, ${now.toFixed(2)}% after them`);
  assert.ok(now > before && now - before < 1);
});
