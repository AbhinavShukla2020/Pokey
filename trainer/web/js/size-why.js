// Why one size of a bet is better than another with this hand. Pure, no page. Works from what each bet meets (meet() in because.js), so nothing is solved.
//
//   sizeParts(d, best, other)        -> {pay, save, folds, deny, all}: what the better size gains over the other one, in bb, by where it comes from
//   sizeWhy(d, best, other, words)   -> {code, text, more, tip} or null where no part stands out. `words` from plain.js: {like(list, from, better), own}
//   rangeAt(d, i)                    -> {strong, mid, weak}: what the solver holds when it bets this size, as shares
//
// A bet earns in three ways: worse hands call and pay, better hands fold, and hands that could still catch up fold. It loses to the better hands that call. The reason
// that is given is the one that makes up most of the difference between the two sizes, and only when it does. test/tutor/size-why.test.mjs works all of it out again.
import { sum } from "./util.js";
import { COMBOS, read } from "./cards.js";
import { strength } from "./dealer.js";

const W = (l) => sum(l.map((x) => x[1]));
/** The words and what they stand for, as shares. */
export const SIZE_SAY = { most: 0.6, few: 0.4, nearly: 0.07, main: 0.6, draws: 0.25, caught: 0.12, mid: 0.2, midHere: 0.4, more: 1.5 };

export function sizeParts(d, best, other) {
  const m = d.meet;
  const [x, y] = [m?.bets?.[best], m?.bets?.[other]];
  if (!x || !y) return null;
  const all = W(m.theirs);
  const of = (b) => {
    const [worse, over] = [m.worse(b.folds), m.over(b.folds)];
    // On the turn a better hand that folds is worth the part of the pot it would have won, and so is a worse one that could still have caught up.
    const own = (l) => (W(l) ? (W(l) / all) * (1 - m.wins(l)) : 0);
    return { win: W(m.worse(b.stay)) / all, lose: W(m.over(b.stay)) / all, gone: own(over), risk: b.risk, late: own(worse) };
  };
  const [a, b] = [of(x), of(y)];
  return {
    pay: a.win * a.risk - b.win * b.risk, save: b.lose * b.risk - a.lose * a.risk, folds: (a.gone - b.gone) * d.pot, deny: m.river ? 0 : (a.late - b.late) * d.pot,
    a, b, bigger: x.risk > y.risk,
  };
}

/** How the hands the solver bets with at this size stand against what the other player holds: beat four in five of them, beat fewer than two in five, or in between. */
export function rangeAt(d, i) {
  const own = (d.ranked ??= rank(d));
  let [s, w, n] = [0, 0, 0];
  for (const [c, q, reach] of own) {
    const x = reach * (d.view.hands.get(c)?.freq[i] || 0);
    n += x;
    if (q >= 0.8) s += x;
    else if (q < 0.4) w += x;
  }
  return n > 0 ? { n, strong: s / n, weak: w / n, mid: 1 - (s + w) / n } : null;
}
/** The share of what the other player holds that beats nearly all of the bluffs and loses to nearly all of the strong hands bet at this size. */
export function torn(d, i) {
  const v = d.view;
  const pow = (c) => strength([...COMBOS[c], ...v.board]);
  const bets = d.ranked.map(([c, q, reach]) => [pow(c), q, reach * (v.hands.get(c)?.freq[i] || 0)]);
  const [s, w] = [bets.filter((x) => x[1] >= 0.8), bets.filter((x) => x[1] < 0.4)];
  const T = (l) => sum(l.map((x) => x[2]));
  let [n, all] = [0, 0];
  for (const [c, r] of d.meet.theirs) {
    const x = pow(c);
    all += r;
    if (T(w.filter((y) => y[0] < x)) >= 0.8 * T(w) && T(s.filter((y) => y[0] > x)) >= 0.8 * T(s)) n += r;
  }
  return all ? n / all : 0;
}
function rank(d) {
  const v = d.view;
  const foe = [];
  v.reach[1 - v.player].forEach((w, c) => { if (w > 1e-6 && !COMBOS[c].some((x) => v.board.includes(x))) foe.push([strength([...COMBOS[c], ...v.board]), w]); });
  foe.sort((a, b) => a[0] - b[0]);
  const total = W(foe);
  const upTo = [];
  let run = 0;
  for (const [s, w] of foe) (run += w), upTo.at(-1)?.[0] === s ? (upTo.at(-1)[1] = run) : upTo.push([s, run]);
  const under = (s) => { let [lo, hi] = [0, upTo.length]; while (lo < hi) ((m) => (upTo[m][0] < s ? (lo = m + 1) : (hi = m)))((lo + hi) >> 1); const low = lo ? upTo[lo - 1][1] : 0; return (low + (upTo[lo]?.[0] === s ? (upTo[lo][1] - low) / 2 : 0)) / total; };
  return total ? [...v.hands.keys()].filter((c) => v.reach[v.player][c] > 0).map((c) => [c, under(strength([...COMBOS[c], ...v.board])), v.reach[v.player][c]]) : [];
}

