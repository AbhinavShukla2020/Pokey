// First in, for opens.py (../CALL-SOURCES.md, "First in"): what comes after an open to 2.5 bb, by each source's own chart.   node ways.mjs DATA > ways.json      DATA: bot/data of the main checkout, read only. Solves nothing.
// {seat: {ways: {source: {hand: {ff, bb, one, more, "3b:SEAT"}}}, answer: {"3b:SEAT": {hand: [fold, call, raise]}}, grades: {hand: {raise, fold}}}}
//   ff: all fold. bb: only the big blind calls. one: one other caller. more: two callers or a raise after a call. 3b: the first who does not fold raises.
//   answer: what our own opener does against that raise when the others fold. The hand's own two cards are taken out of every other hand; cards the others take from each other are not.
import { B, C, D, M, O, S, charts } from "./charts.mjs";
// LEFT[h][k]: how many hands of class k are left when one holds a hand of class h
const of = C.COMBOS.map((c) => C.classOf(...c));
const LEFT = Array.from({ length: 169 }, (_, h) => {
  const [a, b] = C.COMBOS[of.indexOf(h)], n = new Array(169).fill(0);
  C.COMBOS.forEach((c, i) => { if (!c.includes(a) && !c.includes(b)) n[of[i]]++; });
  return n;
});
const meet = (rows, h) => {
  const o = [0, 0, 0];
  for (let k = 0; k < 169; k++) { const q = rows[k] || [1, 0, 0]; for (const j of [0, 1, 2]) o[j] += (LEFT[h][k] * q[j]) / 1225; }
  return o;
};
const SEATS = ["UTG", "HJ", "CO", "BTN", "SB", "BB"];
const out = {};
for (const at of [0, 1, 2, 3]) {
  const first = [...Array(at).fill("f"), "r2.5"];
  const t = (out[SEATS[at]] = { ways: {}, answer: {}, grades: {}, lacking: {} });
  for (const [name, chart] of Object.entries(charts)) {
    const by = (t.ways[name] = Object.fromEntries(Array.from({ length: 169 }, (_, h) => [C.className(h), {}])));
    const walk = (line, callers, p) => {
      const seat = SEATS[line.length];
      if (!seat) {
        const way = !callers.length ? "ff" : callers.length > 1 ? "more" : callers[0] === "BB" ? "bb" : "one";
        p.forEach((x, h) => { const r = by[C.className(h)]; r[way] = (r[way] || 0) + x; });
        return;
      }
      const c = chart(line);
      // Nothing there, which happens only behind a caller: the ones left to act fold. What that touches is counted.
      if (!c) { t.lacking[name] = (t.lacking[name] || 0) + sum(p) / 169; if (!callers.length) throw new Error(`${name} has no chart after ${line}`); }
      const q = p.map((_, h) => (c ? meet(c.rows, h) : [1, 0, 0]));
      const r3 = callers.length ? "more" : "3b:" + seat;
      p.forEach((x, h) => { const r = by[C.className(h)]; r[r3] = (r[r3] || 0) + x * q[h][2]; });
      walk([...line, "f"], callers, p.map((x, h) => x * q[h][0]));
      if (callers.length < 2) walk([...line, "c"], [...callers, seat], p.map((x, h) => x * q[h][1]));
      else p.forEach((x, h) => (by[C.className(h)].more += x * q[h][1]));
    };
    walk(first, [], new Array(169).fill(1));
  }
  for (let i = at + 1; i < 6; i++) {
    const line = [...first, ...Array(i - at - 1).fill("f")];
    const up = charts.app(line).up;
    const a = charts.app([...line, up, ...Array(5 - i).fill("f")]);
    if (!a) throw new Error(`no answer to ${[...line, up]}`);
    t.answer["3b:" + SEATS[i]] = Object.fromEntries(a.rows.map((q, h) => [C.className(h), q || [1, 0, 0]]));
  }
  const line = Array(at).fill("f"), pf = await S.openingChart(line, {});
  for (let k = 0; k < 169; k++) {
    const d = pf.grid[k] && (await D.preflopSpot(pf, line, 100, C.COMBOS[of.indexOf(k)], "count"));
    if (!d) continue;
    const r = (t.grades[C.className(k)] = { raise: 0, fold: 0 });
    for (const x of M.byKind(d)) { const g = M.grade(d, x.i, { simple: true }); r[x.kind] = !M.counts(g) ? 0 : g.score === 100 ? 1 : -1; }
  }
}
console.log(JSON.stringify(out));
process.exit(0);
