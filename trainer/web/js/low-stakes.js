// "At low stakes": what to do differently with this very hand against the players one usually meets there. A judgement, not a solver result.
//
//   await meetLow(d)        looks up what the advice needs (after rangeEquity(d)); kept as d.low, null where there is nothing to go by
//   lowStakes(d, i, opt)    -> {rule, text, same, wrong} or null, for the action i the player took. It never touches the grade.
//   lowLines(d, i, opt)     the same as facts for Claude, with the assumptions
//   factsOf(d), adviceOf(f) the hand in figures, and the advice that follows from them: {rule, from, to, say, because, same}
//
// The assumptions stand in ../../LOW-STAKES.md with what speaks for each, and with how often each rule pointed the right way when the
// opponent was held to them (test/tutor/low-measure.mjs). A rule that did not is not in here. Nothing here is a measured fact about
// real players, so every sentence about them says "often", "usually" or "rarely", and none has a number.
import { CLASS, COMBOS, className, classOf, combo, read } from "./cards.js";
import { recordOf } from "./bb-exact.js";
import { closeness, openOf } from "./close-opens.js";
import { equity, preflop } from "./engine.js";
import { counts, doubtful, grade, isAggro, kindOf, mainOf, outOfOrder, readPreKey } from "./model.js";
import { fourBet, own, threeBet } from "./plain.js";
import { meets, table } from "./plain-multi.js";
import { preOpt } from "./seats.js";
import { settings } from "./settings.js";
import { sum } from "./util.js";
import { PLAYERS } from "./low-players.js";

export { PLAYERS };

export const JUDGEMENT = "How low-stakes players usually play is a judgement, not a solver result. Your grade does not depend on it.";
/** How far the assumptions go where a hand is held against them: how many of the folds with a pair or a draw become calls, and of the others, and what is left of bluffs and of light raises. */
export const LEAN = { folds: 0.5, air: 0.15, bluffs: 0.5, light: 0.4 };

const W = (l) => sum(l.map((x) => x[1]));
const pc = (x) => (x === null || x === undefined ? null : Math.round(x * 1000) / 1000);
const PAIRS = new Set(["underpair", "low pair", "second pair", "top pair", "overpair"]); // "worse pairs" is said of these, not of two pair or a straight
export const paired = (r) => r.group >= 2 || r.draws.some((x) => x.k !== "backdoor");
/** Has the player hidden this part? */
export const isOff = () => settings().lowStakes === false;
export const isLive = (s = settings()) => /^live /.test(s.stakes || "");
/** From this share of the pot on a bet on the turn or river is a big one. */
const BIG = 0.6;

/* ---------- the hand in figures ---------- */

export const factsOf = (d) => (d.multi ? crowdOf(d) : d.street ? postOf(d) : preOf(d));

