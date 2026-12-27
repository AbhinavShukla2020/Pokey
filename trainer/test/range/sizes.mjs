// What whole ranges painted by rules of thumb lose, to set the lines of LEVELS in range-score.js: FLOPS=<folder with id.bin and index.json> node trainer/test/range/sizes.mjs [flops]
import { library } from "./flops.mjs";
const { list, base } = await library(process.env.FLOPS);
const { lineup, judge, blind, spotsOf, telling } = await import("../../web/js/range-score.js");
const { RARE, isAggro } = await import("../../web/js/model.js");
const { stopWorkers } = await import("../core/shim.mjs");
const many = +process.argv[2] || 40;
const pool = list.filter((x) => x.w > 0);
const all = {};
let dealt = 0;
const put = (s, k, v) => (all[`${s.facing ? "facing a bet" : "no bet yet"}, ${k}`] ||= []).push(v);
for (let n = 0; n < many; n++) {
  const e = pool[(n * 37) % pool.length];
  for (const s of spotsOf(e, RARE)) {
    const l = lineup(await base(e, s.steps));
    const by = {};
    for (const x of l.hands) (by[x.kind] ||= []).push(x);
    const [groups, typical, exact] = [{}, {}, {}];
    const up = l.acts.findIndex(isAggro);
    for (const [k, xs] of Object.entries(by)) {
      const best = l.acts.map((_, i) => xs.reduce((t, x) => t + x.w * x.marks[i].loss, 0));
      const good = best.indexOf(Math.min(...best));
      // Bet or raise good hands and draws, call middling ones, give up the rest.
      const rule = /big|set|two|over|^top$|flush|straight/.test(k) ? up : s.facing && /topweak|mid|low|gut/.test(k) ? 1 : l.rest;
      for (const x of xs) (groups[x.c] = good), (typical[x.c] = rule), (exact[x.c] = x.freq.indexOf(Math.max(...x.freq)));
    }
    if (!telling(l)) continue;
    dealt++;
    put(s, "blind", blind(l).lost), put(s, "groups", judge(l, groups).lost), put(s, "typical", judge(l, typical).lost), put(s, "exact", judge(l, exact).lost);
  }
}
console.log(`${dealt} decisions`);
for (const [k, v] of Object.entries(all).sort()) {
  v.sort((a, b) => a - b);
  console.log(k.padEnd(24), v.length, [0.1, 0.25, 0.5, 0.75, 0.9].map((q) => (100 * v[Math.floor(q * v.length)]).toFixed(2) + "%").join(" "));
}
await stopWorkers();
