// The same flop after a raise from different seats, each called by the big blind: who has the strong hands, who is ahead, how often the raiser bets. No page.
//
//   sharedBy(flops, data, pots)   the flops that are stored for every one of `pots`, one entry each: {board, cards, w, seats: [{x, ...figures}]}, in the order of `pots`
//   average(rows, i)              the figures of seat i over them, each flop as often as it is dealt
//   findings(rows)                what the first and the last seat clearly show, as data; sentences() puts it into words
//   oneFlop(row), kindsOn(row)    the same for a single flop, and the kinds of hands whose play changes most there
//
// Only identical flops are ever compared. Averages over different samples would mix up the seat with the flops that happen to be stored for it.
// The pots have unequal numbers of flops, so the ones they share get weights of their own: trainer/hands.mjs works them out for SETS (`with`, under the first seat's flop).
import { FACETS } from "./study-kit.js";
import { COMBOS, parse } from "./cards.js";
import { canon } from "./flop-pool.js";
import { FEW, listed } from "./facing.js";
import { dealt, kindOn, KINDS } from "./range-score.js";
import { sum } from "./util.js";

/** From the earliest raise to the latest. */
export const SEATS = ["utg-bb", "hj-bb", "co-bb", "btn-bb"];
/** The pots that are compared with each other. */
export const SETS = [SEATS, [SEATS[0], SEATS.at(-1)]];
export const STRONG = new Set(["big", "set", "two", "over", "top"]);
/** What trainer/hands.mjs writes for a flop before anybody acts: the raiser's equity, and the share of a good top pair or better in both ranges, in thousandths. */
export function nowOf(reach, board, eq) {
  const strong = [1, 0].map((player) => {
    let [all, s] = [0, 0];
    dealt({ player, reach }).forEach((w, c) => {
      if (!w) return;
      all += w;
      if (STRONG.has(kindOn(COMBOS[c], board))) s += w;
    });
    return s / all;
  });
  return [eq, ...strong].map((x) => Math.round(x * 1000));
}

export function sharedBy(flops, data, pots = SEATS) {
  const by = new Map();
  for (const x of flops) {
    if (x.live || !(x.w > 0) || !pots.includes(x.match) || !data[x.id]?.now) continue;
    const k = canon(x.board);
    if (!by.has(k)) by.set(k, new Map());
    by.get(k).set(x.match, x);
  }
  const all = [...by.values()].filter((m) => pots.every((p) => m.has(p)));
  if (!all.length) return [];
  const own = all.map((m) => data[m.get(pots[0]).id].with?.[pots.slice(1).join()]);
  // Without weights of their own: those of the pot whose flops are nearly all here, which add up to the most.
  const lead = pots.map((p) => [p, sum(all.map((m) => m.get(p).w))]).sort((a, b) => b[1] - a[1])[0][0];
  return all.map((m, i) => ({
    board: m.get(lead).board, cards: parse(m.get(lead).board), w: own.every((w) => w > 0) ? own[i] : m.get(lead).w,
    seats: pots.map((p) => { const x = m.get(p); const [eq, mine, foe] = data[x.id].now; return { x, eq: eq / 1000, mine: mine / 1000, foe: foe / 1000, bet: 1 - x.reply.mix[0], hands: data[x.id]["0"] }; }),
  }));
}
export function average(rows, i) {
  const all = sum(rows.map((r) => r.w));
  return Object.fromEntries(["eq", "mine", "foe", "bet"].map((k) => [k, sum(rows.map((r) => r.w * r.seats[i][k])) / all]));
}
/** First seat less last, flop by flop: {gap, sure: how many times what chance between the flops would make, up: on how many flops the first has more, err}. */
export function apart(rows, key) {
  const all = sum(rows.map((r) => r.w));
  const d = rows.map((r) => r.seats[0][key] - r.seats.at(-1)[key]);
  const gap = sum(rows.map((r, i) => r.w * d[i])) / all;
  const err = Math.sqrt(sum(rows.map((r, i) => (r.w / all) ** 2 * (d[i] - gap) ** 2)) * (rows.length / Math.max(1, rows.length - 1)));
  return { gap, err, sure: Math.abs(gap) / (err || 1e-9), up: d.filter((x) => x > 0).length };
}
const clear = (rows, key, gap) => { const a = apart(rows, key); return a.gap >= gap && a.sure >= 5; };
/**
 * [{kind, key, name, n, bets}]:
 *   strong   the earlier raiser has clearly more strong hands, on at least nine flops in ten
 *   both     so has the big blind against that raise
 *   most     the kind of flop where the earlier raiser is ahead by most more; `bets`: and clearly bets more there
 *   same     a kind of flop where neither equity nor betting differs by much
 *   here     with `part`, a choice of flops: on them the earlier raiser is clearly further ahead. `most` and `same` are left out then
 *   uneven   over all flops the betting differs, but not evenly enough for a rule
 */