function postOf(d) {
  const m = d.meet;
  if (!m || !d.ev) return null;
  const r = read(d.hero.cards, d.board);
  const seen = new Map();
  const look = (c) => seen.get(c) || (seen.set(c, read(COMBOS[c], d.board)), seen.get(c));
  const put = d.seats[d.hero.seat].bet;
  const f = {
    street: d.street, group: r.group, cat: r.cat, trips: d.board.some((c) => d.board.filter((x) => c >> 2 === x >> 2).length > 2), draw: r.draws.find((x) => x.k !== "backdoor")?.k || "", main: mainOf(d), facing: d.toCall > 0, raised: put > 0.01, beats: pc(m.beats), equity: pc(m.equity), pot: d.pot,
    acts: d.acts.map((a) => ({ k: kindOf(a), t: a.t, size: a.to ? pc((a.to - put) / d.pot) : 0, allin: !!a.allin })), ev: d.ev.map(pc), freq: d.freq.map(pc), mix: d.view.mix.map(pc), own: own(d)[0],
  };
  if (f.facing) {
    f.size = pc(d.toCall / Math.max(d.pot - d.toCall - put, 0.01));
    const left = f.raised ? (c) => (look(c).group < 5 ? LEAN.light : 1) : (c) => (look(c).group < 2 ? LEAN.bluffs : 1);
    const l = m.theirs.map(([c, w]) => [c, w * left(c)]);
    Object.assign(f, { need: pc(m.need), kept: pc(m.kept), later: m.later, beats2: pc(W(m.worse(l)) / W(l)), equity2: pc(m.wins(l)) });
    // A flop of a 3-bet or 4-bet pot, the other player raised last: what is left of the hand where such a raise is mostly a big pair or a strong ace.
    const p = threeBet(d) || fourBet(d);
    if (p?.four && !p.mine) f.four = true;
    if (p && !p.mine) f.tight = pc(m.wins(m.theirs.map(([c, w]) => [c, TIGHT[p.four ? "four" : "three"].includes(className(classOf(...COMBOS[c]))) ? w : w * LEAN.light])));
  }
  // What the hand wins against a raise by somebody who seldom raises light.
  const raisedBy = (b) => { const l = (b.up || []).map(([c, w]) => [c, w * (look(c).group < 5 ? LEAN.light : 1)]); return W(l) > 1e-6 ? pc(m.wins(l)) : null; };
  f.bets = m.bets.map((b) => {
    if (!b || b.eq === null) return null;
    const more = b.folds.map(([c, w]) => [c, w * (paired(look(c)) ? LEAN.folds : LEAN.air)]);
    const stay = [...b.stay, ...more];
    const worse = m.worse(stay);
    return { i: b.i, size: pc(b.size), aim: b.aim, beats: pc(b.beats), eq: pc(b.eq), fold: pc(b.fold), need: pc(b.need), better: pc(b.better), wide: pc(W(worse) / W(stay)), wideEq: pc(m.wins(stay)), up: pc(b.raise), upEq: pc(b.eqRaise), upEq2: raisedBy(b), pairs: W(worse.filter(([c]) => PAIRS.has(look(c).cat))) >= 0.5 * W(worse) };
  });
  return f;
}

function preOf(d) {
  const m = d.meet;
  const x = d.low?.pre;
  if (!m?.pre || !x) return null;
  const up = (d.line || []).filter((t) => /^[ra]/.test(t));
  const r = m.raise;
  return {
    street: 0, hand: className(classOf(...d.hero.cards)), main: mainOf(d), acts: d.acts.map((a) => ({ k: kindOf(a), t: a.t, allin: !!a.allin })), freq: d.freq.map(pc), ups: up.length, limps: d.line.some((t, j) => t === "c" && !d.line.slice(0, j).some((y) => /^[ra]/.test(y))),
    first: m.first, need: pc(m.need), called: pc(r?.eq), folds: pc(r?.fold), pays: pc(r?.need), opener: d.line.some((t, j) => /^r/.test(t) && j < d.line.length - d.seats.length + 1), ...x,
  };
}

function crowdOf(d) {
  if (doubtful(d, mainOf(d))) return null; // the solution itself cannot tell the choices apart
  const t = table(d);
  const top = d.ev.indexOf(Math.max(...d.ev));
  const bet = isAggro(d.acts[top]) ? meets(d, top) : null;
  const r = read(d.hero.cards, d.board);
  return { multi: true, street: d.street, foes: t.foes.length, ahead: pc(t.ahead), group: r.group, cat: r.cat, main: top, facing: d.toCall > 0, pot: d.pot, size: pc(d.toCall / Math.max(d.pot - d.toCall, 0.01)), acts: d.acts.map((a) => ({ k: kindOf(a), t: a.t })), freq: d.freq.map(pc), ev: d.ev.map(pc), called: pc(bet?.called), worse: pc(bet?.worse), better: pc(bet?.better), own: own(d)[0] };
}

/* ---------- before the flop: what the charts say about a bigger raise, and what is left against a tight one ---------- */

const RANK = "23456789TJQKA";
const top = (list) => COMBOS.map((x, c) => [c, x]).filter(([, x]) => list.includes(className(classOf(...x)))).map(([c]) => [c, 1]);
/** Whom one meets when somebody reraises rarely, and when somebody reraises that once more. */
export const TIGHT = { three: ["AA", "KK", "QQ", "JJ", "AKs", "AKo", "AQs"], four: ["AA", "KK", "QQ", "AKs", "AKo"] };
/** First in: the hands that win with loose callers behind as well. A light open (`light`) is worth less than such callers cost: below 0.06 bb on the button, 0.08 before it. */
const STRONG = ["AA", "KK", "QQ", "JJ", "AKs", "AKo", "AQs"];
export const LARGE = 4.2; // the bigger open the charts were trained on

