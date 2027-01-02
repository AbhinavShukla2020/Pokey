// How low the best simple habit can be kept on Hard: every hard hand first in once, and as good a choice of other hands beside them as a search finds.
//   nice -n 15 node bot/eval/choosing/hard-bound.mjs     With "slips", folds that cost next to nothing by our own values and that people like to play are let in as well.
const at = (f) => import(new URL(`../../../trainer/${f}`, import.meta.url));
const { install, stopWorkers } = await at("test/core/shim.mjs");
install();
globalThis.pokeyAllSpots = false;
const D = await at("web/js/drills.js");
const { sorted, PRE_HABITS } = await at("web/js/choose.js");
const { className, COMBOS, classCombos } = await at("web/js/cards.js");
await D.listsIn;
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pages = (await D.bookOfPre(6)).filter((p) => !p.to);
const names = PRE_HABITS(pages[0].hands.find((l) => l?.clear).marks).map((h) => h.id);
const liked = (q) => PRE_HABITS(q.l.marks).slice(1, 9).filter((h) => h.id !== "raises any two" && h.play(COMBOS[classCombos(q.k)[0]], q.page.seat) === "raise").length;
for (const slips of [false, true]) {
  const all = sorted(pages);
  const must = all.filter((q) => q.kind === "trap" && !q.l.slip);
  const rest = all.filter((q) => !must.includes(q) && (!q.l.slip ? q.l.best === "fold" || !q.l.trivial : slips && q.l.best === "fold" && liked(q) > 0));
  for (const n of [54, 60, 80]) {
    let best = null;
    for (let go = 0; go < 6; go++) {
      const set = [...rest].sort(() => rnd() - 0.5).slice(0, n - must.length);
      const sums = names.map((_, h) => [...must, ...set].filter((q) => q.by[h] === true).length);
      // The worst counts; what the others have only breaks ties.
      const cost = (s) => Math.max(...s) + s.reduce((a, x) => a + Math.exp((x - n * 0.6) / 2), 0) / 50;
      let c = cost(sums);
      for (let i = 0; i < 40000; i++) {
        const [a, q] = [Math.floor(rnd() * set.length), rest[Math.floor(rnd() * rest.length)]];
        if (set.includes(q)) continue;
        const s = sums.map((x, h) => x - (set[a].by[h] === true) + (q.by[h] === true));
        const d = cost(s);
        if (d <= c + 0.05 * (1 - i / 40000)) { set[a] = q; c = d; s.forEach((x, h) => (sums[h] = x)); }
      }
      if (!best || Math.max(...sums) < best.m) best = { m: Math.max(...sums), sums: [...sums], set: [...set] };
    }
    const top = names.map((id, h) => [best.sums[h] / n, id]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([x, id]) => `${(100 * x).toFixed(0)}% ${id}`).join(" · ");
    console.log(`${slips ? "with small slips" : "without slips"}, ${n} questions: ${top} | folds ${best.set.filter((q) => q.l.best === "fold").length}, nobody tempted ${best.set.filter((q) => q.l.best === "fold" && !liked(q)).length}`);
    if (n === 54) console.log("   folds: " + best.set.filter((q) => q.l.best === "fold").map((q) => q.page.seat + " " + className(q.k) + (q.l.slip ? "*" : "")).join(", "));
  }
}
await stopWorkers();
process.exit(0);
