// Is the reason without figures (web/js/plain.js) true? Words like "most", "hardly ever" or "worse hands like K9 call" are claims as
// much as percentages are. Every sentence must fit one kind here, and each kind is worked out again from the solution, the charts
// and the cards; nothing is taken from plain.js. A sentence that fits no kind is "unknown" and counts as false, and so does a figure
// with a percent sign, or a word the player may not know. Called by claims.mjs and pre-claims.mjs for every choice of every decision.
import fs from "node:fs";
import { cards as C, load, model } from "./app.mjs";
import { ALONE, aloneIs, SINCE, sinceIs } from "./alone-claims.mjs";
import { OFF_LATE, offHere, ungraded } from "./off-claims.mjs";
import * as pre from "./pre-rules.mjs";
import { afterLead } from "./after-lead.mjs";
import { asCall } from "./as-call.mjs";
import { noRule, ofStandard, saidByStandard, wrongBy } from "./standard-claims.mjs";

const { openOf } = await load("close-opens.js"); // only for how often the chart itself opens a hand

const { against } = await import("./parts-truth.mjs");
const { lookOf } = await load("habits.js");
const { LEAD } = await load("menu.js");
const sum = (l) => l.reduce((a, b) => a + b, 0);
const W = (l) => sum(l.map((x) => x[1]));
const kind = (a) => (model.isAggro(a) ? "r" : a.t);
const E = 0.012; // room for rounding of weights

/** What the words mean, as shares. Written down here a second time, so that a change in plain.js has to be meant. */
const MEANS = {
  "almost all": [0.85, 1], most: [0.6, 1], half: [0.4, 0.6], behind: [0, 0.4], "almost none": [0, 0.15],
};
const within = (x, [a, b]) => x >= a - E && x <= b + E;
const mostly = (x) => x >= 0.5 - E;

export const sentences = (text) => text.split(/(?<=[.?])(?<!^This size is a mistake here\.)\s+(?=[A-Z0-9])|(?<=goes wrong:)\s+/)
  // Right after "Folding is a mistake here." the fold is only called "it".
  .map((s, i, l) => { const m = i === 1 && WRONG.exec(l[0]); return m ? s.replace(/^It (?=throws|is too careful|gives|misses|passes)/, m[1] === "Calling" ? "Just calling " : `${m[1]} `) : s; });
export const BANNED = /\d+ ?%|equity|range advantage|polari[sz]ed|blocker|MDF|SPR|\u2014|\p{Extended_Pictographic}|undefined|NaN|null|\s{2}|\.\./u;

