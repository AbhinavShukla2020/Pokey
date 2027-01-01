// Which grades before the flop rest on our chart alone?   node alone.mjs CHARTS      (CHARTS as in count.mjs)      For every kind of line at six seats, 100 bb: how many plays have a grade, how many of those a measured
// value behind them, and how often the other trainings turn the rest. It decides nothing.
const T = new URL("../../../trainer/", import.meta.url).href;
globalThis.pokeyAllSpots = true;
const shim = await import(T + "test/core/shim.mjs");
const { load, stop } = await import(T + "test/tutor/app.mjs");
const [S, M, P, C, O, B, TR, E] = await Promise.all(["seats", "model", "preflop-why", "cards", "close-opens", "bb-exact", "trust", "engine"].map((f) => load(f + ".js")));
await B.loadBB();
const JUDGES = ["long", "dec23", "s102", "s103", "next"];
const raw = {};
for (const k of JUDGES) (shim.install({ data: { "preflop.bin": `${process.argv[2]}/${k}.bin` } }), (raw[k] = shim.rawEngine()));
shim.install();
const sum = (l) => l.reduce((a, b) => a + b, 0);
const kinds = ["fold", "check", "call", "raise"];
const rows = {};
const add = async (name, l, line, { stack = 100 } = {}) => {
  const pf = await S.openingChart(line, { players: 6, stack });
  if (!pf?.known || !pf.grid || pf.over) return;
  const other = JUDGES.map((k) => raw[k]({ op: "preflop", line, players: 6, stack }));
  const o = (rows[name] ??= { lines: 0, sure: 0, w: 0, plays: 0, graded: 0, measured: 0, wrong: 0, alone: 0, turned: 0, aloneWrong: 0, wrongTurned: 0 });
  o.lines++;
  o.sure += TR.sureLine(line, { n: 6, stack });
  const one = Object.fromEntries(Object.keys(o).map((k) => [k, 0]));
  const reach = pf.seats[pf.seat].reach;
  for (let k = 0; k < 169; k++) {
    const w = reach[k] * C.classSize(k);
    if (!(w > 0.05) || !pf.grid[k]) continue;
    const d = await P.weigh(M.preflopDecision(pf, line, C.COMBOS[C.COMBOS.findIndex((c) => C.classOf(...c) === k)], { stackSize: stack }));
    const known = O.openOf(d) || B.recordOf(d);
    for (const g of M.byKind(d)) {
      const m = M.grade(d, g.i, { simple: true });
      one.plays += w;
      if (!M.counts(m)) continue;
      one.graded += w;
      one.wrong += w * (m.score < 100);
      if (known || B.threeBetOf(d, g.i)) { one.measured += w; continue; }
      one.alone += w;
      one.aloneWrong += w * (m.score < 100);
      const turns = other.map((p) => {
        const q = p.grid?.[k];
        if (!p.known || !q || !(sum(q) > 0.9)) return null;
        const by = Object.fromEntries(kinds.map((x) => [x, 0]));
        p.acts.forEach((a, i) => (by[M.kindOf(a)] += q[i]));
        const fav = by[g.kind] >= Math.max(...Object.values(by)) - 1e-6;
        return m.score === 100 ? by[g.kind] < 0.15 && !fav : by[g.kind] >= 0.15;
      }).filter((x) => x !== null);
      const t = turns.length ? sum(turns.map(Number)) / turns.length : 0;
      one.turned += w * t;
      one.wrongTurned += w * t * (m.score < 100);
    }
  }
  if (one.plays) for (const k in one) if (!["lines", "sure", "w"].includes(k)) o[k] += ((l.w || 1) * one[k]) / one.plays;
  o.w += l.w || 1;
};
for (const l of S.linesOf(6)) {
  const line = [];
  for (const t of l.line) {
    if (t !== "R") { line.push(t); continue; }
    const a = (await E.preflop(line)).acts?.find((x) => x.t === "r" && !x.allin);
    line.push("r" + (a ? a.to : 2.5));
  }
  const late = l.spot === "vs_open" ? (l.hero === 5 ? "one raise, big blind" : "one raise, other seats") : l.spot === "rfi" ? (l.line.length === 4 ? "first in, small blind" : "first in") : l.spot;
  await add(late + (l.spot === "vs_3bet" ? (TR.checkedThree(line) ? " (the two measured)" : " (others)") : ""), l, line);
  if (l.spot === "vs_open") await add(`raise to 4.5 bb, ${l.hero === 5 ? "big blind" : "other seats"}`, l, line.map((t) => (t[0] === "r" ? "r4.5" : t)));
  if (["rfi", "vs_open", "vs_3bet", "bvb"].includes(l.spot)) for (const stack of [20, 40, 60, 150]) await add(`${stack} bb: openings, defences, 3-bets`, l, line, { stack });
}
for (const [k, o] of Object.entries(rows)) {
  const p = (a, b) => (b ? ((100 * a) / b).toFixed(1) : "-").padStart(5);
  console.log(k.padEnd(38), `lines ${String(o.lines).padStart(3)}, for an ordinary player ${String(o.sure).padStart(2)} | graded ${p(o.graded, o.w)}% | of those measured ${p(o.measured, o.graded)}% | of the rest turned by the others ${p(o.turned, o.alone)}%, of its "wrong" ${p(o.wrongTurned, o.aloneWrong)}%`);
}
await stop();
process.exit(0);
