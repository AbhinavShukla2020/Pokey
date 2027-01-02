// Why the solver plays a hand after the flop the way it does: one reason that can be read out of the solution, one rule
// that goes with it, and at most one thing more. No page, no Claude.
//
//   meet(d)          -> what each action runs into (async, kept on the decision as d.meet; null when it cannot be known)
//   because(d, i)    -> {code, lead, tip, extra} for the action i the player took, once meet(d) is there. Code "lean": ahead by less than
//                       the solution can be off; `deep` is then the reason for the solver's play, as if it were further ahead; `late`: further ahead than that, and still no grade (lateOpen in model.js)
//   aimOf(b)         -> what a bet does for a hand: "folds", "value", "bluff", "deny", "wanted" or "none"
//
// A reason is only given when the numbers bear it out, and the same numbers are in the sentence. When none does, the
// sentence says so. test/tutor/claims.mjs works everything out a second time and checks each sentence.
import { bb, pct, sum } from "./util.js";
import { COMBOS, combo, listed, name, read } from "./cards.js";
import { kindOff, counts, grade, deepSay, fair, isHint, HINT_SAY, isShut, shutSay, AGREE_SAY, agreed, unagreed, byPrice, byRanges, mainOf, noisy, offLine, isAggro, kindOf, lateSize, margin, price, roughSizes, slight, wrongLine, rangesSay, turnDoubt, TURN_SAYS, agreeSay, isLate } from "./model.js";
import { RAKE, strength } from "./dealer.js";
import { equity } from "./engine.js";
import { told } from "./told.js";
import { partsOf } from "./why-parts.js";

const node = (d) => (d.view && typeof d.view.at === "function" && d.view.reach ? d.view : null);
const W = (l) => sum(l.map((x) => x[1]));
const foldAt = (n) => n.acts.findIndex((a) => a.t === "f");
/** Least change in the other player's answers that is worth a word about blockers. */
export const WORTH = 0.02;

/* ---------- what happens ---------- */

/**
 * What a river bet has going for it where neither its calls nor its folds are reason enough: "first" when a check lets the other player
 * bet mostly better hands, while more worse hands pay a bet than would bet themselves; "few" when the better hands that fold are worth
 * more than what the calls lose; or "".
 */
export function helps(d, m, b) {
  if (!m.river || !b || b.eq === null || b.a.t !== "b") return "";
  const c = m.check;
  if (!m.last && c && c.bets >= 0.3 && c.beats < 0.5 && b.beats >= Math.max(0.25, c.beats + 0.05) && (1 - b.fold) * b.beats > c.bets * c.beats) return "first";
  return b.beats < 0.501 && b.better >= 0.02 && b.raise < 0.15 && b.fold * b.better * b.pot > (1 - b.fold) * (1 - 2 * b.beats) * b.risk ? "few" : "";
}

/** What a bet is worth when it is not folded to, where the solution gives no value: as if nobody bet again. */
export const guess = (b) => b.eq * (b.pot + 2 * b.risk) - b.risk;

/** What a bet is for. `b`: {fold, pot, risk, river, beats, eq, better, foldEq, called}, see meet(). */
export function aimOf(b) {
  if (b.fold > 0.97 || b.eq === null) return "folds";
  if (b.beats > 0.5 && b.eq >= 0.5) return "value";
  // Later betting included: is the pot won at once more than half of all that this bet wins?
  const now = b.fold * b.pot > (1 - b.fold) * Math.max(0, b.called ?? guess(b));
  if (now && b.better >= 0.25 && b.eq < 0.5) return "bluff";
  if (now && !b.river && b.foldEq >= 0.2 && b.better < 0.5) return "deny"; // on the river nobody can catch up
  if (b.called !== null && !b.river && b.called > b.pot * 1.02) return "wanted";
  return "none";
}

/**
 * {foe, equity, beats, need, kept, raked, later, wins0, ahead, behind, range, bets: [per action or null], check}
 *   bets[i]: fold, fold0 (without the player's cards taken out), raise, need, pot, beats and eq against what stays in,
 *            better: share of the folds that was ahead, foldEq: what the folds would have won, worseFold: share of the
 *            hands the player beats that folds, called: worth in bb when it is not folded to, eqRaise, stay, folds
 */