export function findings(rows, part = false) {
  if (rows.length < FEW.all) return [];
  const out = [];
  if (clear(rows, "mine", 0.05) && apart(rows, "mine").up >= 0.9 * rows.length) out.push({ kind: "strong", n: apart(rows, "mine").up });
  if (clear(rows, "foe", 0.03)) out.push({ kind: "both" });
  if (part) {
    if (clear(rows, "eq", 0.03)) out.push({ kind: "here", bets: clear(rows, "bet", 0.06) });
    return out;
  }
  const kinds = FACETS.flatMap(([, l]) => l).map(([key, name, fits]) => ({ key, name, rows: rows.filter((r) => fits(r.cards)) })).filter((k) => k.rows.length >= FEW.kind && k.rows.length < rows.length);
  const most = kinds.filter((k) => clear(k.rows, "eq", 0.03)).sort((a, b) => apart(b.rows, "eq").gap - apart(a.rows, "eq").gap)[0];
  if (most) out.push({ kind: "most", key: most.key, name: most.name, n: most.rows.length, bets: clear(most.rows, "bet", 0.06) });
  const same = kinds.filter((k) => { const [e, b] = [apart(k.rows, "eq"), apart(k.rows, "bet")]; return k.rows.length >= FEW.all && Math.abs(e.gap) < 0.015 && e.err < 0.01 && Math.abs(b.gap) < 0.05; }).sort((a, b) => b.rows.length - a.rows.length)[0];
  if (same) out.push({ kind: "same", key: same.key, name: same.name, n: same.rows.length });
  const b = apart(rows, "bet");
  if (b.gap >= 0.03 && b.sure < 5) out.push({ kind: "uneven", n: b.up });
  return out;
}
/** [{kind, head, text}]. `a` raised earlier than `z`. */
export function sentences(l, a, z, all) {
  const ahead = (x) => `${x.kind === "here" ? "On these flops" : "There"} ${a} is clearly further ahead than ${z} would be. ${x.bets ? `${a} also bets more often: as ${z}, do not copy that.` : "How much more it bets changes from flop to flop."}`;
  const of = {
    strong: (x) => [`${a}'s raise means better hands`, `${a} opens fewer hands than ${z}, and more of them hit hard: ${a} has a good top pair or better more often on ${x.n === all ? "every one" : `${x.n}`} of these ${all} flops.`],
    both: () => ["But the big blind is stronger too", `Against ${a} BB holds a good top pair or better more often than against ${z}, too. So ${a} is not as far ahead as the strong hands alone would make you think.`],
    most: (x) => [`It matters most on ${listed(x.name)}`, ahead(x)],
    here: (x) => ["Here the seat matters", ahead(x)],
    same: (x) => [`It hardly matters on ${listed(x.name)}`, `${a} and ${z} are about equally far ahead there and bet about equally often. An early raise is no reason by itself to bet such a flop.`],
    uneven: (x) => ["No rule for every flop", `${a} bets more than ${z} on ${x.n} of the ${all} flops and less on others. Look at who is ahead on this flop, not only at the seat.`],
  };
  return l.map((x) => { const [head, text] = of[x.kind](x); return { kind: x.kind, head, text }; });
}

/** What one flop shows, first seat against last: {strong, foe, eq, bet}, each 1, 0 or -1 where the difference is large enough to speak of. */
export function oneFlop(r) {
  const [a, z] = [r.seats[0], r.seats.at(-1)];
  const s = (d, gap) => (d >= gap ? 1 : d <= -gap ? -1 : 0);
  return { strong: s(a.mine - z.mine, 0.03), foe: s(a.foe - z.foe, 0.03), eq: s(a.eq - z.eq, 0.03), bet: s(a.bet - z.bet, 0.1) };
}
export function flopSay(r, a, z) {
  const o = oneFlop(r);
  const one = o.strong > 0 ? `${a} has more strong hands here than ${z} would have${o.foe > 0 ? ", and so has the big blind" : ""}.` : o.strong < 0 ? `For once ${a} has fewer strong hands here than ${z} would have.` : `${a} and ${z} have about as many strong hands here.`;
  const two = o.eq > 0 ? `${a} is further ahead` : o.eq < 0 ? `${a} is less far ahead` : "Both are about equally far ahead";
  const same = o.eq === o.bet;
  const three = o.bet > 0 ? `${a} bets more often` : o.bet < 0 ? `${a} bets less often` : "they bet about equally often";
  return `${one} ${two}${same ? " and" : ", yet"} ${three}.`;
}
/** Kinds of hands that both seats hold here and play most differently after a check: [{id, name, bets: [per seat, or null], either}]. `either`: at both seats a bet and a check are mostly both right. */
export function kindsOn(r, most = 4) {
  const at = (s, i) => { const l = s.hands?.slice(i * 6, i * 6 + 6); return l?.[0] >= 10 ? { a: l[2] / 100, both: l[5] / 100 } : null; };
  return KINDS.map(([id, name], i) => {
    const l = r.seats.map((s) => at(s, i));
    const [a, z] = [l[0], l.at(-1)];
    return a && z ? { id, name, bets: l.map((y) => y && y.a), either: a.both >= 0.5 && z.both >= 0.5, gap: Math.abs(a.a - z.a) } : null;
  }).filter((k) => k?.gap >= 0.2).sort((a, b) => b.gap - a.gap).slice(0, most);
}
