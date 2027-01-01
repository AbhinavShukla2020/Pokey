// What is special about this very hand, for the reasons in plain.js: facts counted from the solution, and the half sentences they give.
// Every one is "" or null where the figures do not bear it out. test/tutor/plain-claims.mjs works each of them out again.
//
//   allDraws(d)            {flush, suit, best, straight, gutshot, cards}: every draw of the hand at once. `best`: nobody can hold a higher flush
//                          draw; `cards`: how many cards in the deck make the flush or the straight
//   bare(list, d)          of a list of hands: {none: without a pair, draw: how many of those have a real draw, over: how many of those beat the
//                          player's hand all the same}
//   kindOfAll(list, d)     "a flush" where 55 in 100 or more of a list are one kind of strong hand, else ""
//   blocks(d, all, part)   {card, kind, took, of: so many of the hands of that kind in `part`, or of all of them where `kind` is ""} for the card of the player's that takes most from `part` of the hands `all`, or null where that is little
//   passes(d)              does nearly every hand check here, because the other player bet or raised last and is still to act? {before: before the
//                          flop, strong: the good hands too} or null
//   seatsSay(d)            from which seats the hand is a raise and from which a fold, or against whose raise the big blind plays it, or ""
import { COMBOS, rank, read, suit, className, classOf } from "./cards.js";
import { bb, sum } from "./util.js";
import { isAggro, kindOf, mainOf } from "./model.js";

const W = (l) => sum(l.map((x) => x[1]));
const SUIT = ["clubs", "diamonds", "hearts", "spades"];
const RANK = ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
export const cardName = (c) => `${RANK[rank(c)]} of ${SUIT[suit(c)]}`;
const and = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);

export function allDraws(d) {
  const r = read(d.hero.cards, d.board);
  const of = (k) => r.draws.find((x) => x.k === k);
  const [f, s, g] = [of("flush draw"), of("straight draw"), of("gutshot")];
  const seen = [...d.hero.cards, ...d.board];
  const at = f ? [0, 1, 2, 3].find((q) => seen.filter((c) => suit(c) === q).length === 4 && d.hero.cards.some((c) => suit(c) === q)) : -1;
  const makes = f || s || g ? Array.from({ length: 52 }, (_, c) => c).filter((c) => !seen.includes(c) && ["flush", "straight", "straight flush"].includes(read(d.hero.cards, [...d.board, c]).cat)) : [];
  return { flush: !!f, suit: at, best: f?.text === "nut flush draw", straight: !!s, gutshot: !!g, cards: makes.length };
}

const drew = (r) => r.draws.some((x) => x.k !== "backdoor");
export function bare(list, d, behind) {
  const l = list.map(([c, w]) => [c, w, read(COMBOS[c], d.board)]).filter((x) => x[2].group < 2);
  const [all, none] = [W(list), W(l)];
  return { none: all ? none / all : 0, draw: none ? W(l.filter((x) => drew(x[2]))) / none : 0, over: none ? W(behind(l)) / none : 0 };
}
const STRONG = { flush: "a flush", straight: "a straight", "full house": "a full house", trips: "three of a kind", set: "a set" };
export function kindOfAll(list, d) {
  const all = W(list);
  const by = {};
  for (const [c, w] of list) { const k = read(COMBOS[c], d.board).cat; by[k] = (by[k] || 0) + w; }
  return STRONG[Object.keys(by).find((k) => STRONG[k] && by[k] >= 0.55 * all)] || "";
}

const MANY = { flush: "flushes", straight: "straights", set: "sets", "full house": "full houses", "top pair": "top pairs", overpair: "overpairs", trips: "hands with three of a kind", "two pair": "hands with two pair" };
/** From which share of `part` on a card is worth a word, and how much more of it the card has to be in than of all the hands together. */
const [TAKES, MORE] = [0.12, 0.04];
export function blocks(d, all, part) {
  const [n, t] = [W(all), W(part)];
  if (!n || !t) return null;
  const on = (l, card) => l.filter(([c]) => COMBOS[c].includes(card));
  const of = d.hero.cards.map((card) => {
    const l = on(part, card);
    const by = {};
    for (const [c, w] of l) { const k = read(COMBOS[c], d.board).cat; by[k] = (by[k] || 0) + w; }
    const k = Object.keys(by).sort((a, b) => by[b] - by[a])[0];
    const kind = k && by[k] >= 0.6 * W(l) && MANY[k] ? MANY[k] : "";
    return { card, share: W(l) / t, more: W(l) / t - W(on(all, card)) / n, kind, took: kind ? by[k] : W(l), of: kind ? W(part.filter(([c]) => read(COMBOS[c], d.board).cat === k)) : t };
  }).sort((a, b) => b.more - a.more)[0];
  return of.share >= TAKES && of.more >= MORE ? of : null;
}