export async function meet(d) {
  if (d.meet !== undefined) return d.meet;
  const v = node(d);
  if (!v || !d.ev || !d.board?.length || d.proxy || d.multi) return (d.meet = null);
  try {
    return (d.meet = await look(d, v));
  } catch {
    return (d.meet = null);
  }
}
/** What the bet `i` is for with these cards, at any solved decision of two players: a word of aimOf, or null. */
export async function aimAt(tree, v, steps, cards, i) {
  const x = v.at(combo(...cards));
  if (!x?.ev || !Number.isFinite(x.ev[i])) return null;
  const d = { view: v, tree, steps, hero: { cards, seat: -1 }, seats: [], board: v.board, street: v.board.length - 3, pot: v.pot, toCall: 0, acts: v.acts, freq: x.freq, ev: x.ev };
  return (await look(d, v).catch(() => null))?.bets[i]?.aim ?? null;
}
/** A decision only for how often its plays are made: a street that is only practised has no more (tree.js). */
export const seen = (tree, steps) => (tree.peek ? tree.peek(steps) : tree.node(steps));
async function look(d, v) {
  const me = v.player;
  const mine = d.hero.cards;
  const clear = (c) => !COMBOS[c].some((x) => mine.includes(x));
  const open = listed(v.reach[1 - me]);
  const theirs = open.filter(([c]) => clear(c));
  if (!theirs.length) return null;
  const power = strength([...mine, ...d.board]);
  // 1 for a hand that is behind ours now, half for a tie.
  const lose = new Map(open.map(([c]) => [c, (1 + Math.sign(power - strength([...COMBOS[c], ...d.board]))) / 2]));
  const r = await equity({ a: theirs, b: [[combo(...mine), 1]], board: d.board.map(name).join(""), combos: true });
  const their = new Map(r.combos);
  const per = (l, f) => (W(l) > 1e-9 ? sum(l.map(([c, w]) => w * f(c))) / W(l) : null);
  const beats = (l) => per(l, (c) => lose.get(c));
  const eqOf = (l) => per(l, (c) => 1 - (their.get(c) ?? 0.5));
  const child = async (i) => (v.next(i) === "node" && d.tree?.has([...d.steps, i]) ? seen(d.tree, [...d.steps, i]) : null);
  // What this very hand does when its bet or raise is raised: {fold: how often it lets go, vote: 1 a fold is right with all sets of ranges, -1 wrong with all, 0 not known}, or null.
  const answer = async (n, i) => {
    const up = n.acts.map((x, j) => j).filter((j) => isAggro(n.acts[j])).reduce((a, j) => (a < 0 || n.mix[j] > n.mix[a] ? j : a), -1);
    if (up < 0 || n.next(up) !== "node" || !d.tree.has([...d.steps, i, up])) return null;
    const again = await seen(d.tree, [...d.steps, i, up]);
    const x = again.at(combo(...mine));
    const f = foldAt(again);
    return x && f >= 0 ? { fold: x.freq[f], vote: x.agree?.fold || 0 } : null;
  };
  const out = { foe: d.seats.find((s, i) => !s.folded && i !== d.hero.seat)?.name || "The other player", equity: eqOf(theirs), beats: beats(theirs), river: d.street === 3, last: me === 1, bets: [], check: null };
  for (const [i, a] of d.acts.entries()) {
    out.bets[i] = null;
    const n = await child(i);
    if (!n) continue;
    const part = (l, f) => l.map(([c, w]) => [c, w * f(n.at(c)?.freq || [])]).filter((x) => x[1] > 1e-6);
    const up = (q) => sum(n.acts.map((x, j) => (isAggro(x) ? q[j] || 0 : 0)));
    if (!isAggro(a)) {
      const bet = part(theirs, up);
      out.check = { bets: W(bet) / W(theirs), beats: beats(bet) };
      continue;
    }
    const f = foldAt(n);
    if (f < 0) continue;
    const split = (l) => [part(l, (q) => q[f] || 0), part(l, (q) => (q.length ? 1 - q[f] : 0))];
    const [folds, stay] = split(theirs);
    const [f0, s0] = split(open);
    const all = W(folds) + W(stay);
    if (!all) continue;
    const fold = W(folds) / all;
    const risk = a.to - v.bets[me];
    const raise = part(theirs, up);
    const worse = theirs.filter(([c]) => lose.get(c) === 1);
    const b = {
      i, a, fold, fold0: W(f0) / (W(f0) + W(s0)), risk, need: risk / (risk + d.pot), pot: d.pot, river: out.river, size: risk / d.pot, beats: beats(stay), eq: eqOf(stay),
      better: W(folds) ? 1 - beats(folds) : 0, foldEq: W(folds) ? 1 - eqOf(folds) : 0, raise: W(raise) / all, eqRaise: eqOf(raise),
      worseFold: W(worse) ? W(part(worse, (q) => q[f] || 0)) / W(worse) : 0, called: fold < 0.99 ? (d.ev[i] - fold * d.pot) / (1 - fold) : null,
      stay, folds, all0: s0, folds0: f0, up: raise, calls: part(theirs, (q) => sum(n.acts.map((x, j) => (x.t === "c" ? q[j] || 0 : 0)))),
    };
    out.bets[i] = { ...b, aim: aimOf(b), ...(agreed(d) && raise.length && { back: await answer(n, i) }) };
  }
  out.range = d.eq?.range ?? null;
  const c = d.acts.findIndex((a) => a.t === "c");
  if (d.toCall > 0 && c >= 0) {
    const { win, need } = price(d);
    const total = win + d.toCall;
    out.need = need;
    out.raked = d.toCall / (total - Math.min(RAKE.cap / 100, RAKE.pct * total)); // the house takes its share of the final pot
    out.kept = (d.ev[c] + d.toCall) / total;
    out.callEv = d.ev[c];
    out.up = d.acts.some(isAggro);
    out.later = !out.river && Math.min(...d.seats.filter((s) => !s.folded).map((s) => (s === d.seats[d.hero.seat] ? s.stack - d.toCall : s.stack))) > 0.01;
    out.wins0 = beats(open);
    out.ahead = theirs.filter(([x]) => lose.get(x) < 0.5);
    out.behind = theirs.filter(([x]) => lose.get(x) > 0.5);
  }
  out.theirs = theirs;
  out.parts = partsOf(d); // where one play's gain over another comes from, on rivers (why-parts.js)
  // With the hands the player's own cards rule out: all of them, those ahead of the player's hand and those behind it.
  out.open = open;
  out.overOpen = open.filter(([x]) => lose.get(x) < 0.5);
  out.underOpen = open.filter(([x]) => lose.get(x) > 0.5);
  out.wins = eqOf; // what the hand wins against part of the range
  out.worse = (l) => l.filter(([x]) => lose.get(x) > 0.5);
  out.over = (l) => l.filter(([x]) => lose.get(x) < 0.5);
  return out;
}

/* ---------- words ---------- */

const MANY = {
  "no pair": "hands without a pair", "ace high": "ace-high hands", "two overcards": "two overcards", underpair: "pocket pairs", "low pair": "low pairs", "second pair": "second pairs", "top pair": "top pairs",
  overpair: "overpairs", "two pair": "two pairs", trips: "trips", set: "sets", straight: "straights", flush: "flushes", "full house": "full houses", quads: "four of a kind", "straight flush": "straight flushes",
  "board flush": "the flush on the board", "board trips": "the trips on the board", "flush draw": "flush draws", "straight draw": "straight draws", gutshot: "gutshots",
};
/** ", mostly second pairs and flush draws": the one or two kinds that make up more than half of a list, or nothing. */
function mostly(list, board) {
  const by = new Map();
  for (const [c, w] of list) {
    const r = read(COMBOS[c], board);
    const k = (r.group < 2 && r.draws.find((x) => x.k !== "backdoor")?.k) || r.cat;
    by.set(k, (by.get(k) || 0) + w);
  }
  const t = W(list);
  const top = [...by].sort((a, b) => b[1] - a[1]);
  const n = top[0]?.[1] > 0.55 * t ? 1 : (top[0]?.[1] || 0) + (top[1]?.[1] || 0) > 0.55 * t ? 2 : 0;
  return n && top.slice(0, n).every(([k]) => MANY[k]) ? `, mostly ${top.slice(0, n).map(([k]) => MANY[k]).join(" and ")}` : "";
}
const what = (list, board, how) => {
  const t = mostly(list, board).slice(2);
  return t && `${how === "beat" ? "What you beat" : "What is ahead of you"} is ${t}.`;
};
const two = (x) => (Math.abs(x) < 0.005 ? "0" : Math.abs(x).toFixed(2));
const ING = { fold: "folding", check: "checking", call: "calling", raise: "raising" };
const DOES = { fold: "folds", check: "checks", call: "calls" };
const ing = (a) => (a.t === "b" ? "betting" : ING[kindOf(a)]);
const does = (a) => DOES[kindOf(a)] || (a.t === "b" ? "bets" : "raises");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const sized = (b) => (b.a.allin ? "all-in" : b.a.t === "b" ? `${pct(b.size)} of the pot` : `to ${bb(b.a.to)}`);
const theBet = (b) => (b.a.allin ? "going all-in" : b.a.t === "b" ? `a bet of ${pct(b.size)} of the pot` : `a raise to ${bb(b.a.to)}`);

/* ---------- the reason ---------- */

/**
 * Before the river a worse hand that folds gives up its cards to come, so its folding speaks for a bet, unless it hardly had any. Only below this chance of the folded hands is it named
 * as the price of betting a good hand ("chase", "keep", "wait"). On the turns solved ahead (Dec 31) their folding cost money in all 10 of these that could be taken apart, each with under 5%, and brought
 * money in the one with 14%.
 */
export const STAY = 0.1;

export { mainOf };

