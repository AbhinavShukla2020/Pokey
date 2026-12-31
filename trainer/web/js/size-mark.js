// Is the size of a bet right? The play (bet or check) and the size are two questions, and each has its own answer. Pure, no page.
//
//   sizeMark(d, i)     -> {mark: "wrong" | "fine" | "unsure", best: index of the best size or null, loss: bb behind it or null}
//   sizesOf(d, i)      -> the indices of all sizes of the play i, smallest first; fewer than two: there is no question of size
//                         With `never: true` a wrong size is one that nobody bets there: then no amount is said
//   oneSize(d)         -> the sizes to choose from where only one is right (drill "How much?"), or null
//   tooWhat(d, i, m)   -> "big" | "small" | "" for a mark "wrong"
//   gradeAnswer(d, i, {simple}) -> what grade() says, with play and size apart: `size` is the mark where there was a question of size and the play was right.
//                         A right play of a wrong size gets half of the points for the play and the other half by what the size costs
//   sizeKept(d, i, g)  -> what is kept with a stored answer: {sz: "w" | "f" | "u", sb: index of the best size, sl: bb behind it, pg: grade of the play}
//   scoreOf(a)         -> the points of a stored answer by the same rule, old ones too, or null where it counts for nothing
//
// Turns: lateSize(), a rule of its own, chosen and judged against solves with twice as many sizes. Rivers: always "unsure", since their rule failed.
// Flops: the rule of menu.js, with switches of its own (FLOP_SIZES). While those are off it is always "unsure", and no best size is named (SIZES_SAY in model.js).
import { sum } from "./util.js";
import { COMBOS, read } from "./cards.js";
import { strength } from "./dealer.js";
import { sizeMark as flopMark } from "./menu.js";
import { GRADES, counts, deepOnes, grade, isAggro, margin, readAct } from "./model.js";

const NONE = Object.freeze({ mark: "unsure", best: null, loss: null });
export const sizesOf = (d, i) => (d.acts?.[i] && isAggro(d.acts[i]) ? d.acts.map((_, j) => j).filter((j) => d.acts[j].t === d.acts[i].t).sort((a, b) => d.acts[a].to - d.acts[b].to) : []);
const right = (g) => counts(g) && g.score === 100;

/**
 * Turns. Plan, limits and counts: bot/eval/SIZE-LATE.md. For bets where betting is right; a raise has no size mark, nor has a bet where betting itself is wrong or in doubt.
 *   wrong    the hand picks the size less than 15% of the time and it loses at least LATE_SIZE.wrong of the pot against the hand's best size
 *   fine     the best size, where every other one loses at least LATE_SIZE.clear; also a size that the hand picks for a quarter of its bets
 *   unsure   the rest, which is most answers: with more sizes to choose from another one can be a little better
 * Rivers have no size mark: the rule for them failed its one judgement (right with these ranges, too often wrong with those of a finer turn). Do not switch it on without new spots.
 * An all-in for more than two and a half pots (deepOnes) is never fine and never the best size. `never`: nobody in the range makes this size, so that it is not made is sure, but not what it costs.
 */
export const LATE_SIZE = Object.freeze({ 2: Object.freeze({ wrong: 0.04, clear: 0.015, often: 0.25 }) });
export function lateSize(d, i) {
  const line = LATE_SIZE[d.street];
  if (!line || !d.ev || d.acts?.[i]?.t !== "b" || !right(grade(d, i, { simple: true }))) return NONE;
  const all = sizesOf(d, i);
  const deep = deepOnes(d);
  const own = all.filter((j) => !deep.includes(j));
  if (all.length < 2 || !own.length) return NONE;
  const best = own.reduce((x, y) => (d.ev[y] > d.ev[x] ? y : x));
  const behind = (j) => (d.ev[best] - d.ev[j]) / Math.max(1, d.pot);
  const loss = Math.max(0, d.ev[best] - d.ev[i]);
  if (d.freq[i] < 0.15 && behind(i) >= Math.max(line.wrong, margin(d))) return { mark: "wrong", best, loss, ...(d.view?.mix?.[i] < 0.001 && { never: true }) };
  if (!own.includes(i)) return NONE;
  const clear = i === best && own.length > 1 && own.every((j) => j === i || behind(j) >= line.clear);
  return clear || (d.freq[i] >= 0.15 && d.freq[i] >= line.often * sum(all.map((j) => d.freq[j]))) ? { mark: "fine", best, loss } : NONE;
}

export function sizeMark(d, i) {
  if (!(d.street > 0) || d.multi || d.limits || d.marks || d.proxy) return NONE;
  if (d.street > 1) return lateSize(d, i);
  return right(grade(d, i, { simple: true })) ? flopMark(d, i) : NONE;
}
/** For the drill "How much?": the sizes to choose from where exactly one of them is right and every other one wrong, else null. {of: indices, best, slot: 0 the smallest, 1 in between, 2 the biggest} */
export function oneSize(d) {
  const deep = deepOnes(d); // an all-in of many pots has no grade, so it is not asked about
  const of = sizesOf(d, d.acts.findIndex((a) => a.t === "b")).filter((i) => !deep.includes(i));
  if (of.length < 3) return null;
  const marks = of.map((i) => sizeMark(d, i).mark);
  const k = marks.indexOf("fine");
  return k >= 0 && marks.every((m, j) => (j === k ? m === "fine" : m === "wrong")) ? { of, best: of[k], slot: k === 0 ? 0 : k === of.length - 1 ? 2 : 1 } : null;
}
export const tooWhat = (d, i, m) => (m?.mark !== "wrong" ? "" : d.acts[i].to > d.acts[m.best].to ? "big" : "small");

/* ---------- what it counts for ---------- */