/** Everything adviceOf() needs that has to be looked up. */
export async function meetLow(d) {
  if (d.low !== undefined) return d.low;
  if (d.street || d.multi || !d.meet?.pre || !Array.isArray(d.line)) return (d.low = d.meet || d.multi ? {} : null);
  try {
    const k = classOf(...d.hero.cards);
    const read_ = readPreKey(d.key) || {};
    const deep = !read_.stacks && (read_.stack || 100) >= 100;
    const opt = read_.stacks ? { stacks: read_.stacks } : preOpt(read_.stack || 100, d.seats.length);
    const ups = d.line.filter((t) => /^[ra]/.test(t));
    const pre = { live: isLive(), big: isLive() && settings().opens > 0, /* they open bigger at this table: said by the player, not taken for granted */ play: null, tight: null, light: false, callPays: recordOf(d)?.mark === "call" }; // the big blind: a call was measured to be worth more than a fold
    const plays = (pf) => {
      const f = pf.acts?.findIndex((a) => a.t === "f") ?? -1;
      const q = pf.grid?.[k];
      return pf.over || !pf.known || f < 0 || !q || outOfOrder(pf, k) !== null ? null : 1 - q[f] / (sum(q) || 1);
    };
    const o = openOf(d); // first in: what the open is worth, where it was measured
    if (o && o.side === "raise" && ["lean", "even"].includes(o.how)) pre.light = o.value < (d.seats.length - 1 - d.line.length > 2 ? 0.08 : 0.06);
    if (deep && ups.length === 1 && !d.line.includes("c") && parseFloat(ups[0].slice(1)) < 3.6) pre.play = pc(plays(await preflop(d.line.map((t) => (t === ups[0] ? "r" + LARGE : t)), opt)));
    if (ups.length === 2 || ups.length === 3) {
      const free = top(TIGHT[ups.length === 2 ? "three" : "four"]).filter(([c]) => !COMBOS[c].some((x) => d.hero.cards.includes(x)));
      pre.tight = pc((await equity({ a: [[combo(...d.hero.cards), 1]], b: free })).equity);
    }
    return (d.low = { pre });
  } catch {
    return (d.low = null);
  }
}

/* ---------- the advice ---------- */

const STREET = ["", "flop", "turn", "river"];
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const best = (f, k) => f.acts.reduce((m, a, j) => (a.k === k && (m < 0 || (f.ev || f.freq)[j] > (f.ev || f.freq)[m]) ? j : m), -1);
/** The first words where the players change nothing: what their habit does to the same play, never only that it stays. */
const KEEP = { more: "The same play, and it earns more.", why: "The same play, for one more reason.", fold: "An even clearer fold.", closer: "Still a call, but a closer one.", call: "Still a call.", check: "Even more of a check." };
const CHANGES = 0.01; // by this much the chance to win has to fall before a fold gets clearer or a call closer

/**
 * {rule, from, to, say, because, same}: `from` what the solver mainly does, `to` what is better against them (the same index where nothing
 * changes), `because` the names of the assumptions it rests on. Null where the hand gives no ground for a word.
 */
export const adviceOf = (f) => (!f ? null : f.multi ? crowdAdvice(f) : f.street ? postAdvice(f) : preAdvice(f));