export const TIP = {
  value: "A bet for value wants a call. Before you bet, name worse hands that call: they should be more than half of what stays in.",
  thin: "You do not need to be sure you are ahead to bet for value. It is enough that a little more than half of the hands that call are worse.",
  raise: "Raise for value when worse hands can still call. If you cannot name any, call.",
  semi: "The best bluffs before the last card can still improve. They win now when the other player folds, and sometimes later when not.",
  deny: "Hands that fold give up their chance to outdraw you. That is worth most when you are ahead now but easy to overtake.",
  neither: "Bet when worse hands call or better hands fold. When neither happens often enough, check.",
  trap: "When the other player will bet worse hands for you, a check can earn more than a bet.",
  chase: "Before you bet a good hand, ask which worse hands stay in. If most of them fold, let them stay by checking.",
  showdown: "Bluff with hands that cannot win any other way. A hand that sometimes wins by checking gives that up when it bets.",
  folds: "A bluff only works when better hands fold. If you cannot name enough of them, check.",
  free: "When you act last, a check sees the next card for free. That is often worth more to a draw than a bet.",
  raised: "A bet can be raised. When that would put you in trouble, a check gets you to the next card for less.",
  later: "Pot odds assume you see every card. When more bets are coming, you need clearly more than the price asks for.",
  implied: "A draw can call for a little less than the price asks, when it can win more bets after it gets there.",
  callOnly: "Raise when worse hands can still call. When a raise leaves mostly better ones, just call.",
  keep: "A good hand does not have to raise. When a raise folds most of the hands you beat, a call keeps them in.",
  worth: "With a very strong hand a fold is not what you want. Ask which choice lets the other player put in more money.",
  weak: "Good bluff raises are hands that are just too weak to call. Hands that can call make more by calling.",
  same: "When two choices are worth the same, take the one that leaves you the easier decisions later. Save your effort for spots where they differ.",
  late: "The solver's choice is still the better one here. We only call a play wrong when it loses enough that other ranges or bet sizes should not change the answer.",
  split: "The solver's choice does better with our ranges. With other good ranges that can change, so do not take a rule from this one.",
  lean: "Where two choices are this close, neither is a mistake you can learn from. Put your effort into spots where one choice is clearly better.",
  unsure: "When a solution is not sure of itself, there is no rule in it to learn. Put your effort into spots where one choice is clearly better.",
  favourite: "A strong draw can be bet like a good hand. It can win at once, and it wins more often than not when it is called.",
  atLast: "Being behind now does not settle it. Ask how often you win by the end against the hands that call.",
  take: "When you are ahead and many hands fold, a bet ends the hand before a bad card can come.",
  noEdge: "Before you bet, do not only ask whether you are ahead now. Ask who calls, and how often you still win by the end.",
  grown: "Before you bet, think one street ahead. Ask whether worse hands still pay when you bet again on the next card.",
  wait: "When the hands that would fold seldom catch up, a free card costs you little. Let them stay, and bet later.",
  noGain: "On the river a bet earns only when worse hands call. When most of them fold, check.",
  evenBluff: "A bluff that only breaks even is not worth making. Keep your bluffs for spots where more hands fold than you need.",
  foldsOnly: "When almost nothing worse can call, a bet has to win by folds. Ask whether enough hands will fold.",
  first: "Acting first on the river, ask what a check leads to. A bet can be better when worse hands would call it but would not bet themselves.",
  few: "On the river, look at both ends of a bet: the better hands that fold and the worse hands that call. Together they can make it pay.",
  raisedLate: "Before you bet a decent hand on the river, ask what a raise would mean. If it mostly beats you, a check is often better.",
  giveUp: "Before you turn a hand into a bluff, ask how often it wins if you just check. The more often, the more folds the bluff needs.",
  evenCalls: "On the river a bet has to be called by clearly more worse hands than better ones. When it is about even, check.",
  clear: "When the price and your hand settle a call by a wide margin, you do not need to know exactly what the other player holds.",
  risk: "The more you put at risk, the more often a bet has to work. Do not bet your whole stack to win a small pot.",
  odd: "Not every choice has a simple reason. Keep to the usual rule, and look at how much the difference is worth.",
};
/** Up to this many more folds a bigger bluff gets "nearly as much done" by the smaller one. */
const NEARLY = 0.07;
/** A bet of this many pots into a pot is a reason by itself. */
const HUGE = 3;
/** "smaller" or "bigger" when most of the bets the solver makes here, with every hand, are on that side of the size `i`; else "". */
function usualSize(d, i, t) {
  const bets = d.acts.map((a, j) => [a, d.view?.mix?.[j] || 0]).filter(([a]) => a.t === t);
  const all = sum(bets.map((x) => x[1]));
  const share = (f) => sum(bets.filter(([a]) => f(a.to)).map((x) => x[1])) / all;
  return !(all >= 0.05) ? "" : share((to) => to < d.acts[i].to) >= 0.6 ? "smaller" : share((to) => to > d.acts[i].to) >= 0.6 ? "bigger" : "";
}

/* ---------- the rule to remember ---------- */

const idOf = (t) => t.replace(/[\d.]+/g, "#").slice(0, 60);
/** The rule that goes with a reason: of those that fit this hand equally well, the one the player has not read for longest. */
export const ruleFor = (d, x) => !d.meet || kindOff(d) ? x.tip : told(d, x.code, rulesFor(d, x))[1];
/** All rules that fit this hand: [[id, text]]. plain.js picks among those that need no figures. */
export const rulesFor = (d, x) => [...(first(d, x) || [[idOf(x.tip), x.tip]]), ...others(d, x)];

/**
 * Betting for value before the river needs a rule of its own. Good hands are often checked there, above all by whoever acts
 * first, so "bet when worse hands call" would be wrong half the time. The shares were counted with test/tutor/carry.mjs.
 */
function first(d, x) {
  const m = d.meet;
  const b = m?.bets[x.top];
  if (!["value", "thin", "raise"].includes(x.code) || !b || m.river) return null;
  const mix = d.view.mix ? sum(d.view.mix.filter((_, i) => isAggro(d.acts[i]))) : 0;
  if (d.toCall > 0) return b.eq < 0.65 ? [["raise early", RAISE_EARLY]] : null; // how far ahead a hand is does not settle whether it raises: about half the time
  if (m.last) return [b.eq >= 0.65 ? ["value last", `Before the river, acting last, bet the hands that stay well ahead when called, with 65% equity or more. Yours has ${pct(b.eq)} then.`]
    : ["value slight", "Before the river, a hand that is only a little ahead when called checks about as often as it bets. Bet more freely the further ahead you are."]];
  return [mix >= 0.5 ? ["value range", `When most of your range bets, your good hands bet with it. Here ${pct(mix)} of it does.`]
    : ["value exception", `Acting first before the river, most hands check, good ones too. Here only ${pct(mix)} of your range bets, so see this bet as the exception.`]];
}

