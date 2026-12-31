// The raiser's bets by kind of flop, over all pots where the raiser has the same part: the 3-bettor who acts last, the raiser who acts first, and so on. No page.
//
//   groupsOf(rows)      [{id, name, who, foe, pots: [{x, rows}], thin: pots with too few flops}]; `rows` from rowsOf() in flop-find.js
//   kindsIn(group)      [{title, kinds: [{key, name, pots: [{x, n, f, folds} | {x, n, few: true}], f, lo, hi, folds, of}]}]; f, lo, hi and folds are null with fewer than POTS pots
//
// A pot takes part from FLOPS flops on, and in a line of the table with LEAST flops of the kind. LEAST was measured in December 2026: for eight pots with 114 to 582 flops the
// average of a kind was taken once from the 33, 24 or 12 flops that the small pots have, and once from all. With 6 or more the two were never 10 points apart (136 pairs, nine of
// ten within 8 with 6 or 7 flops); with 3 to 5 they were in 12 of 67. Pots count alike, and a flop inside a pot as often as it is dealt.
import { FACETS } from "./flop-kinds.js";
import { sum } from "./util.js";

export const FLOPS = 20;
export const LEAST = 6;
export const POTS = 3;

const GROUPS = [
  ["3-bet pot", 1, "3-bettor last", "3-bet pots, the 3-bettor acts last", "the 3-bettor"], ["3-bet pot", 0, "3-bettor first", "3-bet pots, the 3-bettor acts first", "the 3-bettor"],
  ["raised pot", 1, "Raiser last", "Raised pots, the raiser acts last", "the raiser"], ["raised pot", 0, "Raiser first", "Raised pots, the raiser acts first", "the raiser"],
];
export function groupsOf(rows) {
  const pots = new Map();
  for (const r of rows) if (r.w > 0) pots.set(r.x.match, [...(pots.get(r.x.match) || []), r]);
  return GROUPS.map(([type, p, name, title, who]) => {
    const l = [...pots.values()].filter(([r]) => r.pot === type && r.p === p).map((m) => ({ x: m[0].x, by: m[0].by, to: m[0].to, rows: m })).sort((a, b) => b.rows.length - a.rows.length);
    return { id: `${type[0]}${p}`, name, title, who, p, pots: l.filter((y) => y.rows.length >= FLOPS), thin: l.filter((y) => y.rows.length < FLOPS) };
  }).filter((g) => g.pots.length >= POTS);
}
const mean = (l, f) => sum(l.map((r) => r.w * f(r))) / sum(l.map((r) => r.w));
const plain = (l) => sum(l) / l.length;
function line(g, fits) {
  const pots = g.pots.map(({ x, by, to, rows }) => {
    const l = rows.filter((r) => fits(r.cards)), a = l.filter((r) => r.folds !== null);
    return { x, by, to, n: l.length, ...(l.length < LEAST ? { few: true } : { f: mean(l, (r) => r.f), folds: a.length < LEAST ? null : mean(a, (r) => r.folds) }) };
  });
  const own = pots.filter((y) => !y.few), a = own.filter((y) => y.folds !== null);
  const known = own.length >= POTS;
  return { pots, of: own.length, f: known ? plain(own.map((y) => y.f)) : null, lo: known ? Math.min(...own.map((y) => y.f)) : null, hi: known ? Math.max(...own.map((y) => y.f)) : null, folds: a.length >= POTS ? plain(a.map((y) => y.folds)) : null };
}
export const kindsIn = (g) => [{ title: "", kinds: [{ key: "", name: "Any flop", ...line(g, () => true) }] }, ...FACETS.map(([title, l]) => ({ title, kinds: l.map(([key, name, fits]) => ({ key, name, ...line(g, fits) })) }))];
