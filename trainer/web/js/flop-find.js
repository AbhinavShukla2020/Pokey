// Finding flops over all pots: by what lies there and by what happens there, and what such flops have in common. No page.
//
//   rowsOf(ix)            one row a stored flop: {x, cards, by: who raised, to: who called, pot, f: how often the raiser bets, size, folds: to the usual bet, lead: how often the other bets first}
//   DOES                  what can happen on a flop, each with a test for a row
//   find(rows, want)      the rows that fit {tex: [keys of FACETS], does: [keys of DOES], pot, seat}
//   byPot(rows, all)      for each pot with enough of them: the raiser's bets there against all its other flops
//   patterns(rows, want, known)  what the kinds of flops clearly show, over pots: sentences with their figures, and with `known` (flop-why.js) why
//
// Shares inside a pot count a flop by its weight; pots count alike. How often a player bets is known to about 5 points, so a line is drawn well inside "often" and "seldom".
import { parse } from "./cards.js";
import { seatsOf } from "./model.js";
import { FACETS, fitsFacets } from "./flop-kinds.js";
import { FEW } from "./facing.js";
import { bettor } from "./flop-notes.js";
import { reasons } from "./flop-why.js";
import { sum } from "./util.js";

const bets = (n) => { const all = sum(n.mix) || 1; const l = n.acts.map((a, i) => [a, n.mix[i] / all]).filter(([a]) => a.t === "b"); return { l, f: sum(l.map((y) => y[1])) }; };
export function rowsOf(ix) {
  return ix.filter((x) => !x.live && x.root && x.reply).map((x) => {
    const p = bettor(x);
    const { l, f } = bets(p ? x.reply : x.root);
    const top = [...l].sort((a, b) => b[1] - a[1])[0];
    const i = top && (p ? x.reply : x.root).acts.indexOf(top[0]);
    const answer = top && x.face?.[p ? `0.${i}` : `${i}`];
    return { x, p, cards: x.cards || parse(x.board), w: x.w || 0, by: seatsOf(x)[x.seats[p]], to: seatsOf(x)[x.seats[1 - p]], pot: x.pot_type, f, size: f >= 0.05 ? sum(l.map(([a, m]) => (a.to / x.pot) * m)) / f : null, folds: answer && top[1] >= 0.05 ? answer[0] : null, lead: p ? bets(x.root).f : 0 };
  });
}
/** [key, name on a button, what the flops do in a sentence, test]. Those of one group rule each other out. */
export const DOES = [
  ["often", "Raiser bets often", "the raiser bets often", (r) => r.f >= 0.7, "bets"], ["seldom", "Raiser mostly checks", "the raiser mostly checks", (r) => r.f <= 0.35, "bets"],
  ["big", "Big bets", "the raiser bets big", (r) => r.f >= 0.2 && r.size >= 0.7, "size"], ["small", "Small bets", "the raiser bets small", (r) => r.f >= 0.2 && r.size <= 0.45, "size"],
  ["folds", "Bet folds many hands", "a bet makes many hands fold", (r) => r.folds !== null && r.folds >= 0.5, "folds"], ["lead", "Other player bets first", "the other player often bets first", (r) => r.lead >= 0.15, "lead"],
];
export function find(rows, { tex = [], does = [], pot = "", seat = "" }) {
  const on = DOES.filter(([k]) => does.includes(k));
  return rows.filter((r) => fitsFacets(r.cards, tex) && (!pot || r.pot === pot) && (!seat || r.by === seat || r.to === seat) && on.every(([, , , f]) => f(r)));
}
const mean = (l, f) => { const w = sum(l.map((r) => r.w)); return w ? sum(l.map((r) => r.w * f(r))) / w : sum(l.map(f)) / l.length; };
/** [{key, rows, x, n, all, f, rest, folds, size}], pots with at least FEW.kind such flops, the most flops first. `rest`: the other flops of the pot, null with too few. */
export function byPot(rows, all) {
  const groups = new Map();
  const key = (r) => r.x.match;
  for (const r of all) if (!groups.has(key(r))) groups.set(key(r), { key: key(r), x: r.x, by: r.by, in: [], out: [] });
  const has = new Set(rows);
  for (const r of all) groups.get(key(r))[has.has(r) ? "in" : "out"].push(r);
  return [...groups.values()].filter((g) => g.in.length).map((g) => ({ ...g, n: g.in.length, of: g.in.length + g.out.length, few: g.in.length < FEW.kind, f: mean(g.in, (r) => r.f), rest: g.out.length >= FEW.kind ? mean(g.out, (r) => r.f) : null })).sort((a, b) => a.few - b.few || b.n - a.n);
}
/** How far kinds have to stand apart, on average and in how many of the pots the same way. */
export const APART = { does: 0.15, bets: 0.07, most: 0.75, pots: 4 };
const KINDS = FACETS.flatMap(([, l]) => l).filter(([k]) => k !== "dry");
const NAMED = { ace: "ace-high flops", king: "king-high flops", mid: "queen or jack-high flops", low: "flops with nothing above a ten", rainbow: "flops of three suits", "two-tone": "flops with two cards of a suit", monotone: "flops of one suit", paired: "paired flops", connected: "connected flops" };
const pc = (x) => (x < 0.025 ? "less than 5%" : `about ${Math.round(x * 20) * 5}%`);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/**
 * [{id, more, head, text, figures, tex, why}], the clearest first, four at most.
 * With something that happens chosen: on which kinds of flops it happens more, or less, than on the other flops of the same pot. With kinds chosen: whether the raiser bets them more than the other flops.
 */