/** More rules that are as true of this hand, by the reason they belong to. */
function others(d, x) {
  const m = d.meet;
  const b = m?.bets[x.top] || m?.bets[x.alt];
  const best = d.acts[x.top];
  const out = [];
  if (!m) return out;
  if (m.need && ["price", "rake"].includes(x.code)) {
    const total = price(d).win + d.toCall;
    out.push(["divide", `The price is what you pay divided by the final pot. Here that is ${bb(d.toCall)} bb out of ${bb(total)} bb, or ${pct(m.need)}.`]);
    if (m.river && x.code === "price") out.push(["count worse", `On the river no card can help any more, so count the hands you beat. They are ${pct(m.beats)} of those that play like this, and you need ${pct(m.need)}.`]);
  }
  if (m.need && ["price", "rake", "same"].includes(x.code) && !isAggro(best) && !isAggro(d.acts[x.alt] || best)) {
    const before = price(d).win - d.toCall;
    if (d.seats[d.hero.seat].bet < 0.01 && before > 0) out.push(["price of a size", `A bet of ${pct(d.toCall / before)} of the pot asks a call to win ${pct(m.need)} of the time. The bigger the bet, the more often you have to win.`]);
    const r = read(d.hero.cards, d.board);
    if (best.t === "f" && r.group >= 2 && m.beats < 0.5) out.push(["what they bet", "A made hand is only worth something against the hands that bet. Before you call, name worse hands that would bet like this."]);
    if (best.t === "c" && m.equity < 0.5 && m.beats >= m.need) out.push(["enough worse", `You do not need the best hand most of the time to call. You need enough worse hands among the bets, here ${pct(m.need)}.`]);
    if (!m.river && r.draws.some((q) => q.k === "flush draw")) out.push(["flush odds", d.street === 1 ? "From the flop a flush draw gets there about 35% of the time by the river, and 19% on the next card alone." : "With one card to come a flush draw gets there about 20% of the time. Hold that against the price."]);
  }
  if (x.code === "same") {
    if (d.freq.filter((f) => f >= 0.15).length > 1) out.push(["mix", "The solver uses both choices here, because they earn about the same. You may use either."]);
    if (m.river && m.need && Math.abs(m.equity - m.need) < 0.03 && !isAggro(best) && !isAggro(d.acts[x.alt] || best)) out.push(["at the price", "When you win about as often as the price asks, calling and folding come to the same."]);
  }
  if (x.code === "none" && x.gap > 0 && x.gap / x.stake < 0.03) out.push(["small gap", `The difference here is ${pct(x.gap / x.stake, 1)} of the pot. Small gaps matter less than getting the clear spots right.`]);
  if (x.code === "neither" && m.beats >= 0.3 && m.beats <= 0.7) out.push(["middle", "Hands in the middle check: too good to bluff with, not good enough to be called by worse."]);
  if (x.code === "callOnly" && m.beats >= 0.3) out.push(["favour", "With a hand in the middle a raise does the other player a favour: " + (m.river ? "worse hands fold and better ones stay." : "worse ones get away cheaply.")]);
  if (x.code === "later") out.push(["next bet", "Before the river you often pay more than once. Before you call this bet, ask what you will do against the next one."]);
  if (x.code === "bluff" && b && best.t === "b" && b.better >= 0.25) out.push(["name folds", `Before you bluff, name better hands that fold. Here they are ${pct(b.better)} of the folds.`]);
  return out;
}
const RAISE_EARLY = "Before the river, a hand that is only a little ahead when called mostly just calls. This raise is one of the exceptions.";

const nameSize = (b) => (b.a.allin ? "Going all-in here" : b.a.t === "b" ? `A bet of ${pct(b.size)} of the pot` : `A raise to ${bb(b.a.to)}`);
const pays = (b) => `When you bluff, compare two numbers: how often they fold and how often they must. ${nameSize(b)} needs folds ${pct(b.need)} of the time if it never wins a call.`;
const callTip = (m) => (m.up && m.equity > m.need + 0.2 && (!m.later || m.kept > m.need + 0.1) ? "Know the price first. When you win far more often than it asks, the only question is whether to raise." : m.equity < 0.5 ? `A call does not have to win most of the time. At this price it has to win ${pct(m.need)}, so ask whether you win that often.` : `Compare how often a call must win with how often you do. Here it must win ${pct(m.need)}${m.later ? ". Leave some room before the river, because more bets can follow." : ", and everything above that is profit."}`);
const foldTip = (m) => `Compare how often a call must win with how often you do. Here it must win ${pct(m.need)}. Below the price, fold${m.later ? ", unless you can win a good deal more after your hand improves." : ", however good the hand looks."}`;

