// One sentence on the hands a filter leaves in Study's walk: how they are played next to the others, and why where the figures show it. No page.
//   groupSays({v, eq, names, fits, base, filter})   -> {id, text, figures, ...} or null where nothing is to be said
//     v: the decision; eq: equities() of study-kit.js; fits(combo): is it in the filter; base(combo): the same filter without its cards held (study-view.js matcher())
// A card held is compared with hands of the same kind without it: hands with an ace are other hands than those without, so the whole range would not do.
// Nothing is graded. Under LINE.play it is "No clear difference", as for every kind of hand. test/study/group-say.test.mjs counts every sentence again.
import { sum } from "./util.js";
import { COMBOS, parse, pretty } from "./cards.js";
import { RARE, isAggro } from "./model.js";
import { LINE, STEP, closeCall, some, strong } from "./flop-notes.js";
import { dealt, kindOn } from "./range-score.js";
import { rankWord } from "./study-parts.js";

/** From so many points on a card held changes how often the other player is strong; and how much of the group needs others to stand next to. Under `even` two shares are called the same. */
export const GROUP = { block: 0.02, few: 0.01, like: 0.5, even: 0.08 };
const pc = (x) => `${Math.round(x * 100)}%`;

/** How often the other player holds a strong hand, by the combination held. */
export function foeStrong(v) {
  const foe = v.reach[1 - v.player];
  const make = () => ({ all: 0, by: new Float64Array(52), of: new Float64Array(COMBOS.length) });
  const [a, s] = [make(), make()];
  foe.forEach((w, c) => {
    if (!(w > 0) || COMBOS[c].some((y) => v.board.includes(y))) return;
    for (const o of strong({ [kindOn(COMBOS[c], v.board)]: 1 }) ? [a, s] : [a]) (o.all += w), (o.by[COMBOS[c][0]] += w), (o.by[COMBOS[c][1]] += w), (o.of[c] = w);
  });
  const left = (o, c) => o.all - o.by[COMBOS[c][0]] - o.by[COMBOS[c][1]] + o.of[c];
  return (c) => { const n = left(a, c); return n > 1e-9 ? left(s, c) / n : 0; };
}

export function groupSays({ v, eq, names, fits, base, filter }) {
  if (filter.act || filter.ev || v.unpriced || !eq || (v.rare ?? 1) < RARE) return null; // chosen by the play itself, or nothing that is worked out
  const held = filter.holds || [];
  const job = v.toCall > 0 ? "answer" : "bet";
  const w = dealt(v);
  const by = eq.by[v.player];
  const foe = foeStrong(v);
  const sides = [new Map(), new Map()]; // the group and the others, by kind of hand
  let all = 0;
  for (const [c, q] of v.hands) {
    if (!(w[c] > 0) || !by.has(c)) continue;
    all += w[c];
    const mine = fits(c);
    if (!mine && !base(c)) continue;
    const k = held.length ? kindOn(COMBOS[c], v.board) : "";
    const m = sides[mine ? 0 : 1];
    if (!m.has(k)) m.set(k, { w: 0, go: 0, eq: 0, foe: 0, near: 0 });
    const o = m.get(k);
    const t = sum(q.freq) || 1;
    o.w += w[c];
    o.go += (w[c] * sum(q.freq.filter((_, i) => (job === "bet" ? isAggro(v.acts[i]) : v.acts[i].t !== "f")))) / t;
    o.eq += w[c] * by.get(c);
    o.foe += w[c] * foe(c);
    if (closeCall(v, q, job)) o.near += w[c];
  }
  const [mine, rest] = sides;
  const n = sum([...mine.values()].map((o) => o.w));
  const who = names[v.player];
  if (n < GROUP.few * all) return n > 0 ? { id: "few", text: "Too few hands to say how they are played as a group." } : null;
  if (!rest.size && !held.length) return null; // the whole range
  const like = [...mine].filter(([k]) => rest.get(k)?.w > 1e-9);
  const m = sum(like.map(([, o]) => o.w));
  if (m < GROUP.like * n) return { id: "alone", text: `There are too few hands of the same kind that ${held[0] === "none" ? "hold one of those cards" : "do not hold such a card"} to compare them with.` };
  // The others weighted as if they held the same kinds of hands as the group.
  const mean = (key) => [sum(like.map(([, o]) => o[key])) / m, sum(like.map(([k, o]) => (o.w * rest.get(k)[key]) / rest.get(k).w)) / m];
  const [go, win, strongs, near] = ["go", "eq", "foe", "near"].map(mean);
  const [d, e, b] = [go, win, strongs].map(([x, y]) => x - y);
  const does = job === "bet" ? "bets" : "stays in";
  const card = held.length === 1 && held[0] !== "none" ? (held[0].length === 2 ? `the ${pretty(parse(held[0])[0])}` : rankWord(held[0])) : "";
  const it = held[0] === "none" ? "Holding none of these cards" : card ? "Holding it" : "Holding one of these cards";
  const group = card ? `With ${card}` : "With these hands";
  const others = !held.length ? "with the others" : `with hands of the same kind ${held[0] === "none" ? "that hold one of those cards" : card ? "without it" : "without one of these cards"}`;
  const moved = Math.abs(d) >= LINE.play;
  const play = moved ? `${group} ${who} ${does} ${Math.abs(d) >= 2 * LINE.play ? "far " : ""}${d > 0 ? "more" : "less"} often than ${others}: ${some(go[0])} against ${some(go[1])}.`
    : `No clear difference: ${group.replace("With", "with")} ${who} ${does} ${some(go[0])}, ${others} ${some(go[1])}.`;
  const wins = `These hands win ${e > 0 ? "more" : "less"} often`;
  const blocks = `${it} leaves ${names[1 - v.player]} with ${b < 0 ? "fewer" : "more"} strong hands`;
  let why = "";
  let reason = "";
  if (!moved) {
    if (held.length && Math.abs(b) >= GROUP.block) (reason = "block"), (why = `${blocks}, but that does not change the play much.`);
    else if (Math.abs(e) >= STEP.eq) (reason = "eq"), (why = Math.abs(d) < GROUP.even ? `${wins}, but as a group that hardly changes how often ${who} ${does}.` : e * d > 0 ? `${wins}, and that shows only a little in the play.` : `${wins}, yet ${who} ${does} ${d > 0 ? "a little more" : "a little less"} often with them.`);
  } else if (near[0] >= 0.5) (reason = "near"), (why = "Both plays are worth nearly the same with most of them, so this is no rule to learn.");
  else if (held.length && Math.abs(b) >= GROUP.block && b * d < 0) (reason = "block"), (why = `${blocks}, and that fits.`);
  else if (Math.abs(e) >= STEP.eq && e * d > 0) (reason = "eq"), (why = `${wins}, and that fits.`);
  else if (job === "bet" && d > 0 && e <= -STEP.eq && win[0] < 0.4) (reason = "bluff"), (why = `${wins}, so checking is worth less, and many of these bets are bluffs.`);
  else (reason = "open"), (why = held.length ? "Neither what these cards block nor how often they win explains it, so do not learn it as a rule." : "How often they win does not explain it. Look at the hands one by one.");
  return { id: moved ? "moved" : "same", reason, go, win, strongs, near: near[0], text: [play, why].filter(Boolean).join(" "),
    figures: [`Equity ${pc(win[0])} against ${pc(win[1])}.`, held.length > 0 && `${names[1 - v.player]} is strong ${pc(strongs[0])} of the time against ${pc(strongs[1])}.`].filter(Boolean).join(" ") };
}
