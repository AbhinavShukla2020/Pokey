// Every next card in the line one stands in, sorted by what it does to the board: which kind of card helps whom, which changes the plan most, and why. No page (study-runouts.js).
//   cardFigures({reach, board, shifts, p, plays})   {eq, cards: [{c, kind, w, eq, very, strong, bet, open}]}   for player p, 0 out of position
//     shifts: cardShifts() of study-parts.js; plays: Map(card -> playedOn()), or null where the next street is not looked at
//   groupCards(d)                                   the same by kind of card, each next to all other cards
//   groupSays(d, {who, foe, street})                {id, group, text, why, figures}: one thing to take along
// Cards count as often as they are dealt with these ranges. One card alone is known to about 10 points (bot/eval/turn-report-plan.md), so only kinds of cards are spoken of, and a plan changes only from PLAN on.
// Nothing is graded. test/study/card-groups.test.mjs counts every sentence again.
import { COMBOS } from "./cards.js";
import { RARE } from "./model.js";
import { sum } from "./util.js";
import { CARDS, cardKind } from "./turns.js";
import { cardsSay } from "./next-card.js";
import { dealt, kindOn } from "./range-score.js";
import { held, some, strong, very } from "./flop-notes.js";

/** From where on something is said: how often a player bets, the same for one or two cards only, equity won or lost, and an edge in very strong and in strong hands. */
export const PLAN = { bet: 0.1, few: 0.2, up: 0.02, very: 0.03, strong: 0.04, same: 0.75 };
const pc = (x) => `${Math.round(x * 100)}%`;
const cap = (t) => t[0].toUpperCase() + t.slice(1);

/** What each card makes of both ranges, kept for the ranges it was worked out for: while the streets are solved one by one the same is asked again and again. */
const read = new WeakMap();
export async function cardFigures({ reach, board, shifts, p, plays = null, live = () => true }) {
  const cards = [];
  let n = 0;
  if (!read.has(reach)) read.set(reach, new Map());
  const known = read.get(reach);
  for (const [c, e] of shifts.list) {
    if (!live()) return null;
    if (!known.has(c)) {
      if (n++ % 6 === 5) await new Promise((f) => setTimeout(f)); // hands are read anew on every card: leave the page room to move
      const on = [...board, c];
      const gone = reach.map((r) => r.map((w, i) => (COMBOS[i].some((y) => on.includes(y)) ? 0 : w)));
      known.set(c, { w: sum(Array.from(dealt({ player: 0, reach: gone }))), h: [0, 1].map((q) => held(gone, q, on, kindOn)) });
    }
    const { w } = known.get(c);
    const h = [p, 1 - p].map((q) => known.get(c).h[q]);
    const x = plays?.get(c);
    cards.push({ c, kind: cardKind(c, board), w, eq: p ? 1 - e : e, very: h.map(very), strong: h.map(strong), bet: x && x.gets >= RARE && (x.rare ?? 1) >= RARE ? x.bet : null, open: x?.gets ?? 1 });
  }
  return { eq: p ? 1 - shifts.avg : shifts.avg, cards, solved: !!plays && shifts.list.every(([c]) => plays.has(c)) };
}

const mean = (l, f, w = (x) => x.w) => { const all = sum(l.map(w)); return all ? sum(l.map((x) => w(x) * f(x))) / all : null; };
const figures = (l) => {
  const known = l.filter((x) => x.bet !== null);
  return { eq: mean(l, (x) => x.eq), bet: mean(known, (x) => x.bet, (x) => x.w * x.open), known: known.length, very: [0, 1].map((i) => mean(l, (x) => x.very[i])), strong: [0, 1].map((i) => mean(l, (x) => x.strong[i])) };
};
export function groupCards(d) {
  const all = sum(d.cards.map((x) => x.w));
  return CARDS.map(([id, name, inside]) => {
    const [l, o] = [d.cards.filter((x) => x.kind === id), d.cards.filter((x) => x.kind !== id)];
    if (!l.length) return null;
    const g = { id, name, inside, cards: l, share: sum(l.map((x) => x.w)) / all, ...figures(l), rest: figures(o) };
    g.up = g.eq - d.eq;
    g.side = Math.abs(g.up) >= PLAN.up && l.filter((x) => (x.eq - d.eq) * g.up > 0).length >= PLAN.same * l.length ? Math.sign(g.up) : 0;
    const gap = o.length && g.bet !== null && g.rest.bet !== null ? g.bet - g.rest.bet : null;
    const alike = gap !== null && l.filter((x) => x.bet !== null && (x.bet - g.rest.bet) * gap > 0).length >= PLAN.same * g.known;
    g.gap = gap;
    g.moves = gap !== null && alike && Math.abs(gap) >= (g.known < 3 ? PLAN.few : PLAN.bet) ? Math.sign(gap) : 0;
    return g;
  }).filter(Boolean);
}