export function because(d, i) {
  const big = deepSay(d, i);
  d = fair(d, i);
  const m = d.meet;
  if (!m || !d.ev) return null;
  const top = mainOf(d);
  const best = d.acts[top];
  const kinds = {};
  d.acts.forEach((a, j) => { const k = kindOf(a); if (kinds[k] === undefined || d.ev[j] > d.ev[kinds[k]]) kinds[k] = j; });
  const took = d.acts[i] || best;
  // What it is compared with: what the player did, or else the next best kind of action.
  // Where only the play is graded and not its size (agree.js), a bet that is fine is weighed at its best size: a big one may cost far more than the betting itself.
  const fine = agreed(d) && isAggro(took) && !isAggro(best) && ((g) => counts(g) && g.score === 100)(grade(d, i));
  const alt = kindOf(took) !== kindOf(best) ? (fine ? kinds[kindOf(took)] : i) : Object.keys(kinds).filter((k) => k !== kindOf(best)).map((k) => kinds[k]).sort((x, y) => d.ev[y] - d.ev[x])[0];
  const stake = Math.max(1, d.toCall > 0 ? price(d).win : d.pot);
  const gap = alt === undefined ? 0 : d.ev[top] - d.ev[alt];
  const tell = margin(d) * stake;
  const o = m.foe;
  const out = (code, lead, tip = TIP[code], extra = "") => ({ code, lead, tip, extra: extra || more(d, m, top, alt, code), top, alt, gap, stake });
  if (alt === undefined) return out("only", "There is no other choice here.", TIP.odd);

  if (isHint(d)) return out("noise", `${HINT_SAY}${figures(m, m.bets[top] || m.bets[alt], o, true)}`, TIP.unsure);
  if (isShut(d)) return out("noise", `${shutSay(d.view)}${figures(m, m.bets[top] || m.bets[alt], o, true)}`, TIP.unsure);
  if (big) return out("noise", big, TIP.unsure);
  const sure = !isLate(d) && byPrice(d);
  if (sure) {
    const lost = kindOf(d.acts[sure.wrong]) === "fold";
    return out("clear", `You win ${pct(sure.equity)} of the time against the hands the solver has for ${o} here, and the price asks for ${pct(sure.need)}. The solver seldom takes this line, so those hands are only roughly known. But if two out of three of the ${lost ? "worse" : "better"} ones were missing, and ${o} had never let go of a ${lost ? "better" : "worse"} one, you would still win ${pct(sure.edge)}.${d.acts.some(isAggro) ? " Whether a raise does better still is not known." : ""}`, TIP.clear);
  }
  if (isLate(d)) return out("noise", agreeSay(d) + figures(m, m.bets[top] || m.bets[alt], o, true), TIP.unsure);
  if (offLine(d)) return out("noise", "There is no sure answer here, because the solver seldom takes this line. So take this answer as uncertain." + figures(m, m.bets[top] || m.bets[alt], o, true), TIP.unsure);
  if (turnDoubt(d)) return out("noise", TURN_SAYS + figures(m, m.bets[top] || m.bets[alt], o, true), TIP.unsure);
  if (unagreed(d, d.acts[i] ? i : top)) return out("noise", AGREE_SAY + figures(m, m.bets[top] || m.bets[alt], o, true), TIP.unsure);
  // Another size of the right idea: say what the size changes.
  if (i !== top && !roughSizes(d) && kindOf(took) === kindOf(best) && (d.ev[top] - d.ev[i]) / stake >= margin(d) && (d.street < 2 || lateSize(d, i).mark === "wrong")) {
    const [x, y] = [m.bets[top], m.bets[i]];
    if (x && y) {
      const big = y.risk > x.risk;
      const wrong = `The right idea at ${((g) => !counts(g) || g.score === 100)(grade(d, i)) ? "another" : "the wrong"} size.`; // one that the solver uses often is graded right, and one without a grade is not called wrong
      const word = `the ${big ? "bigger" : "smaller"} ${best.t === "b" ? "bet" : "raise"}`;
      if (big && x.aim === "value" && y.beats < x.beats - 0.03) return out("size", `${wrong} Against ${word} worse hands are only ${pct(y.beats)} of what stays in, against ${pct(x.beats)}.`, "The bigger the bet, the stronger the hands that call it. Bet as much as worse hands will still pay.");
      if (!big && x.aim === "value") return out("size", `${wrong} Against the bigger ${best.t === "b" ? "bet" : "raise"} worse hands are still ${pct(x.beats)} of what stays in, so the smaller one wins less from them.`, "When enough worse hands also call a bigger bet, make the bigger bet.");
      if (!big && x.aim === "bluff" && y.fold < x.fold - 0.03) return out("size", `${wrong} ${o} folds ${pct(y.fold)} of the time to ${word} and ${pct(x.fold)} to the bigger one.`, "When you want better hands to fold, bet enough to make them.");
      if (big && x.aim === "bluff" && y.fold - x.fold < y.need - x.need) return { ...out("size", `${wrong} The bigger ${best.t === "b" ? "bet" : "raise"} risks ${bb(y.risk - x.risk)} bb more, and ${o} folds ${pct(y.fold)} of the time instead of ${pct(x.fold)}.`, y.fold - x.fold <= NEARLY ? "When a smaller bluff folds out nearly as much, risk less." : "A bigger bluff has to work more often. When it does not get enough more folds for that, risk less."), more: y.fold - x.fold > NEARLY };
      return { usual: usualSize(d, i, best.t), ...out("size", `The right idea at another size. ${cap(sized(x))} is worth ${two(d.ev[top] - d.ev[i])} bb more than ${sized(y)}.`, sizeTip(d, best, d.ev[top], tell, slight(d) * stake)) };
    }
  }
  if (noisy(d, i)) return out("noise", `The solver ${does(best)} most often, yet ${ing(d.acts[alt])} comes out ${two(gap)} bb ahead in the same solution. So take this answer as uncertain.${figures(m, m.bets[top] || m.bets[alt], o, true)}`, TIP.unsure);
  // Folded where raising and calling earn the same: what speaks for the call is what speaks against the fold.
  const call = took.t === "f" && isAggro(best) ? d.acts.findIndex((a) => a.t === "c") : -1;
  const reason = () => { const x = why(); return x.code === "none" && call >= 0 && d.ev[top] - d.ev[call] <= slight(d) * stake ? ((y) => (y.code === "none" ? x : { ...y, top: call }))(calling(d, m, null, out, gap, stake)) : x; };
  const why = () => (isAggro(best) ? betting(d, m, m.bets[top], out, gap, stake, alt) : best.t === "x" ? checking(d, m, m.bets[alt], out, gap, stake, alt)
    : best.t === "f" ? folding(d, m, m.bets[alt], out, slight(d) * stake) : calling(d, m, m.bets[alt], out, gap, stake));
  const none = slight(d, gap > 0 ? alt : undefined);
  const line = gap > 0 && alt === i ? wrongLine(d, i) : margin(d); // the very line of grade(), or the text would call a choice good that is marked an inaccuracy
  const open = byRanges(d, gap / stake, alt) || (alt === i && agreed(d) && grade(d, i).ranges === true); // the grade counts from the play worth most, which by a hair need not be the one made most
  // By a hair the grade can count from another size than `gap` does: what is graded wrong is never called close here.
  const called = (alt === i || fine) && ((g) => counts(g) && g.score < 100)(grade(d, i));
  // Wrong only beside another size of the same idea, which is right: the two kinds of play may still be worth the same, and nothing speaks against that idea.
  const fit = called && m.bets[i] ? d.acts.map((_, j) => j).filter((j) => j !== i && kindOf(d.acts[j]) === kindOf(took) && d.ev[j] > d.ev[i] && m.bets[j] && ((g) => counts(g) && g.score === 100)(grade(d, j))).sort((x, y) => d.ev[y] - d.ev[x])[0] : undefined;
  const late = open && (d.street > 1 || agreed(d)); // too much to call it close
  const short = open ? `${cap(rangesSay(d))} that` : "That is less than this solution can be off";
  if (!called && margin(d) > none && gap / stake < line && Math.abs(gap) / stake >= none && two(gap) !== "0") {
    // The solver has a play here, and its words must not take back what the grade says: no "not sure", but how little the other choice costs.
    const lead = gap > 0 ? `${cap(ing(best))} comes out ${two(gap)} bb ahead of ${ing(d.acts[alt])} here. ${short}, so ${ing(d.acts[alt])} cannot be called a mistake.`
      : `The solver ${does(best)} most often here, while ${ing(d.acts[alt])} comes out ${two(gap)} bb ahead. That is less than this solution can be off, so neither can be called a mistake.`;
    return { ...out("lean", lead + figures(m, m.bets[top] || m.bets[alt], o, true), late ? (d.street > 1 ? TIP.late : TIP.split) : TIP.lean), ...(late && { late }), deep: gap > 0 ? reason() : null };
  }
  if ((!called || fit !== undefined) && gap / stake < margin(d)) {
    const tip = m.river ? "When two choices are worth the same, it does not matter which you took. Save your effort for spots where they differ." : TIP.same;
    const b = m.bets[top] || m.bets[alt];
    const facts = figures(m, b, o);
    return out("same", `${cap(ing(best))} and ${ing(d.acts[alt])} are worth about the same here.${facts}${fit === undefined ? "" : ` But ${theBet(m.bets[fit])} is worth ${two(d.ev[fit] - d.ev[i])} bb more than ${theBet(m.bets[i])}.`}`, tip);
  }

  return reason();
}

/** The figures that go with an answer that is close or uncertain: what a bet meets, or the price and how often the hand wins. `doubt`: where the answer itself is in doubt, nothing is explained by them. */
const figures = (m, b, o, doubt) => b && b.eq !== null ? ` After ${theBet(b)}, ${o} folds ${pct(b.fold)} of the time, and ${pct(b.beats)} of what stays in is worse than your hand.` : m.need ? ` The price asks for ${pct(m.need)}, and your hand ${m.later ? "would win" : "wins"} ${pct(m.equity)} of the time${m.later ? " with no more betting" : ""}.${!doubt && m.later && m.equity > m.need + 0.05 && Math.abs(m.kept - m.need) < 0.02 ? " The bets still to come take away the difference." : ""}` : "";
/** For another size of the right idea: what the idea is worth, next to what the size changes. */
function sizeTip(d, best, now, tell, same) {
  const [e, j] = d.ev.map((x, k) => [x, k]).filter(([, k]) => !isAggro(d.acts[k])).sort((a, b) => b[0] - a[0])[0] || [];
  const verb = best.t === "b" ? "bet" : "raise";
  return `First decide whether to ${verb}, then how much.${now - e > tell ? ` Here ${ing(best)} at the right size is worth ${two(now - e)} bb more than ${ing(d.acts[j])}.` : now - e < same ? ` Here ${ing(best)} and ${ing(d.acts[j] || best)} are close anyway.` : ""}`;
}
const nothing = (out, what, gap, stake, why) => out("none", `The solver prefers ${what}, by ${pct(gap / stake, gap / stake < 0.1 ? 1 : 0)} of the pot, and no single reason stands out${why ? `: ${why}` : ""}.`, TIP.odd);