const half = (score) => Math.round(50 + score / 2);
/** The size by its cost, on the lines of grade(). */
const costly = (d, loss) => ((x, m) => (x < Math.max(0.025, 2 * m) ? "inaccuracy" : x < Math.max(0.08, 3 * m) ? "mistake" : "blunder"))(loss / Math.max(1, d.pot), margin(d));

export function gradeAnswer(d, i, { simple = false } = {}) {
  const g = grade(d, i, { simple });
  if (simple || !d.street || sizesOf(d, i).length < 2) return g;
  const play = grade(d, i, { simple: true });
  if (!right(play)) return g;
  const size = sizeMark(d, i);
  if (size.mark === "fine") return { ...(right(g) ? g : play), size };
  // Which size is best cannot be told: then the answer is as good as the play.
  if (size.mark === "unsure") return { ...play, size };
  const key = counts(g) && g.score < 100 ? g.grade : typeof size.loss === "number" ? costly(d, size.loss) : "mistake";
  // `never`: nobody bets this size here. That is certain; what it costs is not one number, so none is given.
  const loss = size.never ? null : size.loss;
  return { grade: key, loss, share: loss === null ? null : loss / Math.max(1, d.pot), score: half(GRADES[key].score), size };
}
/** Do the usual words, which go by grade(), say something else about the size than the mark does? Then they are asked about the play alone, as for an answer without a size. */
export const playOnly = (d, i, g) => !!g?.size && ((e) => (g.size.mark === "wrong") !== (counts(e) && e.score < 100) || (g.size.mark === "unsure" && !right(e)))(grade(d, i));
export const wrongSize = (g) => g?.size?.mark === "wrong";

export const sizeKept = (d, i, g) => {
  const m = g?.size;
  if (!m) return {};
  const priced = typeof m.loss === "number" && !m.never;
  return { sz: m.mark[0], pg: g.grade, ...(m.mark !== "unsure" && { sb: m.best, ...(priced ? { sl: Math.round(m.loss * 1000) / 1000 } : { sn: 1 }) }) };
};

/** A stored answer from the time before sizes were kept, as far as it can be judged again: a turn or river of two players from Practice, answered with a size. */
const spot = (a) => {
  if (!(a.s > 1) || a.sm || a.hint || a.d === "play" || a.np > 2 || /^(mw|play)\|/.test(a.k || "") || a.off === undefined || !Array.isArray(a.e) || a.e.length !== a.acts?.length || !Array.isArray(a.f)) return null;
  const all = a.f.reduce((x, y) => x + y, 0) || 1;
  return { street: a.s, board: a.b || [], pot: a.pot, toCall: a.tc || 0, acts: a.acts.map(readAct), freq: a.f.map((x) => x / all), ev: a.e, hero: { cards: a.c || [], seat: 0 }, view: { exploit: a.off } };
};
/** Of a stored turn or river bet: could a size have been too big or too small there, and was it? {big, small, was: "big" | "small" | ""}, or null where that cannot be told. */
export function roomOf(a) {
  const m = markOfStored(a);
  const d = m && m.mark !== "unsure" && spot(a);
  if (!d) return null;
  const all = sizesOf(d, a.a).map((i) => tooWhat(d, i, sizeMark(d, i)));
  return { big: all.includes("big"), small: all.includes("small"), was: m.mark === "wrong" && m.best !== null ? tooWhat(d, a.a, m) : "" };
}
const again = (a) => { const d = spot(a); return d && sizesOf(d, a.a).length > 1 ? gradeAnswer(d, a.a) : null; };
const known = new WeakMap();
/** A stored answer's grade as gradeAnswer() gave it, {grade, loss, score, size}, or null where there was no question of size. */
export function gradeStored(a) {
  if (!known.has(a)) known.set(a, stored(a));
  return known.get(a);
}
function stored(a) {
  const old = a.sz ? null : again(a);
  const size = a.sz ? { mark: { w: "wrong", f: "fine", u: "unsure" }[a.sz], best: a.sb ?? null, loss: a.sl ?? null, ...(a.sn && { never: true }) } : old?.size;
  if (!size) return null;
  const wrong = size.mark === "wrong";
  const grade = a.sz ? a.pg || a.g : wrong && counts(a.g) && GRADES[a.g].score < 100 ? a.g : old.grade;
  // Nothing was lost by a play that was right with a size that cannot be judged, and no number is given where nobody bets that size.
  const loss = size.mark === "unsure" ? (typeof a.l === "number" ? 0 : null) : size.never ? null : wrong ? size.loss : a.l ?? null;
  return { grade, loss, share: null, score: wrong ? half(GRADES[grade].score) : 100, ...(a.cl && { close: true }), size };
}
/** The size mark of a stored answer: {mark, best, loss}, or null where there was no question of size. */
export const markOfStored = (a) => gradeStored(a)?.size || null;
export const scoreOf = (a) => gradeStored(a)?.score ?? (GRADES[a.g] && counts(a.g) ? GRADES[a.g].score : null);

/* ---------- why ---------- */

// Why one size of a bet is better than another with this hand. Pure, no page. Works from what each bet meets (meet() in because.js), so nothing is solved.
//
//   sizeParts(d, best, other)        -> {pay, save, folds, deny, all}: what the better size gains over the other one, in bb, by where it comes from
//   sizeWhy(d, best, other, words)   -> {code, text, more, tip} or null where no part stands out. `words` from plain.js: {like(list, from, better), own}
//   rangeAt(d, i)                    -> {strong, mid, weak}: what the solver holds when it bets this size, as shares
//
// A bet earns in three ways: worse hands call and pay, better hands fold, and hands that could still catch up fold. It loses to the better hands that call. The reason
// that is given is the one that makes up most of the difference between the two sizes, and only when it does. test/tutor/plain-claims.mjs works all of it out again.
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
