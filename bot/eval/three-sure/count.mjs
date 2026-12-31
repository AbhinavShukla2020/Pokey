// The verdict of ../THREE-SURE.md:   node count.mjs DIR      DIR/<app|dec23|next|night4>.out.json from examples/riverranges.rs
import fs from "node:fs";
const T = new URL("../../../trainer/", import.meta.url).href;
globalThis.pokeyAllSpots = true;
const { load, stop } = await import(T + "test/tutor/app.mjs");
const [L, M, MW, C, R] = await Promise.all(["multiway-lib", "model", "multiway", "cards", "multiway-read"].map((f) => load(`${f}.js`)));
await MW.pots;
const RIVERS = ["btn-sb-bb-9s8s6d", "btn-sb-bb-Kd8c5h", "co-btn-bb-Kd8c5h", "utg-btn-bb-Kd8c5h"];
const pc = (x) => (100 * x).toFixed(2);
const seen = {};
for (const src of ["app", "dec23", "next", "night4"]) {
  const got = JSON.parse(fs.readFileSync(`${process.argv[2]}/${src}.out.json`));
  for (const id of RIVERS) {
    const pot = await L.openPot(id);
    const s = pot.streets.find((x) => x.cards.length === 5);
    const by = new Map(got[id].nodes.map((n) => [n.path.join("."), n]));
    const o = { all: 0, graded: 0, turned: 0, large: 0, wrong: 0, false_: 0, right: 0, badRight: 0, places: 0, unknown: 0 };
    for (const x of s.nodes) {
      if (x.in.reduce((t, q) => t + q, 0) < 3 || x.acts.length < 2 || x.odds < 0.01) continue;
      const v = pot.node(s.k, x.s).priced();
      if (v.doubt === null || !(v.toCall > 0) || R.scene(v).ups < 1) continue;
      const n = by.get(v.path.join("."));
      if (!n || n.seat !== pot.seats[v.p] || n.acts.length !== v.acts.length || n.acts.some((a, i) => a[0].toLowerCase() !== (v.acts[i].t === "b" ? "r" : v.acts[i].t === "x" ? "c" : v.acts[i].t))) throw new Error(`${id} ${v.key}: another tree`);
      o.places++;
      const at = new Map(n.hands.map((c, i) => [c, i]));
      const kinds = [...new Set(v.acts.map(M.kindOf))];
      const reach = v.reach[v.p];
      const total = [...v.hands].reduce((t, [c]) => t + reach[c], 0);
      for (const [c, y] of v.hands) {
        if (!(reach[c] > 0)) continue;
        const d = MW.decision(v, [...C.COMBOS[c]].reverse());
        const w = (x.odds * reach[c]) / total / kinds.length;
        const h = at.get(c);
        const f = h === undefined ? [] : n.freq[h];
        const known = f.length && n.ev[h].every(Number.isFinite);
        const best = known && Math.max(...n.ev[h]);
        for (const k of kinds) {
          const mine = v.acts.map((a, i) => i).filter((i) => M.kindOf(v.acts[i]) === k);
          const g = M.grade(d, mine[0], { simple: true });
          o.all += w;
          if (!M.counts(g)) continue;
          if (!known) { o.unknown += w; continue; }
          o.graded += w;
          const share = (q) => q.reduce((t, i) => t + f[i], 0);
          const cost = (best - Math.max(...mine.map((i) => n.ev[h][i]))) / v.pot;
          const other = Math.max(...kinds.filter((z) => z !== k).map((z) => share(v.acts.map((a, i) => i).filter((i) => M.kindOf(v.acts[i]) === z))));
          const fine = share(mine) >= 0.15 || share(mine) >= other || cost < 0.005;
          const says = g.score === 100;
          says ? (o.right += w) : (o.wrong += w);
          if (says === fine) continue;
          o.turned += w;
          says ? (o.badRight += w) : (o.false_ += w);
          // What the mistaken word costs: a play called right that loses this much, or one called wrong by this much that is fine.
          if ((says ? cost : (Math.max(...y.ev) - Math.max(...mine.map((i) => y.ev[i]))) / v.pot) >= 0.025) o.large += w;
        }
      }
    }
    const r = { turned: o.turned / o.graded, large: o.large / o.graded, false_: o.false_ / o.wrong, graded: (o.graded + o.unknown) / o.all };
    (seen[src] ??= []).push(r);
    console.log(src.padEnd(7), id.padEnd(20), `${o.places} places, graded ${pc(r.graded)}%, turned ${pc(r.turned)}, large ${pc(r.large)}, "wrong" false ${pc(r.false_)}, "right" false ${pc(o.badRight / o.right)}, unknown ${pc(o.unknown / o.all)}; gain left ${got[id].gain.map((z) => z.toFixed(2)).join("/")}`);
  }
}
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
for (const src of ["app", "dec23", "next", "night4"]) console.log(src.padEnd(7), "all four:", ["turned", "large", "false_"].map((k) => `${k} ${pc(mean(seen[src].map((r) => r[k])))}`).join(", "));
for (const k of ["turned", "large", "false_"]) {
  const per = RIVERS.map((_, i) => mean(["dec23", "next", "night4"].map((s) => seen[s][i][k])));
  const se = Math.sqrt(per.reduce((t, x) => t + (x - mean(per)) ** 2, 0) / 3 / 4);
  console.log(`mean of the three sources, ${k}: ${pc(mean(per))} +- ${pc(se)}   (limit ${{ turned: 1.5, large: 0.3, false_: 10 }[k]})   by river ${per.map(pc).join(" / ")}`);
}
stop();
process.exit();
