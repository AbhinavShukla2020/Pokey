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
//   storedAs(a)        -> a stored answer for labelOf() and toneOf(): "Wrong size" there as well
//   scoreOf(a)         -> the points of a stored answer by the same rule, old ones too, or null where it counts for nothing
//
// Turns: lateSize(), a rule of its own, chosen and judged against solves with twice as many sizes. Rivers: always "unsure", since their rule failed.
// Flops: the rule of menu.js, with switches of its own (FLOP_SIZES in trust.js): "fine" is no more than about as good as any size offered, "wrong" is only ever too big, and most sizes are "unsure".
import { sum } from "./util.js";
import { COMBOS, read } from "./cards.js";
import { strength } from "./dealer.js";
import { sizeMark as flopMark, sizeHas } from "./menu.js";
import { GRADES, counts, deepOnes, grade, isAggro, lateSize, margin, readAct } from "./model.js";

/** What tells by which verdict a turn or river was graded: that it had one, in which pot, and by whose charts (`av` and `sa`, attempt() in model.js). */
const judgedBy = (a) => a.av && { av: 1, key: a.k, ...(a.sa && { sa: a.sa }) };

const NONE = Object.freeze({ mark: "unsure", best: null, loss: null });
export const sizesOf = (d, i) => (d.acts?.[i] && isAggro(d.acts[i]) ? d.acts.map((_, j) => j).filter((j) => d.acts[j].t === d.acts[i].t).sort((a, b) => d.acts[a].to - d.acts[b].to) : []);
const right = (g) => counts(g) && g.score === 100;

export { LATE_SIZE, lateSize } from "./model.js"; // the rule for turns and rivers, where grade() uses it too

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
/** The size the solution mostly uses for this play with this hand: its index, or null where none has the half of it. */
export const usualSize = (d, i) => { const of = sizesOf(d, i); const all = sum(of.map((j) => d.freq[j])); return of.find((j) => all > 0 && d.freq[j] > all / 2) ?? null; };
export const tooWhat = (d, i, m) => (m?.mark !== "wrong" ? "" : d.acts[i].to > d.acts[m.best].to ? "big" : "small");

/* ---------- what it counts for ---------- */

const half = (score) => Math.round(50 + score / 2);
/** The size by its cost, on the lines of grade(). */
const costly = (d, loss) => ((x, m) => (x < Math.max(0.025, 2 * m) ? "inaccuracy" : x < Math.max(0.08, 3 * m) ? "mistake" : "blunder"))(loss / Math.max(1, d.pot), margin(d));

export function gradeAnswer(d, i, { simple = false } = {}) {
  const g = grade(d, i, { simple });
  if (simple || !d.street || sizesOf(d, i).length < 2 || g.under) return g; // `under`: the size earns less than no bet, so nothing here reads "right"
  const play = grade(d, i, { simple: true });
  if (!right(play)) return play.mixed ? play : g;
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
/**
 * The grade `g` of a flop bet at the bot table or in My hands, with the verdict Practice gives where the bet is right and too big. `to`: what was really bet, since a stored size
 * can stand for a smaller one that nobody judged. Every other grade comes back as it is.
 */
export function withFlopSize(d, i, g, to = d.acts[i]?.to) {
  if (d.street !== 1 || !right(g) || !(to >= 0.95 * d.acts[i].to)) return g;
  const own = gradeAnswer(d, i);
  return wrongSize(own) ? { ...own, wrongSize: true } : g;
}
/** How the reasons are asked for under such a grade (plain.js), or undefined. */
export const sizedFor = (d, g) => (d.street === 1 && wrongSize(g) ? { sized: "wrong", simple: true } : undefined);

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
  return { street: a.s, board: a.b || [], pot: a.pot, toCall: a.tc || 0, acts: a.acts.map(readAct), freq: a.f.map((x) => x / all), ev: a.e, hero: { cards: a.c || [], seat: 0 }, ...judgedBy(a), view: { exploit: a.off } };
};
/** Of a stored turn or river bet: could a size have been too big or too small there, and was it? {big, small, was: "big" | "small" | ""}, or null where that cannot be told. */
export function roomOf(a) {
  const m = markOfStored(a);
  const d = m && m.mark !== "unsure" && spot(a);
  if (!d) return null;
  const all = sizesOf(d, a.a).map((i) => tooWhat(d, i, sizeMark(d, i)));
  return { big: all.includes("big"), small: all.includes("small"), was: m.mark === "wrong" && m.best !== null ? tooWhat(d, a.a, m) : "" };
}
/**
 * A second look by the rules of today may take a grade away. It never gives one that was not there: why an answer had none, such as a line the solver seldom takes, is not kept
 * with it. Only where the record itself says that nothing but the size was open (`sz`, openKept in model.js) does the play count.
 */