const THING = { very: "two pair or better", strong: "a good top pair or better" };
/** What the hands show about why a kind of card helps player `side` (1: the one looked at): the edge in such hands grows on it. null where no kind of strong hand explains it. */
function edge(g, side) {
  if (!g.rest.very.every((x) => x !== null)) return null;
  const of = (f, x) => (x[f][0] - x[f][1]) * side;
  return ["very", "strong"].find((f) => of(f, g) - of(f, g.rest) >= PLAN[f]) || null;
}
/** A kind that stands further off than the one named has its figure on the same screen: why it is not the one named. "" where there is none. */
function further(l, top, key, line) {
  const far = (g) => Math.abs(g[key] ?? 0);
  const o = l.filter((g) => g !== top && far(g) >= line && (!top || Math.round(far(g) * 100) > Math.round(far(top) * 100))).sort((x, y) => far(y) - far(x))[0];
  if (!o) return "";
  const it = `${cap(o.inside)}${o.id === "blank" ? "" : ` (${cardsSay(o)})`} ${top ? "changes more" : "looks different"}`;
  const n = key === "gap" ? o.known : o.cards.length;
  if (key === "gap" ? o.moves : o.side) return `${it}, but comes only ${pc(o.share)} of the time.`;
  return n < 3 ? `${it}, but that is only ${n === 1 ? "one card" : `${n} cards`}, too few to go by.` : `${it} on average, but such cards differ too much among themselves to say one thing.`;
}
export function groupSays(d, { who, foe, street }) {
  const l = groupCards(d);
  const named = (g) => `${cap(g.inside)} (${cardsSay(g)})`;
  const name = (g) => (g.id === "blank" ? cap(g.inside) : named(g));
  /** Whom it helps and how that shows. */
  const reason = (g) => {
    const me = g.side > 0 ? who : foe;
    const f = edge(g, g.side);
    const [a, b] = g.side > 0 ? [0, 1] : [1, 0];
    if (!f) return { f, text: `It is good for ${me}, though no single kind of strong hand explains it.` };
    // Told from the side whose share of such hands changes more: one gains them, or the other loses them.
    const him = g.side > 0 ? foe : who;
    const both = [[me, a], [him, b]].map(([name, k]) => ({ name, at: g[f][k], else: g.rest[f][k] }));
    const [x, y] = both[0].at - both[0].else >= both[1].else - both[1].at ? both : both.reverse();
    return { f, text: `It is good for ${me}: ${x.name} has ${THING[f]} ${x.at > x.else ? "more" : "less"} often there, ${pc(x.at)} against ${pc(x.else)} on the other cards, ${y.name} ${pc(y.at)} against ${pc(y.else)}.` };
  };
  const eqs = (g) => `Equity of ${who}: ${pc(g.eq)} there, ${pc(d.eq)} before the card.`;
  if (d.solved) {
    const known = d.cards.filter((x) => x.bet !== null);
    if (known.length < PLAN.same * d.cards.length) return { id: "rare", text: `${foe} hardly ever checks to ${who} in this line, so how ${who} would play is not worked out well enough to compare the cards.` };
    const top = l.filter((g) => g.moves).sort((x, y) => Math.abs(y.gap) * Math.sqrt(y.share) - Math.abs(x.gap) * Math.sqrt(x.share))[0]; // a big change on cards that come often
    const all = mean(known, (x) => x.bet, (x) => x.w * x.open);
    const other = further(l, top, "gap", PLAN.bet);
    if (!top) return { id: "same", other, text: `No clear difference: ${who} bets ${some(all)} over all ${street} cards, and no kind of card changes that clearly.`, why: other || "So here your hand decides more than the card." };
    const more = top.moves > 0;
    const r = top.side && reason(top);
    const why = !top.side ? "It clearly helps neither side, so this is not about who is ahead." : top.side === top.moves ? `${r.text} So ${who} ${more ? "bets more" : "slows down"}.`
      : `${r.text} Still ${who} bets ${more ? "more" : "less"}, so it is not about being ahead: look at the hands on such a card.`;
    return { id: "plan", other, group: top.id, f: r?.f || null, text: `${name(top)} changes the plan${other ? "" : " most"}: ${who} bets ${some(top.bet)} there and ${some(top.rest.bet)} on the other cards.`, why: [why, other].filter(Boolean).join(" "), figures: eqs(top) };
  }
  const top = l.filter((g) => g.side).sort((x, y) => Math.abs(y.up) * Math.sqrt(y.share) - Math.abs(x.up) * Math.sqrt(x.share))[0];
  if (!top) return { id: "even", text: `No kind of ${street} card clearly helps ${who} or ${foe}.`, why: further(l, null, "up", PLAN.up) || "So here your hand decides more than the card." };
  const r = reason(top);
  const other = further(l, top, "up", PLAN.up);
  return { id: "helps", other, group: top.id, f: r.f, text: `${name(top)} changes ${other ? "" : "most "}who is ahead.`, why: [r.text, other].filter(Boolean).join(" "), figures: eqs(top) };
}