function betting(d, m, b, out, gap, stake, alt) {
  const o = m.foe;
  const raise = d.toCall > 0;
  const verb = raise ? "raise" : "bet";
  const free = d.acts[alt].t;
  if (!b) return nothing(out, `a ${verb}`, gap, stake, "");
  if (b.aim === "folds") return out("bluff", `${o} folds almost every time, so a bet wins the pot at once.`, m.equity > 0.5 ? "When the other player can hardly hold anything good, a bet ends the hand while you are ahead." : pays(b));
  if (b.aim === "value") {
    const lead = `A ${verb} here is for value: ${pct(b.beats)} of the hands that stay in are worse than yours${mostly(m.worse(b.stay), d.board)}.`;
    return out(raise ? "raise" : b.beats < 0.62 ? "thin" : "value", lead);
  }
  if (b.aim === "bluff") {
    const what = `${o} folds ${pct(b.fold)} of the time, and ${pct(b.better)} of those hands were better than yours`;
    const weak = raise && free === "c" && m.callEv < 0.01 * stake;
    // A hand that still draws is no pure bluff, however seldom it gets there.
    if (m.river || (b.eq < 0.2 && !(b.eq >= 0.1 && draws(d)))) return out("bluff", `A ${verb} here is a bluff: ${what}. When it does not fold, you win only ${pct(b.eq)}.`, weak ? TIP.weak : pays(b));
    return out("semi", `A ${verb} here is a bluff that can still improve: ${what}. When it stays in, you still win ${pct(b.eq)}.`);
  }
  if (b.aim === "deny") return out("deny", `A ${verb} here is to end it now: the hands that fold would still have won ${pct(b.foldEq)} of the time.`, m.beats > 0.5 ? TIP.deny : "Hands that fold give up their chance to beat you. The more chance they had, the more a bet wins by folding them out.");
  if (b.aim === "wanted") return out("wanted", `You do not mind a call: when ${o} stays in, your hand is worth ${bb(b.called)} bb with the later betting counted, more than the ${bb(d.pot)} bb it wins from a fold.`, "Before the river, count what you can still win later, not only who is ahead now.");
  if (!m.river && b.beats < 0.5 && b.eq >= 0.5) return out("favourite", `You are behind most of the hands that stay in, yet by the end you win ${pct(b.eq)} of the time against them. So a ${verb} builds a pot that you win more often than not.`, read(d.hero.cards, d.board).draws.some((x) => x.k !== "backdoor") ? TIP.favourite : TIP.atLast);
  if (!m.river && b.better >= 0.25 && b.fold >= 0.15 && b.eq >= 0.3 && b.eq < 0.5) return out("twoWays", `A ${verb} here can win in two ways: ${o} folds ${pct(b.fold)} of the time, and ${pct(b.better)} of those hands were better than yours. When it stays in, you still win ${pct(b.eq)}.`, TIP.semi);
  // What the folds give up is worth more than the whole difference.
  if (!m.river && m.beats >= 0.5 && b.fold >= 0.3 && b.foldEq >= 0.08 && b.fold * b.foldEq * (d.pot / stake) > gap / stake) return out("take", `You are ahead now, and a ${verb} ends the hand: ${o} folds ${pct(b.fold)} of the time, and those hands would still have won ${pct(b.foldEq)} of the time.`);
  const good = helps(d, m, b);
  if (good === "first") return out("first", `After a check ${o} bets ${pct(m.check.bets)} of the time, and only ${pct(m.check.beats)} of those hands are worse than yours. Of the hands that stay in after your bet it is ${pct(b.beats)}.`);
  if (good === "few") return out("few", `Only ${pct(b.beats)} of what stays in is worse than your hand, but ${pct(b.better)} of what folds is better. What those folds win is more than what the calls lose.`);
  return nothing(out, `a ${verb}`, gap, stake, `${pct(b.beats)} of what stays in is worse than your hand, and ${pct(b.better)} of what folds is better`);
}