const again = (a) => { const d = counts(a.g) || a.sz ? spot(a) : null; return d && sizesOf(d, a.a).length > 1 ? gradeAnswer(d, a.a) : null; };
/** The mark of the size kept with an answer, as it counts today: one on a flop whose sizes have no verdict any more (FLOP_SIZES in trust.js) is open. `sk`: the pot as a key has it, for a hand of the player's own, whose key says nothing of it (own-hands.js). */
export const keptSize = (a) => (a.sz && a.s === 1 && !sizeHas(a.sk || a.k, a.sz === "w" ? "wrong" : "fine") ? "u" : a.sz);
const known = new WeakMap();
/** A stored answer's grade as gradeAnswer() gave it, {grade, loss, score, size}, or null where there was no question of size. */
export function gradeStored(a) {
  if (!known.has(a)) known.set(a, stored(a));
  return known.get(a);
}
function stored(a) {
  if (a.sz && a.sz !== "u" && keptSize(a) === "u") return { grade: GRADES[a.g]?.score === 100 ? a.g : "best", loss: 0, share: null, score: 100, ...(a.cl && { close: true }), size: { ...NONE } }; // a size had a mark only where the play was right
  const old = a.sz ? null : again(a);
  const wasRight = GRADES[a.g]?.score === 100;
  if (old?.size && !wasRight && old.size.mark !== "wrong") return null; // it loses its grade (sizeOpen), and gets no better one
  if (old?.size?.mark === "wrong" && wasRight) old.size = { ...NONE };
  const size = a.sz ? { mark: { w: "wrong", f: "fine", u: "unsure" }[a.sz], best: a.sb ?? null, loss: a.sl ?? null, ...(a.sn && { never: true }) } : old?.size;
  if (!size || (a.sz === "u" && ((g) => g && !g.size)(again(a)))) return null; // kept before `under` was told apart, or before a river play had to be made often enough
  const wrong = size.mark === "wrong";
  const grade = a.sz ? a.pg || a.g : wrong && counts(a.g) && GRADES[a.g].score < 100 ? a.g : old.grade;
  // Nothing was lost by a play that was right with a size that cannot be judged, and no number is given where nobody bets that size.
  const loss = size.mark === "unsure" ? (typeof a.l === "number" ? 0 : null) : size.never ? null : wrong ? size.loss : a.l ?? null;
  return { grade, loss, share: null, score: wrong ? half(GRADES[grade].score) : 100, ...(a.cl && { close: true }), size };
}
/**
 * An answer from another page than Practice (the bot table, a hand played elsewhere) or a card, whose stored grade is about the size alone where grade() says today that no size can be told, or calls it right: it has no grade.
 * What is stored stays.
 */
export function sizeOpen(a) {
  if (!(a?.s > 1) || a.sm || (a.sz && a.sz !== "u") || a.np > 2 || /^mw/.test(a.k || "") || !counts(a.g) || !Array.isArray(a.e) || !Array.isArray(a.f) || !Array.isArray(a.acts) || a.e.length !== a.acts.length || !/^[br]/.test(a.acts[a.a] || "")) return false;
  const all = a.f.reduce((x, y) => x + y, 0) || 1;
  const g = grade({ street: a.s, board: a.b || [], pot: a.pot, toCall: a.tc || 0, acts: a.acts.map(readAct), freq: a.f.map((x) => x / all), ev: a.e, hero: { cards: a.c || [], seat: 0 }, ...judgedBy(a), view: { exploit: a.off || 0 } }, a.a);
  return !!(g.anySize || g.under) || (!a.sz && GRADES[a.g].score < 100 && (!counts(g) || g.score === 100));
}
/** What a stored answer is called and in which colour, as in Practice: labelOf() and toneOf() of model.js take it. */
export const storedAs = (a) => gradeStored(a) || { grade: a.g };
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