export function patterns(rows, want, known) {
  const pool = find(rows, { pot: want.pot, seat: want.seat, tex: want.does?.length ? want.tex : [] });
  const pots = [...new Set(pool.map((r) => r.x.match))].map((m) => pool.filter((r) => r.x.match === m));
  const least = want.least ?? FEW.kind; // flops of a kind that a pot needs to count
  const against = (inside, f, gap) => {
    const l = pots.map((p) => [p.filter(inside), p.filter((r) => !inside(r))]).filter(([a, b]) => a.length >= least && b.length >= least).map(([a, b]) => [mean(a, f), mean(b, f)]);
    if (l.length < APART.pots) return null;
    const [a, b] = [0, 1].map((i) => sum(l.map((y) => y[i])) / l.length);
    const same = l.filter(([y, z]) => (y - z) * (a - b) > 0).length;
    return Math.abs(a - b) >= gap && same >= APART.most * l.length ? { a, b, same, n: l.length, more: a > b } : null;
  };
  const why = (inside, what, play, more) => (known ? reasons(pots, inside, { what, play, more }, known) : []);
  /** What a pattern was counted by, for whoever wants to count it in other pots; not a part of what is said. */
  const by = (s, inside, play) => Object.defineProperties(s, { inside: { value: inside }, play: { value: play } });
  const inPots = (o) => (o.same === o.n ? `in all ${o.n} pots` : `in ${o.same} of ${o.n} pots`);
  if (want.does?.length) {
    const on = DOES.filter(([k]) => want.does.includes(k));
    const does = (r) => +on.every(([, , , f]) => f(r));
    const said = on.map((d) => d[2]).join(" and ");
    return KINDS.filter(([k]) => !want.tex?.includes(k)).map(([id, , f]) => ({ id, o: against((r) => f(r.cards), does, APART.does) })).filter((y) => y.o).sort((y, z) => Math.abs(z.o.a - z.o.b) - Math.abs(y.o.a - y.o.b)).slice(0, 4)
      .map(({ id, o }) => by({ id, more: o.more, tex: id, why: on.length === 1 ? why((r) => KINDS.find(([k]) => k === id)[2](r.cards), on[0][0], does, o.more) : [], head: `${o.more ? "Look for" : "Not on"} ${NAMED[id]}`, text: `${cap(said)} on ${o.more ? "more" : "fewer"} of them than of the other flops of the same pot, ${inPots(o)} with enough flops.`, figures: `On ${pc(o.a)} of them, on ${pc(o.b)} of the other flops.` }, (r) => KINDS.find(([k]) => k === id)[2](r.cards), does));
  }
  if (!want.tex?.length) return KINDS.map(([id, , f]) => ({ id, o: against((r) => f(r.cards), (r) => r.f, APART.bets) })).filter((y) => y.o).sort((y, z) => Math.abs(z.o.a - z.o.b) - Math.abs(y.o.a - y.o.b)).slice(0, 4).map(say);
  const o = against((r) => fitsFacets(r.cards, want.tex), (r) => r.f, APART.bets);
  return o ? [say({ id: "these", o })] : [];
  function say({ id, o }) {
    const name = NAMED[id] || "these flops";
    const fits = NAMED[id] ? KINDS.find(([k]) => k === id)[2] : (c) => fitsFacets(c, want.tex);
    return by({ id, more: o.more, tex: NAMED[id] ? id : null, why: why((r) => fits(r.cards), "bets", (r) => r.f, o.more), head: `The raiser bets ${name} ${o.more ? "more" : "less"}`, text: `More hands ${o.more ? "bet" : "check"} there than on the other flops of the same pot, ${inPots(o)} with enough flops.`, figures: `Bets ${pc(o.a)}, on the other flops ${pc(o.b)}.` }, (r) => fits(r.cards), (r) => r.f);
  }
}