const draws = (d) => read(d.hero.cards, d.board).draws.some((x) => x.k !== "backdoor");
const trap = (m, o, out) => out("trap", `Let ${o} bet: after a check it bets ${pct(m.check.bets)} of the time, and ${pct(m.check.beats)} of those hands are worse than yours.`);
function checking(d, m, b, out, gap, stake, alt) {
  const o = m.foe;
  // A stack bet into a small pot: how it is answered may not be in the solution, but what it risks is reason enough.
  const risk = d.acts[alt].to - (d.view?.bets?.[m.last ? 1 : 0] ?? 0);
  if (risk >= HUGE * d.pot && m.beats < 0.85 && (!b || b.eq === null)) return out("risk", `${d.acts[alt].allin ? "Going all-in" : "This bet"} risks ${bb(risk)} bb to win ${bb(d.pot)} bb. If it never wins a call, it has to win the pot at once ${pct(risk / (risk + d.pot))} of the time.`);
  if (!b || b.eq === null) return m.check && m.check.bets >= 0.3 && m.check.beats > 0.5 && m.beats >= 0.6 ? trap(m, o, out) : nothing(out, "a check", gap, stake, "");
  const draw = !m.river && draws(d);
  const made = read(d.hero.cards, d.board).group >= 2;
  const bluff = b.beats < 0.3 && b.eq < 0.35; // with more than that when it is called, the bet is no bluff
  const size = theBet(b);
  if (b.aim === "value") {
    if (m.check && m.check.bets >= 0.3 && m.check.beats > 0.5) return trap(m, o, out);
    if (!m.river && b.worseFold >= 0.5 && b.foldEq < STAY) return out("chase", `After ${size}, ${pct(b.worseFold)} of the hands you beat would fold.`);
  }
  const now = Math.max(...d.ev.filter((_, i) => d.acts[i].t === "x"));
  if (b.aim === "value" && now > 1.03 * d.pot && b.fold >= 0.2) return out("worth", `When ${o} folds you win the ${bb(d.pot)} bb in the middle, but this hand is worth ${bb(now)} bb by checking. After ${size}, ${o} folds ${pct(b.fold)} of the time.`, TIP.worth);
  const neither = () => out("neither", `A bet does little for this hand: ${pct(1 - b.better)} of the hands that fold are already worse, and ${pct(1 - b.beats)} of those that stay in are better.`);
  if (b.beats < 0.5 && b.better < 0.25 && m.beats >= 0.3) return neither();
  // On the river a hand that is ahead more often than not is no bluff: what it runs into is the reason, not that it gives up a showdown.
  if (m.river && b.aim !== "value" && m.beats >= 0.5 && b.beats < 0.5 && b.better < 0.5) return neither();
  // With nothing and no draw, being raised costs little. That too few hands fold is what speaks against the bet.
  if (!m.river && !draw && !made && b.aim !== "value" && m.beats < 0.4 && b.beats < 0.35 && b.eq < 0.35 && b.fold < b.need - 0.03) return out("folds", `A bluff would fail too often: ${o} folds ${pct(b.fold)} of the time, and ${size} needs ${pct(b.need)}.`);
  if (made && m.beats >= 0.4 && b.beats < 0.5 && b.better < 0.5 && b.fold < b.need - 0.01 && (m.river || b.eq < 0.25)) return neither();
  if (b.aim !== "value" && (m.river ? bluff : b.eq < 0.25) && b.fold < b.need - 0.01) return out("folds", `A bluff would fail too often: ${o} folds ${pct(b.fold)} of the time, and ${size} needs ${pct(b.need)}.`);
  if (b.raise >= 0.1 && b.eqRaise !== null && b.eqRaise < 0.4 && !m.river) {
    if (draw && m.last) return out("free", `A check takes the next card for free. After ${size}, ${o} would raise ${pct(b.raise)} of the time.`);
    return out("raised", `After ${size}, ${o} raises ${pct(b.raise)} of the time, and against those hands you win only ${pct(b.eqRaise)}.`);
  }
  if (m.river && m.last && m.equity >= 0.1 && m.beats < 0.5 && b.aim !== "value" && bluff) return out("showdown", `Checking wins ${pct(m.equity)} of the time without risk. A bluff would give that up: when it does not fold, you win only ${pct(b.eq)}.`);
  if (draw && m.last) return out("free", `A check takes the next card for free. After ${size}, ${o} folds only ${pct(b.fold)} of the time.`);
  if (b.beats < 0.5 && b.better < 0.5) return neither();
  if (!m.river && b.beats >= 0.5 && b.eq < 0.5 && b.better < 0.25) return out("noEdge", `You are ahead of ${pct(b.beats)} of the hands that call ${size}, but by the end you win only ${pct(b.eq)} against them. And ${pct(1 - b.better)} of the hands that fold are already worse.`);
  if (!m.river && b.raise >= 0.25 && b.eqRaise !== null && b.eqRaise < 0.5) return out("raisedOften", `After ${size}, ${o} raises ${pct(b.raise)} of the time, and against those hands you win less than half the time, ${pct(b.eqRaise)}.`, TIP.raised);
  if (!m.river && b.beats >= 0.5 && b.foldEq < STAY && b.worseFold >= 0.35) return out("wait", `There is no hurry: ${pct(b.worseFold)} of the hands you beat would fold to ${size}, and the hands that fold would have won only ${pct(b.foldEq)} of the time.`);
  if (m.river && m.last && m.beats >= 0.3 && b.worseFold >= 0.5 && b.beats <= 0.6) return out("noGain", `After ${size}, ${pct(b.worseFold)} of the hands you beat would fold, and ${pct(1 - b.beats)} of those that call are better than yours.`);
  if (m.river && b.beats < 0.1 && b.fold < b.need + 0.02 && d.ev[b.i] < 0.01 * stake) return out("evenBluff", `A bluff would only just break even: ${size} needs ${pct(b.need)} folds, and ${o} folds ${pct(b.fold)} of the time.`);
  if (!m.river && b.beats < 0.1 && (b.eq ?? 0) < 0.25 && b.fold < b.need + 0.02) return out("foldsOnly", `Almost nothing worse than your hand calls ${size}, so it has to win by folds: it needs ${pct(b.need)} of them, and ${o} folds ${pct(b.fold)} of the time.`);
  // The calls alone would pay for the bet, so on the river only the raises can make it worse than a check.
  if (m.river && b.raise >= 0.1 && b.eqRaise < 0.4 && m.wins(b.calls) >= 0.5) return out("raised", `After ${size}, ${o} raises ${pct(b.raise)} of the time, and against those hands you win only ${pct(b.eqRaise)}.`, TIP.raisedLate);
  if (m.river && !m.last && b.aim !== "value" && bluff && m.equity >= 0.1 && m.beats < 0.5 && now > 0.02 * d.pot) return out("showdown", `Your hand beats ${pct(m.equity)} of what ${o} holds, so it can win without a bet. A bluff would give that up: when it does not fold, you win only ${pct(b.eq)}.`);
  if (m.river && Math.abs(b.beats - 0.5) <= 0.06 && b.better < 0.25) return out("evenCalls", `After ${size}, ${pct(b.beats)} of what stays in is worse than your hand and ${pct(1 - b.beats)} is better, so a bet earns next to nothing.`);
  // Before the river: the folds only just pay, and the hand has more to lose by being called than it wins by them.
  if (!m.river && b.aim !== "value" && m.equity >= 0.2 && b.eq <= 0.6 * m.equity && b.eq < 0.3 && b.fold >= b.need - 0.05 && b.fold < b.need + 0.08) return out("giveUp", `After ${size}, ${o} folds ${pct(b.fold)} of the time, and the bet needs ${pct(b.need)} if it never wins a call. When it is called you win only ${pct(b.eq)} of the time, against ${pct(m.equity)} with no more betting.`);
  const grown = grows(d, m, b);
  if (grown) return out("grown", `After ${size} worse hands do call, but the pot is bigger then and more bets follow. Your hand would win ${pct(b.eq)} of that pot by its chances, and gets ${pct(grown.got)}.`, TIP.grown);
  return nothing(out, "a check", gap, stake, `after ${size}, ${o} folds ${pct(b.fold)} of the time, and ${pct(b.beats)} of what stays in is worse than your hand`);
}

/**
 * A bet that worse hands call, and that a check still beats, because of what comes after the call. Exact sums: with no more betting after either choice the bet would earn more,
 * and as the solver plays on it earns less. {got}: the share of the pot with both bets in it that the hand keeps when it is not folded to. null where that is not what decides.
 */
const KEEPS = 0.88; // the house's cut alone takes up to a twentieth
export function grows(d, m, b) {
  if (!b || m.river || b.a.t !== "b" || b.a.allin || b.eq === null || b.called === null || b.beats < 0.5 || b.eq < 0.5 || read(d.hero.cards, d.board).group < 2) return null;
  const after = d.pot + 2 * b.risk;
  const got = (b.called + b.risk) / after;
  return got <= KEEPS * b.eq && b.fold * d.pot + (1 - b.fold) * (b.eq * after - b.risk) > m.equity * d.pot ? { got } : null;
}

