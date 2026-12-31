// Deals decisions with the app's own drills and writes them down with the grade of every possible answer, so that
// simulated players (players.mjs) can answer thousands of real spots without solving anything again.
//
//   [SURE_ONLY=1] FLOPS=<folder of solved flops> nice -n 15 node trainer/test/progress/deal-pool.mjs OUT.jsonl [per drill and level] [drill,drill]
//
// One line per decision: {a: the stored answer without the choice, G: [[grade, loss, close] per action], h: hard, lv: level it was dealt at}.
// A drill that finds few such spots gives up after MINUTES (3) a level. FLOPS may hold *.hands.json files too. Runs on one core. A second run adds to the file.
// TEST=<weakness,...> deals spots for re-tests instead, see below.
// SURE_ONLY deals what practice deals unless the player asks for all spots (web/js/trust.js); hands without a clear answer are left out, as there.
import fs from "node:fs";
import { nested } from "../core/shim.mjs";

globalThis.pokeyAllSpots = !process.env.SURE_ONLY;
nested.helpers = false;
nested.cores = 1;
const { drills: D, model: M, cards: C, stop } = await import("../tutor/app.mjs");
const { draw } = await import("../../web/js/util.js");
const [out, per = 60, only] = process.argv.slice(2);
const LV = { 1: [0.4, 0.9, 0.7], 2: [0.13, 0.5, 1], 3: [0.04, 0.25, 1] };

/** The generator's own measure of how hard a hand is (postHardness in drills.js), for more hands from the same place. */
function hardness(ev, acts, pot) {
  const best = {};
  acts.forEach((a, i) => (best[M.kindOf(a)] = Math.max(best[M.kindOf(a)] ?? -1e9, ev[i])));
  const [x, y] = Object.values(best).sort((a, b) => b - a);
  const gap = y === undefined ? 1 : (x - y) / Math.max(pot, 1);
  return gap < 0.003 ? 1 : gap < 0.07 ? 2 : gap < 0.2 ? 1 : 0;
}
function line(d, lv) {
  const { t, a, g, l, cl, ...rest } = M.attempt(d, 0);
  return { a: rest, G: d.acts.map((_, i) => {
    const r = M.grade(d, i);
    return [r.grade, r.loss === null ? null : Math.round(r.loss * 1000) / 1000, r.close ? 1 : 0];
  }), h: d.hard ?? null, lv, ...(weak && { weak: 1 }) };
}
/** Other hands the same player may hold here: solving the turn or river is the slow part, so its answer is used more than once. */
function more(d, lv, n) {
  const v = d.view;
  if (!d.street || d.multi || !v?.hands) return [];
  const reach = v.reach[v.player];
  const top = Math.max(...reach);
  const list = [...v.hands].filter(([c]) => reach[c] > top * 0.06);
  const hard = list.map(([, h]) => hardness(h.ev, v.acts, v.pot));
  const w = list.map(([c], i) => reach[c] * LV[lv][hard[i]]);
  const res = [];
  for (let k = 0; k < n && w.some((x) => x > 0); k++) {
    const j = draw(w);
    w[j] = 0;
    const [c, h] = list[j];
    const s = h.freq.reduce((x, y) => x + y, 0) || 1;
    res.push(line({ ...d, hero: { ...d.hero, cards: [...C.COMBOS[c]].reverse() }, freq: h.freq.map((x) => x / s), ev: h.ev, hard: hard[j] }, lv));
  }
  return res;
}

const began = Date.now();
// WEAK=1 deals only the weak hands Practice asks for in some drills (`weak` in drills.js), marked as such.
const weak = !!process.env.WEAK;
// TEST=bluff-check,... deals spots of a re-test of these weaknesses (retest.js) as practice.js looks for them, marked with the level "test": [per] that tell something, and a third as many where the habit is right.
if (process.env.TEST) {
  const { layout } = await import("../../web/js/retest.js");
  for (const id of process.env.TEST.split(",")) {
    const { drills, wants } = layout(id);
    const avoid = new Set();
    for (const [kind, most] of [["tell", +per], ["other", Math.ceil(per / 3)]]) {
      const t0 = Date.now();
      let [got, i, bad] = [0, 0, 0];
      while (got < most && bad < 6 * drills.length && Date.now() - t0 < 6e4 * (+process.env.MINUTES || 3)) {
        const x = await D.drill(drills[i++ % drills.length]).make({ level: 2, wide: false, now: true, avoid, tells: wants(kind) }).catch(() => null);
        if (!x) { bad++; continue; }
        avoid.add(x.sig);
        fs.appendFileSync(out, JSON.stringify(line(x, "test")) + "\n");
        got++;
      }
      console.log(`${id} ${kind}: ${got} in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${bad} looked for in vain`);
    }
  }
  await stop();
  process.exit(0);
}
for (const d of D.DRILLS.filter((x) => (!only || only.split(",").includes(x.id)) && (!weak || x.id === "mw-bet"))) {
  for (const lv of [2, 3, 1]) {
    let got = 0;
    let bad = 0;
    const avoid = new Set();
    const t0 = Date.now();
    while (got < +per && bad < 6 && Date.now() - t0 < 6e4 * (+process.env.MINUTES || 3)) {
      try {
        const x = await d.make({ level: lv, wide: false, now: true, avoid, fast: d.street > 1, weak });
        avoid.add(x.sig);
        const l = [line(x, lv), ...more(x, lv, d.street > 1 || d.id.includes("pots") ? 5 : 2)];
        if (process.env.SURE_ONLY) l.splice(0, l.length, ...l.filter((y) => D.isSure(y.a) && !y.G.some((g) => g[0] === "unsure")));
        got += l.length;
        if (l.length) fs.appendFileSync(out, l.map((y) => JSON.stringify(y)).join("\n") + "\n");
      } catch (e) {
        bad++;
        console.log("  ", d.id, e.message);
      }
    }
    console.log(`${d.id} level ${lv}: ${got} in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${Math.round((Date.now() - began) / 1000)} s in all`);
  }
}
await stop();
process.exit(0);