const KINDS = { "a flush": "flush", "a straight": "straight", "a set": "set", "a full house": "full house", "four of a kind": "quads", "a straight flush": "straight flush" };
const DRAWS = { "a flush draw": "flush draw", "a straight draw": "straight draw", "a gutshot": "gutshot" };
/** "A smaller flush" beside a flush of the player's own: said exactly when both have the same kind of hand, and then truly smaller or bigger. */
const KIN = /^a (smaller|lower|bigger|higher) (flush|straight|set|full house)$/;
/** The hands named after "like": are they on the right side, and do they mostly do what is said? `part` does it, `all` could have. */
function named(text, part, all, d, side, least = 0.035) {
  const m = /hands,? like (.*?)(?=,| fold| call| stay| bet| raise| still| will| beat| you| would| among| \(|\.|$)/i.exec(text);
  if (!m) return !/ like /.test(text);
  return m[1].split(" or ").every((w) => {
    const ok = ([c]) => {
      if (!side(c)) return false;
      const r = C.read(C.COMBOS[c], d.board);
      const s = KIN.exec(w);
      if (s) return r.cat === s[2] && C.read(d.hero.cards, d.board).cat === s[2] && /smaller|lower/.test(s[1]) === strength([...d.hero.cards, ...d.board]) > strength([...C.COMBOS[c], ...d.board]);
      if (["a flush", "a straight", "a set", "a full house"].includes(w) && C.read(d.hero.cards, d.board).cat === KINDS[w]) return false;
      const drew = r.draws.find((x) => x.k !== "backdoor")?.k;
      if (KINDS[w]) return r.cat === KINDS[w];
      if (DRAWS[w]) return r.group < 2 && drew === DRAWS[w];
      return C.className(C.CLASS[c]).slice(0, 2) === w && !Object.values(KINDS).includes(r.cat);
    };
    const [p, a] = [W(part.filter(ok)), W(all.filter(ok))];
    // A name without its draws may stand for fewer hands than there are of it, so the share is of those named at least 4%, and four in ten do it.
    return p >= least * W(part.filter(([c]) => side(c))) && p >= 0.45 * a;
  });
}
const TIMES = { "two times in three": 2 / 3, "three times in four": 0.75, "four times in five": 0.8, "nine times in ten": 0.9, "one time in twenty": 0.05, "one time in ten": 0.1, "one time in eight": 0.125, "one time in six": 1 / 6, "one time in five": 0.2, "one time in four": 0.25, "three times in ten": 0.3, "one time in three": 1 / 3, "two times in five": 0.4, "half the time": 0.5, "three times in five": 0.6 };
/** "You put in 5 bb to win 20 bb, so you need to win about one time in five": sum and words. */
function priceSaid(text, d) {
  const m = /[Yy]ou put in ([\d.]+) bb to win ([\d.]+) bb, so you need to win (about|a little more than|a little less than) (.*?)(?:, and .*)?\.$/.exec(text);
  if (!m) return false;
  const { win, need } = model.price(d);
  const y = TIMES[m[4]];
  return Math.abs(m[1] - d.toCall) < 0.06 && Math.abs(m[2] - win) < 0.06 && !!y && Math.abs(need - y) < 0.051 && (m[3] === "about" ? Math.abs(need / y - 1) < 0.07 : m[3] === "a little more than" ? need > y : need < y);
}

/** The bet a sentence without a size means: the solver's own, the player's, or the best one passed up. */
function betOf(t, d, i) {
  if (t.does === "r") return t.bets[t.at];
  if (t.bets[i]) return t.bets[i];
  return t.bets[Object.keys(t.bets).map(Number).sort((a, b) => ((l) => l.includes(a) - l.includes(b))(model.deepOnes(d)) || d.ev[b] - d.ev[a])[0]];
}
const own = (d) => C.read(d.hero.cards, d.board);
const drawOf = (d) => own(d).draws.find((x) => x.k !== "backdoor")?.k;
/** Is the hand called what it is? */
function mine(text, d) {
  const r = own(d);
  const t = text.toLowerCase();
  const n = /your ((?:[a-z]+ )*?)(?:beats?|is|are|will|can|would|cannot|alone)\b/.exec(t)?.[1].trim() ?? /for your (.*?)\. but/.exec(t)?.[1];
  if (!n) return false;
  if (n === "hand") return true;
  if (n === "four of a kind") return r.cat === "quads";
  const [head, plus] = n.split(" with a ");
  const dr = drawOf(d);
  if (plus === "flush and straight draw") return (head.startsWith("pocket") ? r.text.startsWith(head) : r.cat === head) && r.draws.some((x) => x.k === "flush draw") && r.draws.some((x) => /straight|gutshot/.test(x.k));
  if (plus && plus !== "weak kicker" && plus !== dr) return false;
  if (plus === "weak kicker" && !/weak kicker/.test(r.text)) return false;
  if (["flush draw", "straight draw", "gutshot"].includes(head)) return dr === head && r.group < 2;
  if (head.startsWith("pocket")) return r.text.startsWith(head);
  if (/^\S+ high$/.test(head)) return r.group < 2 && Math.max(...d.hero.cards.map(C.rank)) === ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"].indexOf(head.split(" ")[0]);
  return { "two overcards": "two overcards", "bottom pair": "low pair", "low pair": "low pair" }[head] ? r.cat === { "two overcards": "two overcards", "bottom pair": "low pair", "low pair": "low pair" }[head] : r.cat === head;
}
const makes = (d, want) => Array.from({ length: 52 }, (_, c) => c).filter((c) => ![...d.hero.cards, ...d.board].includes(c)).filter((c) => want(C.read(d.hero.cards, [...d.board, c]), c));
const group = (t, d, f) => W(t.theirs.filter(([c]) => f(C.read(C.COMBOS[c], d.board).group))) / W(t.theirs);
const near = (t, d) => Math.abs(t.gap ?? 0);
const OFF = (d) => Math.max(d.street > 1 ? 0.015 : 0, [0, 3.5, 7, 7][d.street] * (d.exploit ?? d.view?.exploit ?? 0), d.street === 1 && !d.limits && d.view?.close > 0 ? Math.max(d.view.close, d.view.wrong || 0) : 0);
const same = (t) => near(t) <= 2.05 * t.noise + 0.011 / t.pot;
const real = (t) => t.gap > t.low * 0.99 || (t.flat && t.gap > -1e-6);
const later = (t) => t.call.later;
const G = { folding: "f", calling: "c", checking: "x", betting: "r", raising: "r" };
const DOES = { folds: "f", calls: "c", checks: "x", bets: "r", raises: "r" };
/** The same band as in claims.mjs, written down again: better by more than that, and without a grade because other ranges or more bet sizes could change it. */
const MARKED = [0, 0, 0.04, 0.12];
const unsettled = (gap, d) => d.street > 1 && !d.limits && gap >= OFF(d) - 1e-6 && gap < MARKED[d.street] + 1e-6;
/** A flop of a 3-bet pot where other solutions do not all agree on the best play of another kind (`k`: of that kind): it has no grade however much it loses by ours. */
const torn = (t, d, k) => {
  const j = d.view.agree ? d.acts.map((_, x) => x).filter((x) => kind(d.acts[x]) !== t.does && (!k || kind(d.acts[x]) === k)).sort((x, y) => d.ev[y] - d.ev[x])[0] : undefined;
  return j !== undefined && model.voted(d, j) === 0;
};
/** No grade because other ranges could change it: no verdict on this play on a flop that goes by several solutions, or any turn or river after such a flop. */
const openRanges = (d, i) => (d.street === 1 ? !!d.view.agree && model.voted(d, i) === 0 : !!d.tree?.agreed);
/** More than nothing, and less than this solution can be off. */
const leans = (t, d) => Math.abs(t.gap) >= (d.street === 1 && !d.limits && d.view?.close > 0 ? 0.005 / t.pot : t.gap > 0 ? t.low : t.noise) - 1e-6 && Math.abs(t.gap) < OFF(d) * (t.gap < 0 ? 2 : 1) + 1e-6;
const pair = (m, t, d, i) => { const k = [G[m[1].toLowerCase()], G[m[2]]]; return k.includes(t.does) && k[0] !== k[1] && k.every((x) => d.acts.some((a) => kind(a) === x)); };
const reraised = (d) => d.view.bets[d.view.player] > 0;

const { strength } = await load("dealer.js");
/** Is the best bet or raise worth as much as everything else, or more? Then words against it would explain the wrong thing. */
const raiseIsAsGood = (t, d, i) => {
  const best = (up) => Math.max(...d.ev.filter((_, j) => model.isAggro(d.acts[j]) === up));
  const said = t.does === "r" ? d.ev[t.at] : kind(d.acts[i]) === "r" ? d.ev[i] : best(true); // the bet the words are about
  return (said - best(false)) / t.pot > -0.98 * (t.does !== "r" && kind(d.acts[i]) === "r" ? t.low : t.noise); // a seldom raise on a turn or river that loses a little is a little worse, not as good
};
/** A bet with a hand that has little to show: it beats few of theirs, hardly anything worse calls, and a pair would at least fold out better hands. */
const isBluff = (t, b, d) => t.beats < 0.41 && b.beatsStay < 0.31 && (own(d).group < 2 || b.foldsBetter > 0.49);
/** A pair or better of the player's own, or a hand that beats half of theirs as it is: nobody bets such a hand to make the others fold. */
// A hand that beats about half of what they hold (from two in five on), or a pair of its own; the two meet with a hair to spare for the count.
const something = (t, d) => t.beats > 0.394 || (own(d).group >= 2 && !/on the board|the board's|counterfeited/.test(own(d).text));
const nothing = (t, d) => t.beats < 0.406 && (own(d).group < 2 || /on the board|the board's|counterfeited/.test(own(d).text));
const overs = (x, l, t, d) => named(`hands${x}.`, beaten(l, t), beaten(t.theirs, t), d, (c) => t.ahead(c) < 0);
const unders = (x, l, t, d) => named(`hands${x}.`, behind(l, t), behind(t.theirs, t), d, (c) => t.ahead(c) > 0);
/** "This size is a mistake here: mostly better hands like AK call a bet this big.": is the size graded wrong, are the better sizes on that side, and is that what it meets? */
function metBy(text, t, d, b, i) {
  const g = model.grade(d, i);
  if (!model.counts(g) || g.score === 100) return false;
  const act = d.acts[i].t === "b" ? "bet" : "raise";
  const say = text.replace(/^This size is a mistake here: /, "").replace(/\.$/, "");
  const it = / (?:a )(bet|raise) (this big|this small|of this size)/.exec(say);
  if (it) {
    if (it[1] !== act) return false;
    const fine = d.acts.map((a, j) => j).filter((j) => j !== i && kind(d.acts[j]) === "r" && ((y) => !model.counts(y) || y.score === 100)(model.grade(d, j))).map((j) => d.acts[j].to > d.acts[i].to);
    if (/big/.test(it[2]) ? !fine.length || fine.some((x) => x) : /small/.test(it[2]) && (!fine.length || fine.some((x) => !x))) return false;
  }
  const risk = d.acts[i].to - d.view.bets[d.view.player];
  let m = /^it risks ([\d.]+) bb to win ([\d.]+) bb, and if only better hands call, it has to win the pot at once (.*)$/.exec(say);
  if (m) return Math.abs(risk - m[1]) < 0.06 && Math.abs(d.pot - m[2]) < 0.06 && risk > 2.9 * d.pot && oftenSaid(m[3], risk / (risk + d.pot));
  // Won half the time when called, a river bet brings in half the pot at least, whether they fold or not.
  if (/^when a bet (?:this \S+|of this size) is called, you are beaten more often than not$/.test(say)) return t.river && d.acts[i].t === "b" && d.ev[i] < 0.46 * d.pot;
  if (!b) return false;
  m = /^most of the hands you beat(?:, such as (.*?),)? fold to a \S+ (?:this big|of this size)$/.exec(say);
  if (m) return something(t, d) && b.worseFold > 0.54 && (t.river || b.foldsEq < 0.11) && unders(m[1] ? ` like ${m[1]}` : "", b.folds, t, d);
  m = /^it risks ([\d.]+) bb to win ([\d.]+) bb(?:, and (only|almost only|mostly) better hands(.*?) stay in)?$/.exec(say);
  if (m) return Math.abs(b.risk - m[1]) < 0.06 && Math.abs(d.pot - m[2]) < 0.06 && b.risk > 2.9 * d.pot && (!m[3] || (b.beatsStay < { only: 0.025, "almost only": 0.11, mostly: 0.463 }[m[3]] && overs(m[4], b.stay, t, d)));
  const fold = (x) => x === undefined || (t.river && b.worseFold > 0.54 && unders(x, b.folds, t, d));
  m = /^mostly better hands(.*?) (?:call|stay in after) a \S+ (?:this \S+|of this size)(?:, and the worse ones(.*?) fold)?$/.exec(say);
  if (m) return something(t, d) && b.beatsStay < 0.463 && overs(m[1], b.stay, t, d) && fold(m[2]);
  m = /^about half of the hands that (?:call|stay in after) a \S+ (?:this \S+|of this size) beat you(?:, and most of the worse ones(.*?) fold)?$/.exec(say);
  if (m) return something(t, d) && Math.abs(b.beatsStay - 0.5) < 0.062 && fold(m[1]);
  if (/^by the end, the hands that (?:call|stay in after) .* win more often than you do$/.test(say)) return !t.river && b.eqStay < 0.49;
  if (/^\S+ folds a little too seldom for /.test(say)) return nothing(t, d) && b.fold < b.need && b.need - b.fold < 0.11;
  m = /^\S+ folds to it (.*), and a .* has to work (.*) to pay by itself$/.exec(say);
  return !!m && nothing(t, d) && b.fold < b.need && oftenSaid(m[1], b.fold) && oftenSaid(m[2], b.need);
}
/** What is said for a bet or raise beside a quiet play that is as good. */
function speaksFor(say, t, d, b) {
  let m = /^worse hands(.*?) (?:call|stay in)(?:, and better ones(.*?) fold)?$/.exec(say);
  if (m) return b.beatsStay > 0.54 && (t.river || b.eqStay > 0.47) && unders(m[1], b.stay, t, d) && (m[2] === undefined || (b.foldsBetter > 0.39 && b.fold > 0.14 && overs(m[2], b.folds, t, d)));
  m = /^(some )?better hands(.*?) fold$/.exec(say);
  if (m) return overs(m[2], b.folds, t, d) && (m[1] ? t.river && b.foldsBetter > 0.24 && b.fold > 0.19 : b.foldsBetter > 0.39 && b.fold > 0.14);
  if (/^some of the hands that fold(?:, such as .*,)? would have beaten you by the end$/.test(say)) return !t.river && b.foldsEq > 0.19 && b.fold > 0.19 && named(say.replace(/^some of the hands that fold(?:, such as (.*),)? would.*$/, (_, x) => `hands${x ? ` like ${x}` : ""}.`), b.folds, t.theirs, d, () => true);
  if (/^when \S+ (?:calls|stays in), you still win a good part of the time$/.test(say)) return !t.river && b.eqStay > 0.34;
  m = /^some worse hands(.*?) (?:call|stay in)$/.exec(say);
  if (m) return b.beatsStay > 0.29 && unders(m[1], b.stay, t, d);
  return /^\S+ folds often enough to pay for it$/.test(say) && nothing(t, d) && b.fold > b.need - 0.005;
}
/** And what is said for the quiet play. */
function speaksAgainst(say, t, d, b, k) {
  if (/^after it \S+ often bets, and mostly with worse hands$/.test(say)) return k === "check" && !!t.check && t.check.bets > 0.29 && t.check.beats > 0.54 && t.beats > 0.49;
  let m = /^mostly better hands(.*?) (?:call|stay in after) a (?:bet|raise)$/.exec(say);
  if (m) return b.beatsStay < 0.463 && overs(m[1], b.stay, t, d);
  if (/^a bet can be raised, and then you are usually behind$/.test(say)) return !t.river && b.raise > 0.09 && b.eqRaise < 0.41;
  m = /^a (?:bet|raise) makes most of the hands you beat fold(?:, such as (.*))?$/.exec(say);
  if (m) return b.worseFold > 0.54 && t.beats > 0.49 && (t.river || b.foldsEq < 0.21) && unders(m[1] ? ` like ${m[1]}` : "", b.folds, t, d);
  if (/^about half of the hands that (?:call|stay in after) a (?:bet|raise) beat you$/.test(say)) return Math.abs(b.beatsStay - 0.5) < 0.062;
  if (/^by the end, the hands that (?:call|stay in after) a (?:bet|raise) win about as often as you do$/.test(say)) return !t.river && b.eqStay < 0.53 && b.eqStay > 0.44;
  if (/^by the end, the hands that (?:call|stay in after) a (?:bet|raise) win more often than you do$/.test(say)) return !t.river && b.eqStay < 0.46;
  m = /^worse hands(.*?) that fold to a (?:bet|raise) stay in, and can still pay you later$/.exec(say);
  if (m) return !t.river && t.beats > 0.59 && b.fold > 0.19 && unders(m[1], b.folds, t, d);
  m = /^some better hands(.*?) (?:call|stay in after) a (?:bet|raise) too$/.exec(say);
  if (m) return b.beatsStay < 0.86 && overs(m[1], b.stay, t, d);
  return /^you act last, so it shows you the next card for free$/.test(say) && k === "check" && !t.river && d.view.player === 1 && !!drawOf(d);
}
/** Did the player do `was` where the solver, by a margin that means something, does one of `best`? */
const slip = (t, d, i, was, best) => kind(d.acts[i]) === was && best.includes(t.does) && t.does !== was && real(t) && !same(t);
/** The player did `was`, the solver does one of `best`, and the app grades it as wrong. */
const thinks = (t, d, i, was, best) => kind(d.acts[i]) === was && best.includes(t.does) && t.does !== was && ((g) => model.counts(g) && g.score < 100)(model.grade(d, i));
/** "about one time in five", "less than one time in twenty": is it x? */
export const oftenSaid = (text, x) => {
  const m = /^(about|a little more than|a little less than|more than|less than) (.*?)(?: by the end)?$/.exec(text);
  const y = m && TIMES[m[2]]; // the steps are 0.1 apart, and the two counts of the folds differ by up to 0.006
  return !!y && Math.abs(x - y) < 0.06 && (m[1] === "about" ? Math.abs(x / y - 1) < 0.07 : / ?more than/.test(m[1]) ? x > y : x < y);
};
/** "flush draw", "gutshot", "flush and straight draw": does the hand have it, and no pair? */
const drew = (name, d) => (own(d).group < 2 || /on the board/.test(own(d).text)) && (name === "flush and straight draw" ? drawOf(d) === "flush draw" && own(d).draws.some((x) => /straight|gutshot/.test(x.k)) : drawOf(d) === name);
/** Two pair or better, or an overpair, as a share of all that seat `p` can hold here. */
const strongShare = (d, p) => {
  const l = [...d.view.reach[p]].map((w, c) => [c, w]).filter(([c, w]) => w > 1e-4 && !C.COMBOS[c].some((x) => d.board.includes(x)));
  const over = (c) => { const [a, b] = C.COMBOS[c].map(C.rank); return a === b && a > Math.max(...d.board.map(C.rank)); };
  return W(l.filter(([c]) => C.read(C.COMBOS[c], d.board).group >= 5 || over(c))) / W(l);
};
const raisesBefore = (d) => { const l = []; for (const x of d.history) { if (/^Flop/.test(x)) break; if (/ raises to | goes all-in/.test(x)) l.push(x.split(" ")[0]); } return l; };
const RANK = ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];

/* ---------- what telling.js says of the very hand ---------- */

const on = (l, c) => W(l.filter(([x]) => C.COMBOS[x].includes(c))) / (W(l) || 1);
const KIND_OF = { flushes: "flush", straights: "straight", sets: "set", "full houses": "full house", "top pairs": "top pair", overpairs: "overpair", "hands with three of a kind": "trips", "hands with two pair": "two pair" };
const cardFrom = (s) => { const [r, q] = s.split(" of "); return RANK.indexOf(r) * 4 + ["clubs", "diamonds", "hearts", "spades"].indexOf(q); };
/** Is the player's card really one of theirs, in a good part of `l`, in more of it than of all their hands, and mostly in the kind of hand named? */
function takes(card, what, l, all, d) {
  const c = cardFrom(card);
  const mine = l.filter(([x]) => C.COMBOS[x].includes(c));
  return d.hero.cards.includes(c) && on(l, c) > 0.11 && on(l, c) > on(all, c) + 0.03 && (what === "hands" || W(mine.filter(([x]) => C.read(C.COMBOS[x], d.board).cat === KIND_OF[what])) > 0.58 * W(mine));
}
/** Does the whole range check, and is the other player the one who raised or bet last on the street before? */
function allCheck(d) {
  const v = d.view;
  if (v.player !== 0 || d.toCall > 0) return false;
  const x = d.acts.findIndex((a) => a.t === "x");
  const [r, y] = [...v.reach[0]].reduce((s, w, c) => { const q = v.at(c); return q && w > 1e-4 ? [s[0] + w, s[1] + w * q.freq[x]] : s; }, [0, 0]);
  const bets = (d.trail || []).filter((q) => q.a && model.isAggro(q.a));
  const last = bets.at(-1);
  return y / r > 0.94 && (last ? last.p === 1 && last.street === d.street - 1 : d.street === 1 && raisesBefore(d).at(-1) !== undefined && raisesBefore(d).at(-1) !== d.seats[d.hero.seat].name);
}
const deckMakes = (d) => makes(d, (r) => /^(?:flush|straight|straight flush)$/.test(r.cat)).length;
const NUMBER = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen"];
const winsOf = (t, d, l) => { t.eqs ??= t.wins ?? new Map(); return sum(l.map(([c, w]) => w * t.eqAt(c))) / (W(l) || 1); };
/** "the best hand there is", worked out over every hand the other player could be dealt. `right now` only while cards are still to come. */
export function unbeaten(text, d) {
  const gone = [...d.hero.cards, ...d.board];
  return /right now/.test(text) === d.board.length < 5 && C.COMBOS.every((h) => h.some((c) => gone.includes(c)) || strength([...h, ...d.board]) <= strength(gone));
}
/** "Another club makes the best flush, and other cards make a straight": card by card, and no higher card of the suit is out. */
export function flushSaid(text, d) {
  const m = /another (club|diamond|heart|spade) makes (a|the best) flush(, and (?:other cards make|another card makes) a straight)?\.$/.exec(text);
  if (!m) return false;
  const s = { club: 0, diamond: 1, heart: 2, spade: 3 }[m[1]];
  const held = (c) => C.suit(c) === s;
  const cards = makes(d, (r, c) => held(c));
  const flush = cards.length > 0 && cards.every((c) => /flush|full house|quads/.test(C.read(d.hero.cards, [...d.board, c]).cat));
  const top = Math.max(...d.hero.cards.filter(held).map(C.rank));
  const best = !Array.from({ length: 13 }, (_, r) => r * 4 + s).some((c) => C.rank(c) > top && !d.board.includes(c) && !d.hero.cards.includes(c));
  return flush && (m[2] === "a" || best) && (!m[3] || makes(d, (r, c) => !held(c) && r.cat === "straight").length >= (/other cards/.test(m[3]) ? 5 : 1));
}
/** Seat `p`'s last act on a street, as a letter. */
const lastOn = (d, p, street) => (d.trail || []).filter((x) => x.a && x.p === p && x.street === street).at(-1)?.a.t;
const portion = (l, d, f) => W(l.filter(([c]) => f(C.read(C.COMBOS[c], d.board), C.COMBOS[c]))) / (W(l) || 1);
const threeUp = (d) => d.board.some((c) => d.board.filter((x) => C.rank(x) === C.rank(c)).length > 2);
const STREET = { turn: 2, river: 3 };
const newest = (d, street) => d.street === STREET[street] && d.board.at(-1);
const CLASS_OF = { "top pair or better": (r) => r.group >= 4, "two pair or better": (r) => r.group >= 5, "a flush": (r) => r.cat === "flush", "a straight": (r) => r.cat === "straight", "a full house": (r) => r.cat === "full house", "three of a kind": (r) => r.cat === "trips", "a set": (r) => r.cat === "set" };
const foeOf = (d) => 1 - d.view.player;
/** What the turn and river sentences of plain.js say of the cards that came and of the betting (story2, missedDraw, callers, hurts). */
const LATE = [
  ["plain late: the card paired them", /^The (\w+) on the (turn|river) paired many of \S+ hands\.$/, (m, t, d) => { const c = newest(d, m[2]); return !!c && RANK[C.rank(c)] === m[1] && t.does === "x" && d.board.filter((x) => C.rank(x) === C.rank(c)).length === 1 && !d.hero.cards.some((x) => C.rank(x) === C.rank(c)) && portion(t.theirs, d, (r, x) => x.some((y) => C.rank(y) === C.rank(c))) > 0.34; }],
  ["plain late: the card made flushes", /^The (club|diamond|heart|spade) on the (turn|river) gave some of \S+ hands a flush\.$/, (m, t, d) => { const c = newest(d, m[2]); const s = { club: 0, diamond: 1, heart: 2, spade: 3 }[m[1]]; return c !== false && c !== undefined && C.suit(c) === s && d.board.filter((x) => C.suit(x) === s).length === 3 && t.does === "x" && own(d).cat !== "flush" && portion(t.theirs, d, (r) => r.cat === "flush") > 0.14; }],
  ["plain late: what called the flop", /^\S+ called your flop bet, (?:but more than half of the hands it still has are without a pair|and most of the hands it still has are a (pair or better))\.$/, (m, t, d) => {
    const none = portion(t.theirs, d, (r) => r.group < 2);
    return d.street === 2 && lastOn(d, foeOf(d), 1) === "c" && d.trail.some((x) => x.a && x.p === d.view.player && x.street === 1 && model.isAggro(x.a)) && (m[1] ? t.does === "x" && none < 0.36 : t.does === "r" && none > 0.49);
  }],
  ["plain late: what a check gave away", /^\S+ checked( the flop| the turn)?, and seldom has two pair or better here\.$/, (m, t, d) => {
    const now = lastOn(d, foeOf(d), d.street);
    return (m[1] ? !now && d.street === (/flop/.test(m[1]) ? 2 : 3) && lastOn(d, foeOf(d), d.street - 1) === "x" : now === "x") && t.does === "r" && !threeUp(d) && portion(t.theirs, d, (r) => r.group >= 5) < 0.13;
  }],
  ["plain late: a draw that missed", /^Your (flush draw|straight draw|gutshot) missed and will (almost never) win at showdown\.$/, (m, t, d) => t.river && own(d).group < 2 && C.read(d.hero.cards, d.board.slice(0, 4)).draws.find((x) => x.k !== "backdoor")?.k === m[1] && t.equity < 0.162],
  ["plain late: who calls a bluff", /^When you are called, it is mostly by (.*), so this is a pure bluff\.$/, (m, t, d, b) => b.eqStay < 0.162 && (t.river || !drawOf(d) || b.eqStay < 0.11) && !threeUp(d) && portion(b.stay, d, CLASS_OF[m[1]] || (() => false)) > (/better/.test(m[1]) ? 0.58 : 0.54)],
  ["plain late: a card that takes folds away", /^Your (\S+ of \S+) works against a bluff: it takes away some of the (.+) that would fold\.$/, (m, t, d, b) => t.does === "x" && t.river && b.fold - b.fold0 < -0.018 && takes(m[1], m[2], b.folds0, t.open, d)],
  ["plain late: what the bigger bet meets", /^Against the bigger bet, more of the worse hands fold and mostly better ones stay\.$/, (m, t, d, b, i) => { const [x, y] = [t.bets[i], t.bets[t.at]]; return !!x && !!y && d.acts[i].to > d.acts[t.at].to && x.beatsStay < 0.46 && y.beatsStay - x.beatsStay > 0.07; }],
  ["plain late: what the bigger bet folds", /^Against the bigger one, \S+ gives up more hands that beat you\.$/, (m, t, d, b, i) => { const [x, y] = [t.bets[i], t.bets[t.at]]; return !!x && !!y && d.acts[i].to < d.acts[t.at].to && y.fold - x.fold > 0.09 && y.foldsBetter > 0.38; }],
];
/** Why one size is better than another (web/js/size-mark.js). `x`: the bigger of the two bets, `y`: the smaller one; `up`: the bigger one is the better one. */
const two = (t, i) => { const [a, b] = [t.bets[t.at], t.bets[i]]; return a && b && t.at !== i ? { up: a.risk > b.risk, x: a.risk > b.risk ? a : b, y: a.risk > b.risk ? b : a } : null; };
const behind = (l, t) => l.filter(([c]) => t.ahead(c) > 0);
const beaten = (l, t) => l.filter(([c]) => t.ahead(c) < 0);
/** Of the hands that call the smaller bet, those that mostly fold to the bigger one. */
const lost = (z) => { const k = new Map(z.y.stay); return z.x.folds.filter(([c, w]) => (k.get(c) || 0) >= 0.48 * w); };
const eg = (m) => m.input.replace(/, such as (.*)\.$/, " hands like $1.");
/** What the solver bets this size with: [share that beats 80% of the other range, share that beats under 40% of it], and where the player's own hand stands. */
function betsWith(d, risk, t) {
  const v = d.view;
  const j = d.acts.findIndex((a) => model.isAggro(a) && Math.abs(a.to - v.bets[v.player] - risk) < 1e-6);
  const foe = [...v.reach[1 - v.player]].map((w, c) => [strength([...C.COMBOS[c], ...d.board]), w, c]).filter((x) => x[1] > 0 && !C.COMBOS[x[2]].some((k) => d.board.includes(k)));
  const all = sum(foe.map((x) => x[1]));
  const over = (s) => sum(foe.map(([z, w]) => (z < s ? w : z === s ? w / 2 : 0))) / all;
  const l = [...v.hands].map(([c, h]) => { const s = strength([...C.COMBOS[c], ...d.board]); return { s, q: over(s), w: v.reach[v.player][c] * h.freq[j] }; }).filter((x) => x.w > 0);
  const n = sum(l.map((x) => x.w));
  const [s, w] = [l.filter((x) => x.q >= 0.8), l.filter((x) => x.q < 0.4)];
  const T = (a) => sum(a.map((x) => x.w));
  const torn = sum(t.theirs.map(([c, r]) => { const z = strength([...C.COMBOS[c], ...d.board]); return T(w.filter((y) => y.s < z)) >= 0.79 * T(w) && T(s.filter((y) => y.s > z)) >= 0.79 * T(s) ? r : 0; })) / W(t.theirs);
  return { strong: T(s) / n, weak: T(w) / n, mid: 1 - (T(s) + T(w)) / n, torn, own: over(strength([...d.hero.cards, ...d.board])) };
}
const split = (z) => z.mid < 0.21 && z.strong > 0.14 && z.weak > 0.14;
const SIZES = [
  ["size: cannot be told", /^The play is right\.$|^(?:Betting|Raising) is right too\.$|^Which size is best cannot be told here\.$/, (m, t, d, b, i) => !!model.grade(d, i).anySize],
  ["size: worse hands pay the bigger one", /^Most of the worse hands that call the smaller (?:bet|raise) pay the bigger one too(?:, such as .*)?\.$/, (m, t, d, b, i) => { const z = two(t, i); return z?.up && W(behind(z.x.stay, t)) > 0.59 * W(behind(z.y.stay, t)) && (!/such as/.test(m[0]) || named(eg(m), behind(z.x.stay, t), t.theirs, d, (c) => t.ahead(c) > 0)); }],
  ["size: money left behind", /^The small one leaves money behind\.$/, (m, t, d, b, i) => { const z = two(t, i); return z?.up && W(behind(z.x.stay, t)) * z.x.risk > W(behind(z.y.stay, t)) * z.y.risk; }],
  ["size: fewer pay, but more", /^Fewer worse hands call the bigger (?:bet|raise), but those that do pay so much more that it earns more\.$/, (m, t, d, b, i) => { const z = two(t, i); const [x, y] = z ? [W(behind(z.x.stay, t)), W(behind(z.y.stay, t))] : []; return z?.up && x < y && x * z.x.risk > y * z.y.risk && d.ev[t.at] > d.ev[i]; }],
  ["size: draws pay", /^Many of the worse hands that call are draws, and most of them pay the bigger (?:bet|raise) too\.$|^Make them pay for the next card\.$/, (m, t, d, b, i) => { const z = two(t, i); if (!z?.up || t.river) return false; const f = (l) => W(behind(l, t).filter(([c]) => { const r = C.read(C.COMBOS[c], d.board); return r.group < 2 && r.draws.some((q) => q.k !== "backdoor"); })); return f(z.x.stay) > 0.24 * W(behind(z.x.stay, t)) && f(z.x.stay) > 0.59 * f(z.y.stay); }],
  ["size: worse hands let go", /^Too many worse hands.* let go of the bigger (?:bet|raise)\.$|^The smaller one keeps them in, and that earns more\.$/, (m, t, d, b, i) => { const z = two(t, i); return z && !z.up && W(behind(z.x.stay, t)) * z.x.risk < W(behind(z.y.stay, t)) * z.y.risk && named(m[0].replace(/ let go/, " fold"), behind(lost(z), t), t.theirs, d, (c) => t.ahead(c) > 0); }],
  ["size: worse hands fold", /^Most of the worse hands that would pay the smaller (?:bet|raise)(.*?) fold to the bigger one\.$/, (m, t, d, b, i) => { const z = two(t, i); return z && !z.up && W(behind(z.x.stay, t)) < 0.41 * W(behind(z.y.stay, t)) && named(`hands${m[1]}`, behind(lost(z), t), t.theirs, d, (c) => t.ahead(c) > 0); }],
  ["size: worse hands driven out", /^The bigger (?:bet|raise) drives out worse hands(.*?), while most of the better ones stay\.$/, (m, t, d, b, i) => { const z = two(t, i); return z && !z.up && W(behind(z.x.stay, t)) < 0.81 * W(behind(z.y.stay, t)) && W(beaten(z.x.stay, t)) > 0.59 * W(beaten(z.y.stay, t)) && named(`hands${m[1]}`, behind(lost(z), t), t.theirs, d, (c) => t.ahead(c) > 0); }],
  ["size: better hands call both", /^Better hands call both sizes, and against them the bigger (?:bet|raise) costs you more\.$/, (m, t, d, b, i) => { const z = two(t, i); return z && !z.up && W(beaten(z.y.stay, t)) > 0.02 * W(t.theirs) && W(beaten(z.x.stay, t)) * z.x.risk > W(beaten(z.y.stay, t)) * z.y.risk; }],
  ["size: nearly as many folds", /^The smaller (?:bet|raise) makes nearly as many hands fold, and you lose less when it is called\.$/, (m, t, d, b, i) => { const z = two(t, i); return z && !z.up && z.x.fold - z.y.fold < 0.08 && z.y.beatsStay < 0.31; }],
  ["size: folds do not pay for it", /^The bigger (?:bet|raise) gets some more folds, but not enough for what it risks\.$/, (m, t, d, b, i) => { const z = two(t, i); return z && !z.up && z.x.fold > z.y.fold + 0.06 && z.y.beatsStay < 0.31 && d.ev[t.at] > d.ev[i]; }],
  ["size: better hands fold", /^Better hands(.*?) call the smaller (?:bet|raise) but fold to the bigger one\.$/, (m, t, d, b, i) => { const z = two(t, i); return z?.up && W(beaten(z.x.folds, t)) > W(beaten(z.y.folds, t)) + 0.01 * W(t.theirs) && named(`hands${m[1]}`, beaten(lost(z), t), t.theirs, d, (c) => t.ahead(c) < 0); }],
  ["size: no free catching up", /^The bigger (?:bet|raise) makes more hands fold that could still have beaten you by the end\.$/, (m, t, d, b, i) => { const z = two(t, i); const f = (l) => sum(behind(l, t).map(([c, w]) => w * (1 - t.eqAt(c)))); return !t.river && z?.up && f(z.x.folds) > f(z.y.folds); }],
  ["size: strong hands and bluffs", /^The solver (?:bet|raise)s big here with strong hands and bluffs, and hardly anything in between\.$/, (m, t, d, b, i) => { const z = two(t, i); return z?.up && split(betsWith(d, z.x.risk, t)); }],
  ["size: hard on what they hold", /^Most of \S+'s hands beat a bluff and lose to a strong hand, and a big (?:bet|raise) is hardest on those\.$/, (m, t, d, b, i) => { const z = two(t, i); const q = z?.up && betsWith(d, z.x.risk, t); return !!q && split(q) && q.torn > 0.59; }],
  ["size: which of the two", /^Yours is (a strong one|a bluff)\.$/, (m, t, d, b, i) => { const z = two(t, i); const q = z?.up && betsWith(d, z.x.risk, t).own; return z?.up && (/strong/.test(m[1]) ? q > 0.79 : q < 0.41 && (t.river || C.read(d.hero.cards, d.board).group < 2)); }],
  ["size: in between", /^A (?:bet|raise) that big is for very strong hands and bluffs, and (your .*) (?:is|are) in between\.$/, (m, t, d, b, i) => { const z = two(t, i); const q = z && !z.up && betsWith(d, z.x.risk, t); return !!q && split(q) && q.own > 0.39 && q.own < 0.81 && mine(`${m[1]} is`, d); }],
  ["size: where medium hands go", /^The smaller (?:bet|raise) is where the solver puts its medium hands, and (your .*) belongs? there\.$/, (m, t, d, b, i) => { const z = two(t, i); const q = z && !z.up && betsWith(d, z.y.risk, t); return !!q && q.mid > 0.39 && q.own > 0.39 && q.own < 0.81 && mine(`${m[1]} is`, d); }],
  ["size: little to protect", /^The hands you beat seldom catch up, so there is little to protect\.$/, (m, t, d, b, i) => { const z = two(t, i); const u = behind(t.theirs, t); return z && !z.up && !t.river && sum(u.map(([c, w]) => w * (1 - t.eqAt(c)))) < 0.13 * W(u); }],
];
/* ---------- flops of 3-bet and 4-bet pots: everything counted again from the two ranges, the cards and the tree ---------- */

/** Who raised last before the flop: "me", "foe" or "" where it was no 3-bet or 4-bet pot; and the stacks in pots as they were when the flop came. */
const reraiser = (d) => { const l = raisesBefore(d); return d.street !== 1 || ![2, 3].includes(l.length) ? "" : l.at(-1) === d.seats[d.hero.seat].name ? "me" : "foe"; };
const depth = (d) => { const v = d.view; const in_ = v.bets[0] + v.bets[1]; return Math.min(v.stacks[0] + v.bets[0], v.stacks[1] + v.bets[1]) / (v.pot - in_); };
/** The stack behind and the pot once the bet here is called. */
const called = (d) => { const v = d.view; const pay = Math.min(v.toCall, v.stacks[v.player]); return [Math.min(v.stacks[v.player] - pay, v.stacks[1 - v.player]), v.pot + pay]; };
const shareOf = (d, p, f) => { const l = [...d.view.reach[p]].map((w, c) => [c, w]).filter(([c, w]) => w > 1e-4 && !C.COMBOS[c].some((x) => d.board.includes(x))); return W(l.filter(([c]) => f(C.COMBOS[c].map(C.rank), C.read(C.COMBOS[c], d.board)))) / W(l); };
const overBoard = (d, p) => shareOf(d, p, ([a, b]) => a === b && a > Math.max(...d.board.map(C.rank)));
const hasSet = (d, p) => shareOf(d, p, ([a, b]) => a === b && d.board.filter((c) => C.rank(c) === a).length === 1 && new Set(d.board.map(C.rank)).size === 3);
/** Of the hands they bet, how many the player's beats once a card of this rank is on the turn. */
const withCard = (t, d, r) => {
  let [all, won] = [0, 0];
  for (let c = r * 4; c < r * 4 + 4; c++) {
    if ([...d.hero.cards, ...d.board].includes(c)) continue;
    const mine = strength([...d.hero.cards, ...d.board, c]);
    for (const [x, w] of t.theirs) { if (C.COMBOS[x].includes(c)) continue; const y = strength([...C.COMBOS[x], ...d.board, c]); all += w; won += mine > y ? w : mine === y ? w / 2 : 0; }
  }
  return won / all;
};
const rankSaid = (w) => RANK.indexOf(w.replace(/^sixes$/, "six").replace(/s$/, ""));
const holds = (d, ...w) => { const l = w.map(rankSaid); return l.every((r) => r >= 0 && d.hero.cards.some((c) => C.rank(c) === r) && !d.board.some((c) => C.rank(c) === r)); };
/** The range's own bets where nobody has bet: [all of them, the part that is at most two fifths of the pot]. */
const ownBets = (d) => {
  const v = d.view;
  let [all, bet, little] = [0, 0, 0];
  for (const [c, h] of v.hands) { const w = v.reach[v.player][c]; all += w; d.acts.forEach((a, j) => { if (!model.isAggro(a)) return; bet += w * h.freq[j]; if (a.to / d.pot < 0.41) little += w * h.freq[j]; }); }
  return [bet / all, little / (bet || 1)];
};
/** What the very hand does, and what its verdict on a fold is, when the bet or raise the words are about is raised in turn. */
const afterRaise = (t, d) => {
  const key = [...d.steps, t.at];
  const n = d.tree.cache.get(key.join("."));
  const j = n.acts.map((a, x) => x).filter((x) => model.isAggro(n.acts[x])).sort((x, y) => n.mix[y] - n.mix[x])[0];
  const z = d.tree.cache.get([...key, j].join("."));
  const h = z.at(C.combo(...d.hero.cards));
  return { fold: h.freq[z.acts.findIndex((a) => a.t === "f")], vote: h.agree.fold };
};
/** The same rule for a 3-bet and for a 4-bet pot, each in its own words: what names the raise may only stand where it was made so many times. */
const bothPots = (l) => l.flatMap(([name, re, f]) => {
  const four = re.source.replace(/reraised before/g, "4-bet before").replace(/A reraise before/g, "A 4-bet before").replace(/your reraise/g, "your 4-bet").replace(/3-bet pot/g, "4-bet pot");
  const at = (n) => (...x) => raisesBefore(x.find((y) => y?.history)).length === n && f(...x);
  return four === re.source ? [[name, re, f]] : [[name, re, at(2)], [name.replace("3-bet", "4-bet"), new RegExp(four), at(3)]];
});
/** What a call leaves behind in a 4-bet pot, as it is said. */
const LEFT = { "less than half a pot": [0, 0.41], "only about half a pot": [0.39, 0.63], "less than one pot": [0.6, 0.9], "only about one pot": [0.86, 1.31] };
const leaves = (d, said) => { const [left, pot] = called(d); return raisesBefore(d).length === 3 && left / pot > LEFT[said][0] && left / pot < LEFT[said][1]; };
/** One pair of the player's own, and not more: how many such hands of the range go on. */
const onePair = (r) => ["underpair", "low pair", "second pair", "top pair", "overpair"].includes(r.cat);
const pairsStay = (d) => {
  const v = d.view;
  const l = [...v.hands].filter(([c]) => onePair(C.read(C.COMBOS[c], d.board))).map(([c, h]) => [v.reach[v.player][c], h.freq[d.acts.findIndex((a) => a.t === "f")]]);
  return 1 - sum(l.map(([w, f]) => w * f)) / sum(l.map((x) => x[0]));
};
/** Hands of the range without a pair and without a strong draw: how many go on. */
const emptyStay = (d) => {
  const v = d.view;
  const l = [...v.hands].filter(([c]) => C.read(C.COMBOS[c], d.board).group < 2 && !drawOf({ ...d, hero: { ...d.hero, cards: C.COMBOS[c] } })).map(([c, h]) => [v.reach[v.player][c], h.freq[d.acts.findIndex((a) => a.t === "f")]]);
  return 1 - sum(l.map(([w, f]) => w * f)) / sum(l.map((x) => x[0]));
};
const FOUR = [
  ["plain 4-bet pot: all-in is no big raise", /^All-in is no big raise here: a call leaves (.+) behind\.$/, (m, t, d) => leaves(d, m[1]) && d.toCall > 0 && d.acts.some((a, i) => a.allin && d.freq[i] >= 0.49)],
  ["plain 4-bet pot: a pair later", /^Even if you make a pair later, there is not much left to win: a call leaves (.+) behind\.$/, (m, t, d) => leaves(d, m[1]) && called(d)[0] < 0.76 * called(d)[1] && later(t) && t.does === "f" && own(d).group < 2 && !drawOf(d)],
  ["plain 4-bet pot: empty hands go", /^Without a pair or a strong draw you let most hands go here, although the pot is big\.$/, (m, t, d) => raisesBefore(d).length === 3 && d.toCall > 0 && t.does === "f" && own(d).group < 2 && !drawOf(d) && emptyStay(d) < 0.41],
  ["plain 4-bet pot: the last bet", /^This call is for all that is left, so there are no later bets to win: only the price counts\.$/, (m, t, d) => raisesBefore(d).length === 3 && d.toCall > 0 && called(d)[0] < 0.01 * called(d)[1] && t.does !== "r"],
  ["plain 4-bet pot: a draw that can win the stack", /^If you get there, one more big bet can still win the whole stack\.$/, (m, t, d) => { const [left, pot] = called(d); return raisesBefore(d).length === 3 && later(t) && t.does === "c" && own(d).group < 2 && !!drawOf(d) && left > 0.84 * pot && left < 1.31 * pot; }],
  ["plain 4-bet pot: a small bet", /^The bet is small for a pot this big, so you go on with most of your hands that have no pair, too\.$/, (m, t, d) => raisesBefore(d).length === 3 && d.toCall > 0 && !reraised(d) && t.does === "c" && own(d).group < 2 && d.toCall <= 0.35 * (d.pot - d.toCall) && emptyStay(d) > 0.59],
  ["plain 4-bet pot: what can still follow", /^But this is not the last bet: one more big bet can take the whole stack(, and you act first)?\.$/, (m, t, d) => { const [left, pot] = called(d); return raisesBefore(d).length === 3 && t.does === "f" && later(t) && !!m[1] === (d.view.player === 0) && left > pot && left < 1.31 * pot; }],
  ["plain 4-bet pot: what is left to win", /^Then there is still a lot to win: one more big bet can take the whole stack\.$/, (m, t, d) => { const [left, pot] = called(d); return raisesBefore(d).length === 3 && t.does === "c" && later(t) && t.call.kept > t.need && !!drawOf(d) && left > pot && left < 1.31 * pot; }],
  ["plain 4-bet pot: the money goes in without a raise", /^You do not have to raise to get all the money in: after a call, one more big bet can do that\.$/, (m, t, d) => { const [left, pot] = called(d); return raisesBefore(d).length === 3 && t.does === "c" && later(t) && left > pot && left < 1.31 * pot && own(d).group >= 5 && t.beats > 0.84; }],
  ["plain 4-bet pot: pairs go on", /^A call leaves (.+) behind, so you go on with most of your hands that have a pair\.$/, (m, t, d) => leaves(d, m[1]) && later(t) && t.does !== "f" && onePair(own(d)) && pairsStay(d) > 0.74],
  ["plain 4-bet pot: not this pair", /^You go on with most of your hands that have a pair here, since a call leaves (.+) behind\.$|^This one is too weak even for that\.$/, (m, t, d) => (!m[1] || leaves(d, m[1])) && raisesBefore(d).length === 3 && later(t) && t.does === "f" && onePair(own(d)) && pairsStay(d) > 0.74],
  ["plain 4-bet pot: a draw with little to win", /^If you get there, there is not much left to win: a call leaves (.+) behind\.$/, (m, t, d) => leaves(d, m[1]) && called(d)[0] < 0.76 * called(d)[1] && later(t) && t.does === "f" && own(d).group < 2 && !!drawOf(d)],
];
const THREE = [
  ["plain 3-bet pot: what can still follow", /^But this is not the last bet: (?:one more bet can take the whole stack|two more of about (half|two thirds|three quarters) (?:of )?the pot put all the money in)(, and you act first)?\.$/, (m, t, d) => {
    if (!reraiser(d) || t.does !== "f" || !later(t) || !!m[2] !== (d.view.player === 0)) return false;
    const [left, pot] = called(d);
    if (!m[1]) return left <= pot * 1.001;
    const f = { half: 0.5, "two thirds": 2 / 3, "three quarters": 0.75 }[m[1]];
    const second = left - f * pot; // what the river bet has to be
    return Math.abs(second / (pot * (1 + 2 * f)) - f) < 0.11;
  }],
  ["plain 3-bet pot: the money goes in without a raise", /^(?:You do not have to raise to get all the money in|If you get there, there is still a lot to win): after a call, (?:one more bet can (?:take the whole stack|do that)|two more bets of about (half|two thirds|three quarters) (?:of )?the pot (?:put all the money in|do that))\.$/, (m, t, d) => {
    const [left, pot] = called(d);
    const f = { half: 0.5, "two thirds": 2 / 3, "three quarters": 0.75 }[m[1]];
    return !!reraiser(d) && t.does === "c" && later(t) && left > 1 && (f ? Math.abs((left - f * pot) / (pot * (1 + 2 * f)) - f) < 0.11 : left <= pot * 1.001) && (/^You do/.test(m[0]) ? own(d).group >= 5 && t.beats > 0.84 : own(d).group < 2 && !!drawOf(d));
  }],
  ["plain 3-bet pot: what is left to win", /^Then there is still a lot to win: (?:one more bet can take the whole stack|two more bets of about (half|two thirds|three quarters) (?:of )?the pot put all the money in)\.$|^That makes up for it\.$/, (m, t, d) => {
    const [left, pot] = called(d);
    const f = { half: 0.5, "two thirds": 2 / 3, "three quarters": 0.75 }[m[1]];
    return !!reraiser(d) && t.does === "c" && later(t) && t.call.kept > t.need && !!drawOf(d) && left > 1 && (/^That/.test(m[0]) || (f ? Math.abs((left - f * pot) / (pot * (1 + 2 * f)) - f) < 0.11 : left <= pot * 1.001));
  }],
  ["plain 3-bet pot: who has the top pairs", /^(You|\S+) reraised before the flop, so (?:you have|(\S+) has) top pair or better here more often than (you|\S+)\.$/, (m, t, d) => {
    const [a, z] = [d.view.player, 1 - d.view.player].map((p) => shareOf(d, p, (_, r) => r.group >= 4));
    return !!reraiser(d) && (m[1] === "You" ? reraiser(d) === "me" && a > z + 0.09 && a > 1.28 * z : reraiser(d) === "foe" && raisesBefore(d).at(-1) === m[1] && m[2] === m[1] && m[3] === "you" && z > a + 0.09 && z > 1.28 * a);
  }],
  ["plain 3-bet pot: less than a pot behind", /^A call leaves less than one pot behind\. ?$|^A call leaves less than one pot behind\.$|^So before you call, ask whether you would put in the rest too\.$/, (m, t, d) => { const [left, pot] = called(d); return !!reraiser(d) && t.does === "c" && later(t) && left <= pot * 1.001; }],
  ["plain 3-bet pot: bigger pairs", /^(\S+) reraised before the flop, so pocket pairs bigger than your (\w+) are a good part of what \S+ (bets|raises) here\.$/, (m, t, d) => {
    const r = rankSaid(m[2]);
    const mine = d.hero.cards.map(C.rank);
    return reraiser(d) === "foe" && raisesBefore(d).at(-1) === m[1] && t.does !== "r" && d.toCall > 0 && (m[3] === "raises") === reraised(d) && mine.includes(r) && (mine[0] === mine[1] || d.board.some((c) => C.rank(c) === r)) && own(d).group >= 2 && own(d).group < 5
      && W(t.theirs.filter(([c]) => { const [a, b] = C.COMBOS[c].map(C.rank); return a === b && a > r; })) > 0.24 * W(t.theirs);
  }],
  ["plain 3-bet pot: cards for a set", /^On the turn only the other two (\w+) give you a set\.$/, (m, t, d) => d.hero.cards.every((c) => C.rank(c) === rankSaid(m[1])) && !!reraiser(d) && d.toCall > 0 && makes(d, (r) => r.cat === "set").length === 2 && makes(d, (r) => r.group >= 6).length === 2],
  ["plain 3-bet pot: one card helps", /^An? (\w+) on the turn puts you ahead of most of what \S+ bets here, but an? (\w+) does not\.$/, (m, t, d) => !!reraiser(d) && d.toCall > 0 && !reraised(d) && own(d).group < 2 && holds(d, m[1], m[2]) && m[1] !== m[2] && withCard(t, d, rankSaid(m[1])) > 0.69 && withCard(t, d, rankSaid(m[2])) < 0.51],
  ["plain 3-bet pot: both cards help", /^An? (\w+) or an? (\w+) on the turn puts you ahead of most of what \S+ bets here\.$/, (m, t, d) => !!reraiser(d) && t.does === "c" && !reraised(d) && own(d).group < 2 && holds(d, m[1], m[2]) && m[1] !== m[2] && [m[1], m[2]].every((w) => withCard(t, d, rankSaid(w)) > 0.69)],
  ["plain 3-bet pot: still behind with a pair", /^Even an? (\w+) or an? (\w+) on the turn leaves you behind many of the hands \S+ bets here\.$/, (m, t, d) => !!reraiser(d) && t.does === "f" && !reraised(d) && own(d).group < 2 && holds(d, m[1], m[2]) && m[1] !== m[2] && [m[1], m[2]].every((w) => withCard(t, d, rankSaid(w)) < 0.61)],
  ["plain 3-bet pot: small bets with most hands", /^Most of your hands bet (small )?here: \S+ often has no pair, and even a small bet makes many of those hands fold\.$/, (m, t, d) => {
    const [bets, little] = ownBets(d);
    const j = Object.keys(t.bets).find((x) => d.acts[x].t === "b" && t.bets[x].risk / d.pot < 0.41);
    const none = (l) => W(l.filter(([c]) => C.read(C.COMBOS[c], d.board).group < 2));
    return reraiser(d) === "me" && !(d.toCall > 0) && t.does === "r" && bets > 0.515 && (!m[1] || little > 0.74) && none(t.theirs) > 0.34 * W(t.theirs) && none(t.bets[j].folds) > 0.34 * none(t.theirs) && t.bets[j].fold > t.bets[j].need;
  }],
  ["plain 3-bet pot: the better range bets", /^Most of your hands bet here, many without a pair too: after your reraise you have the better hands on average\.$/, (m, t, d) => {
    const v = d.view;
    const bare = [...v.hands].filter(([c]) => C.read(C.COMBOS[c], d.board).group < 2).map(([c, h]) => [v.reach[v.player][c], sum(h.freq.filter((_, j) => model.isAggro(d.acts[j])))]);
    return reraiser(d) === "me" && !(d.toCall > 0) && ownBets(d)[0] > 0.515 && sum(bare.map(([w, f]) => w * f)) > 0.49 * sum(bare.map((x) => x[0])) && t.range.equity > 0.51;
  }],
  ["plain 3-bet pot: sets of the caller", /^(\S+) called your reraise with pairs that hit this flop, so (\S+) has more sets here than you\.$/, (m, t, d) => {
    const [me, foe] = [d.view.player, 1 - d.view.player];
    return m[1] === m[2] && reraiser(d) === "me" && hasSet(d, foe) > 0.039 && hasSet(d, foe) > 1.45 * hasSet(d, me);
  }],
  ["plain 3-bet pot: no duty to bet", /^A reraise before the flop does not oblige you to bet the flop: with most of your hands the solver checks this one\.$/, (m, t, d) => reraiser(d) === "me" && !(d.toCall > 0) && t.does === "x" && ownBets(d)[0] < 0.41],
  ["plain 3-bet pot: who has the overpairs", /^(You|\S+) reraised before the flop, so (?:you have|(\S+) has) a pair above this board more often than (you|\S+)\.$/, (m, t, d) => {
    const [a, z] = [overBoard(d, d.view.player), overBoard(d, 1 - d.view.player)];
    return !!reraiser(d) && (m[1] === "You" ? reraiser(d) === "me" && a > 0.11 && a > 1.45 * z : reraiser(d) === "foe" && raisesBefore(d).at(-1) === m[1] && m[2] === m[1] && m[3] === "you" && z > 0.11 && z > 1.45 * a);
  }],
  ["plain 3-bet pot: overpairs against sets", /^You have more of the big pairs, but \S+ called with the smaller ones and has more sets here\.$/, (m, t, d) => {
    const [me, foe] = [d.view.player, 1 - d.view.player];
    return reraiser(d) === "me" && !(d.toCall > 0) && (t.does === "x" || Math.abs(t.gap) < 2 * OFF(d) + 1e-6) && overBoard(d, me) > 1.45 * overBoard(d, foe) && hasSet(d, foe) > 0.039 && hasSet(d, foe) > 1.45 * hasSet(d, me);
  }],
  ["plain 3-bet pot: when it is raised", /^If \S+ raises( again)?, (?:stay in: with stacks only about (\w+) pots deep, this hand is too good to let go|let it go: short stacks are no reason to go on with this hand)\.$/, (m, t, d, b) => {
    const x = afterRaise(t, d);
    return !!reraiser(d) && t.does === "r" && !!m[1] === d.toCall > 0 && b.raise > 0.045 && (m[2] ? Math.abs(NUMBER.indexOf(m[2]) - depth(d)) < 0.51 && x.fold < 0.06 && x.vote === -1 : x.fold > 0.94 && x.vote === 1);
  }],
];
const TELLING_POST = [
  ...FOUR,
  ...bothPots(THREE),
  ...SIZES,
  ["plain: a draw, all of it", /^Your .* (?:is|are) behind for now, but another (club|diamond|heart|spade) makes (a|the best) flush(, and (?:other cards make|another card makes) a straight)?\.$/, (m, t, d) => {
    if (t.beats >= 0.41 || t.river || !mine(m.input.replace(/ and straight draw/, " draw"), d)) return false;
    return flushSaid(m.input, d);
  }],
  ["plain: half of them, and a draw", /^(Your .* beats? about half of .*), and (another .*)\.$/, (m, t, d, b, i) => !t.river && run(POST, `${m[1]}.`, t, d, b, i).ok && flushSaid(m.input, d)],
  ["plain: a deep all-in the solver likes", /^The solver often goes all-in here, but nobody knows whether so big an all-in is right, so it is left out\.$/, (m, t, d, b, i) => t.river && !model.deepOnes({ ...d, deep: undefined }).includes(i) && model.deepOnes({ ...d, deep: undefined }).length > 0],
  ["size: earns less than no bet", /^A (bet|raise) is right here, but this size earns less than (a check|not raising), and we cannot tell well enough which size is right\.$/, (m, t, d, b, i) => model.grade(d, i).under === m[1] && (m[1] === "bet") === (m[2] === "a check") && d.ev[i] < Math.max(...d.ev.filter((_, j) => kind(d.acts[j]) !== "r"))],
  ["size: beside a deep all-in", /^(Betting|Raising) is right, and which of the smaller sizes is best cannot be told\.$/, (m, t, d, b, i) => !!model.grade(d, i).anySize && (m[1] === "Betting") === (d.acts[i].t === "b")],
  ["plain: a deep all-in", /^The solver (?:goes all-in here too|often goes all-in here|hardly ever makes this all-in, though it comes out about as good as its own play)(?:, for more than two and a half pots)?\.$|^It is for more than two and a half pots\.$|^Whether that is right depends on hands that nobody knows exactly, so it does not count either way\.$|^That is not settled, so leaving it out does not count against you\.$|^Your play is not graded either\.$/, (m, t, d, b, i) => {
    const deep = model.deepOnes(d);
    const often = sum(deep.map((j) => d.freq[j]));
    return deep.length > 0 && (/often goes/.test(m[0]) ? often > 0.145 : /too, for/.test(m[0]) ? d.freq[i] > 0.045 : /hardly ever/.test(m[0]) ? d.freq[i] < 0.055 && deep.includes(i) : !model.counts(model.grade(d, i)));
  }],

  ["plain: ahead by the end", /^By the end you win more often than not\.$/, (m, t) => !t.river && t.equity > 0.51 && t.beats < 0.41],
  ["plain: what they bet with, one kind", /^\S+ (raises|bets|has bet twice now|has bet every street), and that is mostly (a flush|a straight|a full house|three of a kind|a set)\.$/, (m, t, d) => didBet(m[1], t, d) && W(t.theirs.filter(([c]) => C.read(C.COMBOS[c], d.board).cat === { "three of a kind": "trips" }[m[2]] || C.read(C.COMBOS[c], d.board).cat === KINDS[m[2]])) > 0.54 * W(t.theirs)],
  ["plain: no pair, but a draw or better", /^\S+ (raises|bets|has bet twice now|has bet every street)(?:, and (more than half) of those hands have no pair yet, but most of those have a draw| with many hands that have no pair(?: yet)?, but most of even those beat your .*)\.$/, (m, t, d) => {
    const none = t.theirs.filter(([c]) => C.read(C.COMBOS[c], d.board).group < 2);
    if (!didBet(m[1], t, d) || W(none) < 0.49 * W(t.theirs) || (/ yet/.test(m.input) === t.river)) return false;
    return m[2] ? !t.river && W(none.filter(([c]) => C.read(C.COMBOS[c], d.board).draws.some((x) => x.k !== "backdoor"))) > 0.58 * W(none) : W(none.filter(([c]) => t.ahead(c) < 0)) > 0.73 * W(none);
  }],
  ["plain: everybody checks to the raiser", /^(\S+) (raised before the flop|bet last) and you act first, so nearly every hand checks here(, good ones too)?\.$/, (m, t, d) => {
    if (!allCheck(d) || (d.trail || []).some((q) => q.a && model.isAggro(q.a)) !== (m[2] === "bet last") || m[1] === d.seats[d.hero.seat].name) return false;
    const x = d.acts.findIndex((a) => a.t === "x");
    const good = [...d.view.reach[0]].map((w, c) => [c, w]).filter(([c, w]) => w > 1e-4 && d.view.at(c) && C.read(C.COMBOS[c], d.board).group >= 5);
    return !m[3] || (good.length > 0 && sum(good.map(([c, w]) => w * d.view.at(c).freq[x])) > 0.89 * W(good));
  }],
  ["plain slip: a draw folded", /^Folding throws away a draw that is worth playing\.$/, (m, t, d, b, i) => slip(t, d, i, "f", "cr") && !t.river && !!drawOf(d)],
  ["plain: a bet for the wrong hands", /^So a bet builds the pot against the wrong hands\.$/, (m, t, d, b) => t.does === "x" && real(t) && b.beatsStay < 0.505],
  ["plain: a bet looks natural", /^(Your .* (?:beats?|(?:is|are) ahead of) .*'s hands), so a bet looks natural\.$/, (m, t, d, b, i) => t.beats > 0.49 && slip(t, d, i, "r", "x") && run(POST, `${m[1]}.`, t, d, b, i).ok],
  ["plain: worse fold, better call", /^But the worse hands(.*?) fold, and mostly better ones(.*?) call\.$/, (m, t, d, b, i) => run(POST, `If you bet, the worse hands${m[1]} fold, and mostly better ones${m[2]} call.`, t, d, b, i).ok],
  ["plain: who calls and who folds", /^(?:Ask who calls a bet: mostly better hands( like .*)?|And who folds: mostly hands you beat already(, like .*)?)\.$/, (m, t, d, b) => (/^Ask/.test(m.input) ? b.beatsStay < 0.505 && named(m[1] ? `hands${m[1]}` : "", b.stay, t.theirs, d, (c) => t.ahead(c) < 0) : b.foldsBetter < 0.505 && named(m[2] ? `hands${m[2].slice(1)}` : "", b.folds, t.theirs, d, (c) => t.ahead(c) > 0))],
  ["plain: what a check still wins", /^Your .* still wins? some of the time if you check\.$/, (m, t, d) => mine(m.input.replace(/still wins?/, "will"), d) && t.does === "x" && !t.river && t.equity > 0.19],
  ["plain: a bluff that puts it at risk", /^A bet risks that for little: \S+ folds only about as often as the bet needs, and when it is called you seldom win\.$/, (m, t, d, b) => t.does === "x" && real(t) && b.fold > b.need - 0.06 && b.fold < b.need + 0.09 && b.eqStay < 0.31 && b.eqStay < 0.62 * t.equity],
  ["plain: a card that takes calls away", /^Your (\S+ of \S+) helps: it takes away some of the (.+) \S+ would call with\.$/, (m, t, d, b) => t.does === "r" && t.river && b.fold - b.fold0 > 0.018 && b.foldsBetter > 0.24 && takes(m[1], m[2], b.stay0, t.open, d)],
  ["plain: a card that takes winners away", /^Your (\S+ of \S+) helps: it takes away some of the (.+) that beat you\.$/, (m, t, d) => t.river && t.does === "c" && t.beats - t.call.wins0 > 0.018 && takes(m[1], m[2], t.open.filter(([c]) => t.ahead(c) < 0), t.open, d)],
  ["plain: a card that takes bluffs away", /^Your (\S+ of \S+) works against you here: it takes away some of the (.+) you beat\.$/, (m, t, d) => t.river && t.does === "f" && t.beats - t.call.wins0 < -0.018 && takes(m[1], m[2], t.open.filter(([c]) => t.ahead(c) > 0), t.open, d)],
  ["plain: more bets to come", /^But more bets are coming(, and you act first)?\.$/, (m, t, d) => t.does === "f" && later(t) && !!m[1] === (d.view.player === 0)],
  ["plain: who bets again, and what has to come", /^Better hands(?: like .*?)? can bet again on the (turn|river)(?:, and (?:only (\S+) cards improve your hand: (?:the other two (\S+)|the (\S+) and the (\S+))|(most cards that can come do not help you)))?\.$/, (m, t, d) => {
    if (t.does !== "f" || !later(t) || (m[1] === "turn") !== (d.street === 1)) return false;
    const over = t.theirs.filter(([c]) => t.ahead(c) < 0);
    if (W(over) < 0.24 * W(t.theirs) || !named(m.input.replace(/^Better/, "better").replace(/ can bet .*/, "."), over, t.theirs, d, (c) => t.ahead(c) < 0)) return false;
    const now = own(d);
    const left = Array.from({ length: 52 }, (_, c) => c).filter((c) => ![...d.hero.cards, ...d.board].includes(c));
    if (m[6]) return !!drawOf(d) && left.filter((c) => C.read(d.hero.cards, [...d.board, c]).group > now.group).length < left.length / 2;
    if (!m[2]) return true;
    const ranks = [...new Set(d.hero.cards.map(C.rank))];
    const said = [m[3], m[4], m[5]].filter(Boolean).map((w) => RANKS_SAID.indexOf(w));
    return !drawOf(d) && said.length === ranks.length && said.every((r) => ranks.includes(r)) && left.filter((c) => ranks.includes(C.rank(c))).length === NUMBER.indexOf(m[2]);
  }],
  ["plain: why more bets hurt", /^(When you are behind you seldom catch up|Few cards help you when you are behind)?(?:, and )?([Tt]he hands you beat now can still pass you)?\.$/, (m, t, d) => !t.river && (m[1] || m[2]) && (!m[1] || (W(t.call.over) > 0.09 * W(t.theirs) && winsOf(t, d, t.call.over) < 0.23)) && (!m[2] || (W(t.call.under) > 0.09 * W(t.theirs) && winsOf(t, d, t.call.under) < 0.79))],
  ["plain: too few cards", /^Only (\S+) cards in the deck make your (flush or straight|flush|straight), and that is too few for what the call costs\.$/, (m, t, d) => t.does === "f" && !t.river && t.equity < t.need && t.beats < 0.31 && deckMakes(d) === NUMBER.indexOf(m[1]) && m[2].split(" or ").every((k) => own(d).draws.some((x) => (k === "flush" ? /^flush/ : /^straight|^gutshot/).test(x.k))) && (/flush/.test(m[2]) || !own(d).draws.some((x) => /^flush/.test(x.k)))],
  ["plain: folding a good hand", /^Worse hands(?: like .*)? (raise|bet) like this too, so folding would give up (a hand that is nearly always the best one here|the best hand there is (?:here|right now)|the better hand more often than not)\.$/, (m, t, d) => (!/best hand there/.test(m[2]) || unbeaten(m[2], d)) && t.does === "c" && (m[1] === "raise") === reraised(d) && t.beats > (/nearly always|best hand there/.test(m[2]) ? 0.84 : 0.54) && t.equity > 0.54 && named(m.input.replace("Worse hands", "hands"), t.call.under, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: far better than the price", /^(?:You win|(?:But e|E)nough worse hands( like .*)? (raise|bet) like this, and you win) clearly more often than this price asks for\.$/, (m, t, d) => t.does === "c" && t.equity > t.need + 0.11 && (!m[2] || ((m[2] === "raise") === reraised(d) && t.beats > t.need - E && named(m[1] ? `hands${m[1]}` : "", t.call.under, t.theirs, d, (c) => t.ahead(c) > 0)))],
  ["plain: what a raise is called by, and too few folds", /^((?:A raise|A bet|Going all-in) .*), and \S+ does not fold often enough to make up for it\.$/, (m, t, d, b, i) => b.fold < b.need && real(t) && run(POST, `${m[1]}.`, t, d, b, i).ok],
];
/** "Bets", "has bet twice now" and so on: is that what the other player has done? */
function didBet(said, t, d) {
  const n = new Set((d.trail || []).filter((x) => x.a && x.p !== d.view.player && model.isAggro(x.a)).map((x) => x.street)).size;
  return said === "raises" ? reraised(d) : !reraised(d) && (said === "has bet every street" ? n === 3 : said === "has bet twice now" ? n === 2 : n < 2);
}
/** Every seat named has to do there what is said: by the chart in at least nine hands of ten, and where a hand was measured, by a clear result. */
function seatsTrue(text, t, d) {
  // With seven or eight seats a rule for every seat has to name the first seat it is about; with six it must not.
  const from = /from (\S+) (?:and every later seat before|or any later seat but) the small blind|against every raise to [\d.]+ from (\S+) or later, except/.exec(text);
  if (/(?:every|any)(?: later)? seat|every raise/.test(text) && (d.seats.length > 6 ? !from || (from[1] || from[2]) !== t.seatPlays?.[0].name : from)) return false;
  const hand = C.className(C.classOf(...d.hero.cards));
  const first = !t.foe;
  const l = t.seatPlays;
  if (!l || !text.includes(` ${hand} `) && !text.startsWith(`${hand} `)) return false;
  const [near, rest] = [/ (?:From|Against) ([^.]*?) it is close\.$/.exec(text)?.[1], text.replace(/ (?:From|Against) [^.]*? it is close\.$/, "")];
  if (!first && Math.abs(+/ raise to ([\d.]+)/.exec(text)?.[1] - d.toCall - 1) > 0.051) return false; // the size it was raised to
  if (/costs next to nothing/.test(text) && !l.every((x) => x.value < 0.1)) return false;
  const names = (s) => s.split(/, | and /);
  const all = l.map((x) => x.name);
  const said = {};
  const put = (s, what) => names(s).forEach((n) => (said[n] = what));
  if (near) put(near, "close");
  let m;
  if (/good enough to (?:raise|play)/.test(rest)) put(all.join(", "), "play");
  else if (/ is close (?:from (?:every|\S+ and every)|against a raise to [\d.]+ from (?:any|\S+ or any))/.test(rest)) put(all.join(", "), "close");
  else if (/ is a fold (?:from every|from \S+ and every|against every)/.test(rest)) put(all.join(", "), "fold");
  else if ((m = /^Fold \S+ from (.*?), raise it from (.*)\.$/.exec(rest) || /fold \S+ against a raise to [\d.]+ from (.*?), play it against (.*)\.$/.exec(rest))) (put(m[1], "fold"), put(m[2], "play"));
  else if ((m = /^(Raise|Fold) \S+ from (.*)\.$/.exec(rest) || /big blind (play|fold) \S+ against a raise to [\d.]+ from (.*)\.$/.exec(rest))) put(m[2], /fold/i.test(m[1]) ? "fold" : "play");
  else return false;
  return first === !/^In the big blind/.test(text) && all.every((n) => said[n]) && Object.keys(said).every((n) => all.includes(n)) && l.every((x) => (x.may ? x.may.includes(said[x.name]) : { play: x.play > 0.895, fold: x.play < 0.105, close: x.play > 0.095 && x.play < 0.905 }[said[x.name]]));
}
/** How a hand is played in this very spot: "play" or "fold" where the measurement is clear, or without one the chart nearly pure; else "open". */
function sideOf(d, h) {
  const k = typeof h === "string" ? C.classFrom(h) : h;
  const x = d.view.measured?.[k];
  if (x) return x.how !== "clear" ? "open" : x.side === "fold" ? "fold" : "play";
  const r = measuredBB(d, C.className(k)); // a hand the chart mostly 3-bets: where even the call was clearly better than a fold, it plays
  if (r && r[6] > r[4] && r[6] > r[5] && r[0] === "call" && !r[7] && r[1] >= 0.05) return "play";
  const q = d.view.grid[k];
  const out = q[d.view.acts.findIndex((a) => a.t === "f")] / sum(q);
  return out > 0.895 ? "fold" : out < 0.105 ? "play" : "open";
}
const trusted = (t, d) => !t.odd.length && !d.unsure && (!t.foe || (t.raises === 1 && !t.behind.length && t.inn.length === 1 && d.seats[d.hero.seat].name === "BB"));
const NAMES = "23456789TJQKA";
const RANKS_SAID = ["deuces", "threes", "fours", "fives", "sixes", "sevens", "eights", "nines", "tens", "jacks", "queens", "kings", "aces"];
/** Hands next to one another against a 3-bet, by the file of hands that were measured one by one: pairs, the same high card, or both cards moved by as much. */
function beside3(d, name, side, up) {
  const r = measuredThree(d);
  const line = d.line.map(String).slice(d.seats.length - 6);
  const pot = THREES.pots.find((q) => q.line.every((t, k) => (t[0] === "r" ? line[k][0] === "r" && Math.abs(line[k].slice(1) - t.slice(1)) <= 0.1 : t === line[k])));
  const mine = C.className(C.classOf(...d.hero.cards));
  const [a, b, x, y] = [...mine.slice(0, 2), ...name.slice(0, 2)].map((z) => NAMES.indexOf(z));
  const kin = mine.slice(2) === name.slice(2) && (a === x || x - a === y - b) && Math.sign(y - b) === (up ? 1 : -1);
  return !!r && kin && pot?.marks[name]?.[0] === side;
}
const does3 = (d) => measuredThree(d)?.[0];
const TELLING_PRE = [
  ["three: a worse hand still calls", /^Even (\S+) is good enough to call here\.$/, (m, t, d) => does3(d) === "call" && beside3(d, m[1], "call", false)],
  ["three: a better hand folds too", /^Even (\S+) is a fold here\.$/, (m, t, d) => (does3(d) ? does3(d) === "fold" && beside3(d, m[1], "fold", true) : null)],
  ["three: a better hand calls", /^(\S+) is good enough to call here\.$/, (m, t, d) => does3(d) === "fold" && beside3(d, m[1], "call", true)],
  ["three: a worse hand folds", /^Do not go much lower: (\S+) is a fold here\.$/, (m, t, d) => (does3(d) ? does3(d) === "call" && beside3(d, m[1], "fold", false) : null)],
  ["plain: suited or not", /^Being (suited|offsuit) makes the difference: (\S+) is (a fold|good enough to (raise|play)) here\.$/, (m, t, d) => {
    const mine = C.className(t.k);
    return trusted(t, d) && mine.slice(0, 2) === m[2].slice(0, 2) && mine[2] === (m[1] === "suited" ? "s" : "o") && m[2][2] === (m[1] === "suited" ? "o" : "s") && (m[1] === "suited") === (m[3] === "a fold")
      && sideOf(d, m[2]) === (m[1] === "suited" ? "fold" : "play") && sideOf(d, t.k) === (m[1] === "suited" ? "play" : "fold") && (!m[4] || (m[4] === "raise") === !t.foe);
  }],
  ["plain: played further down", /^Even (\S+) is good enough to (raise|play) here\.$/, (m, t, d) => {
    const mine = C.className(t.k);
    const [x, y] = [mine, m[1]].map((h) => NAMES.indexOf(h[1]));
    const pair = mine.length === 2;
    return trusted(t, d) && (m[2] === "raise") === !t.foe && (pair ? m[1].length === 2 : mine[0] === m[1][0] && mine[2] === m[1][2]) && y < x && [...NAMES.slice(y, x + 1)].every((z) => sideOf(d, pair ? z + z : m[1][0] + z + m[1][2]) === "play");
  }],
  ["plain: how far down", /^Do not go much lower: (\S+) is (a fold|only close) here\.$/, (m, t, d) => {
    const mine = C.className(t.k);
    const [x, y] = [mine, m[1]].map((h) => NAMES.indexOf(h[1]));
    const pair = mine.length === 2;
    if (!trusted(t, d) || (pair ? m[1].length !== 2 : mine[0] !== m[1][0] || mine[2] !== m[1][2]) || x - y < 1 || x - y > 2) return false;
    if (m[2] === "only close") return sideOf(d, t.k) === "play" && x - y === 1 && sideOf(d, m[1]) === "open" && d.view.measured?.[C.classFrom(m[1])]?.how !== "rough";
    return sideOf(d, t.k) === "play" && [...NAMES.slice(0, y + 1)].every((z) => sideOf(d, pair ? z + z : m[1][0] + z + m[1][2]) === "fold");
  }],
  ["plain: even a better one falls short", /^Even (\S+) is (only close|a fold) here\.$/, (m, t, d) => {
    const mine = C.className(t.k);
    const [p, q, x, y] = [...mine.slice(0, 2), ...m[1].slice(0, 2)].map((z) => NAMES.indexOf(z));
    const kin = mine[2] === m[1][2] && ((p === x && y > q && y < p) || (x > p && x - y === p - q)) || (mine[2] === "o" && m[1][2] === "s" && p === x && q === y) || (mine[2] === m[1][2] && x === p + 1 && y === q);
    const o = d.view.measured?.[C.classFrom(m[1])];
    return trusted(t, d) && kin && sideOf(d, t.k) === "fold" && (m[2] === "a fold" ? sideOf(d, m[1]) === "fold" : sideOf(d, m[1]) === "open" && o?.how !== "rough");
  }],
  ["plain: from which hand up", /^(Pairs|Suited cards in a row|Suited cards with one gap|(Suited|Offsuit) (\w+?)(?:es|s)) are clearly worth (raising|playing) here (?:from (\S+) up|only with (\S+))\.$/, (m, t, d) => {
    const mine = C.className(t.k);
    const h = m[5] || m[6];
    const [p, q] = [...mine].map((z) => NAMES.indexOf(z));
    const kin = m[3] ? (z) => (z > q && z < p ? NAMES[p] + NAMES[z] + (m[2] === "Suited" ? "s" : "o") : null) : m[1] === "Pairs" ? (z) => (z > p ? NAMES[z] + NAMES[z] : null) : (z) => (z > p ? NAMES[z] + NAMES[z - (/row/.test(m[1]) ? 1 : 2)] + "s" : null);
    const list = [...NAMES].map((_, z) => kin(z)).filter(Boolean);
    const like = m[3] ? (RANK[p].replace(/e$/, "") === m[3].replace(/e$/, "") || (m[3] === "six" && p === 4)) && mine[2] === (m[2] === "Suited" ? "s" : "o") : m[1] === "Pairs" ? p === q : mine[2] === "s" && p - q === (/row/.test(m[1]) ? 1 : 2);
    const j = list.indexOf(h);
    return trusted(t, d) && like && j >= 0 && sideOf(d, t.k) === "fold" && (m[4] === "raising") === !t.foe && list.slice(j).every((z) => sideOf(d, z) === "play") && (j === 0 || sideOf(d, list[j - 1]) !== "play") && !!m[6] === (j === list.length - 1);
  }],
  ["plain: who is left, and how often one goes on", /^(.* left to act|.* still have to act behind you), and (somebody|that player) goes on (.*)\.$/, (m, t, d, i) => run(PRE, `${m[1]}.`, t, d, i).ok && (m[2] === "that player") === (t.behind.length === 1) && timesSaid(m[3], 1 - t.raise.fold)],
  ["plain: runs into better hands", /^That is mostly with hands that are ahead of (\S+)\.$/, (m, t, d) => isHand(m[1], d) && t.does !== "r" && tally(t, goes(t)).behind > 0.59],
  ["plain: behind more often", /^Then (\S+) is (behind more often than ahead|up against .*)\.$/, (m, t, d, i) => run(PRE, `If you raise and get called, ${m[1]} is ${m[2]}.`, t, d, i).ok],
  ["plain: two small cards", /^Both cards are small, so (without a flush|even) a pair is easily beaten by a bigger one\.$/, (m, t, d) => {
    const x = Math.max(...d.hero.cards.map(C.rank));
    const l = t.foe ? t.theirs : goes(t);
    return C.rank(d.hero.cards[0]) !== C.rank(d.hero.cards[1]) && x <= 6 && part(l, (p) => p > x) > 0.79 && (m[1] === "even") === (C.suit(d.hero.cards[0]) !== C.suit(d.hero.cards[1]));
  }],
  ["plain: played to the end", /^The price looks fair, but you act first on every street, and played to the end the call loses money\.$/, (m, t, d) => { const r = measuredBB(d); return !!r && r[0] === "fold" && r[1] < 0 && t.equity > t.need && !t.behind.length && t.inn.length === 1 && d.hero.seat < d.seats.findIndex((s) => s.name === t.foe); }],
  ["plain: a raise folds the wrong hands", /^Raise, and \S+ folds mostly hands you are ahead of and goes on mostly with hands that are ahead of you\.$/, (m, t, d, i) => {
    const stays = new Map(); for (const x of t.raise.on) for (const [c, w] of x.go) stays.set(c, w);
    const gone = t.theirs.map(([c, w]) => [c, w - (stays.get(c) || 0)]).filter((x) => x[1] > 1e-4);
    return kind(d.acts[i]) === "r" && t.does === "c" && t.raise.on.length === 1 && tally(t, goes(t)).behind > 0.54 && tally(t, gone).ahead > 0.54;
  }],
  ["plain: a raise that gets called", /^When a raise is called, (?:(\S+) is behind more often than ahead|you win less than half the time)\.$/, (m, t, d, i) => { const x = tally(t, goes(t)); return kind(d.acts[i]) === "r" && t.does === "c" && (m[1] ? isHand(m[1], d) && x.behind > x.ahead + 0.04 : t.raise.eq < 0.505); }],
  ["plain: a call keeps them in", /^A call keeps the weaker hands in\.$/, (m, t) => t.does === "c"],
];
/** "About half the time", "a little more than two times in five". */
function timesSaid(text, x) {
  const m = /^(about |a little more than |a little less than |more than |less than )?(.*)$/.exec(text);
  const y = TIMES[m[2]];
  return !!y && Math.abs(x - y) < 0.062 && (!m[1] || /about/.test(m[1]) || (/more/.test(m[1]) ? x > y : x < y));
}

/** [kind, pattern, (match, truth, decision, bet, chosen) -> true or false]. Every sentence about a turn, a flop or a river. */
/** Where a play's gain comes from (parts-truth.mjs), for the two plays the words weigh: the bet, raise or call the text is about against the other choice. */
class Unseen extends Error {}
function weighed(t, d, i, call) {
  if (!t.play && d.street !== 2) return null;
  const k = kind(d.acts[i]);
  const best = (q) => d.acts.map((_, j) => j).filter((j) => kind(d.acts[j]) === q && !(model.deepOnes(d).includes(j) && j !== i && j !== t.at)).sort((a, b) => d.ev[b] - d.ev[a])[0];
  // "A call would win against ..." speaks of the call and the fold, whatever the third choice is worth.
  const other = call && "cf".includes(t.does) ? best(t.does === "c" ? "f" : "c") : k !== t.does ? i : best(t.other);
  const [a, b] = (call ? kind(d.acts[t.at]) === "c" : t.does === "r") ? [t.at, other] : [other, t.at];
  if (a === undefined || b === undefined || kind(d.acts[a]) !== (call ? "c" : "r") || [a, b].some((j) => d.view.mix[j] < 0.05 && d.view.next(j) === "node")) return null;
  const s = t.play && against(d, t.play, a, b);
  // On a turn each play has to come out at the solution's value by itself: where asking cannot follow a bet to the end both can lack the same, and the difference does not show it.
  if (d.street === 2 && (!s || [a, b].some((j, k) => !(Math.abs(s.own[k] - d.ev[j]) <= 0.002 * d.pot + 0.02)))) throw new Unseen();
  return s && Math.abs(s.gap - (d.ev[a] - d.ev[b])) <= 0.011 * d.pot + 0.04 ? { ...s, up: s.gap > 0, base: kind(d.acts[b]), sized: d.acts[a].t } : null;
}
const PART = /(worse hands|better hands|hands as good as yours) that (fold|call|raise)(?:, like (.*?))?(?=\.$|,? (?:cost you|would do more|nearly make up|do not make up) )/;
const LESS = { "far less": [0, 0.51], less: [0.49, 0.81], "only a little less": [0.79, 1.001] };
/** Beside a clear verdict (4% of the pot and more) "only a little" would take it back: there it is plainly "less". */
const lessOf = (how, s, d) => (Math.abs(s.gap) / Math.max(1, d.toCall > 0 ? model.price(d).win : d.pot) > 0.041 ? { less: [0.49, 1.001], "far less": LESS["far less"] }[how] || [2, 2] : Math.abs(s.gap) / Math.max(1, d.toCall > 0 ? model.price(d).win : d.pot) < 0.039 ? LESS[how] : [LESS[how][0], 1.001]);
/** The part a sentence names: {t, ok}. It has to be the largest on its side, and the hands named have to belong to it. */
function partOf(text, s, t, d, gain) {
  const m = PART.exec(text);
  if (!m) return null;
  const side = { worse: 1, better: -1, hands: 0 }[m[1].split(" ")[0]];
  const p = s.of[`${m[2]} ${side}`];
  const most = Math.max(...Object.values(s.of).map((x) => (gain ? x.sum : -x.sum)));
  if (!p || (gain ? p.sum : -p.sum) < 0.97 * most || most <= 0) return null;
  // Each name brings a fair part of the money, though it can be few of all the hands that answer this way.
  const money = p.hands.map(([c, , e]) => [c, e * Math.sign(p.sum)]);
  const ok = (c) => t.ahead(c) === side;
  return !m[3] || named(`hands like ${m[3]}.`, p.hands, s.foes, d, ok, 0.001) && named(`hands like ${m[3]}.`, money, [], d, ok) ? p : null;
}
/** What a hand named by its two ranks does here, all of it together as often as it gets here: "fold", "stay", "check", "bet", "close" or "". Worked out from the solution alone. */
function nextTo(name, d) {
  const v = d.view;
  const up = (a) => (d.toCall > 0 ? (a.t === "f" ? "fold" : "stay") : a.t === "x" ? "check" : "bet");
  const all = [...v.reach[v.player]];
  const kin = C.COMBOS.map((x, c) => [c, x]).filter(([c, x]) => all[c] > 0.05 * Math.max(...all) && C.className(C.CLASS[c]).slice(0, 2) === name && !x.some((y) => d.board.includes(y)) && ((r) => r.cat === own(d).cat && !r.draws.some((q) => q.k !== "backdoor"))(C.read(x, d.board)));
  const sides = [...new Set(d.acts.map(up))];
  const [often, best] = [{}, {}];
  let w = 0;
  let widest = 0; // of one hand of that name: "close" is said of all of them
  for (const [c] of kin) {
    const q = v.at(c);
    w += all[c];
    const l = sides.map((s) => Math.max(...q.ev.filter((_, j) => up(d.acts[j]) === s)));
    widest = Math.max(widest, Math.abs(l[0] - l[1]));
    for (const s of sides) {
      const l = d.acts.map((_, j) => j).filter((j) => up(d.acts[j]) === s);
      often[s] = (often[s] || 0) + all[c] * sum(l.map((j) => q.freq[j]));
      best[s] = (best[s] || 0) + all[c] * Math.max(...l.map((j) => q.ev[j]));
    }
  }
  if (!w || sides.length < 2) return null;
  const stake = Math.max(1, d.toCall > 0 ? model.price(d).win : d.pot);
  const apart = Math.abs(best[sides[0]] - best[sides[1]]) / w / stake;
  const each = widest < 0.0151 * stake;
  const s = sides.find((x) => often[x] > 0.84 * w);
  const score = strength([...C.COMBOS[kin[0][0]], ...d.board]) - strength([...d.hero.cards, ...d.board]);
  return { edge: each && apart > 0.0099 && apart < 0.0101, does: apart < 0.0101 && !(s && apart > 0.0099) ? (each ? "close" : "") : s && best[s] > best[sides.find((x) => x !== s)] ? s : "", up: score, strong: strength([...C.COMBOS[kin[0][0]], ...d.board]) };
}
const MINE = (t, d) => (d.toCall > 0 ? (t.does === "f" ? "fold" : "stay") : t.does === "x" ? "check" : "bet");
const TO = { "stay in": "stay", bet: "bet", fold: "fold", check: "check" };
const NEXT_TO = [
  ["next hand: a better one too", /^Even (\S+) is a (fold|check) here\.$/, (m, t, d) => { const n = nextTo(m[1], d); return !!n && n.up >= 0 && n.does === TO[m[2]] && MINE(t, d) === TO[m[2]]; }],
  ["next hand: a better one is close", /^Even (?:(\S+) is only close|with (\S+) a bet is only close) here\.$/, (m, t, d) => { const n = nextTo(m[1] || m[2], d); return !!n && n.up >= 0 && (n.does === "close" || n.edge) && MINE(t, d) === (m[1] ? "fold" : "check"); }],
  ["next hand: a worse one too", /^Even (\S+) is good enough to (stay in|bet) here\.$/, (m, t, d) => { const n = nextTo(m[1], d); return !!n && n.up <= 0 && n.does === TO[m[2]] && MINE(t, d) === TO[m[2]]; }],
  ["next hand: a worse one not", /^Do not go much lower: (\S+) is (?:a (fold|check)|only close) here\.$/, (m, t, d) => { const n = nextTo(m[1], d); return !!n && n.up <= 0 && (n.does === (m[2] || "close") || (!m[2] && n.edge)) && MINE(t, d) === (m[2] ? { fold: "stay", check: "bet" }[m[2]] : d.toCall > 0 ? "stay" : "bet"); }],
  ["next hand: a better one is good enough", /^(\S+) is good enough to (stay in|bet) here(?:: it also beats (hands like .*), and yours does not)?\.$/, (m, t, d) => {
    const n = nextTo(m[1], d);
    const mine = strength([...d.hero.cards, ...d.board]);
    const mid = (c) => ((s) => s > mine && s < n.strong)(strength([...C.COMBOS[c], ...d.board]));
    return !!n && n.up >= 0 && n.does === TO[m[2]] && MINE(t, d) === (m[2] === "bet" ? "check" : "fold") && (!m[3] || named(`${m[3]}.`, t.theirs.filter(([c]) => mid(c)), t.theirs, d, mid));
  }],
];
/** For the test beside neighbour.js: does such a sentence hold? */
export const nextHolds = (text, t, d) => NEXT_TO.some(([, re, ok]) => { const m = re.exec(text); return !!m && !!ok(m, t, d); });
const PARTS = [
  ["parts: where the gain comes from", /^A (bet|raise) is (mostly|above all) for the .*\.$/, (m, t, d, b, i) => {
    const s = weighed(t, d, i);
    const p = s?.up && partOf(m.input, s, t, d, true);
    return !!p && real(t) && (s.sized === "b") === (m[1] === "bet") && (m[2] === "mostly" ? p.sum >= 0.59 * s.gains : p.sum <= 0.61 * s.gains) && p.sum > 0.0095 * t.pot;
  }],
  ["parts: what speaks against it", /^The trouble with a (bet|raise) is (above all )?the .*\.$/, (m, t, d, b, i) => {
    const s = weighed(t, d, i);
    const p = s && !s.up && partOf(m.input, s, t, d, false);
    return !!p && real(t) && (s.sized === "b") === (m[1] === "bet") && (!m[2] ? -p.sum >= 0.59 * s.costs : -p.sum <= 0.61 * s.costs) && -p.sum > 0.0095 * t.pot;
  }],
  ["parts: what it costs", /^The .* (?:(cost you) (much less than that|less than that|nearly as much, but not quite)|would do more for you after a (check|call), but that counts for (far less|less|only a little less))\.$/, (m, t, d, b, i) => {
    const s = weighed(t, d, i);
    const p = s?.up && partOf(m.input, s, t, d, false);
    return !!p && within(s.costs / s.gains, lessOf(m[4] || { "much less than that": "far less", "less than that": "less" }[m[2]] || "only a little less", s, d)) && (p.worth < 0) === !!m[1] && (!m[3] || s.base === { check: "x", call: "c" }[m[3]]);
  }],
  ["parts: what it would gain", /^The .* (do not make up for it|nearly make up for it, but not quite)\.$/, (m, t, d, b, i) => {
    const s = weighed(t, d, i);
    return !!s && !s.up && !!partOf(m.input, s, t, d, true) && (/^nearly/.test(m[1]) ? within(s.gains / s.costs, lessOf("only a little less", s, d)) : s.gains < s.costs);
  }],
  ["parts: next to nothing", /^Hardly anything speaks (against|for) it\.$/, (m, t, d, b, i) => {
    const s = weighed(t, d, i);
    return !!s && s.up === (m[1] === "against") && Math.min(s.gains, s.costs) < 0.11 * Math.max(s.gains, s.costs);
  }],
  // What the same hands do after a check: looked up hand by hand.
  ["parts: after a check", /^After a check, (some of them bluff and you fold|they put in more by themselves|they pay you more|they bet more and you pay it)\.$|^They push you off the better hand\.$/, (m, t, d, b, i) => {
    const s = weighed(t, d, i);
    if (!s) return false;
    const [key, sign] = { some: ["fold 1", 1], "they put": ["fold 1", -1], "they pay": ["call 1", -1], "they bet": ["call -1", 1] }[m[1]?.match(/^some|^they \w+/)[0]] || ["raise 1", -1];
    const p = s.of[key];
    return (!m[1] || s.base === "x") && !!p && p.sum * sign > 0 && (m[1] || p.worth < 0) && p.sum * sign >= 0.97 * Math.max(...Object.values(s.of).map((x) => x.sum * sign));
  }],
  // The same on a turn, where worse hands can still catch up.
  ["parts: if they stay", /^(?:If they|When worse hands) stay, they (still win the pot some of the time|pay you more later)\.$/, (m, t, d, b, i) => {
    const s = weighed(t, d, i);
    const sign = /^still/.test(m[1]) ? 1 : -1;
    const p = s?.of["fold 1"];
    return !t.river && s?.base === "x" && !!p && p.sum * sign > 0 && p.sum * sign >= 0.97 * Math.max(...Object.values(s.of).map((x) => x.sum * sign));
  }],
  ["parts: both sides of a call", /^A call (?:(loses to better)|would win against worse) hands( like .*), but that is (far less|less|only a little less) than it (wins|loses)\.$/, (m, t, d, b, i) => {
    const s = weighed(t, d, i, true);
    if (!s || s.base !== "f" || s.up !== !!m[1] || s.up !== (m[4] === "wins")) return false;
    const side = m[1] ? -1 : 1;
    return within(m[1] ? s.costs / s.gains : s.gains / s.costs, lessOf(m[3], s, d)) && named(`hands${m[2]}.`, s.of[`end ${side}`].hands, s.foes, d, (c) => t.ahead(c) === side);
  }],
  ["parts: behind, and still a call", /^You still win often enough for this price, so just call\.$/, (m, t, d) => t.does === "c" && t.river && t.beats < 0.51 && t.equity > t.need + 0.01 && d.ev[t.at] > 0],
  ["parts: what to do", /^(Just call|So check)\.$/, (m, t) => t.does === (m[1] === "So check" ? "x" : "c")],
];
export const POST = [
  ...NEXT_TO,
  ...PARTS,
  ["plain: where the hand stands", /^Your .* (beats?|is ahead of|are ahead of|is behind|are behind) (almost all|most|about half|almost none) of (.*)\.$/, (m, t, d) => {
    const w = /behind/.test(m[1]) ? "behind" : { "about half": "half" }[m[2]] || m[2];
    const who = d.toCall > 0 ? new RegExp(`^the hands \\S+ ${reraised(d) ? "raises" : "bets"} here$`) : /^\S+'s hands$/;
    return within(t.beats, MEANS[w]) && who.test(m[3]) && mine(m.input, d);
  }],
  ["plain: a draw", /^Your .* (?:is|are) behind for now, but (?:another (club|diamond|heart|spade) makes a flush|(the right card makes|the next card can make) a straight)\.$/, (m, t, d) => {
    if (t.beats >= 0.41 || t.river || !mine(m.input, d)) return false;
    const s = m[1] && { club: 0, diamond: 1, heart: 2, spade: 3 }[m[1]];
    return m[1] ? makes(d, (r, c) => C.suit(c) === s).every((c) => /flush|full house|quads/.test(C.read(d.hero.cards, [...d.board, c]).cat)) : makes(d, (r) => /straight|flush/.test(r.cat)).length >= 3;
  }],
  // What may have been behind the player's choice, as an "if", and what breaks it here (thought() in plain.js).
  ["plain thought: a hand that is ahead, bet", /^If you (bet|raised) because (your .*) (?:is|are) (?:often|nearly always) ahead: (most of the worse hands(.*?) fold, and mostly better hands(.*?) (?:call|stay in)|it is mostly better hands(.*?) that (?:call|stay in)(?:, and \S+ folds too seldom to make up for that)?|about half of the hands that (?:call|stay in) beat you|most of the hands you beat fold to it(?:, hands( like .*))?)\.$/, (m, t, d, b, i) => {
    if (!(/nearly always ahead/.test(m.input) ? t.beats > 0.89 : t.beats < 0.91) && thinks(t, d, i, "r", "xcf") || (m[1] === "raised") !== d.toCall > 0 || !mine(`${m[2]} is`, d) || t.beats < 0.43) return false;
    const [up, down] = [(l) => behind(l, t), (l) => beaten(l, t)];
    if (/^about half/.test(m[3])) return Math.abs(b.beatsStay - 0.5) < 0.062;
    // Against a fold every hand that folds wins the pot: that worse ones fold is no fault of the raise then.
    if (t.does === "f" ? !/too seldom/.test(m[3]) || !(d.ev[i] < 0) : /too seldom/.test(m[3])) return false;
    if (/^most of the hands you beat/.test(m[3])) return b.worseFold > 0.53 && named(`hands${m[7] || ""}.`, up(b.folds), up(t.theirs), d, (c) => t.ahead(c) > 0);
    return b.beatsStay < 0.463 && (!/^most of the worse/.test(m[3]) || (t.river && b.worseFold > 0.53 && named(`hands${m[4]}.`, up(b.folds), up(t.theirs), d, (c) => t.ahead(c) > 0))) && named(`hands${m[5] ?? m[6] ?? ""}.`, down(b.stay), down(t.theirs), d, (c) => t.ahead(c) < 0);
  }],
  ["plain thought: a bet that only folds worse", /^If you (bet|raised) so that \S+ folds: what folds is mostly hands you beat already(?:, hands( like .*?))?, and mostly better hands(.*?) (?:call|stay in)\.$/, (m, t, d, b, i) => thinks(t, d, i, "r", "xcf") && (m[1] === "raised") === d.toCall > 0 && b.foldsBetter < 0.415 && b.fold > 0.14 && b.beatsStay < 0.463
    && named(`hands${m[2] || ""}.`, behind(b.folds, t), behind(t.theirs, t), d, (c) => t.ahead(c) > 0) && named(`hands${m[3]}.`, beaten(b.stay, t), beaten(t.theirs, t), d, (c) => t.ahead(c) < 0)],
  ["plain thought: a pair that looked good enough", /^If you (bet|raised) because (your .*) looked good enough: mostly better hands(.*?) (?:call|stay in), and the worse ones(.*?) fold\.$/, (m, t, d, b, i) => something(t, d) && mine(`${m[2]} is`, d) && thinks(t, d, i, "r", "xcf") && (m[1] === "raised") === d.toCall > 0 && t.river && b.foldsBetter < 0.415 && b.fold > 0.14 && b.beatsStay < 0.463
    && named(`hands${m[4]}.`, behind(b.folds, t), behind(t.theirs, t), d, (c) => t.ahead(c) > 0) && named(`hands${m[3]}.`, beaten(b.stay, t), beaten(t.theirs, t), d, (c) => t.ahead(c) < 0)],
  ["plain: a wrong size, and what it meets", /^This size is a mistake here: .*\.$/, (m, t, d, b, i) => metBy(m.input, t, d, t.bets[i], i)],
  ["plain: the size that would do", /^(?:A (?:smaller|bigger) (?:bet|raise)|Another size) (?:would be close|is fine, though .*)\.$/, (m, t, d, b, i) => sizeWrong(`This size is a mistake here. ${m.input.replace("close.", "close, but not this one.")}`, d, i)],
  ["plain: what a stack runs into", /^(It risks .*)\.$/, (m, t, d, b, i) => metBy(`This size is a mistake here: i${m[1].slice(1)}.`, t, d, t.bets[i], i)],
  ["plain: a smaller bet earns more", /^A smaller (?:bet|raise) (?:earns more|gets paid by worse hands(.*?))\.$/, (m, t, d, b, i) => t.does === "r" && d.acts[t.at].to < d.acts[i].to && d.ev[t.at] > d.ev[i] && (m[1] === undefined || (t.bets[t.at].beatsStay > 0.49 && named(`hands${m[1]}.`, behind(t.bets[t.at].stay, t), behind(t.theirs, t), d, (c) => t.ahead(c) > 0)))],
  ["plain: one side of a close choice, the bet", /^For a (bet|raise): (.*)\.$/, (m, t, d, b) => closeBet(d) && has(d, "r") && (m[1] === "raise") === d.toCall > 0 && speaksFor(m[2], t, d, b)],
  ["plain: one side of a close choice, the quiet play", /^For a (check|call|fold): (.*)\.$/, (m, t, d, b) => closeBet(d) && has(d, { check: "x", call: "c", fold: "f" }[m[1]]) && speaksAgainst(m[2], t, d, b, m[1])],
  ["plain thought: a bluff that gets too few folds", /^If you (bet|raised) to make \S+ fold: that works (.*), and to pay by itself it has to work (.*)\.$/, (m, t, d, b, i) => nothing(t, d) && thinks(t, d, i, "r", "xcf") && (m[1] === "raised") === d.toCall > 0 && b.fold < b.need && oftenSaid(m[2], b.fold) && oftenSaid(m[3], b.need)],
  ["plain thought: a bluff that falls just short", /^If you (bet|raised) to make \S+ fold: it does so a little too seldom for a (bet|raise) of this size\.$/, (m, t, d, b, i) => nothing(t, d) && thinks(t, d, i, "r", "xcf") && (m[1] === "raised") === d.toCall > 0 && b.fold < b.need && b.need - b.fold < 0.11],
  ["plain thought: a bluff nobody needs", /^If you (bet|raised) to make \S+ fold: it does so often enough, but (your .*) can also win without that, and a (call|check) earns more\.$/, (m, t, d, b, i) => nothing(t, d) && thinks(t, d, i, "r", m[3] === "call" ? "c" : "x") && mine(`${m[2]} is`, d) && b.fold > b.need && t.equity > 0.14 && d.ev[t.at] > d.ev[i]],
  ["plain thought: a bet nobody worse calls", /^If you bet to get called by worse hands: when this bet is called, you are beaten more often than not\.$/, (m, t, d, b, i) => thinks(t, d, i, "r", "x") && run(POST, "When this bet is called, you are beaten more often than not.", t, d, b, i).ok],
  ["plain thought: a good price, but only now", /^If you called because the price is good: for this one bet it is\.$/, (m, t, d, b, i) => thinks(t, d, i, "c", "f") && later(t) && t.equity > t.need - 1e-6],
  ["plain thought: a draw too dear", /^If you called for your (.*?): you win (.*), and this price needs (.*)\.$/, (m, t, d, b, i) => thinks(t, d, i, "c", "f") && !t.river && drew(m[1], d) && t.equity < t.need && oftenSaid(m[2], t.equity) && oftenSaid(m[3], t.need)],
  ["plain thought: a pair that is beaten", /^If you called because (your .*) looked good enough: most of the hands \S+ (?:bets|raises) here beat (?:it|them)(?:, hands( like .*))?\.$/, (m, t, d, b, i) => thinks(t, d, i, "c", "f") && mine(`${m[1]} is`, d) && W(t.call.over) > 0.54 * W(t.theirs) && named(`hands${m[2] || ""}.`, t.call.over, t.call.over, d, (c) => t.ahead(c) < 0)],
  ["plain thought: no bluffs to catch", /^If you called because \S+ may be bluffing: hardly any of the hands it (?:bets|raises) here are worse than yours\.$/, (m, t, d, b, i) => thinks(t, d, i, "c", "f") && W(t.call.under) < 0.11 * W(t.theirs)],
  ["plain thought: too few bluffs", /^If you called because \S+ may be bluffing: there are worse hands(.*?) in there, but too few( for this price)?\.$/, (m, t, d, b, i) => thinks(t, d, i, "c", "f") && W(t.call.under) > 0.04 * W(t.theirs) && t.equity < t.need + 1e-6 && named(`hands${m[1]}.`, t.call.under, t.call.under, d, (c) => t.ahead(c) > 0)],
  ["plain thought: what it wins and what it needs", /^You win (.*), and this price needs (.*)\.$/, (m, t, d, b, i) => thinks(t, d, i, "c", "f") && t.equity < t.need && oftenSaid(m[1], t.equity) && oftenSaid(m[2], t.need)],
  ["plain thought: they stay in after a raise", /^If you called to keep \S+ in: worse hands(.*?) stay in after a raise too, and they pay more\.$/, (m, t, d, b, i) => thinks(t, d, i, "c", "r") && b.beatsStay > 0.54 && b.worseFold < 0.62 && named(`hands${m[1]}.`, behind(b.stay, t), behind(t.theirs, t), d, (c) => t.ahead(c) > 0)],
  ["plain thought: better hands fold", /^If you (called|checked) (because you are mostly behind|to keep the pot small): a (raise|bet) makes (?:some )?better hands(.*?) fold, and (?:a call leaves them in|a check gives up on that)\.$/, (m, t, d, b, i) => thinks(t, d, i, m[1] === "called" ? "c" : "x", "r") && (m[1] === "called") === (m[3] === "raise") && (/behind/.test(m[2]) ? t.beats < 0.41 : t.beats > 0.39) && b.foldsBetter > 0.24 && b.fold > 0.19 && named(`hands${m[4]}.`, beaten(b.folds, t), beaten(t.theirs, t), d, (c) => t.ahead(c) < 0)],
  ["plain thought: folded or called in fear", /^If you (folded|called) for fear of a better hand: (hardly any|few|fewer than half) of the hands \S+ (?:bets|raises) here beat you\.$/, (m, t, d, b, i) => { const x = W(t.call.over) / W(t.theirs); return thinks(t, d, i, m[1] === "folded" ? "f" : "c", "cr") && x < { "hardly any": 0.16, few: 0.31, "fewer than half": 0.46 }[m[2]]; }],
  ["plain thought: no need to be ahead", /^If you folded because you are behind: you do not have to be ahead here, because a raise makes better hands(.*?) fold\.$/, (m, t, d, b, i) => thinks(t, d, i, "f", "r") && t.beats < 0.41 && b.foldsBetter > 0.24 && b.fold > 0.19 && named(`hands${m[1]}.`, beaten(b.folds, t), beaten(t.theirs, t), d, (c) => t.ahead(c) < 0)],
  ["plain thought: a draw has the price", /^If you folded because you have nothing yet: with your (.*?) you win (.*?)( if nobody bets again)?, and this price needs only (.*)\.$/, (m, t, d, b, i) => !!m[3] === later(t) && thinks(t, d, i, "f", "cr") && !t.river && drew(m[1], d) && t.equity > t.need && oftenSaid(m[2], t.equity) && oftenSaid(m[4], t.need)],
  ["plain thought: behind, and still the price", /^If you folded because most of these hands beat you: that is true, but you win (.*?)( if nobody bets again)?, and this price needs only (.*)\.$/, (m, t, d, b, i) => !!m[2] === later(t) && thinks(t, d, i, "f", "cr") && W(t.call.over) > 0.54 * W(t.theirs) && t.equity > t.need && oftenSaid(m[1], t.equity) && oftenSaid(m[3], t.need)],
  ["plain thought: it bets for you", /^If you bet to get paid: you do not have to\.$/, (m, t, d, b, i) => thinks(t, d, i, "r", "x") && t.beats > 0.49 && !!t.check],
  ["plain thought: what comes after a check", /^After a check \S+ bets most of the time, and mostly with worse hands\.$/, (m, t, d, b, i) => thinks(t, d, i, "r", "x") && !!t.check && t.check.bets > 0.59 && t.check.beats > 0.54],
  ["plain thought: ahead now, not by the end", /^If you (bet|raised) because (your .*) (?:is|are) (?:often|nearly always) ahead: right now that is true, but by the end the hands that (?:call|stay in) win more often than you do\.$/, (m, t, d, b, i) => (/nearly always ahead/.test(m.input) ? t.beats > 0.89 : t.beats < 0.91) && thinks(t, d, i, "r", "xcf") && (m[1] === "raised") === d.toCall > 0 && !t.river && mine(`${m[2]} is`, d) && t.beats > 0.43 && b.beatsStay > 0.54 && b.eqStay < 0.49],
  ["plain thought: a hand that looked good, bet", /^If you (bet|raised) because (your .*) looked good enough: it is mostly better hands(.*?) that (?:call|stay in)\.$/, (m, t, d, b, i) => thinks(t, d, i, "r", "xcf") && (m[1] === "raised") === d.toCall > 0 && mine(`${m[2]} is`, d) && b.beatsStay < 0.463 && named(`hands${m[3]}.`, beaten(b.stay, t), beaten(t.theirs, t), d, (c) => t.ahead(c) < 0)],
  ["plain thought: worse hands bet too", /^If you folded because the (bet|raise) looked strong: \S+ (bets|raises) worse hands(.*?) here too, and this price needs only (.*)\.$/, (m, t, d, b, i) => thinks(t, d, i, "f", "cr") && (m[1] === "raise") === (m[2] === "raises") && (m[1] === "raise") === reraised(d) && W(t.call.under) > 0.3 * W(t.theirs) && t.equity > t.need && oftenSaid(m[4], t.need) && named(`hands${m[3]}.`, t.call.under, t.call.under, d, (c) => t.ahead(c) > 0)],
  ["plain thought: it does not bet for you", /^If you checked so that \S+ would bet: mostly it checks too, and worse hands(.*?) would have called a bet\.$/, (m, t, d, b, i) => thinks(t, d, i, "x", "r") && t.check && t.check.bets < 0.46 && d.view.player === 0 && b.beatsStay > 0.54 && named(`hands${m[1]}.`, behind(b.stay, t), behind(t.theirs, t), d, (c) => t.ahead(c) > 0)],
  ["plain thought: checked in fear", /^If you checked for fear of a better hand: most of the hands that call a bet are worse than yours(?:, hands( like .*))?\.$/, (m, t, d, b, i) => thinks(t, d, i, "x", "r") && b.beatsStay > 0.54 && named(`hands${m[1] || ""}.`, behind(b.stay, t), behind(t.theirs, t), d, (c) => t.ahead(c) > 0)],
  ["plain thought: behind now, the favourite when called", /^If you checked because you are mostly behind: even when a bet is called, you win more often than not by the end\.$/, (m, t, d, b, i) => thinks(t, d, i, "x", "r") && !t.river && t.beats < 0.41 && b.eqStay > 0.54],
  ["plain: half of those who call", /^Ask who calls a bet: about half of those hands beat you\.$/, (m, t, d, b) => t.does === "x" && !t.river && b.beatsStay > 0.44 && b.beatsStay < 0.56],
  ["plain thought: a small pot with a good hand", /^If you checked to keep the pot small: even when a bet is called, you win more often than not by the end\.$/, (m, t, d, b, i) => thinks(t, d, i, "x", "r") && !t.river && b.eqStay > 0.54],
  ["plain thought: a free card given", /^If you checked to keep the pot small: hands(.*?) now see the next card for free, and some of them pass you\.$/, (m, t, d, b, i) => thinks(t, d, i, "x", "r") && !t.river && d.view.player === 1 && b.foldsEq > 0.19 && named(`hands${m[1]}.`, b.folds, t.theirs, d, () => true)],
  // What the player's own choice gives up. `chose(i)` is the kind of action taken; the solver has to do something else, and by a real margin.
  ["plain slip: the best hand folded", /^Folding throws away the best hand there is (?:here|right now)\.$/, (m, t, d, b, i) => slip(t, d, i, "f", "cr") && unbeaten(m[0], d)],
  ["plain: the best hand there is", /^No hand beats (your .*?) (?:here|right now)(?:, so a bet looks natural)?\.$/, (m, t, d) => unbeaten(m[0], d) && mine(`${m[1]} is`, d)],
  ["plain slip: the better hand folded", /^Folding throws away (?:the better hand more often than not|a hand that is (nearly always) the best one here)\.$/, (m, t, d, b, i) => slip(t, d, i, "f", "cr") && (m[1] ? t.beats > 0.84 : t.beats > 0.54 && t.beats < 0.86)],
  ["plain slip: a draw folded", /^You are behind right now, so a fold looks natural\.$|^But it throws away a draw that is worth playing\.$/, (m, t, d, b, i) => slip(t, d, i, "f", "cr") && !t.river && !!drawOf(d) && t.beats < (own(d).group < 2 ? 0.51 : 0.41)],
  ["plain slip: a fold at a price", /^A fold feels safe, but (at this price you do not have to win often|this hand wins often enough to go on|it gives up what this hand can still win)\.$/, (m, t, d, b, i) => slip(t, d, i, "f", "cr") && (/still win/.test(m[1]) ? t.equity < t.need + 1e-6 && t.equity > 0.05 : t.equity > t.need - 1e-6 && (!/price/.test(m[1]) || t.need < 0.35))],
  ["plain slip: a call that should fold", /^(It is tempting to call and hope for your draw, but here it costs too much|A call hopes for a bluff, but most of these hands have you beat|A call looks close, but it costs more than it wins back)\.$/, (m, t, d, b, i) => slip(t, d, i, "c", "f") && t.call.ev < 0 && (!/draw/.test(m[1]) || (!!drawOf(d) && !t.river)) && (!/have you beat/.test(m[1]) || t.beats < 0.41)],
  ["plain slip: only called", /^Just calling (is too careful with a hand this good|passes up the chance to win this pot now)\.$/, (m, t, d, b, i) => slip(t, d, i, "c", "r") && (/careful/.test(m[1]) ? b.beatsStay > 0.49 : b.fold > 0.1)],
  ["plain slip: only checked", /^Checking (is too careful with a hand this good|gives up on a pot that a bet can win|gives away a free card)\.$/, (m, t, d, b, i) => slip(t, d, i, "x", "r") && (/careful/.test(m[1]) ? b.beatsStay > 0.49 : /free card/.test(m[1]) ? !t.river && d.view.player === 1 : b.fold > 0.1 && b.foldsBetter > 0.24 && t.beats < 0.51)],
  ["plain slip: a fold where a raise wins", /^A (fold|check) looks natural while you are behind\.$/, (m, t, d, b, i) => slip(t, d, i, m[1] === "fold" ? "f" : "x", "r") && t.beats < 0.41 && b.fold > 0.1 && b.foldsBetter > 0.24],
  ["plain slip: a raise that should fold", /^A raise looks strong, but it gets too few folds here, and when it is called you are mostly beaten\.$/, (m, t, d, b, i) => slip(t, d, i, "r", "f") && b.fold < b.need && b.eqStay < 0.5 && b.beatsStay < 0.5],
  ["plain slip: a raise that should call", /^A raise looks strong, but it needs folds, and this hand has a good call\.$|^Raising a (?:decent|strong) hand feels right, but ask who stays in\.$/, (m, t, d, b, i) => slip(t, d, i, "r", "c") && (/decent/.test(m[0]) ? t.beats > 0.49 && t.beats < 0.86 : /strong hand/.test(m[0]) ? t.beats > 0.84 : b.beatsStay < 0.5 && (/good call/.test(m[0]) ? t.call.ev > 0.019 * t.pot : b.fold < b.need))],
  ["plain slip: a bet that should check", /^Betting a hand that is (?:often|nearly always) ahead feels right, but ask who calls\.$|^Your hand is good enough to bet, but it earns more another way\.$|^A bluff only works when they fold\.$|^With this draw a bet puts you at risk for too little\.$/, (m, t, d, b, i) => slip(t, d, i, "r", "x") && (/often ahead/.test(m[0]) ? t.beats > 0.49 && t.beats < 0.86 : /always ahead/.test(m[0]) ? t.beats > 0.84 : /good enough/.test(m[0]) ? t.beats > 0.49 : /bluff/.test(m[0]) ? isBluff(t, b, d) && b.fold < b.need : !!drawOf(d) && !t.river)],
  ["plain slip: a bet that gets raised", /^A bet looks harmless here, but it is not\.$/, (m, t, d, b, i) => slip(t, d, i, "r", "x") && b.raise > 0.09],
  // One idea about the whole hand.
  ["plain idea: who has the strong hands", /^(?:(.*?) (?:only )?called, so (you have|\S+ has) more of the very strong hands|This board suits the hands (you|\S+) called with: (you have|\S+ has) more of the very strong ones)\.$/, (m, t, d) => {
    const you = d.seats[d.hero.seat].name;
    const [a, b] = [strongShare(d, d.view.player), strongShare(d, 1 - d.view.player)];
    const iHave = (m[2] || m[4]) === "you have";
    const ups = raisesBefore(d);
    const mine = ups.at(-1) === you;
    if (!ups.length || d.street !== 1 || (m[1] ? iHave !== mine : iHave === mine || (m[3] === "you") === mine)) return false;
    // The way in, act by act: every raise that is told has to be there, and none by these two may be left out.
    if (m[1]) {
      const foe = t.foe ?? d.seats.find((s, i) => !s.folded && i !== d.hero.seat).name;
      const [who, how] = [ups.map((x) => (x === you ? "You" : x)), ups.length];
      const both = ups.includes(you) && ups.includes(foe);
      const [x, y] = mine ? [foe, "you"] : ["You", foe];
      const want = how === 1 ? `${who[0]} raised before the flop and ${mine ? foe : "you"}` : !both ? `${who.at(-1)} reraised before the flop and ${mine ? foe : "you"}` : `${x} ${how > 2 ? "reraised" : "raised"}, ${y} ${how > 2 ? "raised again" : "reraised"} and ${mine ? foe : "you"}`;
      if (m[1] !== want) return false;
    }
    return iHave ? a > b + 0.045 && a > 1.45 * b : b > a + 0.045 && b > 1.45 * a;
  }],
  ["plain idea: cards that hurt", /^Watch the next card: (?:another (club|diamond|heart|spade)|anything higher than your (\w+)) would hurt you\.$/, (m, t, d) => {
    if (t.river) return false;
    const s = m[1] && ["club", "diamond", "heart", "spade"].indexOf(m[1]);
    const r = m[2] && RANK.indexOf(m[2].replace(/^sixes$/, "six").replace(/s$/, ""));
    if (m[2] && !d.hero.cards.some((c) => C.rank(c) === r)) return false;
    const seen = new Set([...d.hero.cards, ...d.board]);
    const next = Array.from({ length: 52 }, (_, c) => c).filter((c) => !seen.has(c) && (m[1] ? C.suit(c) === s : C.rank(c) > r && ![...seen].some((x) => C.rank(x) === C.rank(c))));
    const now = next.map((c) => { const p = strength([...seen, c]); let [w, a] = [0, 0]; for (const [x, q] of t.theirs) { if (C.COMBOS[x].includes(c)) continue; const y = strength([...C.COMBOS[x], ...d.board, c]); a += q; w += p > y ? q : p === y ? q / 2 : 0; } return w / a; });
    return next.length > 5 && t.beats - sum(now) / now.length > 0.11;
  }],
  ["plain idea: a cheap showdown", /^This hand wants a cheap showdown, not a big pot\.$/, (m, t, d, b) => t.does !== "r" && !t.river && t.beats > 0.39 && t.beats < 0.81 && b.beatsStay < 0.505 && !drawOf(d) && !(same(t) && d.freq.some((f, j) => f > 0.15 && kind(d.acts[j]) === "r"))],
  ["plain idea: last to act", /^You act last on the next card too, so you see what \S+ does before you decide\.$/, (m, t, d) => t.does === "c" && d.view.player === 1 && later(t)],
  ["plain: easy to catch", /^But (?:it is|they are) easy to catch\.$/, (m, t, d, b) => t.beats > 0.49 && b.foldsEq > 0.19 && !t.river],
  ["plain: worse hands pay", /^Worse hands.* will still pay you, so (bet|raise) and let them\.$/, (m, t, d, b) => t.does === "r" && real(t) && mostly(b.beatsStay) && b.eqStay > 0.49 && named(m.input, b.stay, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: thin value", /^Some better hands call too, but worse ones.* call a little more often, so the (bet|raise) still earns\.$/, (m, t, d, b) => t.does === "r" && real(t) && b.beatsStay > 0.5 && b.beatsStay < 0.63 && named(m.input.replace("ones like", "hands like"), b.stay, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: last chance to be paid", /^This is your last chance to get paid\.$/, (m, t, d) => t.river && t.does === "r" && (d.view.player === 1 || d.toCall > 0)],
  ["plain: a check gets nothing more", /^If you check, \S+ mostly checks too and you win nothing more\.$/, (m, t, d) => t.river && d.view.player === 0 && t.check.bets < 0.42],
  ["plain: a turn that earns nothing", /^If you check, (only the river is left to get paid|\S+ mostly checks too, and a chance to get paid is gone)\.$/, (m, t, d, b) => t.does === "r" && d.street === 2 && !(d.toCall > 0) && b.beatsStay > 0.49 && (/^only/.test(m[1]) ? d.view.player === 1 : d.view.player === 0 && t.check.bets < 0.46)],
  ["plain: folds end their chances", /^And whoever folds gives up a real chance to catch up\.$/, (m, t, d, b) => !t.river && b.foldsEq > 0.24 && b.fold > 0.19],
  ["plain: a free card for them", /^A check would let \S+ see the next card for free\.$/, (m, t, d) => !t.river && d.view.player === 1 && !(d.toCall > 0)],
  ["plain: nothing can call", /^\S+ has hardly anything left that can call here\.$/, (m, t, d, b) => b.fold > 0.95],
  ["plain: takes the pot", /^A (?:bet|raise) takes the pot right away, (while you are ahead|whatever your own cards are)\.$/, (m, t, d, b) => b.fold > 0.95 && t.does === "r" && (t.equity > 0.49) === /ahead/.test(m[1])],
  ["plain: wins no showdown", /^Your .* will (almost never win|not win often) at showdown\.$/, (m, t, d) => mine(m.input, d) && t.equity < (/almost/.test(m[1]) ? 0.162 : 0.412)],
  ["plain: better hands fold", /^(?:But a|A) (?:bet|raise) (?:makes better hands.* fold, and that is how you win this pot|can win the pot now, because better hands.* fold)\.$/, (m, t, d, b) => t.does === "r" && real(t) && b.foldsBetter >= 0.24 && b.fold * d.pot > (1 - b.fold) * Math.max(0, b.called ?? 0) && named(m.input, b.folds, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: a pure bluff", /^When you are called you are nearly always beaten, so this is a pure bluff\.$/, (m, t, d, b) => b.eqStay < 0.162 && (t.river || !drawOf(d) || b.eqStay < 0.11)],
  // How often they fold when the player's cards are out of the deck, against how often they would with them in it.
  ["plain: own cards take calls away", /^Your own cards help: you hold cards \S+ would need to call\.$/, (m, t, d, b) => t.does === "r" && t.river && b.fold - b.fold0 > 0.018 && b.foldsBetter > 0.24],
  ["plain: a check lets better hands bet", /^(But if|If) you check, \S+ often bets, and mostly with hands that beat you\.$/, (m, t, d) => t.river && d.view.player === 0 && !(d.toCall > 0) && t.check.bets > 0.29 && t.check.beats < 0.505 && (m[1] === "If" || t.beats > 0.59)],
  // More worse hands pay the bet than would bet themselves after a check, and they are a bigger part of it.
  ["plain: worse hands pay a bet", /^Bet yourself, and worse hands.* call too\.$/, (m, t, d, b) => (t.does === "r" || same(t)) && t.river && t.gap > -2 * OFF(d) && b.beatsStay > Math.max(0.24, t.check.beats + 0.04) && b.worseCall > 0.99 * t.check.bets * t.check.beats - 0.01 && named(m.input, b.stay, t.theirs, d, (c) => t.ahead(c) > 0)],
  // On the river nothing else happens: what folds of better hands win, against what the calls lose.
  ["plain: folds make up for the calls", /^(Hardly any worse hands|More better hands than worse ones|A few more better hands than worse ones) call, but some better hands.* fold, and that makes up for it\.$/, (m, t, d, b) => (t.does === "r" || same(t)) && t.river && b.beatsStay < (/^Hardly/.test(m[1]) ? 0.112 : 0.505) && (!/^A few/.test(m[1]) || b.beatsStay > 0.43) && b.raise < 0.16 && b.fold * b.foldsBetter * d.pot > 0.97 * (1 - b.fold) * (1 - 2 * b.beatsStay) * b.risk && b.foldsBetter > 0.015 && named(m.input.replace(/^.*?, but /, ""), b.folds, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: as many worse calls, and better folds", /^About as many worse hands call as better ones, and some better hands.* fold on top of that\.$/, (m, t, d, b) => (t.does === "r" || same(t)) && t.river && b.beatsStay > 0.47 && b.beatsStay < 0.51 && b.foldsBetter > 0.015 && named(m.input.replace(/^.*?, and /, ""), b.folds, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: as many worse calls as better ones", /^About as many worse hands call a bet as better ones, so it gains little\.$/, (m, t, d, b) => t.river && b.beatsStay > 0.43 && b.beatsStay < 0.57 && b.foldsBetter < 0.26 && (t.does === "x" || Math.abs(t.gap) < Math.max(OFF(d), 0.011))],
  ["plain: no clear reason for the bet", /^We see no clear reason to prefer the bet\.$/, (m, t, d, b) => t.does === "r" && b.beatsStay < 0.57 && b.foldsBetter < 0.41],
  ["plain: a call can still be won", /^(?:And if|If) you get called, (you can still hit your draw|you still win some of the time)\.$/, (m, t, d, b) => !t.river && (/draw/.test(m[1]) ? !!drawOf(d) && b.eqStay > 0.09 : b.eqStay > 0.19)],
  ["plain: folds that would have won", /^Hands.* fold to a (?:bet|raise), and (many|some) of them would have beaten you by the end\.$/, (m, t, d, b) => !t.river && b.foldsEq > (m[1] === "many" ? 0.34 : 0.19) && named(m.input, b.folds, t.theirs, d, () => true)],
  ["plain: so win it now", /^So win it now instead of giving them more cards\.$/, (m, t) => t.does === "r" && !t.river && real(t)],
  ["plain: more to win later", /^If \S+ folds, fine\.$|^If \S+ calls, even better: there is more to win later than there is in the middle now\.$/, (m, t, d, b) => t.does === "r" && b.called > d.pot && !t.river],
  ["plain: some better hands fold", /^And some better hands.* fold right away\.$/, (m, t, d, b) => b.foldsBetter > 0.39 && named(m.input, b.folds, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: let them bet", /^Let \S+ do the betting: after a check it bets (most of the time|often enough), and (mostly with worse hands|about half of those hands are worse than yours)\.$/, (m, t) => t.does === "x" && real(t) && (/mostly/.test(m[2]) ? t.check.beats > 0.54 : t.check.beats > 0.44 && t.check.beats < 0.56) && t.check.bets >= (/most/.test(m[1]) ? 0.59 : 0.29)],
  ["plain: a bet folds the worse hands", /^If you bet first, most of those worse hands fold\.$/, (m, t, d, b) => b.worseFold > 0.54],
  ["plain: chased away", /^A bet would chase away (most|at least half) of the hands you beat(?:, .*)?\.$/, (m, t, d, b) => t.does === "x" && real(t) && b.worseFold > (m[1] === "most" ? 0.54 : 0.49) && named(m.input, b.folds, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: they stay in", /^(?:Check, and they stay in the pot with you|Call, and they stay in and may bet again|Just call, and the worse ones stay in too)\.$/, (m, t, d) => !t.river && t.does === (/^Check/.test(m.input) ? "x" : "c") && (!/bet again/.test(m.input) || !t.river)],
  ["plain: a river call wins its share", /^Just call, and you still win against the worse ones\.$/, (m, t) => t.does === "c" && t.river && t.beats > 0.01],
  ["plain: they have paid", /^Call, and they still pay you what they have bet\.$/, (m, t) => t.does === "c" && t.river && t.beats > 0.49],
  ["plain: no fold wanted", /^You do not want a fold: this hand can win more than what is in the middle\.$/, (m, t, d) => d.ev[t.at] > d.pot && t.does !== "r"],
  ["plain: room to put money in", /^(?:Check and give \S+ room to put more money in|A call keeps \S+ in)\.$/, (m, t) => t.does === (/^Check/.test(m.input) ? "x" : "c")],
  ["plain: who calls", /^Who calls a bet here\?$/, () => true],
  ["plain: better hands call", /^Mostly hands(?: like .*, and they beat you| that are better)\.$/, (m, t, d, b) => b.beatsStay < 0.46 && named(m.input, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: who folds", /^Who folds\?$/, () => true],
  ["plain: beaten hands fold", /^Mostly hands you beat already(, like .*)?\.$/, (m, t, d, b) => b.foldsBetter < 0.505 && named(m[1] ? `hands${m[1]}`.replace(",", "") : "", b.folds, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: worse fold, better call", /^If you bet, the worse hands(.*?) fold, and mostly better ones(.*?) call\.$/, (m, t, d, b) => t.river && t.does === "x" && b.beatsStay < 0.46 && b.foldsBetter < 0.505 && b.fold > 0.14 && named(`hands${m[1]}`, b.folds, t.theirs, d, (c) => t.ahead(c) > 0) && named(`hands${m[2]}`, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: half of the calls are better", /^(?:(?:If|But if) you bet, the worse hands(.*?) fold, and|(\S+ hardly ever folds to a bet here), and) about half of what calls beats you\.$/, (m, t, d, b) => t.does === "x" && b.beatsStay > 0.44 && b.beatsStay < 0.56 && b.foldsBetter < 0.505 && (m[2] ? b.fold < 0.162 : b.fold > 0.14 && named(`hands${m[1]}`, b.folds, t.theirs, d, (c) => t.ahead(c) > 0))],
  ["plain: hardly a fold", /^\S+ hardly ever folds to a bet here, and it is mostly better hands(.*?) that call\.$/, (m, t, d, b) => b.fold < 0.162 && b.beatsStay < 0.46 && named(`hands${m[1]}`, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: so check", /^So a bet (?:gains nothing|only makes the pot bigger when you are behind)\.$|^So check and show your hand\.$|^Check(?: and keep (?:the pot|it) small| and see what the next card brings| and give up the pot if you have to)?\.$|^A check keeps the pot small and keeps you in the hand\.$/, (m, t, d, b) => t.does === "x" && real(t) && (!/show your hand/.test(m.input) || (t.river && d.view.player === 1)) && (!/next card/.test(m.input) || !t.river) && (!/when you are behind/.test(m.input) || b.beatsStay < 0.46)],
  ["plain: too few folds", /^So a bet (?:needs folds, and \S+ does not fold often enough|this big needs a lot of folds, and \S+ does not fold that often): (hands(?: like .*) call|too many hands call)\.$/, (m, t, d, b) => t.does === "x" && real(t) && b.fold < b.need && named(m[1], b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ...LATE,
  ...TELLING_POST,
  ["plain: a raise needs folds", /^A raise would need a lot of folds, and \S+ does not fold enough\.$|^A raise this big needs a lot of folds, and \S+ does not fold that often\.$/, (m, t, d, b) => t.does === "c" && b.fold < b.need && real(t)],
  ["plain: free card", /^You act last, so a check shows you the next card for free\.$/, (m, t, d) => d.view.player === 1 && !t.river && t.does === "x"],
  ["plain: price of a bet", /^If you bet, \S+ can raise and make you pay for it\.$|^A bet does not win the pot often enough to be worth more than that\.$/, (m, t, d, b) => real(t) && t.does === "x" && (!/raise/.test(m.input) || b.raise > 0.09)],
  // On flops solved again the better hands that only call cost twice what the raises do: so both are named, and the calls first.
  ["plain: better hands call or raise", /^When you bet, mostly better hands(.*?) stay in, and some of them raise\.$/, (m, t, d, b) => t.does === "x" && !t.river && b.raise > 0.09 && b.eqRaise < 0.41 && b.beatsStay < 0.505 && named(`hands${m[1]}`, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: raised by better", /^The trouble with a bet is the raise: when \S+ raises, you are usually beaten\.$/, (m, t, d, b) => t.does === "x" && b.raise > 0.09 && b.eqRaise < 0.41 && (!t.river || b.eqCall > 0.49)],
  ["plain: can win unbet", /^Your .* can still win if you both check, because \S+ also gets here with worse hands.*\.$/, (m, t, d) => t.river && t.equity > 0.09 && t.beats < 0.505 && t.does === "x" && mine(m.input, d) && named(m.input, t.theirs, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: a bluff gives that up", /^A (?:bluff|bet this big) gives that up: when it is called, you (nearly always|mostly) lose\.$/, (m, t, d, b) => b.eqStay < (/nearly/.test(m[1]) ? 0.162 : 0.36) && b.beatsStay < 0.31],
  ["plain: what they bet with", /^\S+ (raises|bets|has bet twice now|has bet every street)(, and that is mostly two pair or better|, and that is mostly a full house or better|, and that is mostly top pair or better|, mostly with a pair or better, but some of those hands have no pair(?: yet)?|, but more than half of those hands have no pair(?: yet)?| with good hands here, but also with plenty that have no pair(?: yet)?|, and nearly always with a pair or better)\.$/, (m, t, d) => {
    const weak = group(t, d, (g) => g < 2);
    const n = new Set((d.trail || []).filter((x) => x.a && x.p !== d.view.player && model.isAggro(x.a)).map((x) => x.street)).size;
    const did = m[1] === "raises" ? reraised(d) : !reraised(d) && (m[1] === "has bet every street" ? n === 3 : m[1] === "has bet twice now" ? n === 2 : n < 2);
    const trips = d.board.some((c) => d.board.filter((x) => C.rank(x) === C.rank(c)).length === 3);
    const what = /full house/.test(m[2]) ? W(t.theirs.filter(([c]) => /^(full house|quads|straight flush)$/.test(C.read(C.COMBOS[c], d.board).cat))) / W(t.theirs) > 0.54 : /mostly with a pair/.test(m[2]) ? weak > 0.11 && weak < 0.26 : /two pair/.test(m[2]) ? !trips && group(t, d, (g) => g >= 5) > 0.54 : /top pair/.test(m[2]) ? group(t, d, (g) => g >= 4) > 0.59 : /more than half/.test(m[2]) ? weak > 0.49 : /plenty/.test(m[2]) ? weak > 0.24 : weak < 0.13;
    return did && what && (/yet/.test(m[2]) ? !t.river : !/no pair/.test(m[2]) || t.river);
  }],
  ["plain: what a bet does", /^(?:A bet|A raise|a raise|[Gg]oing all-in) (still gets called by worse hands|is mostly called by better hands|is called by better and worse hands about equally)(.*?)(, and \S+ hardly ever folds|, (?:and|but) it also makes better hands(.*?) fold|, and what folds was mostly beaten already|, and some of the hands that fold would have beaten you by the end)?\.$/, (m, t, d, b, i) => {
    const x = b.beatsStay;
    const [w, l] = [(c) => t.ahead(c) > 0, (c) => t.ahead(c) < 0];
    const calls = /worse hands$/.test(m[1]) ? x > 0.54 && named(`hands${m[2]}`, b.stay, t.theirs, d, w) : /better hands$/.test(m[1]) ? x < 0.46 && named(`hands${m[2]}`, b.stay, t.theirs, d, l) : x > 0.44 && x < 0.56 && !m[2];
    const e = m[3] || "";
    return calls && (/hardly/.test(e) ? b.fold < 0.162 : /makes better/.test(e) ? b.foldsBetter > 0.39 && named(`hands${m[4]}`, b.folds, t.theirs, d, l) : /beaten you/.test(e) ? !t.river && b.foldsEq > 0.19 && t.beats > 0.49 : /beaten/.test(e) ? b.foldsBetter < 0.26 && (t.river || t.beats < 0.51 || b.foldsEq < 0.21) : true) && !(x < 0.54 && b.foldsBetter < 0.39 && raiseIsAsGood(t, d, i));
  }],
  ["plain: beats few of them", /^Your .* (?:beats?) (almost none|few|fewer than half|more than half) of them\.$/, (m, t, d) => mine(m.input, d) && t.does === "f" && within(t.beats, { "almost none": [0, 0.1], few: [0, 0.3], "fewer than half": [0, 0.5], "more than half": [0.5, 1] }[m[1]])],
  ["plain: would have to improve", /^Your .* would have to improve, and that does not happen often enough for what the call costs\.$/, (m, t, d) => mine(m.input, d) && t.does === "f" && !t.river && !!drawOf(d) && t.beats < 0.31 && t.equity < t.need],
  ["plain: paying to lose", /^You would be paying to see a better hand\.$/, (m, t) => t.does === "f" && t.equity < 0.62 * t.need],
  ["plain: price, and the hand falls short", /^You put in .*, and (you do not get there|you fall just short(, with more bets still to come)?)\.$/, (m, t, d) => t.does === "f" && (!m[2] || later(t)) && priceSaid(m.input, d) && t.equity < t.need && (/just/.test(m[1]) ? t.need - t.equity < 0.035 : t.need - t.equity > 0.025)],
  ["plain: price, and the hand is good for it", /^You put in .*, and (you do(?: if nobody bets again)?|enough worse hands.* (?:bet|raise) like this|with the cards still to come you do)\.$/, (m, t, d) => t.does === "c" && priceSaid(m.input, d) && t.equity > t.need - 0.006 && (!/enough worse/.test(m[1]) || (t.beats > t.need - E && named(m.input, t.call.under, t.theirs, d, (c) => t.ahead(c) > 0))) && (!/cards still/.test(m[1]) || !t.river) && (!/nobody/.test(m[1]) || later(t))],
  // A raise where a call or a fold is better, and what speaks against the raise itself.
  ["plain: a wrong raise, and the call pays", /^A call (makes money|only breaks even) here\.$/, (m, t, d, b, i) => {
    const worth = d.ev[d.acts.findIndex((a) => kind(a) === "c")] / d.pot;
    return t.does === "c" && kind(d.acts[i]) === "r" && (m[1] === "makes money" ? worth > 0.0049 : Math.abs(worth) < Math.max(t.noise, 0.005) + 1e-6);
  }],
  ["plain: a wrong raise earns less", /^(A raise|Going all-in) puts in more, and by the solver's sums it earns less than the call\.$/, (m, t, d, b, i) => t.does === "c" && kind(d.acts[i]) === "r" && !!d.acts[i].allin === (m[1] !== "A raise") && d.ev[i] < d.ev[t.at]],
  ["plain: a wrong raise loses", /^(A raise|Going all-in) costs more than folding, and by the solver's sums the folds it gets do not make up for that\.$/, (m, t, d, b, i) => t.does === "f" && kind(d.acts[i]) === "r" && !!d.acts[i].allin === (m[1] !== "A raise") && d.ev[i] < 0],
  ["plain: no call either", /^A call loses money too\.$/, (m, t, d, b, i) => t.does === "f" && kind(d.acts[i]) === "r" && t.call.ev < 0],
  ["plain: a call with a draw", /^When you are behind, you can still improve: another (?:club|diamond|heart|spade) makes (?:a|the best) flush.*\.$/, (m, t, d, b, i) => (t.does === "c" || (t.does === "r" && kind(d.acts[i]) === "f")) && !t.river && t.beats < 0.95 && flushSaid(m.input, d)],
  ["plain: a call with a draw", /^When you are behind, you can still improve: (?:another (club|diamond|heart|spade) makes a flush|(the right card makes|the next card can make) a straight)\.$/, (m, t, d, b, i) => {
    if (!(t.does === "c" || (t.does === "r" && kind(d.acts[i]) === "f")) || t.river || t.beats >= 0.95 || !drawOf(d)) return false;
    const s = m[1] && { club: 0, diamond: 1, heart: 2, spade: 3 }[m[1]];
    return m[1] ? makes(d, (r, c) => C.suit(c) === s).every((c) => /flush|full house|quads/.test(C.read(d.hero.cards, [...d.board, c]).cat)) : makes(d, (r) => /straight|flush/.test(r.cat)).length >= 3;
  }],
  ["plain: the board is the hand", /^The five cards on the board are your best hand here, so nobody can have less\.$|^Unless .* beats the board, you share the pot\.$/, (m, t, d) => t.river && /all on the board|the board's/.test(C.read(d.hero.cards, d.board).text)],
  ["plain: price, with shared pots", /^You put in .*, and with the pots you share you get there\.$/, (m, t, d) => t.does === "c" && t.river && priceSaid(m.input, d) && t.equity > t.need - 0.006],
  ["plain: price, as often as you win", /^You put in .*, and that is about how often you do\.$/, (m, t, d) => priceSaid(m.input, d) && Math.abs(t.equity - t.need) < 0.055],
  ["plain: price, nearly enough", /^You put in .*\.$/, (m, t, d) => t.does === "f" && !t.rare(d) && priceSaid(m.input, d) && t.equity >= t.need && t.equity < t.need + 0.03],
  ["plain: the house's cut", /^You just about do, but the house takes its cut of the pot, and that makes the call a small loss\.$/, (m, t) => t.does === "f" && t.equity >= t.need && t.equity < t.need + 0.03 && t.call.ev < 0],
  ["plain: enough for this bet", /^For this one bet alone you would win often enough\.$|^If this were the last bet, you could call\.$|^The price of this one bet is not the problem\.$/, (m, t) => t.does === "f" && t.equity >= t.need && later(t)],
  ["plain: more bets coming", /^But (you act first and )?more bets are coming, and your .* cannot stand many of those\.$/, (m, t, d) => mine(m.input, d) && later(t) && !!m[1] === (d.view.player === 0) && t.call.kept < t.need],
  ["plain: more bets eat it up", /^You would win often enough for this bet alone, but more bets can follow, and they eat up the difference\.$/, (m, t) => later(t) && t.equity > t.need + 0.04 && t.call.kept < t.equity],
  ["plain: short now, more later", /^You are short of the price for now, but you can win more later when you improve\.$/, (m, t) => later(t) && t.equity < t.need - 0.04 && t.call.kept > t.equity],
  ["plain: what a call waits for", /^But (?:(?:the right card makes|the next card can make) a straight|another .*)\.$/, (m, t, d) => t.does === "c" && !t.river && !!drawOf(d) && (/another/.test(m[0]) ? flushSaid(m.input, d) : makes(d, (r) => /straight/.test(r.cat)).length >= 3)],
  ["plain: the price is a little short", /^The price alone is a little short for your .*\.$/, (m, t, d) => t.does === "c" && t.equity < t.need],
  ["plain: more to win later makes up", /^(?:But when you improve|Then) you can win more on later streets, and that makes up for it\.$/, (m, t) => t.does === "c" && later(t) && t.call.kept > t.need],
  ["plain: worse hands bet too", /^Worse hands.* (?:bet|raise) like this too(?:, so folding would give up (?:the better hand more often than not|the best hand there is (?:here|right now)|a hand that is nearly always the best one here))?\.$/, (m, t, d) => (!/best hand there/.test(m[0]) || unbeaten(m[0], d)) && t.does === "c" && (!/nearly always/.test(m[0]) || t.beats > 0.84) && t.beats > 0.54 && t.equity > 0.54 && named(m.input, t.call.under, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: only a raise goes wrong", /^Folding and calling come to about the same, so either is fine\.$|^Only a raise goes wrong[:.]$/, (m, t, d) => !d.acts.some((a, k) => (a.t === "b" || a.t === "r") && !model.deepOnes(d).includes(k) && !(d.ev[t.at] - d.ev[k] > 0.0024 * t.pot)) && t.does === "f" && t.call.ev / t.pot >= -(2.05 * t.noise + 0.011 / t.pot)],
  ["plain: better hands stay after a raise", /^After a raise, mostly better hands(.*?) stay in\.$/, (m, t, d, b) => t.does === "c" && b.beatsStay < 0.505 && named(`hands${m[1]}`, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  // Before the river a worse hand that folds had cards to come: that it folds is no fault of a bet.
  ["plain: a raise keeps the wrong hands", /^Raise, and worse hands(.*?) fold while better ones(.*?) stay\.$/, (m, t, d, b) => t.river && t.does === "c" && b.beatsStay < 0.505 && b.foldsBetter < 0.505 && named(`hands${m[1]}`, b.folds, t.theirs, d, (c) => t.ahead(c) > 0) && named(`hands${m[2]}`, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: a raise folds the worse hands", /^A raise would make (most|at least half) of the hands you beat fold(?:, .*)?\.$/, (m, t, d, b) => t.does === "c" && b.worseFold > (m[1] === "most" ? 0.54 : 0.49) && named(m.input, b.folds, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: no need to bluff", /^A call is good enough by itself, so do not turn this hand into a bluff: after a raise, mostly better hands.* stay\.$/, (m, t, d, b) => t.does === "c" && t.call.ev > 0 && b.beatsStay < 0.505 && named(m.input, b.stay, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: too close, and the seldom play has no grade", /^(\S+) and (\S+) are too close to tell apart\.$/, (m, t, d, b, i) => same(t) && pair(m, t, d, i) && !model.counts(model.grade(d, i))],
  ["plain: a seldom size without a grade", /^The solver seldom picks your size, so it gets no grade\.$/, (m, t, d, b, i) => kind(d.acts[i]) === "r" && d.freq[i] < 0.16 && !model.counts(model.grade(d, i))],
  ["plain: a seldom play without a grade", /^The solver (seldom|hardly ever) (calls|checks|folds|bets|raises) here, so (calling|checking|folding|betting|raising) gets no grade\.$/, (m, t, d, b, i) => { const f = d.freq.reduce((n, x, j) => n + (kind(d.acts[j]) === G[m[3]] ? x : 0), 0); return DOES[m[2]] === G[m[3]] && kind(d.acts[i]) === G[m[3]] && !model.counts(model.grade(d, i)) && (m[1] === "seldom" ? f > 0.008 && f < 0.16 : f < 0.012); }],
  ["plain: equally good", /^(\S+) and (\S+) are so close that it does not matter which you pick\.$|^Either is fine here: (\S+) and (\S+) earn about the same\.$|^No mistake to make here, because (\S+) and (\S+) come to about the same\.$/, (m, t, d, b, i) => same(t) && pair([0, ...m.slice(1).filter(Boolean)], t, d, i)],
  // Ahead by less than the solution can be off. How much the other choice costs is said of an answer with a grade, that it cannot be called wrong of one without.
  ["plain: the solver's play, and what the other costs", /^(?:(\S+) is the solver's play|The solver (\w+) more often), but (\S+) (costs almost nothing|costs little(?: next to a pot this big)?|is not far behind)\.$/, (m, t, d, b, i) => {
    const most = m[1] ? G[m[1].toLowerCase()] : DOES[m[2]];
    const often = (k) => sum(d.freq.filter((_, j) => kind(d.acts[j]) === k));
    return leans(t, d) && t.gap > 0 && model.counts(model.grade(d, i)) && most === t.does && (m[1] ? often(most) >= 0.79 : often(most) < 0.81 && often(most) > often(G[m[3]])) && G[m[3]] !== most && d.acts.some((a) => kind(a) === G[m[3]])
      && (kind(d.acts[i]) === t.does || kind(d.acts[i]) === G[m[3]]) && (/nothing/.test(m[4]) ? t.gap < 0.0101 && t.gap * t.pot < 0.51 : /little/.test(m[4]) ? t.gap < 0.0201 && (t.gap * t.pot > 0.99) === /pot/.test(m[4]) : t.gap > 0.0199);
  }],
  ["plain: as often one as the other, and what the other costs", /^The solver (\w+) about as often as it (\w+), but \S+ (?:costs almost nothing|costs little(?: next to a pot this big)?|is not far behind)\.$/, (m, t, d, b, i) => {
    const often = (k) => sum(d.freq.filter((_, j) => kind(d.acts[j]) === k));
    const [x, y] = [DOES[m[1]], DOES[m[2]]];
    const costs = / (\S+) (?:costs|is not)/.exec(m[0])[1];
    const cost = (Math.max(...d.ev.filter((_, j) => kind(d.acts[j]) === x)) - Math.max(...d.ev.filter((_, j) => kind(d.acts[j]) === y))) / t.pot;
    return x !== y && x === t.does && G[costs] === y && leans(t, d) && t.gap > 0 && model.counts(model.grade(d, i)) && Math.abs(often(x) - often(y)) < 0.06 && (/nothing/.test(m[0]) ? t.gap < 0.0101 && t.gap * t.pot < 0.51 : /little/.test(m[0]) ? t.gap < 0.0201 && (t.gap * t.pot > 0.99) === /pot/.test(m[0]) : t.gap > 0.0199) && cost > -0.02;
  }],
  ["plain: which way it leans", /^The solver (?:nearly always (\w+) here, but it gains|leans towards (\S+), but by) too little to call (\S+) wrong\.$/, (m, t, d, b, i) => {
    const most = m[1] ? DOES[m[1]] : G[m[2]];
    return (leans(t, d) || (torn(t, d, G[m[3]]) && (d.ev[t.at] - Math.max(...d.ev.filter((_, j) => kind(d.acts[j]) === G[m[3]]))) / t.pot < OFF(d) + 1e-6)) && t.gap > 0 && !model.counts(model.grade(d, i)) && most === t.does && G[m[3]] === kind(d.acts[i]) && (!m[1] || sum(d.freq.filter((_, j) => kind(d.acts[j]) === most)) >= 0.89);
  }],
  ["plain: better, but not settled", /^(\S+) is the better play here, but other ranges or more bet sizes could change that, so (\S+) gets no grade\.$/, (m, t, d, b, i) => unsettled(t.gap, d) && !model.counts(model.grade(d, i)) && G[m[1].toLowerCase()] === t.does && G[m[2]] === kind(d.acts[i])],
  ["plain: another size better, but not settled", /^Another size does better, but other ranges or more bet sizes could change that, so yours gets no grade\.$/, (m, t, d, b, i) => kind(d.acts[d.ev.indexOf(Math.max(...d.ev))]) === "r" && kind(d.acts[i]) === "r" && !model.counts(model.grade(d, i)) && unsettled((Math.max(...d.ev) - d.ev[i]) / t.pot, d)],
  ["plain: a little better, by the other player's answer", /^(\S+) is a little better here, but a different answer by the other player could change that, so (\S+) gets no grade\.$/, (m, t, d, b, i) => t.gap >= OFF(d) - 1e-6 && t.gap < (d.view.lead || 0) + 1e-6 && d.street === 1 && model.grade(d, i).ranges === "lead" && G[m[1].toLowerCase()] === t.does && G[m[2]] === kind(d.acts[i])],
  ["plain: better with our ranges only", /^(\S+) looks better here, but that depends on exactly which hands you both have, so (\S+) gets no grade\.$/, (m, t, d, b, i) => (torn(t, d, G[m[2]]) ? (Math.max(...d.ev) - d.ev[i]) / t.pot >= OFF(d) - 1e-6 : leans(t, d)) && t.gap > 0 && d.street === 1 && model.grade(d, i).ranges === true && G[m[1].toLowerCase()] === t.does && G[m[2]] === kind(d.acts[i])],
  ["plain: the other play, where solutions differ", /^(\S+) (may be just as good|may be nearly as good|looks worse), but that depends on exactly which hands you both have\.$/, (m, t, d, b, i) => d.street === 1 && model.counts(model.grade(d, i)) && kind(d.acts[i]) === t.does && torn(t, d, G[m[1].toLowerCase()]) && (/just/.test(m[2]) ? t.gap < 0.0101 : /nearly/.test(m[2]) ? t.gap > 0.0099 && t.gap < 0.0201 : t.gap > 0.0199)],
  ["plain: agreed by all", /^(\S+) is the safe answer here\.$/, (m, t, d) => !!d.view.agree && G[m[1].toLowerCase()] === t.does && model.voted(d, model.mainOf(d)) === 1],
  ["plain: both are fine", /^Both are fine here: the solver (\w+) (nearly every time|most of the time|more often|about half the time), and (\S+) earns at least as much\.$/, (m, t, d, b, i) => leans(t, d) && t.gap < 0 && DOES[m[1]] === t.does && G[m[3]] !== t.does && Math.max(...d.ev.filter((_, j) => kind(d.acts[j]) === G[m[3]])) > d.ev[t.at]
    && ((x) => (/most of/.test(m[2]) ? x > 0.59 : /half/.test(m[2]) ? x > 0.3 && x < 0.55 : x > 0.33))(sum(d.freq.filter((_, j) => kind(d.acts[j]) === t.does)))],
  ["plain: a stack where a bet is right", /^The right idea is (betting|raising), but (going all-in|this size) is a mistake here\.$/, (m, t, d, b, i) => { const g = model.grade(d, i); const a = d.acts[i]; return model.counts(g) && g.score < 100 && kind(a) === "r" && t.does === "r" && (m[1] === "betting") === (d.acts[t.at].t === "b") && (m[2] === "going all-in") === !!a.allin; }],
  ["plain: a stack where a bet is right", /^It risks ([\d.]+) bb to win ([\d.]+) bb, and a smaller (?:bet|raise) earns more\.$/, (m, t, d, b, i) => { const x = d.acts[i].to - d.view.bets[d.view.player]; return Math.abs(x - m[1]) < 0.06 && Math.abs(d.pot - m[2]) < 0.06 && x > 2.9 * d.pot && d.acts.some((a, j) => kind(a) === "r" && a.to < d.acts[i].to && d.ev[j] > d.ev[i]); }],
  ["plain: the rarer play, too close to call", /^The solver (bets|raises|checks|calls|folds) more often, but the two are too close to call (folding|checking|calling) wrong\.$/, (m, t, d, b, i) => !model.counts(model.grade(d, i)) && kind(d.acts[i]) === { folding: "f", checking: "x", calling: "c" }[m[2]] && t.does === { bets: "r", raises: "r", checks: "x", calls: "c", folds: "f" }[m[1]] && t.does !== kind(d.acts[i])],
  ["plain: ahead, too close to call better", /^The solver mostly (\w+) here\.$|^(\S+) comes out a little ahead, but by too little to call it better\.$/, (m, t, d, b, i) => (m[1] ? DOES[m[1]] === t.does && d.acts.every((a, j) => kind(a) === t.does || d.freq[j] < Math.max(...d.freq.filter((_, k) => kind(d.acts[k]) === t.does))) : G[m[2].toLowerCase()] === kind(d.acts[i]) && kind(d.acts[i]) !== t.does && d.ev[i] === Math.max(...d.ev) && !model.counts(model.grade(d, i)))],
  ["plain: another size, too close to call", /^The solver (bets|raises) here as well\.$|^Another size comes out a little ahead, but by too little to call yours wrong\.$/, (m, t, d, b, i) => (!m[1] || t.does === "r") && kind(d.acts[d.ev.indexOf(Math.max(...d.ev))]) === "r" && kind(d.acts[i]) === "r" && !model.counts(model.grade(d, i)) && Math.max(...d.ev) > d.ev[i] && (!m[1] || (m[1] === "bets") === (d.acts[i].t === "b"))],
  ["plain: a little ahead, too close to call", /^(\S+)( at another size)? comes out a little ahead, but by too little to call (\S+) wrong\.$/, (m, t, d, b, i) => {
    const top = d.acts[d.ev.indexOf(Math.max(...d.ev))];
    return !model.counts(model.grade(d, i)) && G[m[1].toLowerCase()] === kind(top) && !!m[2] === model.isAggro(top) && G[m[3]] === kind(d.acts[i]) && kind(top) !== kind(d.acts[i]) && Math.max(...d.ev) - Math.max(...d.ev.filter((_, j) => kind(d.acts[j]) === kind(d.acts[i]))) < Math.max(OFF(d), model.grade(d, i).ranges === "lead" ? LEAD : 0) * t.pot + 1e-6 // of betting as such, not of one size; a first bet into the raiser has a line of its own;
  }],
  ["plain: what makes it close", /^What makes it close: more bets can follow\.$/, (m, t, d) => leans(t, d) && t.does === "c" && later(t) && t.call.kept < t.equity - 0.04],
  ["plain: uncertain, two answers", /^Take this answer as uncertain: the solver most often goes for (\S+), yet (\S+) does better in its own sums\.$/, (m, t) => t.gap < -t.noise && G[m[1]] === t.does],
  ["plain: uncertain after a turn", /^After this turn it is not sure enough who holds what on the river\.$|^So take this answer as uncertain\.$/, (m, t, d) => afterLead(d)],
  ["plain: uncertain after a turn, what the solver does", /^The solver most often goes for (\S+) here\.$/, (m, t, d, b, i) => (ungraded(d) || afterLead(d) || openRanges(d, i)) && G[m[1]] === kind(d.acts[model.mainOf(d)])],
  ["plain: no grades on this street", OFF_LATE, (m, t, d) => offHere(m, d)],
  ["plain: no grades on this flop", /^The flop in this pot gets no grades for now: our checks of it did not agree well enough\.$|^So take the solution as a guide, not a verdict\.$/, (m, t, d) => d.street === 1 && ungraded(d)],
  ["plain: what our solution does on such a flop", /^It most often goes for (\S+)\.$/, (m, t, d) => d.street === 1 && ungraded(d) && G[m[1]] === kind(d.acts[model.mainOf(d)])],
  ["plain: solutions differ", /^(?:Other good preflop ranges could change this answer|So take it as uncertain)\.$/, (m, t, d, b, i) => openRanges(d, i)],
  // A river play that is made too seldom to be called right (RIVER-RIGHT.md: 30%) and is not wrong either (15% and MARKED).
  ["plain: made now and then, no grade", /^The solver goes for (\S+) only now and then with this hand\.$|^That is too seldom to call it right, and it loses too little to call it wrong, so it gets no grade\.$/, (m, t, d, b, i) => {
    const often = d.freq.reduce((n, f, j) => n + (kind(d.acts[j]) === kind(d.acts[i]) ? f : 0), 0);
    return d.street === 3 && !d.limits && !model.counts(model.grade(d, i)) && (!m[1] || G[m[1]] === kind(d.acts[i])) && often < 0.3 && (often >= 0.15 || Math.max(...d.ev) - Math.max(...d.ev.filter((_, j) => kind(d.acts[j]) === kind(d.acts[i]))) < MARKED[3] * t.pot + 1e-6);
  }],
  ["plain: no lesson", /^There is no lesson in that\.$/, (m, t) => t.gap < -t.noise],
  // After a rare line. What the price settles by itself is worked out in claims.mjs.
  ["plain: far from the price", /^You put in .*, and you win far (more|less) often than that\.$/, (m, t, d) => priceSaid(m.input, d) && t.settled()?.wrong === (m[1] === "more" ? "f" : "c")],
  ["plain: known roughly", /^The solver seldom gets here, so we know \S+'s hands only roughly\.$|^The solver hardly ever plays the hand this way, so what \S+ holds is partly a guess\.$/, (m, t, d) => t.rare(d)],
  ["plain: sure all the same", /^But even if two out of three of the (worse|better) ones were missing, the call would still (pay|lose money)\.$/, (m, t, d) => (m[1] === "worse") === (m[2] === "pay") && t.settled()?.wrong === (m[2] === "pay" ? "f" : "c")],
  ["plain: sure, but for the raise", /^(Calling|Folding) is better than (folding|calling) here, that much is sure\.$|^Whether a raise does better still, we cannot say\.$/, (m, t, d) => d.acts.some((a) => a.t === "r") && !!t.settled() && (!m[1] || (m[1] === "Calling" && m[2] === "folding" ? "f" : "c") === t.settled().wrong)],
  ["plain: the price in doubt", /^You put in .*\.$/, (m, t, d) => t.rare(d) && priceSaid(m.input, d)],
  ["plain: against the hands expected", /^Against the hands the solver expects, you win (far more|more|about that|less|far less) often(?: than that)?( if nobody bets again)?\.$/, (m, t, d) => {
    const x = t.equity - t.need;
    return t.rare(d) && !!m[2] === later(t) && { "far more": x > 0.24 || t.equity > 1.99 * t.need, more: x > 0.049, "about that": Math.abs(x) < 0.051, less: x < -0.049, "far less": t.equity < 0.51 * t.need }[m[1]];
  }],
  ["plain: which way it leans", /^That speaks (against a fold|for a call|for a fold), but take it as uncertain\.$|^So take this one as uncertain\.$/, (m, t, d) => t.rare(d) && (m[1] === "for a fold" ? t.equity < t.need - 0.049 : m[1] ? t.equity > t.need + 0.049 && (m[1] === "for a call") !== !!later(t) : Math.abs(t.equity - t.need) < 0.051)],
  ["plain: a rare line", /^There is no sure answer here\.$|^The solver hardly ever plays the hand this way, so it has not worked out well what comes next\.$|^Take this one as uncertain\.$/, (m, t, d) => t.rare(d)],
  ["plain: another size", /^The right idea, but (too big|too small|another size earns more with this hand)\.$/, (m, t, d, b, i) => { const [x, y] = [t.bets[t.at], t.bets[i]]; return t.does === "r" && d.ev[t.at] > d.ev[i] && (/another/.test(m[1]) || (y.risk > x.risk) === /big/.test(m[1])); }],
  ["plain: another size, and this one is fine", /^This size is fine too, but (a bigger|a smaller|another) one earns a little more\.$/, (m, t, d, b, i) => { const [x, y, g] = [t.bets[t.at], t.bets[i], model.grade(d, i)]; return t.does === "r" && model.counts(g) && g.score === 100 && d.freq[i] >= 0.15 && d.ev[t.at] > d.ev[i] && (m[1] === "another" || (y.risk > x.risk) === (m[1] === "a smaller")); }],
  ["plain: the size used here", /^The right idea, but too (big|small)\. When the solver|^When the solver (?:bets|raises) here, it mostly goes (smaller|bigger)(?:, with its other hands too)?\.$/, (m, t, d, b, i) => {
    const l = d.acts.map((a, j) => [a, d.view.mix[j]]).filter(([a]) => model.isAggro(a));
    const all = sum(l.map((x) => x[1]));
    return sum(l.filter(([a]) => (m[2] === "smaller" ? a.to < d.acts[i].to : a.to > d.acts[i].to)).map((x) => x[1])) > 0.59 * all;
  }],
  ["plain: what the size wants", /^A bluff lives on folds\.$|^You want those folds\.$/, (m, t, d) => { const x = t.bets[t.at]; return t.does === "r" && x.foldsBetter > 0.24 && (/^A bluff/.test(m[0]) ? isBluff(t, x, d) : true); }],
  ["plain: what the size changes", /^The bigger (?:bet|raise) gets some more folds, but not enough to pay for what it risks\.$|^The bigger (?:bet|raise) drives out worse|^Enough worse hands(?: like .*)? would also pay|^\S+ gives up more hands against the bigger|^The smaller (?:bet|raise) gets nearly as much done|^We cannot point to one clear reason for it/, (m, t, d, b, i) => {
    const [x, y] = [t.bets[t.at], t.bets[i]];
    // Hands named beside a size fold to the bigger bet and stay for the smaller one, or pay the bigger one too.
    const moved = (small, big) => { const stay = new Map(small.stay); return big.folds.filter(([c, w]) => (stay.get(c) || 0) > w - 1e-6); };
    if (/ like /.test(m.input) && !(/drives out/.test(m[0]) ? named(m.input, moved(x, y), t.theirs, d, (c) => t.ahead(c) > 0) : /would also pay/.test(m[0]) ? named(m.input, x.stay, t.theirs, d, (c) => t.ahead(c) > 0) : named(m.input, moved(y, x), t.theirs, d, (c) => t.ahead(c) < 0))) return false;
    if (/some more folds/.test(m[0])) return y.risk > x.risk && y.fold - x.fold > 0.069 && y.fold - x.fold < y.need - x.need + E;
    return /drives out/.test(m[0]) ? y.beatsStay < x.beatsStay && y.risk > x.risk : /would also pay/.test(m[0]) ? x.beatsStay > 0.49 && y.risk < x.risk : /gives up more/.test(m[0]) ? y.fold < x.fold && y.risk < x.risk : /smaller/.test(m[0]) ? y.risk > x.risk && y.fold - x.fold < Math.min(0.071, y.need - x.need + E) : true;
  }],
  ["plain: the favourite when called", /^(?:But even|Even) when a (?:bet|raise) is called, you win more often than not by the end\.$/, (m, t, d, b) => t.does === "r" && real(t) && !t.river && b.eqStay > 0.494 && b.beatsStay < 0.506],
  ["plain: two ways to win", /^A (?:bet|raise) can win in two ways: better hands.* fold now, and when you are called you still win a good part of the time\.$/, (m, t, d, b) => t.does === "r" && real(t) && !t.river && b.foldsBetter > 0.24 && b.fold > 0.14 && b.eqStay > 0.29 && named(m.input, b.folds, t.theirs, d, (c) => t.ahead(c) < 0)],
  ["plain: take it now", /^\S+ folds (most of the time|often) to a (?:bet|raise), and those hands could still have caught up now and then\.$/, (m, t, d, b) => t.does === "r" && real(t) && !t.river && b.fold > (/most/.test(m[1]) ? 0.59 : 0.29) && b.foldsEq > 0.07 && t.beats > 0.49],
  ["plain: take it now", /^So take the pot while you are ahead\.$/, (m, t, d, b) => t.does === "r" && real(t) && t.beats > 0.49 && b.fold * b.foldsEq * d.pot > (t.gap * t.pot) * 0.97 - 0.02],
  ["plain: ahead now, not by the end", /^You are ahead of many hands that (call a bet|stay in after a raise), but by the end they win more often than you do\.$/, (m, t, d, b) => real(t) && t.does === (/bet/.test(m[1]) ? "x" : "c") && !t.river && b.beatsStay > 0.494 && b.eqStay < 0.506],
  ["plain: beaten hands fold", /^What folds was mostly beaten already\.$/, (m, t, d, b) => b.foldsBetter < 0.26],
  ["plain: folds do not make up for it", /^Some better hands fold too, but that does not make up for it\.$/, (m, t, d, b) => real(t) && t.does === "x" && b.foldsBetter > 0.24],
  ["plain: worse hands call, the rest of the hand costs more", /^But then the pot is bigger, and the betting that follows costs this hand more than it wins\.$/, (m, t, d, b) => drained(t, d, b)],
  ["plain: who calls a bet that grows the pot", /^Worse hands(?: like [^.]+)? do call a bet\.$/, (m, t, d, b) => drained(t, d, b)],
  ["plain: the kicker of whoever calls", /^(Any|Nearly any) other (\S+) that calls has you beaten\.$/, (m, t, d, b) => drained(t, d, b) && otherOnes(m[2], d, b)?.[1] > (m[1] === "Any" ? 0.97 : 0.84) && otherOnes(m[2], d, b)[0] > 0.04],
  ["plain: raised often", /^The trouble with a bet is the raise: \S+ raises often, and then you win less than half the time in a much bigger pot\.$/, (m, t, d, b) => real(t) && t.does === "x" && !t.river && b.raise > 0.24 && b.eqRaise < 0.506],
  ["plain: no hurry", /^There is no hurry to (bet|raise): many of the hands you beat(?:, hands like .*,)? would fold, and they seldom catch up anyway\.$/, (m, t, d, b) => real(t) && t.does === (m[1] === "bet" ? "x" : "c") && !t.river && b.worseFold > 0.34 && b.foldsEq < 0.21 && named(m.input, b.folds, t.theirs, d, (c) => t.ahead(c) > 0)],
  ["plain: they stay in", /^(?:Check, and they may still pay you later|Call, and they may bet again|A call keeps the pot smaller)\.$/, (m, t) => !t.river && t.does === (/^Check/.test(m.input) ? "x" : "c")],
  ["plain: worse hands fold, better ones call", /^If you bet, (?:(most)|at least half) of the hands you beat fold, and (more than|nearly) half of those that call have you beat\.$/, (m, t, d, b) => real(t) && t.does === "x" && t.river && b.worseFold > (m[1] ? 0.54 : 0.49) && (m[2] === "nearly" ? b.beatsStay < 0.61 && b.beatsStay > 0.49 : b.beatsStay < 0.506)],
  ["plain: a bluff that only breaks even", /^But \S+ folds only about as often as a bluff needs to break even, so (?:a bet( of this size)? earns nothing either|(checking is better))\.$/, (m, t, d, b) => real(t) && t.does === "x" && t.river && b.fold < b.need + 0.03 && b.beatsStay < 0.11 && (m[2] ? t.gap > 0 : m[1] ? d.ev[Object.keys(t.bets).find((j) => t.bets[j] === b)] : Math.max(...d.ev.filter((_, j) => model.isAggro(d.acts[j])))) < (m[2] ? Infinity : 0.011 * t.pot)],
  ["plain: a bet that nothing worse calls", /^A bet would be a bluff here, because almost nothing worse calls it\.$/, (m, t, d, b) => real(t) && t.does === "x" && !t.river && b.beatsStay < 0.11],
  ["plain: folds only as often as it takes", /^And \S+ folds only about as often as that bluff needs to break even\.$/, (m, t, d, b) => real(t) && t.does === "x" && !t.river && b.fold < b.need + 0.03 && b.fold > b.need - 0.15],
  ["plain: what speaks for it", /^What speaks for a (?:bet|raise): (?:some of the hands that fold would have won by the end|(when \S+ calls, you still win a good part of the time)|(\S+ folds often enough to pay for it))\.$/, (m, t, d, b) => (m[1] ? !t.river && b.eqStay > 0.34 : m[2] ? b.fold > b.need - 0.005 : !t.river && b.foldsEq > 0.19 && b.fold > 0.19)],
  ["plain: a stack into a small pot", /^(Going all-in|This bet) risks ([\d.]+) bb to win ([\d.]+) bb\.$/, (m, t, d, b, i) => { const a = d.acts[i]; const risk = a.to - d.view.bets[d.view.player]; return kind(a) === "r" && real(t) && !!a.allin === (m[1] !== "This bet") && Math.abs(risk - m[2]) < 0.06 && Math.abs(d.pot - m[3]) < 0.06 && risk > 2.9 * d.pot; }],
  ["plain: a stack into a small pot", /^When only better hands call, that has to win the pot at once (about|a little more than|a little less than) (.*)\.$/, (m, t, d, b, i) => { const x = d.acts[i].to - d.view.bets[d.view.player]; const need = x / (x + d.pot); const y = TIMES[m[2]]; return !!y && Math.abs(need - y) < 0.09 && (m[1] === "about" ? Math.abs(need / y - 1) < 0.07 : (need > y) === (m[1] === "a little more than")); }],
  // Nothing is held about who calls: worked out from the value alone. Held for all 149 river bets worth that little on 70 dealt rivers where who calls is known.
  ["plain: beaten when called, from the value", /^When this bet is called, you are beaten more often than not\.$/, (m, t, d, b, i) => t.river && t.does === "x" && d.acts[i].t === "b" && d.ev[i] < 0.46 * d.pot],
  ["plain: no clear reason", /^The solver does prefer (\S+) here, but we cannot point to one clear reason\.$/, (m, t) => real(t) && G[m[1]] === t.does],
  ["plain: no clear reason, after a word on the size", /^For that we cannot point to one clear reason\.$/, (m, t, d, b, i) => real(t) && kind(d.acts[i]) !== t.does],
];

/* ---------- before the flop ---------- */

const three = (d) => { const r = measuredThree(d); return r && r[0] !== "close" ? r[0] : ""; };
/** The opener acts after the one who 3-bet: only the blinds act before everybody else. */
const lastToo = (d) => { const foe = d.seats.findIndex((x, k) => !x.folded && k !== d.hero.seat); const at = (k) => (k + d.seats.length - (d.seats.findIndex((x) => x.name === "SB"))) % d.seats.length; return at(d.hero.seat) > at(foe); };
const THREE_WORDS = [
  ["plain three: what the cards make", /^Both cards are high, so the pairs it makes are good ones(, and it can make a flush)?\.$/, (m, t, d) => three(d) === "call" && d.hero.cards.every((c) => C.rank(c) >= 8) && !!m[1] === suited(d)],
  ["plain three: what the cards make", /^A pair of aces is a good one(, and it can make the best flush)?\.$/, (m, t, d) => three(d) === "call" && d.hero.cards.some((c) => C.rank(c) === 12) && !!m[1] === suited(d)],
  ["plain three: what the cards make", /^It can make a (straight|straight or a flush|flush), and when it misses, you can let it go\.$/, (m, t, d) => three(d) === "call" && /flush/.test(m[1]) === suited(d) && /straight/.test(m[1]) === Math.abs(C.rank(d.hero.cards[0]) - C.rank(d.hero.cards[1])) <= 4],
  ["plain three: a pair", /^(\S+) makes three of a kind on about one flop in eight and can then win a very big pot\.$/, (m, t, d) => three(d) === "call" && isHand(m[1], d) && C.rank(d.hero.cards[0]) === C.rank(d.hero.cards[1])],
  ["plain three: a pair", /^When it misses and they bet on, you can let it go\.$/, (m, t, d) => three(d) === "call" && C.rank(d.hero.cards[0]) === C.rank(d.hero.cards[1])],
  ["plain three: a fold", /^Two cards of one suit are not enough: a flush draw comes on only about one flop in nine\.$/, (m, t, d) => three(d) === "fold" && suited(d)],
  ["plain three: a fold", /^When (\S+) makes a pair it is mostly a weak one, and the pot is already big by then\.$/, (m, t, d) => three(d) === "fold" && isHand(m[1], d) && Math.min(...d.hero.cards.map(C.rank)) < 8],
  ["plain three: who acts last", /^(You act last, but that does not make up for it|And you have to act first after the flop)\.$/, (m, t, d) => three(d) === "fold" && /last/.test(m[1]) === lastToo(d)],
  ["plain three: who acts last", /^(You also act last on every street, and p|P)art of the price is already paid with your raise\.$/, (m, t, d) => three(d) === "call" && d.line.some((x) => /^r/.test(x)) && (m[1] !== "P") === lastToo(d)],
  ["plain three: a pair", /^(\S+) is ahead of all the hands without a pair, and now and then it makes three of a kind\.$/, (m, t, d) => three(d) === "call" && isHand(m[1], d) && C.rank(d.hero.cards[0]) === C.rank(d.hero.cards[1])],
];

const ranks = (c) => C.COMBOS[c].map(C.rank).sort((a, b) => b - a);
const part = (l, f) => W(l.filter(([c]) => f(...ranks(c)))) / W(l);
const WHAT = {
  "big pairs, ace-king and ace-queen": (l) => part(l, (x, y) => (x === y && x >= 8) || (x === 12 && y >= 10)) > 0.59,
};
/** Can two cards of this shape make it at all, both of them used? By dealing every board of three, not by a rule of thumb. */
function can(d, what) {
  const [a, b] = d.hero.cards;
  const [x, y] = [C.rank(a), C.rank(b)].sort((p, q) => q - p);
  if (what === "flush") return C.suit(a) === C.suit(b);
  const wheel = x === 12 ? -1 : x;
  return x !== y && (x - y <= 4 || y - wheel <= 4);
}
const wideGap = (d) => { const [x, y] = d.hero.cards.map(C.rank).sort((p, q) => q - p); return C.suit(d.hero.cards[0]) !== C.suit(d.hero.cards[1]) && x - y >= 4 && y < 8 && !(x === 12 && y <= 3); };
function traitHolds(words, d) {
  const [x, y] = d.hero.cards.map(C.rank).sort((p, q) => q - p);
  return /big pair/.test(words) ? x === y && x >= 8 : /a set/.test(words) ? x === y : /straights and flushes/.test(words) ? can(d, "flush") && can(d, "straight") : /best flush/.test(words) ? can(d, "flush") && x === 12 : /a flush/.test(words) ? can(d, "flush") : /top pairs/.test(words) ? y >= 8 && x !== y : /a straight/.test(words) ? can(d, "straight") : false;
}
const TRAIT = "(is a big pair|can turn into a set|can make straights and flushes|can make the best flush|can make a flush|makes strong top pairs|can make a straight)";
/** Of the hands that share a rank with the player's, how many have the better other card. */
function outkicked(l, d, said) {
  const mine = d.hero.cards.map(C.rank).sort((p, q) => q - p);
  if (mine[0] === mine[1] || !said.every((w, i) => RANK.indexOf(w) === mine[i])) return false;
  let [up, down] = [0, 0];
  for (const [c, w] of l) {
    const r = ranks(c);
    if (r[0] === r[1]) continue;
    const i = mine.findIndex((q) => r.includes(q));
    if (i < 0 || r.every((q) => mine.includes(q))) continue;
    const other = r[0] === mine[i] ? r[1] : r[0];
    other > mine[1 - i] ? (up += w) : (down += w);
  }
  return up / (up + down) > 0.59 && (up + down) / W(l) > 0.11;
}
const who = (t, d) => (t.behind.length || t.inn.length > 1 || !t.foe ? "the others" : t.foe);
const eqOf = (t) => t.priced ?? t.equity;
const doubt = (re) => new RegExp(`^${re}\\.$`);
const isHand = (s, d) => s === C.className(C.classOf(...d.hero.cards));
const goes = (t) => t.raise.on.flatMap((x) => x.go.map(([c, w]) => [c, (w * x.first) / (W(x.go) || 1)]));
/** How many of a list our hand is the favourite against, how many are the favourite against it. */
const tally = (t, l) => { const [a, b] = [W(l.filter(([c]) => t.wins.get(c) > 0.56)), W(l.filter(([c]) => t.wins.get(c) < 0.44))]; return { ahead: a / W(l), behind: b / W(l) }; };
/** "Mostly" is more than half of the time, and nothing less. */
const mostlySaid = (text, t) => !/mostly/.test(text) || t.share(t.does) > 0.5;
/** The player did `was`, and the chart hardly ever does. */
const off = (t, d, i, was) => kind(d.acts[i]) === was && t.does !== was && t.share(was) < 0.105 && !rightPre(d, i); // never against a play that is graded right
const rightPre = (d, i) => ((g) => model.counts(g) && g.score === 100)(model.grade(d, i));
const DID = { limps: (t) => !t.raised, raises: (t) => t.raises === 1, reraises: (t) => t.raises > 1 };
/** The player did `was`, the solver's play is one of `best`, and the choice is graded a mistake. */
const wrongPre = (t, d, i, was, best) => kind(d.acts[i]) === was && best.includes(kind(d.acts[model.mainOf(d)])) && ((g) => model.counts(g) && g.score < 100)(model.grade(d, i));
/** "Looks weak" only of a hand that is not among the best: a big pair or an ace with a jack or better. */
const looksSaid = (text, t, d) => {
  const [y, x] = d.hero.cards.map(C.rank).sort((a, b) => a - b);
  const big = (x === y && x >= 8) || (x === 12 && y >= 9);
  const m = /^folded because (?:(\S+) (looks weak|did not look strong enough)|(\S+)'s raise looked strong)$/.exec(text);
  return !/^folded/.test(text) || (!!m && (m[3] ? big && m[3] === t.foe && t.raised : isHand(m[1], d) && /weak/.test(m[2]) === !big));
};
export const PRE = [
  ...TELLING_PRE,
  ["plain: uncertain", /^Take this answer as uncertain\.$/, (m, t, d) => t.odd.length > 0 || t.doubt(d)],
  ["plain: a gap in the chart", /^Our chart (plays|folds) (\S+) but (plays|folds) (\S+), and that makes no sense side by side\.$/, (m, t, d) => { const f = d.view.acts.findIndex((a) => a.t === "f"); const p = (h) => (1 - d.view.grid[C.classFrom(h)][f] >= 0.5 ? "plays" : "folds"); return isHand(m[2], d) && t.odd.includes(C.classFrom(m[4])) && p(m[2]) === m[1] && p(m[4]) === m[3] && m[1] !== m[3]; }],
  ["plain: a gap in the chart", /^It is a gap in the training, not a lesson\.$/, (m, t) => t.odd.length > 0],
  ["plain: doubts", /^Our solver seldom got to this spot in training, and its answers here do not fit together\.$|^So it is close, or one of them is wrong\.$|^The chart says one thing, and playing the hand out many times says another\.$|^We do not see how it pays\.$/, (m, t, d) => t.doubt(d)],
  ["plain: sizes disagree", /^For a slightly different raise size our charts give the opposite answer for (\S+)\.$/, (m, t, d) => isHand(m[1], d) && !!d.view.other],
  ["plain: folds would pay", /^(?:The others fold|\S+ folds) so often here that a raise should make money, yet the chart folds (\S+)\.$/, (m, t, d) => isHand(m[1], d) && t.does === "f" && t.raise.fold > t.raise.need],
  ["plain: against the price", /^A call ends the betting, so only the price matters, and the chart goes against it with (\S+)\.$/, (m, t, d) => isHand(m[1], d) && t.closed && (t.does === "f" ? t.equity > t.need : t.equity < t.need)],
  ["plain: all-in does not pay", /^Going all-in with (\S+) does not get enough folds, and it wins less than half the time when called\.$/, (m, t, d) => isHand(m[1], d) && t.raise.fold < t.raise.need && t.raise.eq < 0.505],
  ["plain: equally good", /^(\S+) and (\S+) are equally good here with (\S+), as far as we can tell\.$/, (m, t, d) => isHand(m[3], d) && !!t.ev && Math.abs(t.ev.gap) <= 0.131],
  ["plain: only the price counts", /^No more betting can follow, so only the price counts\.$/, (m, t) => t.closed],
  ["plain: price at the end", /^You put in .*, and with (\S+) you (do not|do)\.$/, (m, t, d) => isHand(m[1], d) && t.closed && priceSaid(m.input, d) && (m[2] === "do" ? t.does === "c" && t.equity > t.need - 0.025 : t.does === "f" && t.equity < t.need + 0.025)],
  ["plain: free flop", /^Checking costs nothing, so you see the flop for free\.$/, (m, t, d) => t.does === "x" && d.toCall < 0.01],
  ["plain: a raise is not needed", /^(\S+) would do fine after a raise too, but the solver takes the free flop\.$/, (m, t, d) => isHand(m[1], d) && t.raise.eq > 0.495 && t.does === "x"],
  ["plain: who is left", /^(?:(Three|Four|Five|Six|Seven) players still have to act behind you|Only (.*) (?:is|are) left to act(, and can have anything)?)\.$/, (m, t, d) => (!m[3] || (t.behind.length === 1 && W(C.COMBOS.map((_, c) => [c, d.view.seats[t.behind[0]].reach[C.CLASS[c]]])) / 1326 > 0.98)) && (m[1] ? t.behind.length === ["Three", "Four", "Five", "Six", "Seven"].indexOf(m[1]) + 3 : m[2].split(" and ").length === t.behind.length && t.behind.every((s) => m[2].split(" and ").includes(d.seats[s].name)))],
  ["plain: a loose limper", /^(\S+) only limped, which we take for a loose player with many weak hands\.$|^We take (\S+) for a loose player here, one who limps many weak hands\.$/, (m, t) => (m[1] || m[2]) === t.foe && !t.raised && t.foeShare > 0.3],
  ["plain: a loose limper", /^(\S+) only limped, so we expect (?:many weak hands, but often a (higher card than yours)|a loose player who mostly has less than you)\.$/, (m, t, d) => m[1] === t.foe && !t.raised && t.foeShare > 0.3
    && (m[2] ? part(t.theirs, (x) => x > Math.max(...d.hero.cards.map(C.rank))) > 0.49 : tally(t, t.theirs).ahead > 0.59)],
  ["plain: what they reraise with", /^A reraise from (\S+) is mostly (.*)\.$|^(\S+) reraised, and that is a small group of hands: mostly (.*)\.$/, (m, t) => (m[1] || m[3]) === t.foe && t.raises > 1 && t.foeShare < 0.12 && WHAT[m[2] || m[4]](t.theirs)],
  ["plain: what they reraise with", /^(\S+) reraises good hands, but some weaker ones too\.$|^(\S+) reraised, so expect good pairs and big cards\.$/, (m, t) => (m[1] || m[2]) === t.foe && t.raises > 1 && (m[1] ? part(t.theirs, (x, y) => x !== y && y < 8) > 0.24 : part(t.theirs, (x, y) => x === y || y >= 8) > 0.73)],
  ["plain: what weaker hands they reraise with", /^(\S+) does not only reraise big pairs: (\S+) and (\S+) are in there too\.$|^Some of (\S+)'s reraises are bluffs, with hands like (\S+) or (\S+)\.$/, (m, t, d) => {
    const of = (k) => t.theirs.filter(([c]) => C.className(C.CLASS[c]) === k);
    const low = (k) => { const [x, y] = ranks(of(k)[0][0]); return x !== y && y < 8; };
    return (m[1] || m[4]) === t.foe && t.raises > 1 && part(t.theirs, (x, y) => x !== y && y < 8) > 0.24 && [m[2] || m[5], m[3] || m[6]].every((k) => W(of(k)) > 0.01 * W(t.theirs) && low(k));
  }],
  ["plain: an early raise", /^(\S+) raised with (\S+) players still to act, so (\S+) needs a good hand\.$|^(\S+) plays few hands from this seat, so take the raise seriously\.$/, (m, t, d) => {
    const at = d.view.log.findIndex((l) => l.seat === t.seat && model.isAggro(l.a));
    const left = d.seats.filter((_, s) => !d.view.log.slice(0, at + 1).some((l) => l.seat === s)).length;
    return t.raises === 1 && (m[1] || m[4]) === t.foe && t.foeShare < 0.23 && left >= 3 && (!m[1] || (m[3] === t.foe && left === ["three", "four", "five", "six", "seven"].indexOf(m[2]) + 3));
  }],
  ["plain: many weak hands", /^There are many weak hands among those (\S+) (limps|raises) here\.$/, (m, t) => m[1] === t.foe && DID[m[2]](t) && t.foeShare > 0.34],
  // Counted hand by hand: a hand is ahead of ours when it wins more than 56% of the time, and about even between 44% and 56%.
  ["plain: runs into better hands", /^(When (?:one of them|\S+) goes on|If you raise and get called), it is mostly with hands that are ahead of (\S+)\.$/, (m, t, d) => isHand(m[2], d) && t.does !== "r" && tally(t, goes(t)).behind > 0.59],
  ["plain: behind more often", /^(When (?:one of them|\S+) goes on|If you raise and get called), (\S+) is behind more often than ahead\.$/, (m, t, d) => { const x = tally(t, goes(t)); return isHand(m[2], d) && t.does !== "r" && x.behind > x.ahead + 0.04; }],
  ["plain: a small pair", /^(When (?:one of them|\S+) goes on|If you raise and get called), (\S+) is up against two bigger cards, about a coin flip, or a bigger pair, and then you are far behind\.$/, (m, t, d) => {
    const p = C.rank(d.hero.cards[0]);
    const l = goes(t);
    const two = l.filter(([c]) => { const [x, y] = ranks(c); return x !== y && y > p; });
    const big = l.filter(([c]) => { const [x, y] = ranks(c); return x === y && x > p; });
    const mean = (q) => sum(q.map(([c, w]) => w * t.wins.get(c))) / W(q);
    return isHand(m[2], d) && p === C.rank(d.hero.cards[1]) && W(two) > 0.29 * W(l) && W(big) > 0.07 * W(l) && W(two) + W(big) > 0.69 * W(l) && Math.abs(mean(two) - 0.5) < 0.07 && mean(big) < 0.25;
  }],
  ["plain slip: part of the mix", /^(Folding|Calling|Raising|Checking) is fine now and then, but mostly this hand (fold|call|raise|check)s\.$/, (m, t, d, i) => { const k = G[m[1].toLowerCase()]; return kind(d.acts[i]) === k && t.share(k) > 0.095 && t.share(k) < 0.305 && t.share(t.does) > 0.59 && t.does === { fold: "f", call: "c", raise: "r", check: "x" }[m[2]] && k !== t.does; }],
  ["plain: on the edge", /^This hand is on the edge, and our chart plays it more than one way\.$/, (m, t, d) => t.share(t.does) < 0.505 && !foldWrong(d)],
  ["plain: more than one way, and no fold", /^Our chart plays this hand in more than one way, but a fold is a mistake\.$/, (m, t, d) => t.share(t.does) < 0.505 && foldWrong(d)],
  ["plain slip: more than one way", /^(Folding|Calling|Raising|Checking) is no mistake, though the chart (?:(nearly always) (folds|calls|raises|checks) this hand|(folds|calls|raises|checks) this hand more often)\.$/, (m, t, d, i) => { const k = G[m[1].toLowerCase()]; const often = (x) => sum(d.freq.filter((_, j) => kind(d.acts[j]) === x)); return kind(d.acts[i]) === k && k !== t.does && G[{ folds: "folding", calls: "calling", raises: "raising", checks: "checking" }[m[3] || m[4]]] === t.does && (rightPre(d, i) || (often(k) >= 0.095 && (often(k) > 0.295 || often(t.does) < 0.61))) && (!m[2] || often(t.does) > 0.895) && often(t.does) > often(k); }],
  // What may have been behind the player's choice, as an "if" (thoughtPre() in plain.js).
  ["plain thought, pre: a card that is outkicked", /^If you called because (\S+) looks (?:strong|good enough): when (\S+) has an? (\S+) or an? (\S+) too, the other card is usually better than yours\.$/, (m, t, d, i) => wrongPre(t, d, i, "c", "f") && isHand(m[1], d) && m[2] === t.foe && outkicked(t.theirs, d, [m[3], m[4]])],
  ["plain thought, pre: a price that is not there", /^If you called because the price is good: you win (.*), and this price needs (.*)\.$/, (m, t, d, i) => wrongPre(t, d, i, "c", "f") && t.equity < t.need && oftenSaid(m[1], t.equity) && oftenSaid(m[2], t.need)],
  ["plain thought, pre: suited", /^If you called because your cards are suited: a flush draw comes on only about one flop in nine\.$/, (m, t, d, i) => wrongPre(t, d, i, "c", "f") && new Set(d.hero.cards.map(C.suit)).size === 1],
  ["plain thought, pre: played to the end", /^If you called because the price is good: played to the end, first to act on every street, this call loses money\.$/, (m, t, d, i) => { const r = measuredBB(d); return wrongPre(t, d, i, "c", "f") && !!r && r[0] === "fold" && r[1] < 0 && t.equity > t.need && !t.behind.length && t.inn.length === 1 && d.hero.seat < t.seat; }],
  ["plain thought, pre: mostly ahead of you", /^If you called because the price is good: most of what (\S+) (limps|raises|reraises) here is ahead of (\S+)\.$/, (m, t, d, i) => wrongPre(t, d, i, "c", "f") && m[1] === t.foe && DID[m[2]](t) && isHand(m[3], d) && tally(t, t.theirs).behind > 0.59],
  ["plain thought, pre: still the favourite", /^If you (called to keep them in|checked for the free flop|folded for fear of a better hand): even (?:against the hands that go on after a raise|when (?:one of them|\S+) goes on), (\S+) is still the favourite\.$/, (m, t, d, i) => wrongPre(t, d, i, { c: "c", f: "f" }[m[1][0]] === "c" ? (/^checked/.test(m[1]) ? "x" : "c") : "f", "r") && isHand(m[2], d) && t.raise.eq > 0.494],
  ["plain thought, pre: the pot right there", /^If you (called to see a cheap flop|checked for the free flop|folded because .*): a raise wins (the blinds|the pot) right there (.*)\.$/, (m, t, d, i) => wrongPre(t, d, i, /^folded/.test(m[1]) ? "f" : /^checked/.test(m[1]) ? "x" : "c", "r") && (m[2] === "the blinds") === !t.foe && looksSaid(m[1], t, d) && oftenSaid(m[3], t.raise.fold)],
  ["plain thought, pre: ahead of them", /^If you (called|checked|folded) for fear of a better hand: (\S+) is ahead of (most of )?what (\S+) (limps|raises|reraises) here( more often than not)?\.$/, (m, t, d, i) => { const x = tally(t, t.theirs); return wrongPre(t, d, i, { called: "c", checked: "x", folded: "f" }[m[1]], "rc") && isHand(m[2], d) && m[4] === t.foe && DID[m[5]](t) && !!m[3] !== !!m[6] && (m[3] ? x.ahead > 0.59 : t.equity > 0.494 && x.ahead > x.behind - 0.01); }],
  ["plain thought, pre: holds its own", /^If you folded for fear of a better hand: (\S+) wins at least as often as it loses against the hands (\S+) (limps|raises|reraises) here\.$/, (m, t, d, i) => wrongPre(t, d, i, "f", "c") && isHand(m[1], d) && m[2] === t.foe && DID[m[3]](t) && t.equity > 0.494],
  ["plain thought, pre: enough for the price", /^If you (folded because .*): you win (.*), and this price needs only (.*)\.$/, (m, t, d, i) => wrongPre(t, d, i, "f", "c") && looksSaid(m[1], t, d) && eqOf(t) > t.need && oftenSaid(m[2], eqOf(t)) && oftenSaid(m[3], t.need)],
  ["plain thought, pre: who goes on", /^If you raised because (\S+) looks (?:strong|good enough): (it is mostly better hands that go on|when somebody goes on, it is behind more often than ahead)\.$/, (m, t, d, i) => { const x = tally(t, goes(t)); return wrongPre(t, d, i, "r", "xcf") && isHand(m[1], d) && (/mostly/.test(m[2]) ? x.behind > 0.59 : x.behind > x.ahead + 0.04); }],
  ["plain thought, pre: who goes on", /^If you raised to make (them all|\S+) fold: when somebody goes on, it is mostly with a better hand\.$/, (m, t, d, i) => wrongPre(t, d, i, "r", "xcf") && (m[1] === "them all" ? who(t, d) === "the others" : m[1] === t.foe) && tally(t, goes(t)).behind > 0.59],
  ["plain thought, pre: too few folds", /^If you raised to make (them all|\S+) fold: that works (.*), and to pay by itself it has to work (.*)\.$/, (m, t, d, i) => wrongPre(t, d, i, "r", "xcf") && t.raise.i === i && (m[1] === "them all" ? who(t, d) === "the others" : m[1] === t.foe) && t.raise.fold < t.raise.need && oftenSaid(m[2], t.raise.fold) && oftenSaid(m[3], t.raise.need)],
  ["plain slip: a good hand folded", /^Folding throws away a hand that is ahead of most of what (\S+) (limps|raises|reraises)\.$/, (m, t, d, i) => off(t, d, i, "f") && m[1] === t.foe && DID[m[2]](t) && tally(t, t.theirs).ahead > 0.59],
  ["plain slip: a good hand folded", /^Folding throws away a hand that (is still good when somebody goes on|wins at least as often as it loses here)\.$/, (m, t, d, i) => off(t, d, i, "f") && (/goes on/.test(m[1]) ? t.does === "r" && t.raise.eq > 0.494 : t.does === "c" && eqOf(t) > 0.494)],
  ["plain slip: a fold feels safe", /^A fold feels safe, but (it gives up a pot you can often win without a fight|it passes up a good price|this hand is good enough to play)\.$/, (m, t, d, i) => off(t, d, i, "f") && (/fight/.test(m[1]) ? t.does === "r" && t.raise.fold > 0.29 : /price/.test(m[1]) ? t.does === "c" && eqOf(t) > t.need - 0.002 : t.does !== "x")],
  ["plain slip: only called", /^Just calling (is too careful: this hand wants more money in the pot now|passes up the chance that (?:everybody|\S+) folds)\.$/, (m, t, d, i) => off(t, d, i, "c") && t.does === "r" && (/careful/.test(m[1]) ? t.raise.eq > 0.494 : t.raise.fold > 0.14)],
  ["plain slip: a call that should fold", /^A call looks cheap, but think of the rest of the hand\.$|^It is tempting to call and see a flop, but this hand does not win often enough\.$/, (m, t, d, i) => off(t, d, i, "c") && t.does === "f" && (/^A call/.test(m[0]) ? eqOf(t) > t.need - 0.002 : eqOf(t) === null || eqOf(t) < t.need + 0.002)],
  ["plain slip: a raise too many", /^A raise puts even more money in with a hand that is better let go\.$/, (m, t, d, i) => off(t, d, i, "r") && t.does === "f"],
  ["plain slip: a raise too many", /^A raise looks strong, but it does not get enough folds here\.$|^A raise feels strong, but (mostly better hands go on against it|this hand does better with a (call|check))\.$/, (m, t, d, i) => off(t, d, i, "r") && (/looks/.test(m[0]) ? t.does === "f" && t.raise.fold < t.raise.need : /better hands/.test(m[1]) ? tally(t, goes(t)).behind > 0.59 : t.does === { call: "c", check: "x" }[m[2]])],
  ["plain slip: only checked", /^A free flop is tempting, but this hand is good enough to raise\.$/, (m, t, d, i) => off(t, d, i, "x") && t.does === "r"],
  ["plain: how many they raise", /^(\S+) (limps|raises|reraises) (only its better hands|a lot of hands here, weak ones too|good hands and some weaker ones)(?: here)?\.$/, (m, t) => m[1] === t.foe && DID[m[2]](t) && (/better/.test(m[3]) ? t.foeShare < 0.23 : /a lot/.test(m[3]) ? t.foeShare > 0.34 : t.foeShare > 0.21 && t.foeShare < 0.36)],
  ["plain: better when called", /^Even (?:when (?:one of them|\S+) goes on|(against) the hands that go on after a raise), (\S+) is still the favourite\.$/, (m, t, d) => isHand(m[2], d) && t.does === "r" && t.raise.eq > 0.494 && !!m[1] === !!t.foe],
  ["plain: better when called", /^So raise and let them pay\.$/, (m, t) => t.does === "r" && t.raise.eq > 0.494],
  ["plain: the folds pay", /^(The others|\S+) folds? so often that the raise makes money right there\.$/, (m, t, d) => t.does === "r" && t.raise.fold > t.raise.need - 0.002 && m[1].toLowerCase() === who(t, d).toLowerCase()],
  ["plain: when called", new RegExp(`^And when you are called, (\\S+) ${TRAIT}\\.$`), (m, t, d) => isHand(m[1], d) && traitHolds(m[2], d) && t.raise.eq > 0.34],
  ["plain: can win right away", /^A raise can win (the blinds|the pot) right away\.$/, (m, t) => t.does === "r" && t.raise.fold > 0.1 && (m[1] === "the blinds") === !t.foe],
  ["plain: behind when called", new RegExp(`^When it is called you win less than half the time, but (\\S+) (?:still wins its share|${TRAIT})\\.$`), (m, t, d) => isHand(m[1], d) && t.raise.eq < 0.505 && (m[2] ? traitHolds(m[2], d) : t.raise.eq > 0.25)],
  ["plain: both together, with an ace", /^Together that is enough, and your ace makes AA and better aces a little less likely\.$/, (m, t, d) => {
    const [y, x] = d.hero.cards.map(C.rank).sort((a, b) => a - b);
    return t.does === "r" && t.raise.fold < t.raise.need && t.raise.eq < 0.505 && t.raise.full > -0.05 && x === 12 && y < 10 && t.raise.fold > t.raise.fold0 + 0.003;
  }],
  ["plain: both together", /^Neither would be enough alone\.$|^Together they are\.$/, (m, t) => t.does === "r" && t.raise.fold < t.raise.need && t.raise.eq < 0.505 && (t.raise.full > -0.05)],
  ["plain: a close raise", /^This raise is a close one: the folds alone do not pay for it, and you win less than half the time when called\.$/, (m, t) => t.does === "r" && t.raise.fold < t.raise.need && t.raise.eq < 0.505 && t.raise.full < 0.05],
  ["plain: needs to win later", new RegExp(`^It needs to win something after the flop(?:, and (\\S+) ${TRAIT})?\\.$`), (m, t, d) => t.raise.full < 0.05 && (!m[1] || (isHand(m[1], d) && traitHolds(m[2], d)))],
  ["plain: too few folds to open", /^Not enough of them fold to make a raise with (\S+) pay\.$/, (m, t, d) => isHand(m[1], d) && t.does === "f" && t.raise.fold < t.raise.need + 0.02],
  ["plain: better kickers", /^Pair your (\S+) or your (\S+), and if (they hold|\S+ has) one as well, you are usually second best\.$/, (m, t, d) => t.does === "f" && outkicked(m[3] === "they hold" ? goes(t) : t.theirs, d, [m[1], m[2]]) && (m[3] === "they hold" || m[3].split(" ")[0] === t.foe)],
  ["plain: better kickers", /^When (they hold|\S+ has) an? (\S+) or an? (\S+) too, the other card is usually better than yours\.$/, (m, t, d) => t.does === "f" && outkicked(m[1] === "they hold" ? goes(t) : t.theirs, d, [m[2], m[3]]) && (m[1] === "they hold" || m[1].split(" ")[0] === t.foe)],
  ["plain: clumsy cards", /^(?:It|(\S+)) is offsuit with a wide gap, so it seldom makes a straight or a flush\.$/, (m, t, d) => (!m[1] || isHand(m[1], d)) && wideGap(d)],
  ["plain: first to act", /^And you would play the rest of the hand first to act\.$/, (m, t, d) => d.seats.length > 2 && d.seats[d.hero.seat].name === "SB" && t.behind.length === 1],
  ["plain: about even", /^On the price alone a call is about even, but (.*)$/, (m, t, d, i) => Math.abs(t.equity - t.need) < 0.013 && run(PRE, `On the price alone you could call, but ${m[1]}`, { ...t, equity: Math.max(t.equity, t.need + 1e-6) }, d, i).ok],
  ...THREE_WORDS,
  ["plain: does not win enough", /^\S+ does not win often enough against that\.$|^So it does not win often enough for the price\.$/, (m, t) => t.does === "f" && t.equity < t.need + 0.002],
  ["plain: price, and the hand falls short", /^You put in .*, and you do not get there\.$/, (m, t, d) => t.does === "f" && priceSaid(m.input, d) && t.equity < t.need + 0.002],
  ["plain: not the price", /^(?:On the price alone you could call, but|You get a fair price, but|The price is not the problem:|If you called because the price is good: on the price alone you could, but) (.*), so (you will not always get to see who wins|\S+ always sees what you do first|there is more than one hand to beat|even a pair may not win)\.$/, (m, t, d) => {
    const o = d.seats.findIndex((s) => s.name === t.foe);
    const still = /(\d+ players|\S+(?: and \S+)?) can still raise/.exec(m[1]);
    return t.does === "f" && !t.closed && t.equity > t.need - 0.002 && (still ? (/players/.test(still[1]) ? +still[1].split(" ")[0] === t.behind.length : t.behind.every((s) => still[1].split(" and ").includes(d.seats[s].name))) : !t.behind.length) && /somebody else is in/.test(m[1]) === t.inn.length > 1 && /act first/.test(m[1]) === d.hero.seat < o
      && (!/^\S+ always sees/.test(m[2]) || (m[2].startsWith(`${t.foe} `) && d.hero.seat < o)) && (!/^there is/.test(m[2]) || t.inn.length > 1)
      && (!/^even a pair/.test(m[2]) || outkicked(t.theirs, d, d.hero.cards.map((c) => RANK[C.rank(c)]).sort((x, y) => RANK.indexOf(y) - RANK.indexOf(x))));
  }],
  ["plain: holds its own", /^(\S+) wins at least as often as it loses against (\S+)'s (re)?raise(?:, so a fold would give up too much)?\.$/, (m, t, d) => isHand(m[1], d) && m[2] === t.foe && (t.raises > 1) === !!m[3] && t.raises > 0 && t.does === "c" && eqOf(t) > 0.494 && eqOf(t) > t.need],
  ["plain: holds its own", /^(\S+) holds its own against that(?:, so a fold would give up too much)?\.$/, (m, t, d) => isHand(m[1], d) && t.does === "c" && eqOf(t) > 0.494 && eqOf(t) > t.need],
  ["plain: price of a call, in short", /^Your blind is already in, so the call is cheap, and (\S+) wins often enough for it\.$/, (m, t, d) => isHand(m[1], d) && t.does === "c" && eqOf(t) > t.need - 0.002 && d.seats[d.hero.seat].name === "BB" && t.raises === 1],
  ["plain: price of a call", /^(Your blind is already in, so the call is cheap: y|Y)ou put in .*, and (\S+) does\.$/, (m, t, d) => isHand(m[2], d) && t.does === "c" && priceSaid(m.input, d) && eqOf(t) > t.need - 0.002 && (m[1] === "Y" || (d.seats[d.hero.seat].name === "BB" && t.raises === 1))],
  ["plain: what the hand can make", new RegExp(`^And ([AKQJT2-9]{2}[so]?) ${TRAIT}\\.$`), (m, t, d) => m[1] === C.className(C.classOf(...d.hero.cards)) && traitHolds(m[2], d)],
  ["plain: price a little short", new RegExp(`^The price alone is a little short for (\\S+), so it has to win extra after the flop(?:, and it ${TRAIT})?\\.$`), (m, t, d) => isHand(m[1], d) && t.does === "c" && !t.closed && eqOf(t) < t.need + 0.002 && (!m[2] || traitHolds(m[2], d))],
  ["plain: hardly a fold, still enough", /^Hardly anybody folds to this raise and you win less than half the time when called, but (\S+) still wins its share of what is already in the middle, and that is enough\.$/, (m, t, d) => isHand(m[1], d) && t.does === "r" && t.raise.fold < 0.162 && t.raise.eq < 0.505 && t.raise.full > -0.05],
  ["plain: not worked out", /^The chart (?:mostly|most often) (\w+)s (\S+) here\.$|^How the others answer a raise is not worked out, so this is only part of the reason\.$/, (m, t, d) => (!m[1] || (isHand(m[2], d) && { fold: "f", call: "c", raise: "r", check: "x" }[m[1]] === t.does)) && mostlySaid(m[0], t) && !t.raise],
  ["plain: raised, and what it is worth", /^(\S+) is (ahead of that more often than not, and|a little behind that on average, and still) the chart (?:mostly|most often) raises it\.$/, (m, t, d) => mostlySaid(m[0], t) && isHand(m[1], d) && t.does === "r" && (/ahead/.test(m[2]) ? t.equity > 0.494 : t.equity < 0.506 && t.equity > 0.3)],
];

/** A bet as a share of the pot before it. */
const share = (d) => d.toCall / (model.price(d).win - d.toCall);
/** Does the best bet or raise earn about what the best of the quiet plays earns? */
const closeBet = (d) => ((top) => Math.abs(top((a) => a === "r") - top((a) => a !== "r")) < 0.055 * d.pot)((is) => Math.max(...d.ev.filter((_, j) => is(kind(d.acts[j])))));
const closeTip = (t, d) => same(t) || Math.abs(t.gap) < 2 * OFF(d) + 1e-6;
const has = (d, k) => d.acts.some((a) => kind(a) === k);
/** Are both plays there, and nothing more often played than the two of them? */
const pairOf = (d, a, b) => has(d, a) && has(d, b) && kind(d.acts[model.mainOf(d)]) !== "r";
/** The quiet play that is named beside a bet or raise has to be one the player has. */
const ups = (d, m) => has(d, "r") && has(d, { check: "x", "just call": "c", fold: "f" }[/, (check|just call|fold) against someone/.exec(m)[1]]);
/** Rules of plain.js itself. The others come from because.js and preflop-why.js and are checked by TIPS there. */
const WORDS13 = ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
/** Worked out again from the values alone: with no betting after it the bet would earn more than a check, and as it is played it earns less, for the hand keeps clearly less of the grown pot than its chances. */
function drained(t, d, b) {
  if (!real(t) || t.does !== "x" || t.river || !(b.beatsStay > 0.494) || !(b.eqStay > 0.494) || b.called === null) return false;
  const all = d.pot + 2 * b.risk;
  const kept = b.called + b.risk; // what comes back of the pot with both bets in it
  const plain = b.fold * d.pot + (1 - b.fold) * (b.eqStay * all - b.risk);
  return kept < 0.89 * b.eqStay * all && plain > t.equity * d.pot - 0.01 && b.fold * d.pot + (1 - b.fold) * b.called < Math.max(...d.ev.filter((_, j) => d.acts[j].t === "x"));
}
/** Of the hands that stay in with a card of this rank: how many of all there are, and how many of them beat the player's hand. null where the player has no pair of it with the board. */
function otherOnes(word, d, b) {
  const r = WORDS13.indexOf(word);
  if (!d.hero.cards.some((c) => C.rank(c) === r) || !d.board.some((c) => C.rank(c) === r)) return null;
  const l = b.stay;
  const with_ = l.filter(([c]) => C.COMBOS[c].some((y) => C.rank(y) === r));
  const mine = strength([...d.hero.cards, ...d.board]);
  return [W(with_) / W(l), W(with_.filter(([c]) => strength([...C.COMBOS[c], ...d.board]) > mine)) / (W(with_) || 1)];
}
const OWN_TIPS = [
  ["plain rule: one street ahead", /^Before you bet, think one street ahead\. Ask whether worse hands still pay when you bet again on the next card\.$/, (t, d, b) => drained(t, d, b)],
  ["plain rule: a weak kicker", /^With a good pair and a weak kicker you often win small pots and lose big ones\./, (t, d, b) => drained(t, d, b) && d.board.map(C.rank).some((r) => d.hero.cards.some((c) => C.rank(c) === r) && otherOnes(WORDS13[r], d, b)?.[1] > 0.84)],
  ...bothPots([
    ["plain rule: 3-bet pot, big pairs", /^Whoever reraised before the flop has many big pairs\./, (t, d) => reraiser(d) === "foe" && d.toCall > 0 && t.does !== "r" && W(t.theirs.filter(([c]) => { const [a, b] = C.COMBOS[c].map(C.rank); return a === b && a > 7; })) > 0.24 * W(t.theirs)],
    ["plain rule: 3-bet pot, a fair price", /^In a 3-bet pot a fair price on the flop is not enough\./, (t, d) => !!reraiser(d) && t.does === "f" && later(t) && t.equity > t.need - 0.005],
    ["plain rule: 3-bet pot, a small bet", /^In a 3-bet pot a small bet is often enough: /, (t, d) => reraiser(d) === "me" && t.does === "r" && !(d.toCall > 0) && ownBets(d)[0] > 0.515 && ownBets(d)[1] > 0.74],
    ["plain rule: 3-bet pot, no duty", /^Do not bet a flop only because you reraised before it\./, (t, d) => reraiser(d) === "me" && t.does === "x" && ownBets(d)[0] < 0.41],
    ["plain rule: 3-bet pot, how deep", /^In a 3-bet pot the stacks are only about four pots deep\./, (t, d) => !!reraiser(d) && Math.abs(depth(d) - 4.25) < 0.76 && t.does !== "f"],
  ]),
  ["plain rule: 4-bet pot, how deep", /^In a 4-bet pot the stacks are only about two pots deep\. Before you put more in, decide whether this hand goes all the way\.$/, (t, d) => raisesBefore(d).length === 3 && !!reraiser(d) && Math.abs(depth(d) - 2) < 0.51 && t.does !== "f" && onePair(own(d))],
  ["plain rule: both sides of a bet", /^Look at both sides of a bet: which hands put more money in for you, and which take it\. The bigger side decides\.$/, (t, d) => (t.river || (d.street === 2 && !!d.meet?.parts)) && ["r", "x", "c"].includes(t.does)],
  ["plain rule: a missed draw to bluff with", /^A draw that missed wins nothing when the cards are shown\./, (t, d, b) => t.does === "r" && t.river && t.equity < 0.162 && own(d).group < 2 && b.foldsBetter > 0.24 && C.read(d.hero.cards, d.board.slice(0, 4)).draws.some((x) => x.k !== "backdoor")],
  ["plain rule: hands to bluff with", /^On the river, bluff with hands that cannot win by checking/, (t, d, b) => t.does === "r" && t.river && t.equity < 0.162 && b.foldsBetter > 0.24],
  ["plain rule: the right bet, far too big", /^When a bet is right, the size still has to be\. Ask which worse hands pay this much, and what you risk for it\.$/, (t, d, b) => t.does === "r"],
  ["plain rule: check to who bet last", /^A check gives nothing away\. Once they have bet, you can still fold, call or raise, and you know more\.$/, (t, d) => allCheck(d)],
  ["plain rule: facing a bet", /^Facing a bet, do not ask how good|^Folding is not giving up\.|^Before you call, think one street ahead|^When a call only just breaks even, the house/, (t, d, b, m) => t.does === "f" && (!/one street ahead/.test(m) || t.call.later)],
  ["plain rule: a call", /^You do not need to be sure you are ahead to call|^A hand that can win a big pot later/, (t, d, b, m) => (t.does === "c" || (/^You do not/.test(m) && t.rare(d) && t.does === "r")) && (!/big pot later/.test(m) || t.call.later)],
  ["plain rule: a big bet", /^The bigger the bet, the more often you have to be right/, (t, d) => t.does === "c" && share(d) > 0.73],
  ["plain rule: a small bet", /^The smaller the bet, the less often/, (t, d) => t.does === "c" && share(d) < 0.52],
  ["plain rule: a wrong raise", /^Before you raise with a hand that cannot call|^When a call is good enough, a raise needs a reason/, (t, d, b, m) => t.gap > 0 && t.does === (/cannot call/.test(m) ? "f" : "c")],
  ["plain rule: ahead of the bets", /^Before you fold to a bet, count|^A bet is not proof/, (t) => t.does === "c" && t.equity > 0.54 && t.beats > 0.4],
  ["plain rule: a draw and its price", /^A draw does not have to be ahead to call\.|^The bigger the bet, the better a draw has to be/, (t, d) => ["c", "f"].includes(t.does) && !t.river && !!drawOf(d) && t.beats < (t.does === "f" ? 0.31 : t.need)],
  ["plain rule: what tips a close call", /^When calling and folding are close, how often they bluff/, (t, d) => closeTip(t, d) && d.toCall > 0 && t.beats > 0.09 && pairOf(d, "f", "c")],
  ["plain rule: what tips a close draw", /^When calling with a draw is close, what they pay you later/, (t, d) => closeTip(t, d) && !t.river && !!drawOf(d) && t.beats < 0.21 && t.call.later && pairOf(d, "f", "c")],
  ["plain rule: what tips a close value bet", /^When a (bet|raise) for value is close/, (t, d, b, m) => closeTip(t, d) && b.beatsStay > 0.49 && b.eqStay > 0.49 && /When a raise/.test(m) === d.toCall > 0 && ups(d, m)],
  ["plain rule: what tips a close bluff", /^When a bluff is close/, (t, d, b, m) => closeTip(t, d) && b.foldsBetter > 0.24 && b.eqStay < 0.51 && ups(d, m)],
  ["plain rule: what to look at, cards", /^When a call is close, look at your own cards\./, (t, d) => closeTip(t, d) && d.toCall > 0 && pairOf(d, "f", "c")],
  ["plain rule: what to look at, value", /^Before you (bet|raise) a good hand, name the worse hands that will call\. The more you find, the better the \1\.$/, (t, d, b, m) => closeTip(t, d) && b.beatsStay > 0.49 && (/you raise/.test(m) === d.toCall > 0)],
  ["plain rule: what to look at, bluff", /^Before you (bet|raise) as a bluff, name the better hands that will fold\. The more you find, the better the \1\.$/, (t, d, b, m) => closeTip(t, d) && b.foldsBetter > 0.24 && (/you raise/.test(m) === d.toCall > 0)],
  ["plain rule: what to look at, a draw", /^A bluff with a draw can win in two ways: they fold now, or you improve later\. Without a draw only the folds are left\.$/, (t, d, b) => closeTip(t, d) && !t.river && b.foldsBetter > 0.24],
  ["plain rule: what to look at, cards to come", /^A hand that folds can no longer outdraw you\./, (t, d, b) => closeTip(t, d) && !t.river && b.fold > 0.19 && b.foldsEq > 0.01],
  ["plain rule: what to look at, both", /^Ask two things about a (bet|raise): which worse hands call it, and which better hands fold to it\. With few of both, leave it\.$/, (t, d, b, m) => closeTip(t, d) && (/about a raise/.test(m) === d.toCall > 0) && d.acts.some((a) => kind(a) === "r")],
  ["plain rule: a bet that needs both", /^A bet with a weak pair or a high card needs both:/, (t, d, b) => t.does === "r" && !t.river && !drawOf(d) && b.foldsBetter > 0.015],
  ["plain rule: close", /^In a close spot take|^Close spots cost little/, (t, d, b, m) => (!t.river || !/next street/.test(m)) && (same(t) || Math.abs(t.gap) < 2 * OFF(d) + 1e-6)],
  ["plain rule: close, last to act", /^When it is close and you act last, a check/, (t, d) => (same(t) || Math.abs(t.gap) < 2 * OFF(d) + 1e-6) && d.view.player === 1 && !t.river && !(d.toCall > 0)],
  ["plain rule: value", /^Before you bet a good hand, name the worse hands that will call\. If you can|^Before you raise, name worse hands that will pay\./, (t, d, b) => t.does === "r" && b.beatsStay > 0.49],
  ["plain rule: bluff", /^Before you bluff, name the better hands that will fold|^Bluff with hands that can win in two ways/, (t, d, b, m) => t.does === "r" && b.foldsBetter > 0.24 && (!/two ways/.test(m) || (!t.river && b.eqStay > (drawOf(d) ? 0.09 : 0.19)))],
  ["plain rule: nobody calls", /^When the other player can hardly have anything, bet/, (t, d, b) => t.does === "r" && b.fold > 0.95],
  ["plain rule: what a bet does", /^Ask what a bet does\. If/, (t, d, b) => t.does === "x" && b.beatsStay < 0.505 && b.foldsBetter < 0.505],
  ["plain rule: no folds, no bluff", /^You cannot bluff someone who is not folding/, (t, d, b) => t.does === "x" && b.fold < b.need],
  ["plain rule: no danger", /^Bet to stop hands that can catch up\./, (t, d, b) => t.does === "x" && !t.river && b.foldsEq < 0.21],
  ["plain rule: what a bet does, by the end", /^Before you bet because you are ahead, ask who calls and how many of them can still catch up\.$/, (t, d, b) => t.does === "x" && !t.river && b.eqStay < 0.506],
  ["plain rule: a check that lets them bet", /^Acting first on the river, ask what a check leads to/, (t, d, b) => t.does === "r" && t.river && d.view.player === 0 && t.check.bets > 0.29 && t.check.beats < 0.505 && b.worseCall > 0.99 * t.check.bets * t.check.beats - 0.01],
  ["plain rule: what a raise would mean", /^Before you bet a decent hand on the river, ask what a raise/, (t, d, b) => t.does === "x" && t.river && b.raise > 0.09 && b.eqRaise < 0.41],
  ["plain rule: about even when called", /^On the river a bet has to be called by clearly more worse/, (t, d, b) => t.does === "x" && t.river && b.beatsStay > 0.43 && b.beatsStay < 0.57],
  ["plain rule: both ends of a bet", /^On the river, look at both ends of a bet/, (t, d, b) => t.does === "r" && t.river && b.foldsBetter > 0.015 && b.beatsStay < 0.505],
  ["plain rule: a river bet called by better hands", /^On the river a good hand bets to be called by worse ones\. When most/, (t) => t.river && t.does === "x"],
  ["plain rule: bets to come", /^A good price for one bet is not a good price for the whole hand\./, (t) => t.does === "f" && t.call.later],
  ["plain rule: acting first later", /^When you act first, you decide on every later street before you see what they do\./, (t, d) => t.does === "f" && !t.river && d.view.player === 0],
  ["plain rule: chips in the pot", /^What you have put in belongs to the pot now\./, (t, d) => t.does === "f" && d.toCall > 0],
  ["plain rule: no card to come", /^On the river no card can save your hand any more\./, (t, d) => t.does === "f" && t.river && d.toCall > 0],
  ["plain rule: who pays", /^A good hand earns from calls, not from folds\./, (t, d, b) => (t.does === "r" || closeTip(t, d)) && !(d.toCall > 0) && b.beatsStay > 0.49],
  ["plain rule: how many better hands", /^A better hand is always possible\./, (t, d, b) => (t.does === "r" || closeTip(t, d)) && t.beats > 0.59 && b.beatsStay > 0.49],
  ["plain rule: a free card", /^A check gives every hand behind yours a free card\./, (t, d, b) => (t.does === "r" || closeTip(t, d)) && !(d.toCall > 0) && !t.river && b.fold > 0.19 && b.foldsEq > 0.19],
  ["plain rule: the price of a bluff", /^A bigger bluff has to work more often, but it also makes more hands fold\./, (t, d, b) => (t.does === "r" || closeTip(t, d)) && b.foldsBetter > 0.24 && b.fold < 0.96],
  ["plain rule: a bluff that can get there", /^Prefer bluffs that can still get there\./, (t, d, b) => (t.does === "r" || closeTip(t, d)) && !t.river && !!drawOf(d) && b.foldsBetter > 0.24],
  ["plain rule: a wrong size", /^The more you put at risk, the more often a bet has to work\. Do not bet your whole stack/, (t, d) => d.acts.some((a) => kind(a) === "r" && a.to - d.view.bets[d.view.player] > 2.9 * d.pot)],
  ["plain rule: a wrong size, who goes on", /^The bigger the (?:bet|raise), the better the hands that go on against it\.|^Before you pick a size, name the worst hand that still pays it\./, (t, d) => something(t, d)],
  ["plain rule: a wrong size, a bluff", /^A bluff as big as the pot has to work half the time|^A small (?:bet|raise) gives everybody a good price\./, (t, d, b, m) => /^A small/.test(m) || nothing(t, d)],
  ["plain rule: a wrong size, how much", /^First decide whether to (?:bet|raise), then how much\. Ask who goes on/, (t, d) => has(d, "r")],
  ["plain rule: call and raise are two questions", /^Good enough to call and good enough to raise are two|^A call keeps the bluffs in the pot\.|^When you raise, they can raise again, and/, (t, d, b, m) => t.does === "c" && has(d, "r") && (!/raise again/.test(m) || !t.river) && (!/bluffs in/.test(m) || W(t.call.under) > 0.14 * W(t.theirs))],
  ["plain rule: nine cards", /^Nine cards make your flush\. The next card brings one of them about one time in five\.$/, (t, d) => t.does === "c" && !t.river && makes(d, (r, c) => /flush/.test(r.cat) && C.suit(c) === [0, 1, 2, 3].find((s) => [...d.hero.cards, ...d.board].filter((x) => C.suit(x) === s).length === 4)).length <= 9 && drawOf(d) === "flush draw"],
  ["plain rule: the best draw", /^Two draws with the same number of cards are not equal\./, (t, d) => t.does === "c" && !t.river && !!drawOf(d)],
  ["plain rule: a price to stay for", /^If you fold every time they bet, they can bet anything\.|^Before you call on the river, name the hands that missed\.|^You call one bet, not the whole hand\./, (t, d, b, m) => t.does === "c" && (!/on the river/.test(m) || t.river) && (!/^You call/.test(m) || !t.river)],
  ["plain rule: stop paying", /^Do not pay to see what they had\.|^A small call on every street adds up\./, (t, d, b, m) => t.does === "f" && (!/every street/.test(m) || !t.river)],
  ["plain rule: a strong raise", /^A call lets them stop betting\.|^The next card can beat you or scare them off\.|^On the river fewer worse hands call a raise|^To play for the whole stack with your best hands/, (t, d, b, m) => t.does === "r" && d.toCall > 0 && b.beatsStay > 0.49 && (/^A call/.test(m) ? b.beatsStay > 0.64 : /^On the river/.test(m) ? t.river : !t.river && b.eqStay > 0.59)],
  ["plain rule: a bluff with a next card", /^When a card can still save you, a bluff does not need|^Before you bluff, know the next card:/, (t, d, b, m) => t.does === "r" && !t.river && b.foldsBetter > 0.24 && (!/save you/.test(m) || !!drawOf(d))],
  ["plain rule: no simple reason", /^Not every choice has a simple reason\. Keep to the usual rule, and do not/, () => true],
];
const foldWrong = (d) => { const f = d.acts.findIndex((a) => a.t === "f"); const g = f >= 0 && model.grade(d, f); return !!g && model.counts(g) && g.score < 100; };
/** A pair, a queen or better, a ten or jack beside an eight or better, or one suit with a ten or close together. 32o and J4o look like nothing. */
const looks = (d) => {
  const [y, x] = d.hero.cards.map((c) => c >> 2).sort((a, b) => a - b);
  return x === y || x >= 10 || (d.hero.cards[0] % 4 === d.hero.cards[1] % 4 && (x >= 8 || (x === 12 && y < 4 ? y + 1 : x - y) <= 3)) || (x >= 8 && y >= 6);
};
const PRE_TIPS = [
  ["plain rule: which seats play it", /^\S+ is (?:good enough to raise|a fold|close) from (?:every|\S+ and every later) seat before the small blind(?:, so a fold costs next to nothing)?\.$|^(?:Raise|Fold) \S+ from |^In the big blind /, (t, d, m) => seatsTrue(m, t, d)],
  ["plain rule: first in", /^First in, look at who is left to act/, (t) => !t.foe && t.behind.length > 1],
  ["plain rule: one player left", /^With one player left, think about that player/, (t) => !t.foe && t.behind.length === 1],
  ["plain rule: a limper", /^Before you look at your own cards, ask what a player who only limps/, (t) => !!t.foe && !t.raised],
  ["plain rule: two ways to win", /^Being the one who raises gives you two ways/, (t) => t.does === "r" || !t.raise],
  ["plain rule: looks good", /^A hand that only looks good is a fold/, (t, d) => t.does === "f" && t.raise.eq < 0.505 && looks(d)],
  ["plain rule: a fold is free", /^Folding a weak hand costs you nothing/, (t, d) => t.does === "f" && !t.foe && t.raise.eq < 0.505 && !looks(d)],
  ["plain rule: glad of a call", /^Raise the hands that are happy to be called|^Before you raise, ask which hands go on, and whether yours beats/, (t, d, m) => t.does === "r" && (t.raise.eq > 0.494 || /^Before/.test(m))],
  ["plain rule: a fold", /^Before you look at your own cards, ask what the raiser|^The hands that cost the most are those|^A cheap call is not a good call by itself/, (t, d, m) => !!t.foe && (!/the raiser/.test(m) || t.raised) && (t.does === "f" || !t.raise || (["odd raiser", "several in", "alone"].includes(d.unsure) && /the raiser/.test(m)))],
  ["plain rule: a call with a pair", /^A small pair makes three of a kind on about one flop in eight\.|^With a middling pair, look at the flop for higher cards first\./, (t, d, m) => { const [y, x] = d.hero.cards.map(C.rank).sort((a, b) => a - b); return t.does === "c" && x === y && (/^A small/.test(m) ? x <= 5 : x >= 6 && x <= 10); }],
  ["plain rule: a call with two cards", /^Two suited cards flop a flush draw about one time in nine\.|^Two cards without a pair miss two flops out of three\.|^Two big cards win with a good pair\./, (t, d, m) => { const [y, x] = d.hero.cards.map(C.rank).sort((a, b) => a - b); return t.does === "c" && x !== y && (!/suited/.test(m) || C.suit(d.hero.cards[0]) === C.suit(d.hero.cards[1])) && (!/^Two big/.test(m) || y >= 8); }],
  ["plain rule: their big pairs", /^Whoever reraises often has a big pair\./, (t) => t.does === "c" && t.raises > 1 && part(t.theirs, (x, y) => x === y && x >= 8) > 0.15],
  ["plain rule: who acts first after the flop", /^When you act first after the flop, you decide|^Calling is easier when you act last after the flop/, (t, d, m) => ["c", "f"].includes(t.does) && t.foe && (d.hero.seat < t.seat) === /first/.test(m.slice(0, 30)) && !/^Calling/.test(m) === d.hero.seat < t.seat],
  ["plain rule: a fold of a hand with looks", /^That you raised first is no reason to call a reraise\.|^An ace with a small card looks better than it is\.|^Being suited makes a good hand a little better\./, (t, d, m) => { const [y, x] = d.hero.cards.map(C.rank).sort((a, b) => a - b); return t.does === "f" && !!t.foe && (/^That/.test(m) ? t.raises > 1 && d.view.log.some((l) => l.seat === d.hero.seat && model.isAggro(l.a)) : /^An ace/.test(m) ? x === 12 && y < 8 : x !== y && C.suit(d.hero.cards[0]) === C.suit(d.hero.cards[1])); }],
  ["plain rule: a call", /^Call with hands that can flop something|^Too good to fold and not good enough to raise/, (t) => t.does === "c"],
  ["plain rule: an odd entry", /^One odd entry/, (t, d) => t.odd.length > 0 || t.doubt(d)],
  ["plain rule: the last bet", /^When a call ends the betting, ask how often/, (t) => t.closed],
  ["plain rule: free flop", /^A free flop/, (t) => t.does === "x"],
  ["plain rule: worth the same", /^When two choices are worth the same/, (t) => !!t.ev && Math.abs(t.ev.gap) <= 0.13],
];

/** "Folding is a mistake here.": the choice was another one, by a margin the solver can vouch for, and the grade above the words says the same. */
/** With several players: every size of this bet is graded a mistake by itself, whatever is said of betting taken as one. */
const everySize = (d, i) => !!d.multi && model.isAggro(d.acts[i]) && d.acts.every((a, j) => !model.isAggro(a) || ((g) => model.counts(g) && g.score < 100)(model.grade(d, j)));
export function calledWrong(m, d, i, { simple } = {}) {
  const KINDS = { Folding: "f", Checking: "x", Calling: "c", Raising: "r", Betting: "b" };
  const a = d.acts[i];
  const std = ofStandard(d);
  if (std) return wrongBy(std, m[1], a) && / is a mistake here\.$/.test(m[0]);
  const g = model.grade(d, i, { simple });
  if (a.t !== KINDS[m[1]] || !model.counts(g) || g.score === 100) return false;
  const kinds = d.acts.map((x) => (model.isAggro(x) ? "r" : x.t));
  const mine = kinds.map((k, j) => (k === kinds[i] ? j : -1)).filter((j) => j >= 0 && (j === i || !model.deepOnes(d).includes(j))); // a deep all-in has no grade, so the other raises are judged without it
  const seldom = a.t === "r" && !a.allin && seldomUp(d);
  if (seldom) return seldom.wrong && g.loss === null && m[0] === `Raising is ${seldom.trail > 0.125 ? "" : "probably "}a mistake here.`;
  const bb = measuredBB(d);
  if (bb && !model.isAggro(a)) {
    const [side, lost] = [sideFor(d, bb), Math.abs(bb[1])];
    if (side === "raise") { if (m[1] === "Folding" && bb[0] === "call") return lost > bb[2] && m[0] === (g.grade === "inaccuracy" && lost < 0.125 && d.freq[i] >= 0.15 ? "Folding is probably a small mistake here." : "Folding is a mistake here."); }
    else return bb[0] !== "close" && !bb[7] && model.kindOf(a) !== side && lost > bb[2] && lost > 0.05 && Math.abs(g.loss - lost) < 1e-9 && m[0] === `${m[1]} is a ${lost < 0.125 ? "small " : lost < 0.4 ? "" : "big "}mistake here.`;
  }
  const r = measured(d);
  if (r) {
    const [lost, right] = [Math.abs(r[1]) / 5, r[0] === "open" ? "r" : "f"];
    return r[0] !== "close" && kinds[i] !== right && m[0] === `${m[1]} is a ${r[3] || lost < 0.025 ? "small " : lost < 0.08 ? "" : "big "}mistake here.`;
  }
  const o3 = measuredThree(d);
  if (o3 && !model.isAggro(a)) { const s = Math.abs(o3[1]) / d.pot; return o3[0] !== "close" && model.kindOf(a) !== o3[0] && m[0] === `${m[1]} is a ${g.grade === "inaccuracy" ? "small " : g.grade === "blunder" ? "big " : ""}mistake here.` && (g.grade !== "blunder" || s >= 0.08) && (g.grade !== "inaccuracy" || s < 0.08); }
  if (/most of the time/.test(m[0])) return !d.ev && mine.reduce((n, j) => n + d.freq[j], 0) < 0.15 && mine.reduce((n, j) => n + d.freq[j], 0) >= 0.04 && g.grade === "inaccuracy";
  // Too many calls against a 3-bet from a blind: only a call instead of a fold is wrong for certain.
  const much = m[1] === "Folding" && d.street > 0 && d.meet && d.meet.equity > d.meet.need + 0.4;
  const loose = d.wide && !much && !(m[1] === "Calling" && model.kindOf(d.acts[model.mainOf(d)]) === "fold");
  if (loose && !d.ev) return m[0] === `${m[1]} is probably a mistake here.`;
  if (loose && !/ is probably a /.test(m[0])) return false;
  if (!d.ev && /probably a small/.test(m[0])) return !d.ev && mine.reduce((n, j) => n + d.freq[j], 0) >= 0.15 && g.grade === "inaccuracy";
  if (!loose && /probably/.test(m[0])) return !d.ev && mine.reduce((n, j) => n + d.freq[j], 0) < 0.04 && g.grade === "inaccuracy";
  if (!d.ev) return / is a mistake/.test(m[0]) && g.grade === "mistake";
  if (everySize(d, i) && !((x) => model.counts(x) && x.score < 100)(model.grade(d, i, { simple: true }))) return / is a mistake here/.test(m[0]);
  const short = Math.max(...d.ev) - Math.max(...mine.map((j) => d.ev[j]));
  return short > 0 && (g.grade === "inaccuracy" && mine.reduce((n, j) => n + d.freq[j], 0) < 0.001 ? "mistake" : g.grade) === (/small/.test(m[0]) ? "inaccuracy" : /big/.test(m[0]) ? "blunder" : "mistake") && /very likely/.test(m[0]) === (!!d.multi && d.street === 1);
}
/** "Raising is probably a little better here ...": the hand is marked close for this seat, table, size and depth, and the player did the other thing. */
export const NEAR = /^(?:(Raising|Folding) is probably a little better here, and (raising|folding) costs next to nothing|(Either way) is fine here: raising and folding come out about the same|This one is close: a (raise|fold) is the usual play, but (raising|folding) costs next to nothing|(Not sure): a (raise|fold) is the more usual play, but which of the two is better is not known|The (raise|fold) is the play to learn here, but that is not sure enough to call the (raise|fold) wrong|Not sure: a (raise|fold) is the usual play, but our own count puts a (raise|fold) ahead)\.$/;
/** "Our chart folds this 93% of the time, but a more exact check found the raise slightly better." */
/** The play to learn is not the chart's own: what to do, how sure that is, and which play charts show. */
export const TURNED = /^A (fold|call|raise) (is better|is probably a little better|does better) here(?: against (this 3-bet)| against a raise to (\d(?:\.\d)?) bb)?( as far as we can tell|, and that is well checked|), even if a chart shows a (fold|call|raise|3-bet)\.$/;
export function calledTurned(text, d) {
  const [, side, how, three, to, sure, does] = TURNED.exec(text);
  if (side === does || sure !== { "is better": ", and that is well checked", "does better": " as far as we can tell" }[how] && (sure || !/probably/.test(how))) return false;
  const slightly = /probably/.test(how);
  if ((how === "does better") !== (does === "3-bet")) return false;
  if (three) {
    const r = measuredThree(d);
    return !!r && !to && r[0] === side && slightly === (r[7] === "borderline") && (does === "call" ? r[5] > r[4] : does === "fold" && r[4] > r[5]);
  }
  if (measuredThree(d)) return false; // against a 3-bet it says so
  return side === "raise" || does === "raise" ? !to && calledOpener(side, does, slightly, d) : does === "3-bet" ? calledUp(side, to, d) : calledBlind(side, does, slightly, to, d);
}
/** The opener against one 3-bet, from data/vs-threebet.json: [side, value of the call, error, .., the chart folds, calls, 4-bets in %], or undefined. */
const THREES = JSON.parse(fs.readFileSync(new URL("../../web/data/vs-threebet.json", import.meta.url)));
export function measuredThree(d) {
  if (ofStandard(d)) return undefined; // nothing measured on our own chart speaks there
  const line = d.line?.map(String).slice(d.seats.length - 6);
  if (d.street || d.ev || line?.length !== 6 || d.line.slice(0, d.seats.length - 6).some((t) => String(t) !== "f")) return undefined;
  const p = THREES.pots.find((q) => q.line.every((t, k) => (t[0] === "r" ? line[k][0] === "r" && Math.abs(line[k].slice(1) - t.slice(1)) <= 0.1 : t === line[k])));
  return p?.marks[C.className(C.classOf(...d.hero.cards))];
}
const suited = (d) => C.suit(d.hero.cards[0]) === C.suit(d.hero.cards[1]);
const MEASURED = JSON.parse(fs.readFileSync(new URL("../../web/data/close-opens.json", import.meta.url)));
const FIRST_OUT = { 7: 1, 8: 2 }; // seats whose marks failed their check
/** [mark, value of opening over folding, error, weak] by that list, or undefined where it says nothing. */
export function measured(d) {
  if (ofStandard(d)) return undefined; // nothing measured on our own chart speaks there
  const n = d.seats.length;
  if (d.street || d.ev || d.opened || !d.line?.every((t) => t === "f") || d.line.length > n - 3 || d.line.length < (FIRST_OUT[n] || 0) || ![6, 7, 8].includes(n)) return undefined;
  if (d.seats.some((s) => Math.abs(s.stack + s.bet - 100) > 0.5) || d.acts.map((a) => a.t + (a.to ?? "")).join() !== "f,r2.5") return undefined;
  return MEASURED.marks[n - 1 - d.line.length][C.className(C.classOf(...d.hero.cards))];
}
export function calledNear(text, d, i) {
  const [, better, cheap, either, always, free, unsure, more, learn, not, chart, ahead] = NEAR.exec(text);
  const r = measured(d);
  if (r?.[0] !== "close" || !(model.grade(d, i).tied || model.grade(d, i).score === 100) || (d.freq[1] > 0.5) === (d.acts[i].t === "r")) return false;
  const [, v, e] = r;
  const best = d.freq[1] > 0.5 ? "r" : "f";
  const is = (w) => w.toLowerCase()[0] === best;
  const both = d.freq.every((x) => x > 0.005);
  if (chart) return is(chart) && !is(ahead) && (best === "r" ? v : -v) < -0.05;
  if (e > 0.05) return unsure ? is(more) && d.freq.every((x) => x > 0.2) : !!learn && is(learn) && !is(not);
  if (better) return is(better) && !is(cheap) && (best === "r" ? v : -v) >= 0.02;
  return Math.abs(v) <= Math.max(0.02, e) && (either ? both : !!always && is(always) && !is(free) && !both);
}
function calledOpener(side, does, slightly, d) {
  const [r, o] = [measured(d), openOf(d)];
  return !!r && (does === "raise") === (o.was > 0.5) && (side === "raise") === (d.freq[1] > 0.5) && (side === "raise") !== (does === "raise") && (r[0] === "close" ? Math.abs(r[1]) > r[2] && r[2] <= 0.05 : (r[0] === "open") === (side === "raise")) && (side === "raise") === (r[1] > 0) && slightly === (r[0] === "close");
}
/**
 * The big blind against one raise to 2, 2.5 or 3 bb: [mark, call over fold, error, with the charts' own play, fold %, call %, 3-bet %, note] by that
 * list, or undefined. Everything is worked out here once more from the file, not asked from the app.
 */
const BB = JSON.parse(fs.readFileSync(new URL("../../web/data/bb-exact.json", import.meta.url)));
const LISTS = { r2: BB.sizes.find((z) => z.to === 2), "r2.5": BB, r3: BB.sizes.find((z) => z.to === 3) };
export const measuredBB = (d, hand = C.className(C.classOf(...d.hero.cards))) => { const s = !ofStandard(d) && measuredLine(d); return s ? s.list.marks[s.seat][hand] : undefined; };
function measuredLine(d) {
  const n = d.seats.length;
  const out = d.line?.slice(0, n - 6);
  const line = d.line?.slice(n - 6);
  const up = line?.findIndex((t) => t !== "f");
  if (d.street || n < 6 || n > 8 || line?.length !== 5 || out.some((t) => t !== "f") || up < 0 || up > 3 || !LISTS[line[up]] || line.slice(up + 1).some((t) => t !== "f")) return undefined;
  if (d.seats.some((s) => Math.abs(s.stack + s.bet - 100) > 0.5)) return undefined;
  return { seat: ["UTG", "HJ", "CO", "BTN"][up], list: LISTS[line[up]], to: +line[up].slice(1) };
}
/** Which of the two the app has to recommend for such a record, "raise" where the chart mostly 3-bets. */
export const sideBB = ([mark, , , , f, c, r, note]) => (r > f && r > c ? "raise" : mark === "close" || note === "either" ? (c > f ? "call" : "fold") : mark);
/** The same with the 3-bet judged: where that is the chart's play and falls behind, with more folds too, a clear mark takes its place. */
const sideFor = (d, r) => { const side = sideBB(r); return side === "raise" && upCount(d)?.behind && upCount(d).firm && r[0] !== "close" && !r[7] ? r[0] : side; };
/** The 3-bet of a hand and what follows from its solved pots (CONTRACT.md): {solved, behind, firm, ahead, trail, share}. */
export const seldomUp = (d) => { const t = upCount(d); return t && t.share < 10 ? { ...t, wrong: t.behind } : null; };
function upCount(d) {
  const m = measuredLine(d);
  if (!m || d.opened || d.ev || !d.acts.some((a) => a.t === "r" && a.to === 4 * m.to)) return null;
  const h = C.className(C.classOf(...d.hero.cards));
  const share = m.list.ups[m.seat]?.[h]?.at(-1);
  if (share === undefined) return null;
  const p = m.list.pots[m.seat]?.[h];
  if (!p) return { solved: false, behind: false, firm: false, ahead: false, share };
  const [a, af, ac, b, bf, bc, call, called, , turns] = p;
  const more = (m.to + 1.5 - called) / 20; // 5 of 100 raisers fold who would have called
  const down = (v, f, c) => (-v > f && -v > 0.05) || (call - v > c && call - v > 0.05);
  const up = (v, f, c) => v > f && v > 0.05 && v - call > c && v - call > 0.05;
  const both = (is, x) => is(a + x, af, ac) && is(b + x, bf, bc);
  if (turns) return { solved: true, behind: false, firm: false, leads: both(up, 0), pays: up(a, af, ac), ahead: false, trail: 0, share }; // another raiser, another verdict: none
  return { solved: true, behind: both(down, 0), firm: both(down, 0) && both(down, more), leads: both(up, 0), pays: up(a, af, ac), ahead: both(up, 0) && both(up, more) && both(up, -more), trail: Math.min(Math.max(-a, call - a), Math.max(-b, call - b)), share };
}
const UP_UNSURE = /^(?:How good a 3-bet is here is not known well enough to call it wrong|A 3-bet may be fine here too: nothing shows that it is wrong)\.$/;
/** Call against fold is settled and only the raise is open: first what is right, then that. */
const SETTLED = /^(Calling|Folding) is right here\.$/;
const STAYS_OPEN = /^(?:(Nothing shows that a 3-bet is worse|How a 3-bet compares is not known well enough)|How a 4-bet compares is not known), so it does not count\.$/;
function calledSettled(text, d, i) {
  const k = SETTLED.exec(text)[1].slice(0, 4).toLowerCase();
  const g = (t) => model.grade(d, d.acts.findIndex((a) => a.t === t));
  const [mine, rest] = k === "call" ? ["c", "f"] : ["f", "c"];
  const r = measuredBB(d);
  return model.isAggro(d.acts[i]) && model.grade(d, i).tied === "rough" && model.counts(g(mine)) && g(mine).score === 100 && model.counts(g(rest)) && g(rest).score < 100 && (!r || (r[0] === k && !r[7]));
}
function calledOpen(text, d, i) {
  const own = STAYS_OPEN.exec(text)[1];
  const t = seldomUp(d);
  return model.isAggro(d.acts[i]) && model.grade(d, i).tied === "rough" && (own ? !!t && !t.wrong && !t.ahead && /^Nothing/.test(own) === t.solved : !t);
}
const UP_GOOD = /^A 3-bet is a good play here too, even if a chart leaves it out\.$/;
const UP_OFF = /^A 3-bet probably earns less here, but that is not sure enough to call it wrong\.$/;
/** A hand the chart 3-bets where the call is right as well. */
const LEVEL = /^(?:(A 3-bet and a call are too close to tell apart here)|(?:(A call|A 3-bet) probably does a little better than (?:a 3-bet|a call) here, but that hangs on how often the raiser folds|(A 3-bet is better than a call) here only if you also play well against a 4-bet)), so neither is wrong\.$/;
const kindOfLevel = ([, level, better, pays]) => (level ? "level" : pays ? "pays" : better.slice(2));
export function calledLevel(text, d) {
  const [r, t] = [measuredBB(d), upCount(d)];
  const g = (k) => model.grade(d, d.acts.findIndex((a) => a.t === k));
  return !!r && !!t?.solved && sideFor(d, r) === "raise" && r[0] === "call" && !r[7] && t.share >= 10 && !t.ahead && kindOfLevel(LEVEL.exec(text)) === (t.behind ? "call" : t.leads ? "3-bet" : t.pays ? "pays" : "level") && g("c").score === 100 && g("r").score === 100;
}
/** The chart answers 2 and 3 bb like 2.5 bb, so there the sentence says so and names the size that was raised to. */
const sizeNamed = (to, d) => (measuredLine(d)?.to ?? 0) === +(to ?? 2.5);
function calledUp(side, to, d) {
  const [r, t] = [measuredBB(d), upCount(d)];
  return sizeNamed(to, d) && !!r && !!t && t.behind && t.firm && t.share >= 10 && sideBB(r) === "raise" && sideFor(d, r) === side;
}
const BB_NEAR = /^(?:(Calling|Folding) is probably a little better here, but (calling|folding) is too close to call wrong|(Calling|Folding) (is too close) to call wrong here|(Either way is fine) here: calling and folding come out about the same|This one is close: a (call|fold) is the usual play, but (calling|folding) comes out about the same|Not sure: a (call|fold) is the (more |)usual play, but that is no proof that a (call|fold) is wrong here|Not sure: a (call|fold) is the usual play, but our own count puts a (call|fold) ahead)\.$/;
export function calledNearBB(text, d, i) {
  const [, better, other, less, , either, usual, free, does, more, not, chart, ahead] = BB_NEAR.exec(text);
  const r = measuredBB(d);
  const g = model.grade(d, i);
  if (!r || !(g.tied || g.score === 100) || model.isAggro(d.acts[i])) return false;
  const [mark, v, e, , f, c, , note] = r;
  const side = sideFor(d, r);
  if (side === "raise" || (mark !== "close" && !note) || model.kindOf(d.acts[i]) === side) return false;
  const is = (w) => w.toLowerCase().slice(0, 4) === side;
  const both = Math.min(f, c) / (f + c) > 0.005;
  if (chart) return is(chart) && !is(ahead) && (side === "call" ? v : -v) < -0.05;
  if (better) return is(better) && !is(other) && (side === "call") === (v > 0) && (both && Math.abs(v) > 0.05 ||  note === "borderline" || Math.abs(v) >= Math.max(0.02, e / 2));
  if (less) return !is(less) && note === "borderline" && mark === side && (c > f) !== (side === "call");
  if (does) return is(does) && !is(not) && e > 0.2 && !!more === both;
  return (e <= 0.2 || note === "either") && (either ? both : is(usual) && !is(free) && !both);
}
function calledBlind(side, does, slightly, to, d) {
  const r = measuredBB(d);
  if (!r || !sizeNamed(to, d)) return false;
  const [mark, v, , , f, c, , note] = r;
  return mark === side && does !== side && (c > f) === (does === "call") && sideFor(d, r) === side && (v > 0) === (side === "call") && slightly === (note === "borderline");
}
/** "... the call only pays if you play well after the flop." */
const PLAYS = /^(?:It makes? .+, but the|It can .+, but the|(?:But t|T)he) call only pays if you play well after the flop\.$/;
export const paysWithPlay = (d) => { const r = measuredBB(d); return !!r && sideFor(d, r) === "call" && r[3] < 0.05 && r[1] - r[3] >= 0.05 && r[1] > 0; };
/** The kind of play is fine and its size is not. */
export const SIZE = /^This size is a mistake here(?:, but (betting|raising) itself is not\.$|\. (?:(A bigger bet|A smaller bet|A bigger raise|A smaller raise|Another size) would be close, but not this one\.$|(?:The solver does (bet|raise) this hand now and then|(?:Another size|A (bigger|smaller) (bet|raise)) is fine), though (?:the solver (folds|checks|calls) (more often|too)|(folding|checking|calling) earns a little more)\.$))/;
export function sizeWrong(text, d, i) {
  const [g, all] = [model.grade(d, i), model.grade(d, i, { simple: true })];
  if (!model.isAggro(d.acts[i]) || !model.counts(g) || g.score === 100 || all.score < 100) return false;
  if (!model.counts(all) && !all.deep && !/ would be close, but not /.test(text)) return false; // betting itself has no grade then: only that may be said
  const noun = d.acts[i].t === "b" ? "bet" : "raise";
  const best = kind(d.acts[d.multi ? d.ev.indexOf(Math.max(...d.ev)) : model.mainOf(d)]);
  const [, itself, level, mixes, side, what, does, how, earns] = SIZE.exec(text);
  if (itself) return best === "r" && itself === (noun === "bet" ? "betting" : "raising");
  if ((mixes || what || noun) !== noun || best === "r") return false;
  const often = (k) => sum(d.freq.filter((_, j) => kind(d.acts[j]) === k));
  if (level) {
    const open = d.acts.map((a, j) => [a, model.grade(d, j)]).filter(([a, y], j) => j !== i && kind(a) === "r" && !model.counts(y)).map(([a]) => a.to > d.acts[i].to);
    const all = d.acts.filter((a, j) => j !== i && kind(a) === "r").every((a) => { const y = model.grade(d, d.acts.indexOf(a)); return !model.counts(y) || y.score < 100; });
    return all && open.length > 0 && (/Another/.test(level) ? new Set(open).size === 2 : level.endsWith(noun) && open.every((x) => x === /bigger/.test(level)));
  }
  const good = d.acts.map((a, j) => [a, model.grade(d, j)]).filter(([a, y], j) => j !== i && kind(a) === "r" && model.counts(y) && y.score === 100).map(([a]) => a.to);
  if (mixes ? good.length > 0 || often("r") < 0.1 : !good.length) return false;
  if (!mixes && (side === "bigger" ? good.some((x) => x < d.acts[i].to) : side === "smaller" ? good.some((x) => x > d.acts[i].to) : new Set(good.map((x) => x > d.acts[i].to)).size < 2)) return false;
  if (does) return { folds: "f", checks: "x", calls: "c" }[does] === best && (how === "more often") === (often(best) > often("r"));
  return { folding: "f", checking: "x", calling: "c" }[earns] === best && d.ev[d.acts.findIndex((a) => kind(a) === best)] >= Math.max(...d.ev);
}
/** A play is not called fine and then argued against: where the solver mainly does something else, the same sentence names both. */
const FINE = /\b(?:is|are) (?:also |just as |equally )?(?:fine|good)\b(?! enough| ones)|\bno mistake\b|itself is not\b/;
const VERB = { f: /\bfold/i, x: /\bcheck/i, c: /\bcall/i, r: /\b(?:rais|bet|open|all-in)/i };
export function fineFault(p, d, i) {
  if (noRule(p, d)) return ""; // held against the chart by itself, and the shares name the other play
  const best = kind(d.acts[d.multi ? d.ev.indexOf(Math.max(...d.ev)) : model.mainOf(d)]);
  const k = kind(d.acts[i]);
  if (k === best) return "";
  // The sentence after a verdict on the size belongs to it.
  const text = p.text.replace(/(mistake here)\. (?=The solver does|Another size|A (?:bigger|smaller))/, "$1, and ");
  if (k === "f" && /^Folding is (?:no mistake|fine)/.test(text) && /give up too much|costs too much|throws away|passes up/.test(text)) return "plain: a play called fine and then called too dear";
  const bad = sentences(text).find((s) => FINE.test(s) && !/(?:hand|price) is good|good (?:price|hand|draw)/.test(s) && !(VERB[best].test(s) && (VERB[k].test(s) || /[Ee]ither|this size|Another size/i.test(s))));
  return bad ? "plain: a play called fine and then argued against, without naming the other one" : "";
}
export const WRONG = /^(Folding|Checking|Calling|Raising|Betting) is (?:(?:very likely |probably )?a (?:small |big )?mistake here|wrong here most of the time)\.$/;
/** Do the first words call the hand close, first in or in the big blind? */
const nearFirst = (p) => { const s = sentences(p.text)[0]; return NEAR.test(s) || BB_NEAR.test(s) || UP_UNSURE.test(s) || UP_OFF.test(s) || (SETTLED.test(s) && STAYS_OPEN.test(sentences(p.text)[1])); };
/** A choice of another kind that the app grades as wrong is called wrong in the first sentence; what is uncertain is not. */
export function verdictFault(p, d, i) {
  const [g, all] = [model.grade(d, i), model.grade(d, i, { simple: true })];
  const best = d.multi ? d.ev.indexOf(Math.max(...d.ev)) : model.mainOf(d);
  const bad = ([g, all].every((x) => model.counts(x) && x.score < 100) || everySize(d, i)) && model.kindOf(d.acts[i]) !== model.kindOf(d.acts[best]);
  if (g.tied || (g.score === 100 && nearFirst(p))) return nearFirst(p) ? "" : "plain: an open too close to call is called that in the first words";
  const said = sentences(p.text).findIndex((s) => WRONG.test(s) || (g.slip && / is only a small slip here: /.test(s)) || NEAR.test(s) || BB_NEAR.test(s) || UP_UNSURE.test(s) || UP_OFF.test(s));
  if (/uncertain|no sure answer|equally good|worth (about )?the same|No mistake to make|too little to call \S+ wrong|gets no grade|costs almost nothing|costs little|is not far behind|Both are fine/.test(p.text)) return said >= 0 ? "plain: unsure, and still called a mistake" : "";
  if (SIZE.test(sentences(p.text)[0]) || /^This size is a mistake here: /.test(p.text)) return "";
  // A slip with a hand that the chart never plays: that it always folds it stands before the price.
  const first = said === 1 && g.slip && sentences(p.text)[0] === "The chart always folds this hand here." ? 0 : said;
  return bad !== (first === 0) ? "plain: a mistake is called one in the first words, and nothing else is" : "";
}

/**
 * One voice: the words never doubt what the grade above them has decided, and where there is no grade they say so. Else one reads
 * "Best" and right under it "we are not sure which is better".
 */
const DOUBTS = /nothing is graded here|gets no grades for now|gets no grade|is best cannot be told|we cannot tell well enough|does not count either way|not graded either|not sure|cannot (?:say|tell)|not swear|uncertain|no sure answer|too little to call|too close|came out differently, so neither|too rough to say|hard to say|\bmaybe\b|\bperhaps\b/i;
export function voiceFault(p, d, i) {
  const g = model.grade(d, i);
  // An open too close to call has its own words (NEAR, held against the measurement), and the heading over those calls it close as well.
  if (g.tied || (g.close && !d.street && nearFirst(p))) return "";
  const [first] = sentences(p.text);
  const doubts = DOUBTS.test(p.text.replace(/ Whether \w+ing(?: or \w+ing)? is as good is not sure: [^.]*\.$/, "").replace(/^This size is a mistake here\. [^.]*would be close, but not this one\./, "").split(/(?<=\.) /).filter((x) => !LEVEL.test(x)).join(" ")); // that one is held against the measurement by itself
  if (model.counts(g) && g.score < 100 && /costs almost nothing|costs little|is not far behind|Either is fine|Both are fine|No mistake to make|does not matter which/.test(p.text)) return "plain: graded as wrong, and the words call it fine";
  if (d.street && !d.multi && model.counts(g) && g.score < 100 && !/mistake|wrong|^The right idea, but/.test(p.text)) return "plain: graded as wrong, and the words do not say so";
  return model.counts(g) && doubts ? "plain: graded, and the words doubt it" : !model.counts(g) && !doubts ? `plain: no grade, and the words do not say so (${first.slice(0, 40)})` : "";
}
/** "A five or a ten makes a straight": those ranks and no others, each dealt and held against what the board makes alone. Gives the sentence as it was
 * before the cards had names, which has its own rule, or null where a name is wrong. */
export function cardsSaid(text, d) {
  const m = /(, and |[Bb]ut |improve: )((?:an? \w+)(?: or an? \w+)?) makes a straight/.exec(text);
  if (!m) return text;
  const straight = (l) => /^straight/.test(l);
  const got = new Set();
  for (let c = 0; c < 52; c++) {
    if ([...d.hero.cards, ...d.board].includes(c)) continue;
    const ranks = (l) => new Set(l.flatMap((x) => (C.rank(x) === 12 ? [-1, 12] : [C.rank(x)])));
    const best = (s) => Math.max(-9, ...[...s].filter((x) => [1, 2, 3, 4].every((k) => s.has(x - k))));
    if (best(ranks([...d.hero.cards, ...d.board, c])) > Math.max(best(ranks([...d.board, c])), best(ranks([...d.hero.cards, ...d.board])))) got.add(C.rank(c));
  }
  const said = m[2].split(" or ").map((x) => RANK.indexOf(x.replace(/^an? /, "")));
  if (said.length !== got.size || !said.every((x) => got.has(x))) return null;
  return text.replace(m[0], m[1] + (m[1] === ", and " ? (said.length > 1 ? "other cards make a straight" : "another card makes a straight") : said.length > 1 ? "the next card can make a straight" : "the right card makes a straight"));
}
function run(rules, text, ...how) {
  const std = how[1] && !how[1].street ? saidByStandard(text, how[1], how.at(-1)) : null;
  if (std !== null) return { kind: "plain: what the chart by which it is graded says", ok: std, text };
  if (how[1]?.street) {
    const plain = cardsSaid(text, how[1]);
    if (plain === null) return { kind: "plain: the cards that make a straight", ok: false, text };
    if (plain !== text) return { ...run(rules, plain, ...how), text };
  }
  if (TURNED.test(text)) return { kind: "plain: not the chart's own play", ok: calledTurned(text, how[1]), text };
  if (BANNED.test(text)) return { kind: "plain: a word or figure that does not belong", ok: false, text };
  let hit = null;
  if (SIZE.test(text)) return { kind: "plain: the verdict", ok: sizeWrong(text, how[1], how.at(-1)), text };
  if (NEAR.test(text)) return { kind: "plain: an open too close to call", ok: calledNear(text, how[1], how.at(-1)), text };
  if (UP_UNSURE.test(text)) { const [t, a] = [seldomUp(how[1]), how[1].acts[how.at(-1)]]; return { kind: "plain: a 3-bet nobody can call wrong", ok: !!t && !t.wrong && !t.ahead && a?.t === "r" && model.grade(how[1], how.at(-1)).tied === "rough" && /^How good/.test(text) === !t.solved, text }; }
  if (SETTLED.test(text)) return { kind: "plain: call or fold is settled", ok: calledSettled(text, how[1], how.at(-1)), text };
  if (STAYS_OPEN.test(text)) return { kind: "plain: a raise that stays open", ok: calledOpen(text, how[1], how.at(-1)), text };
  if (UP_GOOD.test(text)) { const [t, a] = [seldomUp(how[1]), how[1].acts[how.at(-1)]]; return { kind: "plain: a 3-bet that is good too", ok: !!t && t.ahead && a?.t === "r" && model.grade(how[1], how.at(-1)).grade === "good", text }; }
  if (LEVEL.test(text)) return { kind: "plain: 3-bet and call level", ok: calledLevel(text, how[1]), text };
  if (UP_OFF.test(text)) { const [t, a] = [upCount(how[1]), how[1].acts[how.at(-1)]]; return { kind: "plain: a 3-bet that chart and check disagree on", ok: !!t && t.behind && t.share >= 10 && a?.t === "r" && model.grade(how[1], how.at(-1)).tied === "rough", text }; }
  if (BB_NEAR.test(text)) return { kind: "plain: a call too close to call", ok: calledNearBB(text, how[1], how.at(-1)), text };
  if (text === "We checked a call against a fold here, not a 3-bet.") return { kind: "plain: a 3-bet has no verdict", ok: !!measuredBB(how[1]) && !seldomUp(how[1]) && model.isAggro(how[1].acts[how.at(-1)]), text };
  if (PLAYS.test(text)) return { kind: "plain: a call that needs good play", ok: paysWithPlay(how[1]), text };
  if (/^We checked the big blind's answers for raises to 2, 2\.5 and 3 bb, not for this size/.test(text)) return { kind: "plain: another raise than those checked", ok: how[1].line?.length === how[1].seats.length - 1 && how[1].line.filter((t) => t !== "f").length === 1 && !how[1].line.some((t) => LISTS[t]), text };
  if (/^With a limper or a caller in the pot before the flop, our charts are only a rough guide\./.test(text)) return { kind: "plain: a limper or a caller before the flop", ok: !how[1].street && how[1].line?.includes("c") && how[1].line.findIndex((t) => t !== "f") !== how[1].seats.length - 2 };
  // What is said beside it holds with any starting hands: the sum for the price. And what our own chart or solution does.
  if (/, whatever they hold\.$/.test(text)) return { kind: "plain: the price without a grade", ok: priceSaid(text.replace(", whatever they hold", ""), how[1]) && !how[1].acts.some((_, i) => model.counts(model.grade(how[1], i))), text };
  const does = /^Our chart most often (folds|checks|calls|raises) (\S+) here\.$/.exec(text);
  if (does) return { kind: "plain: what our chart does without a grade", ok: !how[1].street && isHand(does[2], how[1]) && does[1].startsWith(model.kindOf(how[1].acts[model.mainOf(how[1])])) && !how[1].acts.some((_, i) => model.counts(model.grade(how[1], i))), text };
  if (ALONE.test(text)) return { kind: "plain: a grade that rests on our chart alone", ok: aloneIs(text, how[1]), text };
  if (SINCE.test(text) || text === "So nothing is graded here.") return { kind: "plain: nothing is graded before the flop", ok: !how[1].street && (!SINCE.test(text) || sinceIs(text, how[1])) && !how[1].acts.some((_, i) => model.counts(model.grade(how[1], i))), text };
  const rare = /^Not sure: our chart hardly ever (fold|call|raise)s this hand here, but nothing shows that it is wrong, so it does not count\.$/.exec(text);
  if (rare) {
    const [d, i] = [how[1], how.at(-1)];
    const row = d.view?.chart?.[C.classOf(...d.hero.cards)] || d.freq;
    const share = row.reduce((n, x, j) => n + (model.kindOf(d.acts[j]) === rare[1] ? x || 0 : 0), 0);
    return { kind: "plain: a play that our chart does not make", ok: !d.street && rare[1] === model.kindOf(d.acts[i]) && share < 0.03 && !model.counts(model.grade(d, i)), text };
  }
  if (/^Not sure: our chart /.test(text)) {
    // [the play, the one ahead], held against the lists themselves: the value is that of a call, first in of a raise, over a fold.
    const [d, i] = [how[1], how.at(-1)];
    const m = /^Not sure: our chart (fold|call|raise)s this hand here, but our own count puts a (fold|call|raise) ahead, so it is neither right nor wrong\.$/.exec(text);
    const v = (measured(d) || measuredBB(d))?.[1];
    return { kind: "plain: another play ahead by our own count", ok: !!m && m[1] === model.kindOf(d.acts[i]) && m[1] !== m[2] && (m[1] === "fold" ? m[2] === (measured(d) ? "raise" : "call") && v > 0.05 : m[2] === "fold" && v < -0.05), text };
  }
  if (/^Our small blind raises an odd mix of hands/.test(text)) return { kind: "plain: an odd raiser", ok: how[1].line?.length >= 5 && how[1].line.slice(0, -1).every((t) => t === "f") && /^r/.test(how[1].line.at(-1)) && how[1].line.length === how[1].seats.length - 1, text };
  const wrong = WRONG.exec(text);
  if (wrong) return { kind: "plain: the verdict", ok: calledWrong(wrong, how[1], how.at(-1)), text };
  for (const [k, re, f] of rules) {
    const m = re.exec(text);
    if (!m) continue;
    let ok = false;
    try { ok = !!f(m, ...how); } catch (e) { if (e instanceof Unseen) return { kind: k, ok: null, text }; if (!(e instanceof TypeError)) throw e; } // neither true nor false: it could not be worked out in the other way
    hit = { kind: k, ok, text };
    if (ok) return hit;
  }
  return hit || { kind: "unknown", ok: false, text };
}
/* ---------- after a right answer: the tempting play and what breaks it ---------- */

const DOING = { Folding: ["folded", "f"], Checking: ["checked", "x"], Calling: ["called", "c"], Raising: ["raised", "r"], Betting: ["bet", "r"] };
const LURE = /^(Folding|Checking|Calling|Raising|Betting) (?:(.*?) )?(feels safe|is tempting)(?: (because .*?))?(, but |\. )/;
/**
 * {verdicts, text}: the sentence on the play that looks right is the thought behind it, so it is judged by the very rules for a player who chose it: `judge1(said, j)`. On top of that
 * the habits have to make that play here, most of those that go wrong, and it has to be graded wrong while the player's is right. `text`: what is left.
 */
export function lured(text, d, i, judge1) {
  const l = sentences(text);
  const at = l.findIndex((s) => LURE.test(`${s} `));
  if (at < 0 || at > 1) return { verdicts: [], text };
  const joined = l.slice(at).join(" ");
  const [head, act, how, feels, because, link] = LURE.exec(joined);
  const said = sentences(joined.slice(head.length));
  const fact = link === ", but " ? said[0] : `${said[0][0].toLowerCase()}${said[0].slice(1)}`;
  const [did, k] = DOING[act];
  // The thoughts say "looks" before the flop and "looked" after it.
  const raw = because || how;
  const past = raw.replace(/\blooks?\b/g, "looked").replace("does not look", "did not look").replace(/\bwill\b/, "would");
  const all = d.acts.map((a, j) => j).filter((j) => kind(d.acts[j]) === k && ((g) => model.counts(g) && g.score < 100)(model.grade(d, j)));
  // A name keeps its capital, and some thoughts take two sentences.
  const forms = [fact, said[0]].flatMap((f) => [f, said[1] && `${f} ${said[1]}`]).filter(Boolean);
  const two = (f, why) => sentences(`If you ${did} ${why}: ${f}`);
  let hit = null;
  for (const j of all) for (const f of forms) for (const y of new Set([raw, past])) { const r = two(f, y).map((s) => judge1(s, j)); if (r.every((x) => x.ok) && (!hit || r.length > hit.length)) hit = r; }
  const look = lookOf(d);
  const g = model.grade(d, i);
  const seems = { f: "fold", x: "check", c: "call", r: "raise" }[k];
  const votes = look.say.filter((x) => x.kind === seems).length;
  const fair = look.hard && votes > 0 && look.say.every((x) => look.marks[x.kind] !== false || look.say.filter((y) => y.kind === x.kind).length <= votes) && model.counts(g) && g.score === 100 && (feels === "feels safe") === "fx".includes(k);
  return { verdicts: [{ kind: "plain: the tempting play", ok: !!hit && fair, text: joined.slice(0, head.length) + said[0] }], text: [...l.slice(0, at), ...said.slice(hit?.length || 1)].join(" ") };
}
/** Flops of 3-bet pots have a grade for the play and none for its size: a bet that is fine there beside a check or call is weighed at its best size. */
export const atBest = (d, t, i) => d.view?.agree && d.street === 1 && kind(d.acts[i]) === "r" && t.does !== "r" && ((g) => model.counts(g) && g.score === 100)(model.grade(d, i)) ? d.acts.map((_, j) => j).filter((j) => kind(d.acts[j]) === "r").reduce((a, j) => (d.ev[j] > d.ev[a] ? j : a)) : i;
/** Verdicts for the plain words under choice `i` of a decision after the flop; `t` from truth(). `know`: what claims.mjs has worked out for both. */
export function plainPost(p, t0, d, i, { TIPS, judge, seldom, settled }) {
  if (!p) return [];
  // The other choice is the player's, or else the next best one, as truth() has it.
  const k = kind(d.acts[i]);
  i = atBest(d, t0, i);
  // A stored flop without reliable sizes: a word on how close it is stands in front, and what speaks for the solver's play may be said however little it is ahead.
  const t = { ...t0, flat: model.roughSizes(d), rare: seldom, settled: () => settled?.(t0, d) ?? null, gap: k === t0.does ? t0.gap : (d.ev[t0.at] - d.ev[i]) / t0.pot, ...(k !== t0.does && { low: d.street > 1 && !d.limits && d.freq[i] < 0.15 ? 0.009 / t0.pot : t0.noise }) };
  const called = asCall(t, d, i);
  const b = betOf(t, d, i);
  const size = /^The right idea|^This size is fine too/.test(p.text);
  const lure = lured(p.text, d, i, (s, j) => run(POST, s, { ...t0, flat: t.flat, rare: seldom, settled: t.settled, gap: (d.ev[t0.at] - d.ev[j]) / t0.pot }, d, betOf(t, d, j), j));
  const out = [...lure.verdicts, ...sentences(lure.text).filter(Boolean).map((s) => ((x) => (x.ok === false && called ? ((y) => (y.ok ? y : x))(run(POST, s, called, d, betOf(called, d, i), i)) : x))(run(POST, s, t, d, b, i)))];
  if (verdictFault(p, d, i)) out.push({ kind: verdictFault(p, d, i), ok: false, text: p.text });
  if (fineFault(p, d, i)) out.push({ kind: fineFault(p, d, i), ok: false, text: p.text });
  if (voiceFault(p, d, i)) out.push({ kind: voiceFault(p, d, i), ok: false, text: p.text });
  const own = OWN_TIPS.find(([, re]) => re.test(p.tip));
  if (BANNED.test(p.tip.replace(/\u2014/g, ""))) out.push({ kind: "plain: a word or figure that does not belong", ok: false, text: p.tip });
  if (!p.tip && /take this (?:one|answer) as uncertain|take it as (?:un|not )|There is no sure answer|cannot point to one clear reason|uncertain|nothing is graded here|gets no grades for now/.test(p.text)) return out.map((x) => (p.text.length > 420 ? { ...x, ok: false, kind: "plain: too long" } : x)); // no rule where the words say that there is none to learn
  if (own) out.push({ kind: own[0], ok: (() => { try { return !!own[2](t, d, b, p.tip) || (!!called && !!own[2](called, d, betOf(called, d, i), p.tip)); } catch { return false; } })(), text: p.tip });
  else if (!size) out.push(...judge([p.tip], { ...t, picked: i }, d, TIPS));
  return out.map((x) => (p.text.length > 420 ? { ...x, ok: false, kind: "plain: too long" } : x));
}

/** The same before the flop; `t` from preTruth(). */
export function plainPre(p, t0, d, i) {
  if (!p) return [];
  const t = { ...t0, doubt: () => !!d.unsure || pre.rough(d) || (t0.ev && t0.ev.gap < -0.06) || (d.acts[t0.raise?.i]?.allin && t0.raise.full < 0) };
  const lure = lured(p.text, d, i, (s, j) => run(PRE, s, t, d, j));
  const out = [...lure.verdicts, ...sentences(lure.text).filter(Boolean).map((s) => run(PRE, s, t, d, i))];
  if (i !== undefined && verdictFault(p, d, i)) out.push({ kind: verdictFault(p, d, i), ok: false, text: p.text });
  if (i !== undefined && fineFault(p, d, i)) out.push({ kind: fineFault(p, d, i), ok: false, text: p.text });
  if (i !== undefined && voiceFault(p, d, i)) out.push({ kind: voiceFault(p, d, i), ok: false, text: p.text });
  // Where nothing is graded there is no rule to take along, and only there.
  if (!p.tip && /So nothing is graded here\.|We do not grade this spot before the flop\./.test(p.text) && !d.acts.some((_, j) => model.counts(model.grade(d, j)))) return out.map((x) => (p.text.length > 420 ? { ...x, ok: false, kind: "plain: too long" } : x));
  if (noRule(p, d)) return out;
  const own = PRE_TIPS.find(([, re]) => re.test(p.tip));
  out.push(own && !BANNED.test(p.tip) ? { kind: own[0], ok: (() => { try { return !!own[2](t, d, p.tip); } catch { return false; } })(), text: p.tip } : { kind: "unknown", ok: false, text: p.tip });
  return out.map((x) => (p.text.length > 420 ? { ...x, ok: false, kind: "plain: too long" } : x));
}