const asks = (m) => `the price asks for ${pct(m.need)}`;
function folding(d, m, b, out, tell) {
  const o = m.foe;
  // Against a raise as the only other choice worth naming, the call still is the question.
  if (m.need === undefined) return nothing(out, "a fold", 0, 1, "");
  const won = pct(m.equity);
  if (b && b.eq !== null && m.callEv >= -tell) return out("raiseCosts", `Folding and calling are close here, and a raise is what costs you. After ${theBet(b)}, ${o} folds ${pct(b.fold)} of the time, and ${pct(b.beats)} of what stays in is worse than your hand.`, b.beats > 0.5 ? TIP.odd : TIP.callOnly);
  // The same where it is not known what a raise meets: all that can be said is that the call is not what costs.
  if (!b && m.callEv >= -tell) return out("raiseCosts", "Folding and calling are close here, and a raise is what costs you.", TIP.odd);
  if (m.equity < m.need) return out("price", `You ${m.later ? "would win" : "win"} ${won} of the time${m.later ? " with no more betting" : ""}, and ${asks(m)}. ${what(m.ahead, d.board, "ahead of") || `${pct(1 - m.beats)} of ${o}'s hands are ahead of you now.`}`, foldTip(m));
  if (!m.later) return m.equity < m.raked ? out("rake", `You win ${won} of the time, and ${asks(m)}. The house takes its share of the pot, and that makes a call lose a little.`, "When a call only just breaks even, the rake makes it a fold.") : nothing(out, "a fold", -m.callEv, d.pot, "");
  return out("later", `With no more betting you would win ${won} of the time, ${won === pct(m.need) ? "which is what the price asks for" : `and ${asks(m)}`}. But more bets are coming: with those counted, a call gets back only ${pct(Math.max(0, m.kept))} of the pot.`);
}

function calling(d, m, b, out, gap, stake) {
  const o = m.foe;
  const won = pct(m.equity);
  const raising = b && b.eq !== null; // compared with a raise, not with a fold
  if (raising) {
    // Where the hands that fold could still have won, letting them stay is no gain: it is what stays in that speaks against the raise.
    if (!m.river && b.beats >= 0.5 && b.eq < 0.5 && b.foldEq >= 0.15) return out("raiseNoEdge", `You are ahead of ${pct(b.beats)} of the hands that stay in after a raise, but by the end you win only ${pct(b.eq)} against them. A call keeps the pot smaller.`, TIP.noEdge);
    if (b.beats < 0.5 && b.better < 0.5) return out("callOnly", `A raise would keep the wrong hands in: ${pct(1 - b.beats)} of what stays is better than yours. A call also keeps in the worse ones${mostly(m.behind, d.board)}.`);
    if (b.worseFold >= 0.5 && m.beats > 0.5 && (m.river || b.foldEq < STAY)) return out("keep", `A raise would fold out ${pct(b.worseFold)} of the hands you beat. A call keeps them in.`);
    if (m.callEv > 1.03 * d.pot && b.fold >= 0.2) return out("worth", `When ${o} folds to a raise you win the ${bb(d.pot)} bb in the middle, but this hand is worth ${bb(m.callEv)} bb by calling. A raise would make it fold ${pct(b.fold)} of the time.`, TIP.worth);
    if (b.fold < b.need && b.aim !== "value") return out("folds", `A raise would need folds ${pct(b.need)} of the time if it never wins a call, and ${o} folds ${pct(b.fold)}. For a call ${asks(m)}, and you ${m.later ? "would win" : "win"} ${won}${m.later ? " with no more betting" : ""}.`, "A bluff raise costs more than a call and needs more folds. When the price is good enough, call.");
    if (b.aim === "bluff" && m.callEv > 0.02 * stake) return out("bluffRaise", `A raise would turn this hand into a bluff: only ${pct(b.beats)} of what stays in would be worse. A call is already worth ${bb(m.callEv)} bb.`, TIP.weak);
    if (!m.river && b.beats >= 0.5 && b.eq < 0.5) return out("raiseNoEdge", `You are ahead of ${pct(b.beats)} of the hands that stay in after a raise, but by the end you win only ${pct(b.eq)} against them. A call keeps the pot smaller.`, TIP.noEdge);
    if (!m.river && b.beats >= 0.5 && b.foldEq < STAY && b.worseFold >= 0.35) return out("waitCall", `There is no hurry to raise: ${pct(b.worseFold)} of the hands you beat would fold, and the hands that fold would have won only ${pct(b.foldEq)} of the time.`, TIP.wait);
    return nothing(out, "a call", gap, stake, `${pct(b.beats)} of what stays in against a raise is worse than your hand`);
  }
  if (!m.later && m.equity < m.need) return nothing(out, "a call", gap, stake, `you win ${won} of the time, and ${asks(m)}`);
  if (!m.later) return out("price", `You win ${won} of the time, and ${asks(m)}.${m.beats < 0.75 && what(m.behind, d.board, "beat") ? ` ${what(m.behind, d.board, "beat")}` : ""}`, callTip(m));
  if (m.equity < m.need && m.kept > m.need) return out("implied", `With no more betting you would win ${won} of the time, ${won === pct(m.need) ? "just short of what the price asks for" : `a little less than the ${pct(m.need)} the price asks for`}. What you can still win on later streets makes up for it.`, read(d.hero.cards, d.board).draws.some((x) => x.k !== "backdoor") ? TIP.implied : "Before the river the price is not everything. A hand that can win more later may call with a little less.");
  return out("price", `With no more betting you would win ${won} of the time, and ${asks(m)}. With later bets counted, a call still gets back ${pct(m.kept)} of the pot${m.kept > m.need + 0.01 ? ", more than it puts in" : ""}.`, callTip(m));
}

/** One more thing worth knowing, when there is one: what the player's own cards change, or how the whole range plays. */
function more(d, m, top, alt, code) {
  const o = m.foe;
  const b = m.bets[top] || m.bets[alt];
  const best = d.acts[top];
  if (["size", "noise", "lean", "only"].includes(code)) return "";
  if (b && b.aim !== "value" && (isAggro(best) || best.t === "x")) {
    const x = b.fold - b.fold0;
    if (x >= WORTH && isAggro(best) && b.aim === "bluff") return `Your own cards help: you hold cards that ${o} would need to call, so it folds ${pct(b.fold)} of the time instead of ${pct(b.fold0)}.`;
    if (x <= -WORTH && best.t === "x" && code === "folds") return `Your own cards hurt a bluff: you hold cards of hands that would fold, so ${o} folds ${pct(b.fold)} of the time instead of ${pct(b.fold0)}.`;
  }
  if (m.need !== undefined && !m.later && (best.t === "f" || best.t === "c") && !(isAggro(d.acts[alt]))) {
    const x = m.beats - m.wins0;
    if (Math.abs(x) >= WORTH && x > 0 === (best.t === "c")) return x > 0 ? `Your own cards help: they take away some of the hands that beat you, so you win ${pct(m.beats)} of the time instead of ${pct(m.wins0)}.` : `Your own cards hurt here: they take away some of the hands you beat, so you win ${pct(m.beats)} of the time instead of ${pct(m.wins0)}.`;
  }
  if (b && isAggro(best) && b.aim === "value" && b.foldEq >= 0.25 && b.fold >= 0.2) return `The hands that fold would still have won ${pct(b.foldEq)} of the time, so folds help you too.`;
  const v = d.view;
  if (!(d.toCall > 0) && v?.mix && m.range !== null) {
    const bets = sum(v.mix.filter((_, i) => isAggro(v.acts[i])));
    if (bets <= 0.15 && best.t === "x" && m.range < 0.48) return `Nearly your whole range checks here, ${pct(1 - bets)} of it. ${o}'s range is the stronger one, with ${pct(1 - m.range)} equity.`;
    if (bets >= 0.7 && isAggro(best) && m.range > 0.52) return `Most of your range bets here, ${pct(bets)} of it. It is the stronger range, with ${pct(m.range)} equity.`;
  }
  return "";
}