function postAdvice(f) {
  const main = f.acts[f.main];
  const is = (rule, to, because, say, more) => ({ rule, from: f.main, to, because, say, ...more });
  const same = (rule, because, lead, say, more) => is(rule, f.main, because, `${KEEP[lead]} ${say}`, { same: true, lead: KEEP[lead], ...more });
  const known = (b) => b && f.mix[b.i] >= 0.02; // what hardly any hand does has no answer worth the name in the solution
  const bets = f.bets.filter(known);
  const mine = f.bets[f.main];
  const act = f.facing ? "raise" : "bet";
  const who = (b) => (b.pairs ? "worse pairs" : "worse hands");
  // A bet with one pair on the river, and what to do when it gets raised: only where that is another answer than against good players, whose raise the hand could still call.
  const after = (b) => (f.street === 3 && !f.facing && f.group < 5 && b.up >= 0.05 && b.upEq >= 0.28 && b.upEq2 !== null && b.upEq2 < 0.2 ? { then: "If they raise, fold: a river raise here is rarely a bluff.", because: ["calls", "strong"] } : {});
  if (main.k === "raise" && mine) {
    if (mine.aim === "value") {
      // The next size up, as long as enough of what then calls is worse.
      const up = bets.filter((b) => b.size > mine.size * 1.2 && b.wide >= 0.58).sort((a, b) => a.size - b.size)[0];
      if (up) return is("bigger", up.i, ["calls"], `${cap(act)} bigger with ${f.own}. Players here often call too much with ${who(up)}, so make them pay.`, after(up));
      return mine.wide >= 0.7 ? same("value", ["calls"], "more", `Players here often call too much with ${who(mine)}.`, after(mine)) : null;
    }
    // A small turn bet with a hand that can still improve loses little by the calls: no word on those.
    if (mine.aim === "bluff" && mine.wideEq < 0.3 && !(f.street === 2 && mine.size <= 0.5 && mine.wideEq >= 0.1)) {
      const to = f.facing ? (f.ev[best(f, "call")] > 0 ? best(f, "call") : best(f, "fold")) : best(f, "check");
      // A bluff that earns the solver a lot is not given up on a guess about how often they call.
      if (to < 0 || f.ev[f.main] - f.ev[to] >= 0.1 * f.pot) return null;
      return f.facing ? is("bluff raise", to, ["calls"], `${f.acts[to].k === "call" ? "Just call" : "Fold"}. A raise is a bluff here, and low-stakes players often ${f.trips ? "call anyway" : "do not fold a pair"}.`)
        : is("bluff", to, ["calls"], `${f.street === 3 ? "Check and give up" : "Check more often"}. A bet needs folds, and players here often call ${f.trips ? "anyway" : "with any pair"}.`, { but: "Keep betting against a tight player who folds too much." });
    }
    return null;
  }
  if (main.k === "check") {
    const good = bets.filter((b) => b.wide >= 0.62).sort((a, b) => b.size - a.size)[0];
    if (good) return is("thin", good.i, ["calls"], `Against people who call too much, bet ${f.own} for value. They often pay with ${who(good)}, and a check lets them off.`, after(good));
    if (f.beats < 0.3 && !f.draw && bets.some((b) => b.aim === "bluff")) return same("no bluff", ["calls"], "why", "A bluff works even less against players who often call too much.");
    return null;
  }
  if (!f.facing) return null;
  if (main.k === "call" && f.group >= 5 && f.beats2 >= 0.75) {
    const good = bets.filter((b) => b.wide >= 0.62).sort((a, b) => a.size - b.size)[0];
    if (good) return is("raise", good.i, ["calls"], `Raise ${f.own}. Players here often call too much with ${who(good)}, so there is no need to be sly.`);
  }
  if (f.tight !== undefined && !f.raised && f.group < 5) {
    const line = "From such a player this bet is mostly a big pair or ace-king.";
    // Well short of the price only, and no draws: what they win later is not in this equity.
    if (main.k === "call" && !f.draw && f.tight < f.need - 0.04 && f.ev[f.main] < 0.1 * f.pot) return is("fold to a reraiser", best(f, "fold"), ["threebets"], `Fold ${f.own} against anybody who seldom ${f.four ? "4-bets" : "reraises before the flop"}. ${line}`);
    if (main.k === "fold" && f.tight < f.need + 0.02) return f.tight > f.equity - CHANGES ? null : same("fold to a reraiser", ["threebets"], "fold", `Players here ${f.four ? "rarely 4-bet" : "reraise rarely before the flop"}, and then mostly with big pairs and ace-king.`);
    if (main.k === "call" && f.group >= 2 && f.tight > f.need + 0.05) return same("call a reraiser", ["threebets"], f.tight < f.equity - CHANGES ? "closer" : "call", `Players here ${f.four ? "4-bet" : "reraise before the flop"} mostly with big pairs and ace-king. But with ${f.own} you still win often enough for this price.`);
  }
  const large = f.street >= 2 && f.size >= BIG;
  const line = f.raised ? `A raise on the ${STREET[f.street]} usually means a strong hand at these stakes.` : `A big ${STREET[f.street]} bet is rarely a bluff at these stakes.`;
  const why = f.raised ? "strong" : "honest";
  if (!f.raised && !large) return null;
  if (main.k === "call") {
    const room = f.equity2 - f.need;
    const clear = f.ev[f.main] >= 0.1 * f.pot; // a clear call stays one, whatever the guess about the bluffs
    if (clear ? false : f.street === 3 ? room < -0.01 : room < 0.02 && !f.draw) return is(f.raised ? "fold to a raise" : "fold to a big bet", best(f, "fold"), [why], `Fold more often. ${line}`);
    return f.street === 3 && room > 0.05 ? same("call", [why], f.equity2 < f.equity - CHANGES ? "closer" : "call", `${line} But with ${f.own} you still win often enough.`) : null;
  }
  // A hand that loses to their bluffs as well, or lives on a draw, does not care how often they bluff.
  if (main.k === "fold") return f.equity2 < f.equity - CHANGES ? same("fold", [why], "fold", line) : null;
  return null;
}

