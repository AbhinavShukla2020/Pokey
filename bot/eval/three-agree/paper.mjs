// What agreement between sets of ranges would have done on the four rivers of ../THREE-SURE.md:   node paper.mjs DIR      DIR/<app|dec23|next|night4>.{json,out.json} from three-sure/jobs.mjs and examples/riverranges.rs
// These rivers are judged already, so this may choose a rule and proves nothing. Each source is left out in turn and judges the grades that the app and the two others agree on. See ../THREE-AGREE.md.
import fs from "node:fs";
const T = new URL("../../../trainer/", import.meta.url).href;
globalThis.pokeyAllSpots = true;
const { load, stop } = await import(T + "test/tutor/app.mjs");
const [L, M, MW, C, R] = await Promise.all(["multiway-lib", "model", "multiway", "cards", "multiway-read"].map((f) => load(`${f}.js`)));
await MW.pots;
const RIVERS = ["btn-sb-bb-9s8s6d", "btn-sb-bb-Kd8c5h", "co-btn-bb-Kd8c5h", "utg-btn-bb-Kd8c5h"];
const SRC = ["dec23", "next", "night4"];
const sum = (l) => l.reduce((a, b) => a + b, 0);
const mean = (l) => sum(l) / l.length;
const pc = (x) => (100 * x).toFixed(2).padStart(6);
const read = (f) => JSON.parse(fs.readFileSync(`${process.argv[2]}/${f}.json`));
const out = Object.fromEntries(["app", ...SRC].map((s) => [s, read(`${s}.out`)]));
// Every grade: what the app says and, for each solve, how often the play is made and how far it is behind.
const rows = {};
for (const id of RIVERS) {
  const pot = await L.openPot(id);
  const s = pot.streets.find((x) => x.cards.length === 5);
  const list = (rows[id] = []);
  const at = Object.fromEntries(Object.entries(out).map(([k, o]) => [k, new Map(o[id].nodes.map((n) => [n.path.join("."), n]))]));
  for (const x of s.nodes) {
    if (sum(x.in) < 3 || x.acts.length < 2 || x.odds < 0.01) continue;
    const v = pot.node(s.k, x.s).priced();
    if (v.doubt === null) continue;
    const faced = v.toCall > 0 && R.scene(v).ups >= 1;
    const kinds = [...new Set(v.acts.map(M.kindOf))];
    const reach = v.reach[v.p];
    const total = sum([...v.hands].map(([c]) => reach[c]));
    const nodes = Object.fromEntries(Object.keys(out).map((k) => [k, at[k].get(v.path.join("."))]));
    const where = Object.fromEntries(Object.entries(nodes).map(([k, n]) => [k, new Map(n.hands.map((c, i) => [c, i]))]));
    for (const [c, y] of v.hands) {
      if (!(reach[c] > 0)) continue;
      const d = MW.decision(v, [...C.COMBOS[c]].reverse());
      const shown = (z) => sum(v.acts.map((a, i) => (M.kindOf(a) === z ? y.freq[i] : 0)));
      const fav = kinds.reduce((a, b) => (shown(b) > shown(a) ? b : a));
      for (const k of kinds) {
        const mine = v.acts.map((_, i) => i).filter((i) => M.kindOf(v.acts[i]) === k);
        const g = M.grade(d, mine[0], { simple: true });
        const loss = (ev) => (Math.max(...ev) - Math.max(...mine.map((i) => ev[i]))) / v.pot;
        const by = {};
        for (const q in nodes) {
          const [n, h] = [nodes[q], where[q].get(c)];
          if (h === undefined || !n.freq[h].length || !n.ev[h].every(Number.isFinite)) continue;
          const share = (z) => sum(v.acts.map((a, i) => (M.kindOf(a) === z ? n.freq[h][i] : 0)));
          by[q] = { f: share(k), top: share(k) >= Math.max(...kinds.filter((z) => z !== k).map(share)), cost: loss(n.ev[h]) };
        }
        list.push({ fav: fav === k, faced, p: v.p, w: (x.odds * reach[c]) / total / kinds.length, says: M.counts(g) ? g.score === 100 : null, own: loss(y.ev), by, k });
      }
    }
  }
}
const fine = (b) => b.f >= 0.15 || b.top || b.cost < 0.005;
/** One rule on one river: the voters, how far behind "wrong" must be in all of them, and the judge. */
function count(l, voters, margin, judge) {
  const o = { all: 0, graded: 0, turned: 0, large: 0, wrong: 0, false_: 0, sure: 0, solver: 0, fav: 0 };
  for (const r of l) {
    o.all += r.w;
    if (r.fav) o.fav += r.w;
    if (r.says !== null && voters.every((q) => r.by[q] && (r.says ? fine(r.by[q]) : !fine(r.by[q]) && r.by[q].cost >= margin)) && (r.says || r.own >= margin)) {
      const b = r.by[judge];
      o.graded += r.w;
      if (r.fav) o.solver += r.w;
      if (!b) continue;
      o.sure += r.w;
      if (!r.says) o.wrong += r.w;
      if (r.says === fine(b)) continue;
      o.turned += r.w;
      if (!r.says) o.false_ += r.w;
      if ((r.says ? b.cost : r.own) >= 0.025) o.large += r.w;
    }
  }
  return { turned: o.turned / o.sure, large: o.large / o.sure, false_: o.false_ / o.wrong, graded: o.graded / o.all, solver: o.solver / o.fav };
}
const show = (name, per) => {
  const m = (k) => per.map((r) => r[k]);
  const se = (k) => Math.sqrt(sum(m(k).map((x) => (x - mean(m(k))) ** 2)) / (per.length - 1) / per.length);
  console.log(name.padEnd(46), `turned ${pc(mean(m("turned")))} +- ${pc(se("turned"))} | large ${pc(mean(m("large")))} +- ${pc(se("large"))} | "wrong" false ${pc(mean(m("false_")))} | graded ${pc(mean(m("graded")))} | favourite graded ${pc(mean(m("solver")))} | turned by river ${m("turned").map(pc).join("")}`);
};
for (const faced of [true, false]) {
  console.log(faced ? "\nFacing a bet" : "\nNo bet yet");
  const of = (id) => rows[id].filter((r) => r.faced === faced);
  show("noise: today's grades, own ranges solved longer", RIVERS.map((id) => count(of(id), [], 0, "app")));
  for (const j of SRC) show(`today's grades, judged by ${j}`, RIVERS.map((id) => count(of(id), [], 0, j)));
  for (const m of [0, 0.03, 0.06, 0.1]) {
    show(`loss alone at least ${m * 100}%, mean of the judges`, RIVERS.map((id) => { const q = SRC.map((j) => count(of(id), [], m, j)); return Object.fromEntries(["turned", "large", "false_", "graded", "solver"].map((k) => [k, mean(q.map((z) => z[k]))])); }));
    for (const j of SRC) show(`all others agree, margin ${m * 100}%, judged by ${j}`, RIVERS.map((id) => count(of(id), ["app", ...SRC.filter((s) => s !== j)], m, j)));
    show(`all others agree, margin ${m * 100}%, mean`, RIVERS.map((id) => { const q = SRC.map((j) => count(of(id), ["app", ...SRC.filter((s) => s !== j)], m, j)); return Object.fromEntries(["turned", "large", "false_", "graded", "solver"].map((k) => [k, mean(q.map((z) => z[k]))])); }));
  }
}
// Which player's range is how far from ours on the river, and whose decisions turn.
console.log("\nShared with our own range on the river, %, by seat; then how often a grade facing a bet turns, by the play");
for (const j of SRC) {
  const [a, b] = [read("app"), read(j)];
  console.log(j.padEnd(7), RIVERS.map((id) => { const [x, y] = [a, b].map((l) => l.find((q) => q.name === id)); return `${id}: ` + Object.keys(x.ranges).map((seat) => { const [p, q] = [x, y].map((z) => { const t = sum(z.ranges[seat]); return z.ranges[seat].map((u) => u / t); }); return `${seat}=${Math.round(100 * sum(p.map((u, i) => Math.min(u, q[i]))))}`; }).join(" "); }).join("  "));
}
for (const k of ["fold", "call", "raise", "f", "c", "r"]) for (const says of [true, false]) {
  const l = RIVERS.flatMap((id) => rows[id]).filter((r) => r.faced && r.k === k && r.says === says);
  if (l.length) console.log(k.padEnd(6), says ? "right" : "wrong", SRC.map((j) => { const q = l.filter((r) => r.by[j]); return `${j} ${pc(sum(q.filter((r) => says !== fine(r.by[j])).map((r) => r.w)) / sum(q.map((r) => r.w)))}`; }).join("  "), `of all grades ${pc(sum(l.map((r) => r.w)) / sum(RIVERS.flatMap((id) => rows[id]).filter((r) => r.faced && r.says !== null).map((r) => r.w)))}`);
}
stop();
process.exit();
