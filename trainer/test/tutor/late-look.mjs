// The built-in words under turn and river answers, over hands that were solved ahead (data/late): the question, the solver's figures worked out beside them, and what a player reads after a right
// answer, a wrong one and a wrong size. For reading by eye.
//   short.sh nice node test/tutor/late-look.mjs [hands per drill, default 8] [seed] [drill ids, flop drills too: cbet-ip,vs-cbet]
import { install, nested, rng, stopWorkers } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
const [, , n = "8", seed = "1", one] = process.argv;
Math.random = rng(+seed);
const L = (f) => import(`../../web/js/${f}.js`);
const [D, M, C, B, Y, Z, S, H] = await Promise.all(["drills", "model", "cards", "because", "why", "size-mark", "low-stakes", "habits"].map(L));
await D.flopsIn;
const pc = (x) => `${Math.round(100 * x)}%`;
const W = (l) => l.reduce((s, x) => s + x[1], 0);
const kinds = (l, d) => {
  const by = new Map();
  for (const [c, w] of l) {
    const r = C.read(C.COMBOS[c], d.board);
    const k = (d.street < 3 && r.group < 3 && r.draws.find((x) => x.k !== "backdoor")?.k) || r.cat;
    by.set(k, (by.get(k) || 0) + w);
  }
  return [...by].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, w]) => `${k} ${pc(w / W(l))}`).join(", ");
};
const HANDS = ["turn-barrel", "turn-defence", "turn-probe", "turn-again", "river-call", "river-bet", "river-catch", "river-bluff"];
for (const id of one ? one.split(",") : HANDS) {
  const avoid = new Set();
  const flops = [];
  for (let k = 0; k < +n; k++) {
    const d = await D.drill(id).make({ level: 2, avoid, flops }).catch((e) => console.log(id, e.message));
    if (!d || (d.street > 1 && !d.ready)) break; // the ready ones of this drill are used up
    avoid.add(d.sig), flops.push(C.names(d.board.slice(0, 3)));
    await D.rangeEquity(d);
    const m = await B.meet(d);
    await S.meetLow?.(d);
    console.log(`\n## ${id} ${k + 1}${d.ready ? "" : " (NOT READY)"}: ${d.title}, ${C.names(d.board)}, holds ${C.names(d.hero.cards)}, pot ${d.pot.toFixed(1)}, to call ${d.toCall || 0}. ${d.key}`);
    console.log(`   ${d.acts.map((a, i) => `${M.actLabel(a, { pot: d.pot })} ${pc(d.freq[i])} ev ${d.ev[i].toFixed(2)}`).join(" | ")}`);
    if (m) {
      console.log(`   now beats ${pc(m.beats)}, equity ${pc(m.equity)}${m.need ? `, needs ${pc(m.need)}` : ""}; they hold ${m.theirs ? kinds(m.theirs, d) : ""}${m.check ? `; after a check they bet ${pc(m.check.bets)}, we beat ${pc(m.check.beats ?? 0)} of those` : ""}`);
      for (const b of m.bets) if (b) console.log(`   ${M.actLabel(b.a, { pot: d.pot })}: folds ${pc(b.fold)} (of folds ${pc(b.better)} better: ${kinds(b.folds, d)}), stays: we beat ${pc(b.beats ?? 0)}, equity ${pc(b.eq ?? 0)} (${kinds(b.stay, d)}), raises ${pc(b.raise)}`);
    }
    const g = d.acts.map((_, i) => Z.gradeAnswer(d, i));
    const wrong = d.acts.map((_, i) => i).filter((i) => M.counts(g[i]) && g[i].score < 100);
    const kind = (i) => M.kindOf(d.acts[i]);
    const top = M.mainOf(d);
    const seen = new Set();
    for (const i of [top, ...wrong.filter((i) => Z.wrongSize(g[i])), ...wrong]) {
      const tag = Z.wrongSize(g[i]) ? "size" : i === top ? "right" : kind(i);
      if (seen.has(tag)) continue;
      seen.add(tag);
      const w = Y.why(d, i, {});
      const low = S.lowStakes(d, i, {});
      console.log(` > ${M.actLabel(d.acts[i], { pot: d.pot })} [${M.labelOf(g[i])}${Z.wrongSize(g[i]) ? ", wrong size" : ""}] ${w.plain ? w.plain.text : `(no plain) ${w.lines[w.lead ?? 0]}`}\n   REMEMBER ${w.plain?.tip ?? w.tip}\n   ${seen.size < 2 ? `NUMBERS ${w.lines.join(" / ")}` : ""}${low ? `\n   LOW ${low.same ? "(same) " : ""}${low.text}` : ""}`);
    }
  }
}
await stopWorkers();
process.exit(0);