function preAdvice(f) {
  const main = f.acts[f.main];
  const is = (rule, to, because, say, more) => ({ rule, from: f.main, to, because, say, ...more });
  const goes = 1 - sum(f.acts.map((a, j) => (a.k === "fold" ? f.freq[j] : 0)));
  const fold = best(f, "fold");
  if (f.limps) return main.k === "raise" && f.called >= 0.5 ? is("raise limpers", f.main, ["calls", "crowd"], "Raise bigger. Players who limp often call anyway, so let them pay with worse hands.", { size: 1 }) : null;
  if (f.first) {
    if (main.k !== "raise") return null;
    // Callers behind cost a light open more than it earns (big-opens-plan.md, "Rake and callers"): with them one opens tighter, never wider.
    if (f.light) return is("open less", fold, ["calls", "crowd"], `With loose callers behind, fold ${f.hand}. The open earns next to nothing as it is, and it needs folds that such players often do not give you.`);
    return f.big && STRONG.includes(f.hand) ? is("open bigger", f.main, ["calls", "opens"], `Raise bigger with ${f.hand}, not with more hands. Bigger opens are usual at your table, and players there often call them with worse.`, { size: 1 }) : null;
  }
  if (f.ups === 1) {
    if (main.k === "call" && f.big && /o$/.test(f.hand) && f.play !== null && f.play < 0.2) return is("defend less", fold, ["opens"], `Fold ${f.hand} to a bigger raise. Players at your table usually open bigger than this, and then our chart lets it go too.`);
    if (main.k !== "raise" || f.called === null) return null;
    if (f.called >= 0.5) return is("reraise bigger", f.main, ["calls"], `Raise bigger with ${f.hand}. Players here often call a reraise with worse hands.`, { size: 1 });
    const to = f.freq[best(f, "call")] >= 0.1 || f.callPays ? best(f, "call") : f.called < 0.42 ? fold : -1;
    return to < 0 ? null : is("light reraise", to, ["calls"], `${f.acts[to].k === "call" ? "Just call" : "Fold"} with ${f.hand}. As a reraise it needs folds, and players here often call instead.`);
  }
  if (f.tight !== null && (f.ups === 2 || f.ups === 3) && f.need) {
    const line = f.ups === 2 ? "From such a player a reraise is mostly big pairs and ace-king." : "From such a player another reraise is mostly the very best pairs and ace-king.";
    // Well short of the price only, and no pairs: a set pays for some calls that this equity does not count.
    if (goes >= 0.5 && f.tight < f.need - 0.04 && !/^(.)\1/.test(f.hand)) return is("fold to a reraise", fold, ["threebets"], `Fold ${f.hand} against anybody who seldom reraises. ${line}`);
    if (main.k === "fold") return { ...is("fold", f.main, ["threebets"], `${KEEP.fold} Players here reraise rarely, and then mostly with big pairs and ace-king.`), same: true, lead: KEEP.fold };
  }
  return null;
}