export function passes(d) {
  const v = d.view;
  if (!v?.mix || d.toCall > 0 || v.player !== 0 || !d.acts.some(isAggro)) return null;
  const x = d.acts.findIndex((a) => a.t === "x");
  if (!(v.mix[x] >= 0.95)) return null;
  const last = (d.trail || []).filter((t) => t.a && isAggro(t.a)).at(-1);
  if (last ? last.p === v.player || last.street !== d.street - 1 : d.street !== 1) return null; // somebody checked in between: then it is nobody's turn to go on
  const before = !last;
  if (before) {
    const h = d.history || [];
    const flop = h.findIndex((t) => t.startsWith("Flop"));
    const up = h.slice(0, Math.max(0, flop)).map((t) => /^(\S+) (?:raises|goes all-in)/.exec(t)?.[1]).filter(Boolean).at(-1);
    if (!up || up === d.seats[d.hero.seat].name) return null;
  }
  let [all, on] = [0, 0];
  for (const [c, h] of v.hands) if (v.reach[v.player][c] > 1e-4 && read(COMBOS[c], d.board).group >= 5) (all += v.reach[v.player][c]), (on += v.reach[v.player][c] * h.freq[x]);
  return { before, strong: all > 0 && on >= 0.9 * all };
}

/* ---------- before the flop: the same hand in other seats ---------- */

/** What a seat does with the hand: "play", "fold" or "close", or null where that is not known. A share says so only where the chart is nearly pure; a
 * measured hand has its side where that is clear and else is close, and one measured too roughly is not known. */
export function doesThere(pf, k) {
  const f = pf?.acts?.findIndex((a) => a.t === "f") ?? -1;
  const q = pf?.grid?.[k];
  if (!q || pf.over || !pf.known || f < 0) return null;
  const o = pf.measured?.[k];
  if (o) return o.how === "rough" ? null : o.how !== "clear" ? "close" : o.side === "fold" ? "fold" : "play";
  if (pf.stays?.[k]) return "play";
  const play = 1 - q[f] / (sum(q) || 1);
  return play >= 0.9 ? "play" : play <= 0.1 ? "fold" : "close";
}
export function seatsSay(d) {
  const m = d.meet;
  // The first seats of a table of seven or eight are left out: their charts were never measured hand by hand. A rule for every seat then begins with the first that was.
  const l = m?.seats?.filter((x) => !x.far);
  if (!l || l.length < 3 || l.some((x) => !x.does)) return "";
  const far = l.length < m.seats.length;
  const every = far ? `from ${l[0].name} and every later seat before the small blind` : "from every seat before the small blind";
  const any = far ? `from ${l[0].name} or any later seat but the small blind` : "from any seat but the small blind";
  // From the first seat on the hand may only get better. Where it does not, there is no rule in it.
  const at = { fold: 0, close: 1, play: 2 };
  if (l.some((x, i) => i && at[x.does] < at[l[i - 1].does])) return "";
  const of = (k) => l.filter((x) => x.does === k).map((x) => x.name);
  const [out, near, up] = [of("fold"), of("close"), of("play")];
  const hand = className(classOf(...d.hero.cards));
  const kind = kindOf(d.acts[mainOf(d)]);
  const here = l.find((x) => x.here)?.does;
  if (here !== "close" && here !== (kind === "fold" ? "fold" : "play")) return "";
  const raise = m.first ? "" : `a raise to ${bb(d.toCall + 1)}`; // the rule holds for this size of raise
  if (near.length === l.length) return m.first ? `${hand} is close ${every}${l.every((x) => x.gain < 0.1) ? ", so a fold costs next to nothing" : ""}.` : `In the big blind ${hand} is close against ${raise} ${any}.`;
  const closes = near.length ? ` ${m.first ? "From" : "Against"} ${and(near)} it is close.` : "";
  if (m.first) {
    if (up.length === l.length) return `${hand} is good enough to raise ${every}.`;
    if (out.length === l.length) return `${hand} is a fold ${every}.`;
    if (!up.length || !out.length) return up.length ? `Raise ${hand} from ${and(up)}.${closes}` : `Fold ${hand} from ${and(out)}.${closes}`;
    return `Fold ${hand} from ${and(out)}, raise it from ${and(up)}.${closes}`;
  }
  if (up.length === l.length) return `In the big blind ${hand} is good enough to play against ${raise} ${any}.`;
  if (out.length === l.length) return `In the big blind ${hand} is a fold against ${raise.replace("a ", "every ")}${far ? ` from ${l[0].name} or later` : ""}, except perhaps from the small blind.`;
  if (!up.length || !out.length) return up.length ? `In the big blind play ${hand} against ${raise} from ${and(up)}.${closes}` : `In the big blind fold ${hand} against ${raise} from ${and(out)}.${closes}`;
  return `In the big blind fold ${hand} against ${raise} from ${and(out)}, play it against ${and(up)}.${closes}`;
}