export function sizeWhy(d, best, other, { like, own }) {
  const p = sizeParts(d, best, other);
  if (!p) return null;
  const m = d.meet;
  const o = m.foe;
  const [x, y] = [m.bets[best], m.bets[other]];
  const [small, big] = p.bigger ? [y, x] : [x, y];
  const act = x.a.t === "b" ? "bet" : "raise";
  const parts = Object.entries({ pay: p.pay, save: p.save, folds: p.folds, deny: p.deny }).sort((a, b) => b[1] - a[1]);
  const [gains, all] = [sum(parts.map(([, v]) => Math.max(0, v))), sum(parts.map(([, v]) => v))];
  const loss = d.ev[best] - d.ev[other];
  const [code, top] = parts[0];
  // One part has to carry it, and all of them together have to point the way the solution does, by no less than a third of the way.
  if (!(top > 0) || top < SIZE_SAY.main * gains || all < loss / 3) return null;
  const kept = new Map(small.stay);
  const turned = big.folds.filter(([c, w]) => (kept.get(c) || 0) >= 0.5 * w); // call the smaller one, fold to the bigger one
  const [pays, paid] = [W(m.worse(big.stay)), W(m.worse(small.stay))];
  const say = () => {
    if (code === "pay" && p.bigger) {
      if (pays < SIZE_SAY.most * paid) return `Fewer worse hands call the bigger ${act}, but those that do pay so much more that it earns more.`;
      const draws = (l) => W(m.worse(l).filter(([c]) => drawing(c, d)));
      const wet = !m.river && draws(big.stay) >= SIZE_SAY.draws * pays && draws(big.stay) >= SIZE_SAY.most * draws(small.stay);
      if (wet) return `Many of the worse hands that call are draws, and most of them pay the bigger ${act} too. Make them pay for the next card.`;
      return `Most of the worse hands that call the smaller ${act} pay the bigger one too${eg(like(m.worse(big.stay), m.worse(m.theirs)))}. The small one leaves money behind.`;
    }
    if (code === "pay") return pays > SIZE_SAY.few * paid ? `Too many worse hands${like(m.worse(turned), m.worse(m.theirs))} let go of the bigger ${act}. The smaller one keeps them in, and that earns more.` : `Most of the worse hands that would pay the smaller ${act}${like(m.worse(turned), m.worse(m.theirs))} fold to the bigger one.`;
    if (code === "save" && !p.bigger) {
      const more = big.fold - small.fold;
      if (small.beats < 0.3) return more <= SIZE_SAY.nearly ? `The smaller ${act} makes nearly as many hands fold, and you lose less when it is called.` : `The bigger ${act} gets some more folds, but not enough for what it risks.`;
      if (pays < 0.8 * paid && W(m.over(big.stay)) >= SIZE_SAY.most * W(m.over(small.stay))) return `The bigger ${act} drives out worse hands${like(m.worse(turned), m.worse(m.theirs))}, while most of the better ones stay.`;
      return `Better hands call both sizes, and against them the bigger ${act} costs you more.`;
    }
    if (code === "folds" && p.bigger) return `Better hands${like(m.over(turned), m.over(m.theirs), true)} call the smaller ${act} but fold to the bigger one.`;
    if (code === "deny" && p.bigger && !m.river) return `The bigger ${act} makes more hands fold that could still have beaten you by the end.`;
    return "";
  };
  const text = say();
  if (!text) return null;
  return { code, text, more: extra(d, best, other, p, act, own), tip: TIP[code + (p.bigger ? "+" : "-")] };
}
/** " like KQ or KJ" at the end of a sentence. */
const eg = (t) => t.replace(/^ like/, ", such as");
const drawing = (c, d) => ((r) => r.group < 2 && r.draws.some((x) => x.k !== "backdoor"))(read(COMBOS[c], d.board));

/** What the whole range does, where that is part of the reason: big bets go with strong hands and bluffs, small ones with the hands in between. "" where the solution does not show it. */
function extra(d, best, other, p, act, own) {
  const [i, j] = p.bigger ? [best, other] : [other, best]; // the bigger and the smaller size
  const [b, s] = [rangeAt(d, i), rangeAt(d, j)];
  const mine = d.ranked?.find(([c]) => COMBOS[c].every((x) => d.hero.cards.includes(x)))?.[1];
  if (mine === undefined) return "";
  const split = b && b.mid <= SIZE_SAY.mid && b.strong >= 0.15 && b.weak >= 0.15;
  const [me, many] = own;
  const is = many ? "are" : "is";
  const hand = d.street === 3 || read(d.hero.cards, d.board).group < 2 ? "a bluff" : "";
  if (split && p.bigger && (mine >= 0.8 || (mine < 0.4 && hand))) return `${torn(d, i) >= SIZE_SAY.most ? `Most of ${d.meet.foe}'s hands beat a bluff and lose to a strong hand, and a big ${act} is hardest on those.` : `The solver ${act}s big here with strong hands and bluffs, and hardly anything in between.`} Yours is ${mine >= 0.8 ? "a strong one" : hand}.`;
  if (split && !p.bigger && mine >= 0.4 && mine < 0.8) return `A ${act} that big is for very strong hands and bluffs, and ${me} ${is} in between.`;
  if (!p.bigger && s && s.mid >= SIZE_SAY.midHere && mine >= 0.4 && mine < 0.8) return `The smaller ${act} is where the solver puts its medium hands, and ${me} ${is} one of them.`.replace("are one of them", "belong there").replace("is one of them", "belongs there");
  const over = d.meet.worse(d.meet.theirs);
  if (!p.bigger && !d.meet.river && mine >= 0.6 && W(over) > 0 && 1 - d.meet.wins(over) <= SIZE_SAY.caught) return "The hands you beat seldom catch up, so there is little to protect.";
  return "";
}

const TIP = {
  "pay+": "Before you bet, name the worse hands that call. If they would pay more, ask for more.",
  "pay-": "Before you bet, name the worse hands that call. Then pick the size they can still pay.",
  "save-": "The more often you are beaten when called, the less you should put in.",
  "folds+": "When you want better hands to fold, bet enough to make them.",
  "deny+": "On the turn, bet more when many hands can still catch up with yours.",
};