function crowdAdvice(f) {
  const main = f.acts[f.main];
  const is = (rule, to, because, say, more) => ({ rule, from: f.main, to, because, say, ...more });
  if (main.k === "raise" && f.worse !== null) {
    if (f.worse >= 0.57 && f.ahead >= 0.56) {
      return is("crowd value", f.main, ["calls", "crowd"], `${f.facing ? "Raise" : "Bet"} bigger with ${f.own}. With several players in, somebody often calls with a worse hand.`, { size: 1 });
    }
    if (!f.facing && f.better >= 0.57 && f.ahead <= 0.44 && f.ev[f.main] - f.ev[best(f, "check")] < 0.1 * f.pot) return is("crowd bluff", best(f, "check"), ["calls", "crowd"], "Check. A bluff has to get past everybody, and somebody here often calls.");
  }
  if (main.k === "check" && f.street === 3 && f.foes > 1 && f.ahead <= 0.18) return is("crowd check", f.main, ["calls", "crowd"], `${KEEP.check} A bluff into several players works even less when they often call too much.`, { same: true, lead: KEEP.check });
  // A call that earns next to nothing already, against a big bet that several players could have.
  if (main.k === "call" && f.street >= 2 && f.size >= BIG && f.ev[f.main] < 0.03 * f.pot) return is("crowd fold", best(f, "fold"), ["honest", "crowd"], `Fold more often. A big ${STREET[f.street]} bet into several players is rarely a bluff at these stakes.`);
  if (main.k === "fold" && f.street >= 2 && f.size >= BIG && f.foes > 1 && f.ahead <= 0.44) return is("crowd folds", f.main, ["honest", "crowd"], `${KEEP.fold} A big ${STREET[f.street]} bet into several players is rarely a bluff at these stakes.`, { same: true, lead: KEEP.fold });
  return null;
}

/* ---------- beside the player's own answer ---------- */

const ING = { fold: "Folding", check: "Checking", call: "Calling", raise: "Raising" };
const AGAINST = { calls: "people who call too much, as many here do", honest: "people who rarely bluff with a big bet, as is usual here", strong: "people who raise only strong hands, as is usual here", opens: "the bigger raises that are usual at their table", threebets: "people who reraise only big hands, as is usual here" };

export function lowStakes(d, i, { simple } = {}) {
  if (d.proxy || d.doubt || d.rough || !d.acts?.[i] || doubtful(d, i) || !d.low) return null; // no ground to stand on
  const a = adviceOf(factsOf(d));
  if (!a) return null;
  const g = grade(d, i, { simple });
  const wrong = counts(g) && g.score < 100;
  const [k, to] = [kindOf(d.acts[i]), kindOf(d.acts[a.to])];
  const same = (x, y) => Math.abs(d.acts[x].to - d.acts[y].to) < 1e-6; // no other size: how far up it stays good was not looked at
  const hit = !a.same && !a.size && k === to && (k !== "raise" || simple || (a.rule === "bigger" ? same(i, a.to) : d.acts[i].to <= d.acts[a.to].to + 1e-6));
  // The play the solver calls wrong and this advice points to: both are said, the mistake first.
  if (wrong && hit) {
    const bet = d.acts[i].t === "b" ? "Betting" : ING[k];
    const near = closeness(d, i)?.v;
    // Where only the size is wrong, nobody has called the bet itself wrong.
    const size = k === "raise" && !simple && a.rule !== "bigger" && grade(d, i, { simple: true }).score === 100;
    return { rule: a.rule, same: false, wrong, text: `${size ? "This size" : `${bet}${a.rule === "bigger" ? " this big" : ""}`} is ${near ? "probably " : ""}wrong against good players, but fine against ${AGAINST[a.because[0]]}.` };
  }
  // Told to bet or raise after a bet or raise that was too big: then that one is not what is meant.
  const over = wrong && !a.same && !a.size && k === "raise" && to === k && d.acts[i].to > d.acts[a.to].to + 1e-6;
  if (a.same && level(d, a.from)) return { rule: a.rule, same: true, wrong, text: a.say.replace(a.lead, `Here it does matter: ${d.acts[a.from].t === "b" ? "bet" : kindOf(d.acts[a.from])}.`) };
  return { rule: a.rule, same: !!a.same, wrong, text: [over ? a.say.replace(/\. /, ", but not this big. ") : a.say, a.but, a.then].filter(Boolean).join(" ") };
}

/** Is another kind of play worth about as much? Then the players are what decides. */
const level = (d, i) => !!d.street && d.acts.some((a, j) => kindOf(a) !== kindOf(d.acts[i]) && d.ev[i] - d.ev[j] <= 0.01 * d.pot);

/** For the chat: what is assumed, and what follows from it for this hand. Kept apart from everything the solver says. */
export function lowLines(d, i, opt) {
  const x = lowStakes(d, i ?? mainOf(d), opt);
  const a = x && adviceOf(factsOf(d));
  return x ? [`At low stakes (a judgement about how such players usually play, not a solver result, and no part of the grade): ${x.text} It rests on this: ${a.because.map((k) => PLAYERS[k]).join(" ")}`] : [];
}
