// Are the app's explanations true? Every sentence it writes after the flop is matched to a kind of claim, and every
// claim is held against the solution: who folds, who calls, what they hold, what the hand is worth after each answer.
//   FLOPS=<sample folder of claims-sample.mjs> node trainer/test/tutor/claims.mjs [why | false | why-all | KIND] [every nth decision]
// Nothing here is taken from the code that writes the sentences. A sentence that fits no kind counts as "unknown",
// so a new claim cannot come in without a check.
import { OFF_FLOP, OFF_LATE, offHere, ungraded } from "./off-claims.mjs";
import { asCall } from "./as-call.mjs";
import { afterLead } from "./after-lead.mjs";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { cards as C, drills, engine, facts, load, model, stop } from "./app.mjs";
import { playedOut, solvedAgain, turnPlayedOut } from "./parts-truth.mjs";

const { strength } = await load("dealer.js");
const sum = (l) => l.reduce((a, b) => a + b, 0);
const W = (l) => sum(l.map((x) => x[1]));
const kind = (a) => (model.isAggro(a) ? "r" : a.t);
const cap = (x) => Math.max(1e-4, Math.min(1, Math.round(x * 1e4) / 1e4));

/** What the solution says about one decision, worked out from the tree. */
export async function truth(d) {
  const v = d.view;
  const me = v.player;
  const mine = d.hero.cards;
  const hc = C.combo(...mine);
  const board = C.names(d.board);
  const most = Math.max(...v.reach[1 - me]);
  const open = [...v.reach[1 - me]].map((w, c) => [c, w / most]).filter((x) => x[1] > 0.002);
  const theirs = open.filter(([c]) => !C.COMBOS[c].some((x) => mine.includes(x)));
  if (!theirs.length) return null; // the player's cards leave the other range empty
  const pow = strength([...mine, ...d.board]);
  const ahead = new Map(open.map(([c]) => [c, Math.sign(pow - strength([...C.COMBOS[c], ...d.board]))]));
  const eq = new Map((await engine.equity({ a: theirs.map(([c, w]) => [c, cap(w)]), b: [[hc, 1]], board, combos: true })).combos.map(([c, e]) => [c, 1 - e]));
  const eqOf = (l) => (W(l) ? sum(l.map(([c, w]) => w * (eq.get(c) ?? 0.5))) / W(l) : null);
  const beats = (l) => (W(l) ? sum(l.map(([c, w]) => w * (ahead.get(c) > 0 ? 1 : ahead.get(c) ? 0 : 0.5))) / W(l) : null);
  const ties = sum(theirs.map(([c, w]) => (ahead.get(c) ? 0 : w))) / W(theirs);
  const pot = Math.max(1, d.toCall > 0 ? model.price(d).win : d.pot);
  const bestOf = {};
  d.acts.forEach((a, i) => (bestOf[kind(a)] === undefined || d.ev[i] > d.ev[bestOf[kind(a)]]) && (bestOf[kind(a)] = i));
  // What the solver mostly does: the kind of action first, then the size.
  const share = (k) => sum(d.freq.filter((_, i) => kind(d.acts[i]) === k));
  const does = Object.keys(bestOf).reduce((a, b) => (share(b) > share(a) ? b : a));
  const at = d.acts.map((a, i) => i).filter((i) => kind(d.acts[i]) === does).reduce((a, b) => (d.freq[b] > d.freq[a] ? b : a));
  const other = Object.keys(bestOf).filter((k) => k !== does).sort((a, b) => d.ev[bestOf[b]] - d.ev[bestOf[a]])[0];
  const t = {
    does, at, gap: other === undefined ? null : (d.ev[at] - d.ev[bestOf[other]]) / pot, other, noise: Math.max(0.005, d.exploit || 0), pot,
    theirs, ahead: (c) => ahead.get(c), equity: eqOf(theirs), beats: beats(theirs), ties, need: d.toCall > 0 ? model.price(d).need : null, bets: {}, river: d.street === 3, made: C.read(mine, d.board), sure: share(does),
    open, eqAt: (c) => eq.get(c) ?? 0.5, play: await (d.street !== 2 ? playedOut(d) : d.meet?.parts ? (d.again ? solvedAgain(d) : Promise.resolve(d)).then((x) => x && turnPlayedOut(x)) : Promise.resolve(null)).catch(() => null), // on turns and rivers: what each play brings against each single hand
  };
  // From here on a gap is more than nothing. On a turn or river, for a play the solver seldom makes, any gap is (LATE_LINE in model.js).
  t.low = d.street > 1 && !d.limits && other !== undefined && d.freq[bestOf[other]] < 0.15 ? 0.009 / pot : t.noise;
  const st = async (i) => (v.next(i) === "node" && d.tree.has([...d.steps, i]) ? d.tree.node([...d.steps, i]) : null);
  for (const [i, a] of d.acts.entries()) {
    const n = await st(i);
    if (!n) continue;
    const part = (l, ok) => l.map(([c, w]) => [c, w * sum((n.at(c)?.freq || []).filter((_, j) => ok(n.acts[j])))]).filter((x) => x[1] > 1e-5);
    if (!model.isAggro(a)) {
      const bet = part(theirs, model.isAggro);
      t.check = { bets: W(bet) / W(theirs), beats: beats(bet), equity: eqOf(bet) };
      continue;
    }
    const f = (x) => x.t === "f";
    const [folds, calls, ups, stay] = [part(theirs, f), part(theirs, (x) => x.t === "c"), part(theirs, model.isAggro), part(theirs, (x) => !f(x))];
    const all = W(folds) + W(stay);
    const [f0, s0] = [part(open, f), part(open, (x) => !f(x))];
    const F = W(folds) / all;
    const risk = a.to - v.bets[me];
    const worse = theirs.filter(([c]) => ahead.get(c) > 0);
    t.bets[i] = {
      fold: F, fold0: W(f0) / (W(f0) + W(s0)), raise: W(ups) / all, risk, need: risk / (risk + d.pot),
      eqCall: eqOf(calls), eqStay: eqOf(stay), eqRaise: eqOf(ups), beatsCall: beats(calls), beatsStay: beats(stay),
      foldsBetter: W(folds) ? 1 - beats(folds) : 0, foldsEq: W(folds) ? 1 - eqOf(folds) : 0,
      worseFold: W(worse) ? W(part(worse, f)) / W(worse) : 0, worseCall: W(worse) ? W(part(worse, (x) => !f(x))) / all : 0,
      worseStay: stay.filter(([c]) => ahead.get(c) > 0), folds, stay, stay0: s0, folds0: f0,
      // Exact, later streets and all: what this bet is worth when it is not folded to, against the pot it wins when it is.
      called: F < 0.995 ? (d.ev[i] - F * d.pot) / (1 - F) : null,
    };
  }
  const mostOwn = Math.max(...v.reach[me]);
  const own = [...v.reach[me]].map((w, c) => [c, w / mostOwn]).filter((x) => x[1] > 0.002);
  const top = async (a, b) => {
    const r = await engine.equity({ a: a.map(([c, w]) => [c, cap(w)]), b: b.map(([c, w]) => [c, cap(w)]), board, combos: true });
    const e = new Map(r.combos);
    return [r.equity, W(a.filter(([c]) => e.get(c) >= 0.8)) / W(a)];
  };
  const [x, y] = [await top(own, open), await top(open, own)];
  t.range = { equity: x[0], strong: [x[1], y[1]] };
  const c = d.acts.findIndex((a) => a.t === "c");
  if (c >= 0) {
    const { win } = model.price(d);
    const past = (l) => 1 - beats(l);
    const later = !t.river && Math.min(...d.seats.filter((s) => !s.folded).map((s) => (s === d.seats[d.hero.seat] ? s.stack - d.toCall : s.stack))) > 0.01;
    const over = theirs.filter(([q]) => ahead.get(q) < 0);
    const under = theirs.filter(([q]) => ahead.get(q) > 0);
    t.call = { over, under, wins0: beats(open), ev: d.ev[c], kept: (d.ev[c] + d.toCall) / (win + d.toCall), later, better: past(theirs) };
  }
  return t;
}

const pc = (x) => +x / 100;
const near = (a, b, tol = 0.0125) => a !== null && b !== null && Math.abs(a - b) <= tol;
const T = true;
const F = false;
const TRIVIAL = "trivial";
const say = (ok, trivial) => (!ok ? F : trivial ? TRIVIAL : T);
const figs = (text) => [...text.replace(/bet of \d+% of the pot/gi, "").matchAll(/(\d+)%/g)].map((x) => pc(x[1]));
/** An all-in for more than two and a half pots on the river is left out as long as there is another bet. */
const deepLast = (d, a, b) => { const deep = model.deepOnes(d); return deep.includes(a) - deep.includes(b); };
/** The bet a sentence names by its size, or else the one the solver makes, or the best one it passed up. */
function betOf(text, t, d) {
  const x = /a bet of (\d+)% of the pot/i.exec(text);
  const y = /a raise to ([\d.]+)/i.exec(text);
  const keys = Object.keys(t.bets).map(Number);
  if (x) return t.bets[keys.find((i) => near(t.bets[i].risk / d.pot, pc(x[1]), 0.011))];
  if (y) return t.bets[keys.find((i) => Math.abs(d.acts[i].to - y[1]) < 0.06)];
  if (/going all-in/i.test(text)) return t.bets[keys.find((i) => d.acts[i].allin)];
  if (t.does !== "r" && t.bets[t.picked]) return t.bets[t.picked]; // the player's own bet
  return t.bets[t.does === "r" ? t.at : keys.sort((a, b) => deepLast(d, a, b) || d.ev[b] - d.ev[a])[0]];
}
/** Every figure of a sentence, in order, against the solution. */
const same = (text, ...want) => { const l = figs(text); return l.length >= want.length && want.every((w, i) => near(l[i], w)); };
/** Two choices are called equal up to 1% of the pot apart, or twice what the solution itself can tell. */
/** How far a value can be off, as a share of the pot: written down here again, so that a change of SPREAD in model.js has to be meant. */
const OFF = (d) => Math.max(d.street > 1 ? 0.015 : 0, [0, 3.5, 7, 7][d.street] * (d.exploit ?? d.view?.exploit ?? 0), d.street === 1 && !d.limits ? d.view?.close || 0 : 0); // `close`: the wider line of a stored flop (menu.js)
/**
 * From here on a seldom play on a turn or river is called wrong, by street: written down here, not taken from the app. Between OFF and this the play has no grade, because other ranges
 * or more bet sizes could change the answer: not because the two are close, nor because the solution can be off by so much.
 */
const MARKED = [0, 0, 0.04, 0.12];
const unsettled = (gap, d) => d.street > 1 && !d.limits && gap >= OFF(d) - 1e-6 && gap < MARKED[d.street] + 1e-6;
/** No grade because other ranges could change it: no verdict on this play on a flop that goes by several solutions, or any turn or river after such a flop. */
const openRanges = (d, i) => (d.street === 1 ? !!d.view.agree && model.voted(d, i) === 0 : !!d.tree?.agreed);
/** A flop of a 3-bet pot where other solutions do not all agree on the best play of another kind (`k`: of that kind): it has no grade however much it loses by ours. */
const torn = (t, d, k) => {
  const j = d.view.agree ? d.acts.map((_, x) => x).filter((x) => kind(d.acts[x]) !== t.does && (!k || kind(d.acts[x]) === k)).sort((x, y) => d.ev[y] - d.ev[x])[0] : undefined;
  return j !== undefined && model.voted(d, j) === 0;
};
/** From here on two choices are told apart at all. On a stored flop without reliable sizes that is any difference one can write down. */
const LEAST = (t, d) => (d.street === 1 && !d.limits && d.view?.close > 0 ? 0.005 / t.pot : t.gap > 0 ? t.low : t.noise);
const SAME = (t) => 2.05 * t.noise + 0.011 / t.pot;
/**
 * After a rare line on the river: is a fold (or a call) wrong even if two thirds of the hands that speak against it were not there, and all the
 * hands that speak for it still were, as many as before the first rare action? Walked again from the decisions before this one. Null where
 * the other player did something rare as well: then nobody knows what they hold.
 */
export function settledPrice(t, d) {
  if (d.street !== 3 || !(d.toCall > 0) || !seldom(d)) return null;
  let was = null;
  for (const [k, i] of d.steps.entries()) {
    if (typeof i !== "number") continue;
    const v = d.tree.cache.get(d.steps.slice(0, k).join("."));
    let [all, took] = [0, 0];
    for (const [c, h] of v.hands) { all += v.reach[v.player][c]; took += v.reach[v.player][c] * h.freq[i]; }
    if (took / all >= 0.05) continue;
    if (v.player !== d.view.player) return null;
    was ??= v.reach[1 - v.player];
  }
  if (!was) return null;
  const count = (reach) => {
    const l = [...reach].map((w, c) => [c, w]).filter(([c, w]) => w > 0 && !C.COMBOS[c].some((x) => d.board.includes(x) || d.hero.cards.includes(x)));
    const pow = strength([...d.hero.cards, ...d.board]);
    return l.reduce(([w, b], [c, x]) => { const y = strength([...C.COMBOS[c], ...d.board]); return y < pow ? [w + x, b] : y > pow ? [w, b + x] : [w + x / 2, b + x / 2]; }, [0, 0]);
  };
  const [now, then] = [count(d.view.reach[1 - d.view.player]), count(was)];
  const [low, high] = [now[0] / (now[0] + 3 * then[1]), (3 * then[0]) / (3 * then[0] + now[1])];
  return low > t.need ? { wrong: "f", edge: low } : high < t.need ? { wrong: "c", edge: high } : null;
}
/** Was an action on the way here taken by under 5% of the range that had it? Counted from the decisions before this one, not read off `rare`. */
const seldom = (d) => {
  let least = 1;
  d.steps?.forEach((i, k) => {
    if (typeof i !== "number") return;
    const v = d.tree.cache.get(d.steps.slice(0, k).join("."));
    let [all, took] = [0, 0];
    v.hands.forEach((h, c) => ((all += v.reach[v.player][c]), (took += v.reach[v.player][c] * h.freq[i])));
    least = Math.min(least, took / all);
  });
  return least < 0.05 || !!d.rough;
};
const real = (t) => t.gap > t.low; // the solver does lose something by the other choice
const rangeBets = (d) => sum(d.view.mix.filter((_, i) => model.isAggro(d.acts[i])));
const value = (b) => b.beatsStay > 0.5 && b.eqStay >= 0.495;
/** "mostly X and Y": those kinds are more than half of the hands meant. */
const WORD = { "no pair": "without a pair", "ace high": "ace-high", underpair: "pocket pairs", "board flush": "flush on the board", "board trips": "trips on the board", quads: "four of a kind", "full house": "full houses", flush: "flushes", straight: "straights", "two overcards": "two overcards" };
function kindsHold(text, list, board) {
  const m = /(?:, | is |are )mostly ([^.]*)\./.exec(text);
  if (!m) return true;
  const said = m[1].split(" and ");
  const hit = W(list.filter(([c]) => {
    const r = C.read(C.COMBOS[c], board);
    const k = (r.group < 2 && r.draws.find((x) => x.k !== "backdoor")?.k) || r.cat;
    return said.some((w) => w.includes(WORD[k] || k));
  }));
  return hit > 0.5 * W(list);
}

/**
 * Kinds of claims: [kind, pattern, (match, truth, decision, bet) -> true, false, "trivial" or null when there is nothing to check].
 * The first match counts. A figure may be off by a point and a quarter.
 */
const DEEP_SAID = ["a deep all-in, not settled", /^The solver (?:goes all-in here too|often goes all-in here|hardly ever makes this all-in, though it comes out about as good as its own play)[,.]/, (m, t, d) => { const deep = model.deepOnes(d); const x = sum(deep.map((j) => d.freq[j])); return say(deep.length > 0 && (/often goes/.test(m[0]) ? x > 0.145 : /hardly ever/.test(m[0]) ? x < 0.055 : x > 0.045)); }];
export const REASONS = [
  ["value", /^A (bet|raise) here is for value: (\d+)% of the hands that stay in/, (m, t, d, b) => say(value(b) && near(pc(m[2]), b.beatsStay) && real(t) && kindsHold(m.input, b.worseStay, d.board))],
  ["everything folds", /^.* folds almost every time/, (m, t, d, b) => say(b.fold > 0.95 && real(t))],
  ["bluff", /^A (bet|raise) here is a bluff: .* folds/, (m, t, d, b) => say(same(m.input, b.fold, b.foldsBetter, b.eqStay) && b.foldsBetter >= 0.245 && byFolds(b, t, d) && real(t) && (t.river || b.eqStay < 0.21))],
  ["semi-bluff", /^A (bet|raise) here is a bluff that can still improve/, (m, t, d, b) => say(same(m.input, b.fold, b.foldsBetter, b.eqStay) && b.foldsBetter >= 0.245 && byFolds(b, t, d) && real(t) && !t.river && b.eqStay > (t.made.draws.some((x) => x.k !== "backdoor") ? 0.09 : 0.19))],
  ["denies equity", /to end it now: the hands that fold would still have won (\d+)%/, (m, t, d, b) => say(near(pc(m[1]), b.foldsEq) && b.foldsEq >= 0.195 && b.foldsBetter < 0.5 && byFolds(b, t, d) && real(t) && !t.river)],
  ["wants a call", /^You do not mind a call: .* is worth ([\d.]+) bb/, (m, t, d, b) => say(b.called > d.pot && Math.abs(b.called - m[1]) < 0.06 + 0.02 * d.pot && real(t))],
  ["trap", /^Let .* bet: after a check/, (m, t) => say(t.does === "x" && t.check && same(m.input, t.check.bets, t.check.beats) && t.check.beats > 0.5 && real(t))],
  ["no gain on the river", /^After .*, \d+% of the hands you beat would fold, and \d+% of those that call are better than yours/, (m, t, d, b) => say(real(t) && t.river && t.does === "x" && d.view.player === 1 && same(m.input, b.worseFold, 1 - b.beatsStay) && b.worseFold > 0.49)],
  ["folds worse hands", /(?:^After|^A raise would fold out).* (\d+)% of the hands you beat/, (m, t, d, b) => say(near(pc(m[1]), b.worseFold) && b.worseFold >= 0.49 && t.beats > 0.4 && real(t))],
  ["neither calls nor folds", /^A bet does little for this hand/, (m, t, d, b) => say(same(m.input, 1 - b.foldsBetter, 1 - b.beatsStay) && b.foldsBetter < 0.505 && b.beatsStay < 0.505 && t.does === "x" && real(t))],
  ["too few folds", /^A bluff would fail too often|^A raise would need folds/, (m, t, d, b) => say(b.fold < b.need && !value(b) && real(t) && (/^A bluff/.test(m.input) ? same(m.input, b.fold, b.need) : same(m.input, b.need, b.fold, t.need, t.equity)))],
  ["raised often", /raises (\d+)% of the time, and against those hands you win less than half/, (m, t, d, b) => { const l = figs(m.input).slice(-2); return say(near(l[0], b.raise) && near(l[1], b.eqRaise) && b.raise > 0.24 && b.eqRaise < 0.506 && t.does === "x" && !t.river && real(t)); }],
  ["gets raised", /raises (\d+)% of the time, and against those hands/, (m, t, d, b) => { const l = figs(m.input).slice(-2); return say(near(l[0], b.raise) && near(l[1], b.eqRaise) && b.eqRaise < 0.41 && real(t)); }],
  ["a fold wins less", /^When .* folds .*but this hand is worth ([\d.]+) bb by (calling|checking)/, (m, t, d, b) => say(Math.abs(d.ev[t.at] - m[1]) < 0.06 && d.ev[t.at] > d.pot && near(figs(m.input).at(-1), b.fold) && b.fold > 0.19 && real(t))],
  ["free card", /^A check takes the next card for free/, (m, t, d, b) => say(d.view.player === 1 && !t.river && t.made.draws.some((x) => x.k !== "backdoor") && near(figs(m.input).at(-1), /would raise/.test(m.input) ? b.raise : b.fold) && real(t))],
  ["wins by checking", /^Checking wins (\d+)% of the time without risk/, (m, t, d, b) => say(t.river && d.view.player === 1 && same(m.input, t.equity, b.eqStay) && b.eqStay < t.equity && t.beats < 0.505 && real(t))],
  ["the raise costs", /^Folding and calling are close here/, (m, t, d, b) => say(t.does === "f" && real(t) && t.call.ev / t.pot >= -SAME(t) && (!/After/.test(m.input) || same(m.input, b.fold, b.beatsStay)))],
  ["a raise would be a bluff", /^A raise would turn this hand into a bluff: only (\d+)% .* worth ([\d.]+) bb/, (m, t, d, b) => say(t.does === "c" && near(pc(m[1]), b.beatsStay) && byFolds(b, t, d) && b.foldsBetter >= 0.245 && Math.abs(t.call.ev - m[2]) < 0.06 && t.call.ev > 0 && real(t))],
  ["price: fold", /^You (would win|win) (\d+)% .* (?:What is ahead of you|of .* hands are ahead of you)/, (m, t, d) => say(t.does === "f" && same(m.input, t.equity, t.need) && t.equity < t.need && (m[1] === "win") === !t.call.later && (!/are ahead of you now/.test(m.input) || near(figs(m.input).at(-1), 1 - t.beats)) && kindsHold(m.input, t.call.over, d.board))],
  ["rake", /The house takes its share/, (m, t) => say(t.does === "f" && same(m.input, t.equity, t.need) && t.equity >= t.need && t.equity < t.need + 0.03)],
  ["realises less", /But more bets are coming/, (m, t) => say(t.does === "f" && same(m.input, t.equity, ...(/and the price/.test(m.input) ? [t.need] : []), Math.max(0, t.call.kept)) && t.call.later && t.equity >= t.need && t.call.kept < t.need)],
  ["price: call", /^You win (\d+)% of the time, and the price asks for \d+%\.(?: What you beat is .*)?$/, (m, t, d) => say(t.does === "c" && same(m.input, t.equity, t.need) && t.equity > t.need - 0.005 && !t.call.later && kindsHold(m.input, t.call.under, d.board))],
  ["realises more", /What you can still win on later streets makes up for it/, (m, t) => { const l = figs(m.input); return say(t.does === "c" && near(l[0], t.equity) && (l.length < 2 || (near(l[1], t.need) && l[0] < l[1])) && t.equity < t.need && t.call.kept > t.need && t.call.later); }],
  ["price: call, more to come", /^With no more betting you would win .* a call still gets back/, (m, t) => say(t.does === "c" && same(m.input, t.equity, t.need, t.call.kept) && t.equity >= t.need && t.call.kept > t.need - 0.002 && t.call.later)],
  ["a raise keeps better hands", /^A raise would keep the wrong hands in: (\d+)%/, (m, t, d, b) => say(near(pc(m[1]), 1 - b.beatsStay) && b.beatsStay < 0.505 && t.does === "c" && real(t) && kindsHold(m.input, t.call.under, d.board))],
  ["size", /^The right idea at (?:the wrong|another) size/, () => null], // SIZES below knows both bets
  ["about the same", /are worth about the same here/, (m, t, d, b) => {
    const l = figs(m.input);
    // Another size of what the player did is right and worth so much more: then the figures are those of the player's own bet.
    const more = / But .+ is worth ([\d.]+) bb more than .+\.$/.exec(m.input);
    if (more) {
      b = t.bets[t.picked];
      const i = t.picked;
      if (!d.acts.some((a, j) => j !== i && kind(a) === kind(d.acts[i]) && Math.abs(d.ev[j] - d.ev[i] - more[1]) < 0.011 && model.counts(model.grade(d, j)) && model.grade(d, j).score === 100) || !(model.grade(d, i).score < 100)) return F;
    }
    return say(Math.abs(t.gap) <= SAME(t) && (!l.length || (/After/.test(m.input) ? near(l[0], b.fold) && near(l[1], b.beatsStay) : near(l[0], t.need) && near(l[1], t.equity))));
  }],
  ["a lean", /^(?:(\w+) comes out ([\d.]+) bb ahead of (\w+) here|The solver (\w+) most often here, while (\w+) comes out ([\d.]+) bb ahead)\. (?:That is less than this solution can be off|((?:Other good preflop ranges|A different answer by the other player) could change that)|(Other ranges or more bet sizes could change that)), so (?:(\w+) cannot|neither can) be called a mistake\./, (m, t, d, b) => {
    const l = figs(m.input.replace(m[0], ""));
    const G = { folding: "f", calling: "c", checking: "x", raising: "r", betting: "r", folds: "f", calls: "c", checks: "x", raises: "r", bets: "r" };
    const [most, rest] = m[1] ? [G[m[1].toLowerCase()], G[m[3]]] : [G[m[4]], G[m[5]]];
    return say(most === t.does && rest !== most && d.acts.some((a) => kind(a) === rest) && (t.gap > 0) === !!m[1] && (!m[1] || m[9] === m[3]) && near(Math.abs(t.gap) * t.pot, +(m[2] ?? m[6]), 0.011) && Math.abs(t.gap) >= LEAST(t, d) - 1e-6 && (m[8] ? unsettled(t.gap, d) : m[7] ? d.street === 1 && Math.max(t.gap, d.view.agree && t.picked !== undefined ? (Math.max(...d.ev) - d.ev[t.picked]) / t.pot : 0) >= OFF(d) - 1e-6 && (torn(t, d, rest) || t.gap < ((/^A/.test(m[7]) ? d.view.lead : d.view.wrong) || 0) + 1e-6) : Math.abs(t.gap) < OFF(d) * (t.gap < 0 ? 2 : 1) + 1e-6) && (!l.length || (/After/.test(m.input) ? near(l[0], b.fold) && near(l[1], b.beatsStay) : near(l[0], t.need) && near(l[1], t.equity))));
  }],
  DEEP_SAID,
  // A whole kind without grades: told from the street and the bet, and by asking for the grade of every play.
  ["no grades on this street", OFF_LATE, (m, t, d) => say(offHere(m, d))],
  ["no grades on this flop", OFF_FLOP, (m, t, d) => say(d.street === 1 && ungraded(d))],
  ["solutions differ", /^Other good preflop ranges could change this answer\. So take it as uncertain\./, (m, t, d, b) => {
    const l = figs(m.input.replace(m[0], ""));
    return say(openRanges(d, t.picked) && (!l.length || (/After/.test(m.input) ? near(l[0], b.fold) && near(l[1], b.beatsStay) : near(l[0], t.need) && near(l[1], t.equity))));
  }],
  ["uncertain answer", /most often, yet .* ahead in the same solution/, (m, t, d, b) => {
    const l = figs(m.input);
    return say(t.gap < -t.noise && (!l.length || (/After/.test(m.input) ? near(l[0], b.fold) && near(l[1], b.beatsStay) : near(l[0], t.need) && near(l[1], t.equity))));
  }],
  ["uncertain after a rare line", /^There is no sure answer here, because the solver seldom takes this line\. So take this answer as uncertain\./, (m, t, d, b) => {
    const l = figs(m.input);
    return say(seldom(d) && (!l.length || (/After/.test(m.input) ? near(l[0], b.fold) && near(l[1], b.beatsStay) : near(l[0], t.need) && near(l[1], t.equity))));
  }],
  ["uncertain after a turn", /^After this turn it is not sure enough who holds what on the river\. So take this answer as uncertain\./, (m, t, d, b) => {
    const l = figs(m.input);
    return say(afterLead(d) && (!l.length || (/After going|After a|After the/.test(m.input.slice(20)) ? near(l[0], b.fold) && near(l[1], b.beatsStay) : near(l[0], t.need) && near(l[1], t.equity))));
  }],
  ["the price settles it after a rare line", /^You win (\d+)% of the time against the hands the solver has for \S+ here, and the price asks for (\d+)%\. The solver seldom takes this line, .* if two out of three of the (worse|better) ones were missing, and \S+ had never let go of a (worse|better) one, you would still win (\d+)%\.( Whether a raise does better still is not known\.)?$/, (m, t, d) => {
    const s = settledPrice(t, d);
    return say(!!s && t.does !== (s.wrong === "f" ? "f" : "c") && near(pc(m[1]), t.equity) && near(pc(m[2]), t.need) && near(pc(m[5]), s.edge) && m[3] !== m[4] && (m[3] === "worse") === (s.wrong === "f") && !!m[6] === d.acts.some((a) => a.t === "b" || a.t === "r"));
  }],
  ["the favourite when called", /^You are behind most of the hands that stay in, yet by the end you win \d+% .* So a (bet|raise) builds a pot/, (m, t, d, b) => say(t.does === "r" && real(t) && !t.river && same(m.input, b.eqStay) && b.eqStay > 0.494 && b.beatsStay < 0.506)],
  ["two ways to win", /^A (bet|raise) here can win in two ways: /, (m, t, d, b) => say(t.does === "r" && real(t) && !t.river && same(m.input, b.fold, b.foldsBetter, b.eqStay) && b.foldsBetter > 0.24 && b.eqStay > 0.29)],
  ["take it now", /^You are ahead now, and a (bet|raise) ends the hand/, (m, t, d, b) => say(t.does === "r" && real(t) && !t.river && same(m.input, b.fold, b.foldsEq) && t.beats > 0.49 && b.fold * b.foldsEq * d.pot > t.gap * t.pot * 0.97 - 0.02)],
  ["ahead now, not by the end", /^You are ahead of \d+% of the hands that (call|stay in after a raise)/, (m, t, d, b) => say(real(t) && !t.river && t.does === (m[1] === "call" ? "x" : "c") && same(m.input, b.beatsStay, b.eqStay, ...(m[1] === "call" ? [1 - b.foldsBetter] : [])) && b.beatsStay > 0.494 && b.eqStay < 0.506)],
  ["worse hands call, and the rest of the hand takes it back", /^After .* worse hands do call, but the pot is bigger then and more bets follow\. Your hand would win (\d+)% of that pot by its chances, and gets (\d+)%\.$/, (m, t, d, b) => say(real(t) && !t.river && t.does === "x" && b.beatsStay > 0.494 && near(pc(m[1]), b.eqStay) && near(pc(m[2]), (b.called + b.risk) / (d.pot + 2 * b.risk)) && (b.called + b.risk) / (d.pot + 2 * b.risk) < 0.89 * b.eqStay)],
  ["no hurry", /^There is no hurry(?: to raise)?: \d+% of the hands you beat would fold/, (m, t, d, b) => say(real(t) && !t.river && t.does === (/to raise/.test(m[0]) ? "c" : "x") && same(m.input, b.worseFold, b.foldsEq) && b.foldsEq < 0.21)],
  ["a bluff that only breaks even", /^A bluff would only just break even/, (m, t, d, b) => say(real(t) && t.river && t.does === "x" && same(m.input, b.need, b.fold) && Math.abs(b.fold - b.need) < 0.035 && b.beatsStay < 0.11)],
  ["a bet that has to win by folds", /^Almost nothing worse than your hand calls /, (m, t, d, b) => say(real(t) && !t.river && t.does === "x" && same(m.input, b.need, b.fold) && b.fold < b.need + 0.025 && b.beatsStay < 0.11)],
  ["a check lets better hands bet", /^After a check \S+ bets (\d+)% of the time, and only (\d+)% of those hands are worse than yours\. Of the hands that stay in after your bet it is (\d+)%/, (m, t, d, b) => say(real(t) && t.river && t.does === "r" && d.view.player === 0 && !(d.toCall > 0) && same(m.input, t.check.bets, t.check.beats, b.beatsStay) && t.check.beats < 0.505 && b.beatsStay > t.check.beats + 0.04)],
  ["folds make up for the calls", /^Only (\d+)% of what stays in is worse than your hand, but (\d+)% of what folds is better\. What those folds win is more than what the calls lose/, (m, t, d, b) => say(real(t) && t.river && t.does === "r" && same(m.input, b.beatsStay, b.foldsBetter) && b.fold * b.foldsBetter * d.pot > 0.97 * (1 - b.fold) * (1 - 2 * b.beatsStay) * b.risk)],
  ["a bluff that only just pays, and a hand that wins unbet", /^After .*, \S+ folds (\d+)% of the time, and the bet needs (\d+)% if it never wins a call\. When it is called you win only (\d+)% of the time, against (\d+)% with no more betting\.$/, (m, t, d, b) => say(t.does === "x" && real(t) && !t.river && same(m.input, b.fold, b.need, b.eqStay, t.equity) && b.fold < b.need + 0.09 && b.eqStay < 0.62 * t.equity)],
  ["can win without a bet", /^Your hand beats (\d+)% of what \S+ holds, so it can win without a bet\. A bluff would give that up: when it does not fold, you win only (\d+)%/, (m, t, d, b) => say(real(t) && t.river && t.does === "x" && same(m.input, t.equity, b.eqStay) && t.equity > 0.09 && t.beats < 0.505 && b.eqStay < 0.41 && d.ev[t.at] > 0)],
  ["about even when called", /^After .*, (\d+)% of what stays in is worse than your hand and (\d+)% is better, so a bet earns next to nothing/, (m, t, d, b) => say(real(t) && t.river && t.does === "x" && same(m.input, b.beatsStay, 1 - b.beatsStay) && Math.abs(b.beatsStay - 0.5) < 0.07)],
  ["a stack into a small pot", /^(Going all-in|This bet) risks ([\d.]+) bb to win ([\d.]+) bb\. If it never wins a call, it has to win the pot at once (\d+)% of the time\.$/, (m, t, d) => {
    const risk = d.acts[t.picked ?? -1]?.to - d.view.bets[d.view.player];
    return say(real(t) && t.does === "x" && !!d.acts[t.picked]?.allin === (m[1] !== "This bet") && Math.abs(risk - m[2]) < 0.06 && Math.abs(d.pot - m[3]) < 0.06 && risk > 2.9 * d.pot && near(pc(m[4]), risk / (risk + d.pot)));
  }],
  ["no single reason", /no single reason stands out/, (m, t) => say(real(t))],
  ["only choice", /^There is no other choice/, () => T],
];
export const LINES = [
  ["what our solution does, without a grade", /^Our solution (folds|checks|calls|raises|bets) (\d+)% of the time with this hand\.$/, (m, t, d) => { const k = { folds: "fold", checks: "check", calls: "call" }[m[1]] || "raise"; return say(ungraded(d) && model.kindOf(d.acts[model.mainOf(d)]) === k && Math.abs(100 * d.freq.reduce((s, x, j) => s + (model.kindOf(d.acts[j]) === k ? x : 0), 0) - +m[2]) < 1.01); }],
  DEEP_SAID,
  // More equity than the price asks for, and folding is still normal: it has to say what a call gets back.
  ["equity is not all won", /^(?:Why fold, then\?|Folding is still normal, (\d+)% of the time:|More equity than the price asks for does not settle it:) [Ee]quity is not all won\. (You act first and more|More) bets can follow: with those counted, a call gets back about (\d+)% of the pot, and it needs (\d+)%\.$/, (m, t, d) => {
    const f = d.acts.findIndex((a) => a.t === "f");
    return say(!t.river && t.equity >= t.need + 0.04 && d.freq[f] >= 0.095 && (!/^Why/.test(m.input) || d.freq[f] >= 0.495) && (!m[1] || near(pc(m[1]), d.freq[f]))
      && /^You act/.test(m[2]) === (d.view.player === 0) && near(pc(m[3]), Math.max(0, t.call.kept)) && near(pc(m[4]), t.need) && t.call.kept < t.equity);
  }],
  ["two answers in one solution", /^The solver .* most often, yet (.*) comes out ([\d.]+) bb ahead in the same solution/, (m, t, d) => { const k = { folding: "f", calling: "c", checking: "x", raising: "r", betting: "r" }[m[1]]; return say(Math.max(...d.ev.filter((_, i) => kind(d.acts[i]) === k)) > d.ev[t.at] + 0.004); }],
  ["worth, without a grade", /^No grade, because other ranges or more bet sizes could change this: .* is worth /, (m, t, d) => say(unsettled((d.ev[t.at] - d.ev[t.picked]) / t.pot, d))],
  ["worth, where solutions differ", /^No grade, because other good preflop ranges could change this: .* is worth /, (m, t, d) => say(!!d.view.agree && d.street === 1 && model.voted(d, t.picked) === 0 && (Math.max(...d.ev) - d.ev[t.picked]) / t.pot >= OFF(d) - 1e-6)],
  ["worth", /^(?:For .*, the closest|(?:Betting|Raising|Calling|Checking|Folding|All-in|Bet|Raise|Call)\b.* (?:is worth|loses)|This is close|Too close to count)/, (m, t) => say(t.gap === null || Math.abs(t.gap) > -1 && (/^This is close/.test(m.input) ? Math.abs(t.gap) <= SAME(t) : t.gap > 0 || !/more than|loses/.test(m.input)))],
  ["the hand and its equity", /^You have (?!more)/, (m, t) => { const x = /with (\d+)% equity/.exec(m.input); const y = /A call needs (\d+)%/.exec(m.input); return say(m.input.includes(t.made.text) && (!x || near(pc(x[1]), t.equity)) && (!y || near(pc(y[1]), t.need))); }],
  ["blockers", /^Your own cards (help|hurt)/, (m, t, d, b) => {
    const good = m[1] === "help";
    if (/folds/.test(m.input)) return say(same(m.input, b.fold, b.fold0) && (good ? b.fold - b.fold0 >= 0.018 && t.does === "r" : b.fold0 - b.fold >= 0.018 && t.does === "x") && !value(b));
    const x = t.beats - t.call.wins0;
    return say(same(m.input, t.beats, t.call.wins0) && (good ? x >= 0.018 && t.does === "c" : x <= -0.018 && t.does === "f"));
  }],
  ["folds help too", /^The hands that fold would still have won (\d+)%/, (m, t, d, b) => say(near(pc(m[1]), b.foldsEq) && b.foldsEq > 0.24)],
  ["range advantage", /^(?:Nearly your whole range checks|Most of your range bets) here, (\d+)% of it/, (m, t, d) => {
    const bets = sum(d.view.mix.filter((_, i) => model.isAggro(d.acts[i])));
    const checks = /checks/.test(m.input);
    return say(checks ? same(m.input, 1 - bets, 1 - t.range.equity) && t.range.equity < 0.485 && t.does === "x" : same(m.input, bets, t.range.equity) && t.range.equity > 0.515 && t.does === "r");
  }],
];
/** The rule to remember: it has to be true of this very hand as well. */
export const TIPS = [
  ["rule: one street ahead", /^Before you bet, think one street ahead\. Ask whether worse hands still pay when you bet again on the next card\.$/, (m, t, d, b) => say(real(t) && !t.river && t.does === "x" && b.beatsStay > 0.494 && (b.called + b.risk) / (d.pot + 2 * b.risk) < 0.89 * b.eqStay)],
  ["rule: the least, while bets are to come", /^The price is the least a call needs, not enough by itself/, (m, t, d) => say(!t.river && t.equity >= t.need + 0.04 && d.freq[d.acts.findIndex((a) => a.t === "f")] >= 0.095)],
  ["rule: value, last to act", /^Before the river, acting last, bet the hands .* Yours has (\d+)% then/, (m, t, d, b) => say(!t.river && d.view.player === 1 && !d.toCall && t.does === "r" && near(pc(m[1]), b.eqStay) && b.eqStay > 0.64)],
  ["rule: slightly ahead, last to act", /^Before the river, a hand that is only a little ahead when called checks about/, (m, t, d, b) => say(!t.river && d.view.player === 1 && !d.toCall && value(b) && b.eqStay < 0.66)],
  ["rule: the whole range bets", /^When most of your range bets.* Here (\d+)% of it does/, (m, t, d) => say(!t.river && d.view.player === 0 && t.does === "r" && near(pc(m[1]), rangeBets(d)) && rangeBets(d) > 0.49)],
  ["rule: first to act, an exception", /^Acting first before the river.* only (\d+)% of your range/, (m, t, d) => say(!t.river && d.view.player === 0 && t.does === "r" && near(pc(m[1]), rangeBets(d)) && rangeBets(d) < 0.51)],
  ["rule: early raise for value", /^Before the river, a hand that is only a little ahead when called mostly just calls/, (m, t, d, b) => say(!t.river && d.toCall > 0 && t.does === "r" && value(b) && b.eqStay < 0.66)],
  ["rule: price of a bet size", /^A bet of (\d+)% of the pot asks a call to win (\d+)%/, (m, t) => { const x = pc(m[1]); return say(near(pc(m[2]), t.need) && near(x / (1 + 2 * x), t.need)); }],
  ["rule: what the price is", /^The price is what you pay divided by the final pot\. Here that is ([\d.]+) bb out of ([\d.]+) bb, or (\d+)%/, (m, t, d) => say(Math.abs(m[1] - d.toCall) < 0.06 && near(m[1] / m[2], t.need) && near(pc(m[3]), t.need))],
  ["rule: count worse hands on the river", /^On the river no card can help any more.* They are (\d+)% .* you need (\d+)%/, (m, t) => say(t.river && near(pc(m[1]), t.beats) && near(pc(m[2]), t.need) && (t.does === "f" ? t.beats < t.need + 0.02 : t.beats > t.need - 0.02))],
  ["rule: worse hands that would bet", /^A made hand is only worth something/, (m, t) => say(t.does === "f" && t.made.group >= 2 && t.beats < 0.505)],
  ["rule: enough worse hands", /^You do not need the best hand most/, (m, t) => say(t.does === "c" && t.equity < 0.505 && near(figs(m.input)[0], t.need) && t.beats > t.need - 0.005)],
  // Nine cards out of 47 and 46: 1 - 38/47 * 37/46 by the river.
  ["rule: how often a flush draw gets there", /a flush draw gets there about (\d+)%/, (m, t, d) => say(t.made.draws.some((x) => x.k === "flush draw") && !t.river && near(pc(m[1]), d.street === 1 ? 1 - (38 / 47) * (37 / 46) : 9 / 46))],
  ["rule: both choices are used", /^The solver uses both choices here/, (m, t, d) => say(Math.abs(t.gap ?? 0) <= SAME(t) && d.freq.filter((x) => x > 0.14).length > 1)],
  ["rule: at the price", /^When you win about as often as the price asks/, (m, t) => say(t.river && Math.abs(t.equity - t.need) < 0.035)],
  ["rule: a small gap", /^The difference here is ([\d.]+)% of the pot/, (m, t) => say(Math.abs(t.gap - pc(m[1])) < 0.0015 + 0.011 / t.pot && t.gap < 0.032)],
  ["rule: hands in the middle check", /^Hands in the middle check/, (m, t, d, b) => say(t.does === "x" && t.beats > 0.29 && t.beats < 0.71 && b.beatsStay < 0.505)],
  ["rule: a raise folds worse, keeps better", /^With a hand in the middle a raise/, (m, t, d, b) => say(b.beatsStay < 0.505 && b.foldsBetter < 0.505)],
  ["rule: the next bet", /^Before the river you often pay more than once/, (m, t) => say(t.does === "f" && t.call.later)],
  ["rule: name better hands that fold", /^Before you bluff, name better hands that fold\. Here they are (\d+)%/, (m, t, d, b) => say(near(pc(m[1]), b.foldsBetter) && b.foldsBetter > 0.24 && !value(b))],
  ["rule: value", /^A bet for value wants a call|^You do not need to be sure|^Raise for value when/, (m, t, d, b) => say(value(b))],
  ["rule: bluffs need folds", /^When you bluff, compare/, (m, t, d, b) => say(near(figs(m.input).at(-1), b.need) && !value(b))],
  ["rule: bluff raise, too weak to call", /^Good bluff raises are/, (m, t) => say(t.does === "r" ? t.call.ev < 0.015 * t.pot : t.call.ev > 0)],
  ["rule: bluffs that improve", /^The best bluffs before the last card/, (m, t, d, b) => say(!t.river && b.eqStay > (t.made.draws.some((x) => x.k !== "backdoor") ? 0.09 : 0.19) && b.foldsBetter > 0.24)],
  ["rule: folds end their chances", /^Hands that fold give up their chance/, (m, t, d, b) => say(b.foldsEq > 0.19 && (!/when you are ahead now/.test(m.input) || t.beats > 0.49))],
  ["rule: count later streets", /^Before the river, count what|^A draw can call for a little less|^Before the river the price is not everything/, (m, t) => say(!t.river && (!/^A draw/.test(m.input) || t.made.draws.some((x) => x.k !== "backdoor")))],
  ["rule: worse call or better fold", /^Bet when worse hands call or better/, (m, t, d, b) => say(!b || t.does !== "x" || (b.beatsStay < 0.505 && b.foldsBetter < 0.505))],
  ["rule: let them bet", /^When the other player will bet worse/, (m, t) => say(t.check?.beats > 0.5)],
  ["rule: do not chase them away", /^Before you bet a good hand, ask|^A good hand does not have to raise/, (m, t, d, b) => say(b.worseFold > 0.49)],
  ["rule: bluff with what cannot win", /^Bluff with hands that cannot win/, (m, t) => say(t.does === "x" && t.equity > 0.09 && t.beats < 0.505)],
  ["rule: a hand that wins unbet", /^Before you turn a hand into a bluff, ask how often it wins/, (m, t, d, b) => say(t.does === "x" && !t.river && t.equity > 0.19 && b.eqStay < 0.31)],
  ["rule: no folds, no bluff", /^A bluff only works when|^A bluff raise costs more/, (m, t, d, b) => say(b.fold < b.need)],
  ["rule: free card", /^When you act last, a check/, (m, t, d) => say(d.view.player === 1 && !t.river)],
  ["rule: a bet can be raised", /^A bet can be raised/, (m, t, d, b) => say(b.raise > 0.09)],
  ["rule: more bets to come", /^Pot odds assume/, (m, t) => say(t.does === "f" && t.call.later && t.equity >= t.need)],
  ["rule: raise only for worse calls", /^Raise when worse hands can still call/, (m, t, d, b) => say(b.beatsStay < 0.505)],
  ["rule: the price", /^A call does not have to win|^Know the price|^Compare how often a call must win|^When a call only just|^Start with the price/, (m, t, d) => { const l = figs(m.input); return say((!/whether to raise/.test(m.input) || d.acts.some(model.isAggro)) && (!l.length || near(l[0], t.need)) && (!/most of the time/.test(m.input) || t.equity < 0.505) && (!/far more often/.test(m.input) || (t.equity > t.need + 0.1 && t.call.kept > t.need + 0.09)) && (!/above that is profit|however good the hand/.test(m.input) || !t.call.later)); }],
  ["rule: ends the hand", /^When the other player can hardly hold/, (m, t, d, b) => say(b.fold > 0.95 && t.equity > 0.49)],
  ["rule: a fold is not what you want", /^With a very strong hand a fold/, (m, t, d) => say(d.ev[t.at] > d.pot)],
  ["rule: size", /^The bigger the bet, the stronger|^When enough worse hands also|^When you want better hands to fold|^When a smaller bluff|^A bigger bluff has to work more often/, () => null],
  ["rule: worth the same", /^When two choices are worth the same/, (m, t) => say(Math.abs(t.gap ?? 0) <= SAME(t))],
  ["rule: better, and still no grade", /^The solver's choice is still the better one here\. We only call a play wrong when/, (m, t, d) => say(unsettled(t.gap, d))],
  ["rule: better with our ranges", /^The solver's choice does better with our ranges\. With other good ranges that can change/, (m, t, d) => say((!!d.view.agree && model.voted(d, t.picked) === 0 && (d.ev[t.at] - d.ev[t.picked]) / t.pot >= OFF(d) - 1e-6) || ["f", "x", "c", "r"].some((k) => k !== t.does && torn(t, d, k) && (d.ev[t.at] - Math.max(...d.ev.filter((_, j) => kind(d.acts[j]) === k))) / t.pot >= OFF(d) - 1e-6))],
  ["rule: a lean teaches nothing", /^Where two choices are this close/, (m, t, d) => say(Math.abs(t.gap) >= LEAST(t, d) - 1e-6 && (Math.abs(t.gap) < 2 * OFF(d) + 1e-6 || (d.view.close > 0 && t.gap < Math.max(d.view.wrong || 0, d.view.lead || 0) + 1e-6)))],
  ["rule: the price settles it", /^When the price and your hand settle a call by a wide margin/, (m, t, d) => say(!!settledPrice(t, d))],
  ["rule: no rule in an uncertain answer", /^When a solution is not sure of itself/, (m, t, d) => say(ungraded(d) || t.gap < -t.noise || openRanges(d, t.picked) || seldom(d) || afterLead(d) || model.deepOnes(d).length > 0)],
  ["rule: the idea first, then the size", /^First decide whether to (bet|raise), then how much/, (m, t, d) => {
    const g = /is worth ([\d.]+) bb more than/.exec(m.input);
    const rest = Math.max(...d.ev.filter((_, i) => !model.isAggro(d.acts[i])));
    const more = d.ev[t.at] - rest;
    // Without a word about how far apart they are: more than nothing, and less than this solution can be off by.
    return say(t.does === "r" && (g ? Math.abs(more - g[1]) < 0.011 : /are close anyway/.test(m.input) ? more <= SAME(t) * t.pot : more > 0 && more <= (OFF(d) + 0.001) * t.pot));
  }],
  ["rule: a strong draw", /^A strong draw can be bet like a good hand/, (m, t, d, b) => say(t.does === "r" && !t.river && b.eqStay > 0.494 && b.beatsStay < 0.506 && t.made.draws.some((x) => x.k !== "backdoor"))],
  ["rule: behind now, not by the end", /^Being behind now does not settle it/, (m, t, d, b) => say(t.does === "r" && !t.river && b.eqStay > 0.494 && b.beatsStay < 0.506)],
  ["rule: end it while ahead", /^When you are ahead and many hands fold/, (m, t, d, b) => say(t.does === "r" && t.beats > 0.49 && b.fold > 0.29 && !t.river)],
  ["rule: who calls, and who wins in the end", /^Before you bet, do not only ask whether you are ahead now/, (m, t, d, b) => say(!t.river && b.eqStay < 0.506 && t.does !== "r")],
  ["rule: a free card that costs little", /^When the hands that would fold seldom catch up/, (m, t, d, b) => say(!t.river && b.foldsEq < 0.21 && t.does !== "r")],
  ["rule: a river bet needs worse calls", /^On the river a bet earns only when worse/, (m, t, d, b) => say(t.river && t.does === "x" && b.worseFold > 0.49)],
  ["rule: a bluff that breaks even", /^A bluff that only breaks even/, (m, t, d, b) => say(t.river && t.does === "x" && b.fold < b.need + 0.03)],
  ["rule: win by folds", /^When almost nothing worse can call, a bet has to win by folds/, (m, t, d, b) => say(!t.river && t.does === "x" && b.beatsStay < 0.11)],
  ["rule: a check that lets them bet", /^Acting first on the river, ask what a check leads to/, (m, t, d, b) => say(t.river && t.does === "r" && d.view.player === 0 && t.check.bets > 0.29 && t.check.beats < 0.505 && b.worseCall > 0.99 * t.check.bets * t.check.beats - 0.01)],
  ["rule: what a raise would mean", /^Before you bet a decent hand on the river, ask what a raise/, (m, t, d, b) => say(t.river && t.does === "x" && b.raise > 0.09 && b.eqRaise < 0.41 && b.eqCall > 0.49)],
  ["rule: about even when called", /^On the river a bet has to be called by clearly more worse/, (m, t, d, b) => say(t.river && t.does === "x" && Math.abs(b.beatsStay - 0.5) < 0.07)],
  ["rule: both ends of a bet", /^On the river, look at both ends of a bet/, (m, t, d, b) => say(t.river && t.does === "r" && b.foldsBetter > 0.015 && b.beatsStay < 0.505)],
  ["rule: a stack into a small pot", /^The more you put at risk, the more often a bet has to work/, (m, t, d) => say(t.does === "x" && Math.max(...d.acts.map((a) => (a.to || 0) - d.view.bets[d.view.player])) > 2.9 * d.pot)],
  ["rule: exceptions", /^Not every choice has a simple reason/, () => null],
];
/** Said when the player had the right idea and another size: both bets are known then. */
export function sizeFault(text, t, d, i) {
  const [x, y] = [t.bets[t.at], t.bets[i]];
  const l = figs(text);
  if (d.ev[t.at] <= d.ev[i]) return "the other size is not worse";
  if (/wrong size/.test(text) && d.freq[i] < 0.15 && unsettled((Math.max(...d.ev) - d.ev[i]) / t.pot, d)) return "a size without a grade is called wrong";
  if (/worse hands are only/.test(text)) return near(l[0], y.beatsStay) && near(l[1], x.beatsStay) && y.risk > x.risk && y.beatsStay < x.beatsStay ? "" : "the bigger bet does not lose the worse hands";
  if (/worse hands are still/.test(text)) return near(l[0], x.beatsStay) && x.beatsStay > 0.5 && y.risk < x.risk ? "" : "the bigger bet is not called by worse hands";
  if (/to the bigger one/.test(text)) return near(l[0], y.fold) && near(l[1], x.fold) && y.fold < x.fold && y.risk < x.risk ? "" : "the smaller bet folds as much";
  if (/bb more, and/.test(text)) return near(l[0], y.fold) && near(l[1], x.fold) && y.risk > x.risk ? "" : "the bigger bet";
  return /at another size/.test(text) ? "" : "unknown words about a size";
}

/** Wins mostly by folds: what the pot brings when they fold is more than half of all it wins, later streets counted. */
const byFolds = (b, t, d) => b.fold * d.pot > (1 - b.fold) * Math.max(0, b.called ?? 0);
/** What Study says a bet is for, and what the tutor is told: (match, truth, decision, bet, its index). */
export const BETS = [
  ["study: everything folds", /^Almost everything folds/, (m, t, d, b) => say(b.fold > 0.965)],
  ["study: not in the solution", /holds no answer to it/, (m, t, d, b) => say(!(b.fold >= 0))],
  ["study: value", /^For value/, (m, t, d, b) => say(b.eqStay >= 0.495 && b.beatsStay > 0.495)],
  ["study: bluff", /^As a bluff/, (m, t, d, b) => say(b.foldsBetter >= 0.25 && byFolds(b, t, d))],
  ["study: protection", /^For protection/, (m, t, d, b) => say(b.foldsEq >= 0.195 && b.foldsBetter < 0.5 && byFolds(b, t, d))],
  ["study: wants a call", /^It does not mind a call/, (m, t, d, b) => say(b.called > d.pot)],
  ["study: no single purpose", /^No single purpose/, (m, t, d, b) => say(same(m.input, b.beatsStay, b.foldsBetter))],
  ["study: blockers", /^Its cards (hardly|take away (calls|folds))/, (m, t, d, b) => {
    const x = b.fold - b.fold0;
    return m[1] === "hardly" ? say(Math.abs(x) < 0.025) : say(m[2] === "calls" ? x > 0 : x < 0, Math.abs(x) < 0.02);
  }],
  ["tutor: value bet", /is a value bet/, (m, t, d, b) => say(b.eqStay >= 0.5 && b.beatsStay > 0.5)],
  ["tutor: everything folds", /is a bet that almost everything folds to/, (m, t, d, b) => say(b.fold > 0.965)],
  ["tutor: bluff", /is a (semi-)?bluff/, (m, t, d, b) => say(b.foldsBetter >= 0.25 && byFolds(b, t, d))],
  ["tutor: wants a call", /is a bet that does not mind a call/, (m, t, d, b) => say(b.called > d.pot)],
  ["tutor: protection", /is mainly protection/, (m, t, d, b) => say(b.foldsEq >= 0.195 && b.foldsBetter < 0.5 && byFolds(b, t, d))],
  ["tutor: no single purpose", /is hard to name/, (m, t, d, b) => say(same(m.input.split("hard to name")[1], b.beatsStay, b.foldsBetter))],
  ["tutor: blockers", /^Blockers: holding .* the folds/, (m, t, d, b) => say(/helps/.test(m.input) ? b.fold > b.fold0 + 0.015 : b.fold < b.fold0 - 0.015)],
];
export const TOLD = [
  ["tutor: range advantage", /^Range against range/, (m, t) => {
    const [a, b] = t.range.strong;
    const okRange = /about even\)/.test(m.input) ? Math.abs(t.range.equity - 0.5) < 0.03 : /a range advantage/.test(m.input) ? t.range.equity > 0.51 : t.range.equity < 0.49;
    return say(okRange && (/about equal/.test(m.input) ? Math.abs(a - b) < 0.045 : /nut advantage is the player/.test(m.input) ? a > b : b > a));
  }],
  ["tutor: call realises", /raw equity, but once later betting/, (m, t) => {
    const x = t.call.kept - t.equity;
    return say(/less than its/.test(m.input) ? x < 0 && t.call.later : /more than its/.test(m.input) ? x > 0 && t.call.later : Math.abs(x) < 0.04);
  }],
  ["tutor: blockers on a call", /^Calling wins .* Blockers: holding/, (m, t) => { const x = t.beats - t.call.wins0; return say(/helps/.test(m.input) ? x > 0 : x < 0, Math.abs(x) < 0.015); }],
];

/** Verdicts for one text: [{kind, ok, text}] */
export { SAME, OFF, seldom, unsettled };
export function judge(texts, t, d, from = LINES, ...more) {
  return texts.filter(Boolean).map((text) => {
    for (const [k, re, f] of from) {
      const m = re.exec(text);
      if (!m) continue;
      let ok = F; // a claim about a bet the solution does not hold cannot be checked, so it must not be made
      try { ok = f(m, t, d, ...(more.length ? more : [betOf(text, t, d)])); } catch (e) { if (!(e instanceof TypeError)) throw e; }
      const other = !ok && asCall(t, d, t.picked); // what say() gives back is the verdict itself
      if (other) try { ok = f(m, other, d, ...(more.length ? more : [betOf(text, other, d)])); } catch (e) { if (!(e instanceof TypeError)) throw e; }
      return { kind: k, ok, text };
    }
    return { kind: "unknown", ok: F, text };
  });
}

/** Every stored decision of the sample: {d, t}. Hands the solver never has there are left out. */
export async function* sample(dir, step = 1, only) {
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".hands.json")).sort()) {
    if (only && !only.some((x) => f.startsWith(x))) continue;
    for (const a of JSON.parse(fs.readFileSync(`${dir}/${f}`))) {
      if (n++ % step) continue;
      const d = await drills.replay(a).catch((e) => (console.error(a.k, e.message), null));
      if (!d || d.proxy) continue;
      await drills.rangeEquity(d);
      const t = await truth(d);
      if (t) yield { a, d, t };
    }
  }
}
export const show = (d) => `${d.title} | ${C.prettyAll(d.hero.cards)} on ${C.prettyAll(d.board)} (${C.read(d.hero.cards, d.board).label}) | pot ${d.pot.toFixed(1)}, to call ${d.toCall.toFixed(1)} | ${d.key}\n   ${d.acts.map((a, i) => `${model.actLabel(a, { pot: d.pot })} ${Math.round(d.freq[i] * 100)}% (${d.ev[i].toFixed(2)})`).join(", ")}`;

const { why } = await load("why.js");
const { atBest, plainPost } = await import("./plain-claims.mjs");
const { reasons } = await load("tutor-why.js");
const { reasonsFor, purpose, blocks } = await load("study-why.js");
/** Everything said about one decision, judged: {w: why(), r: [{kind, ok, text}]}. `full` adds Study's and the tutor's sentences. */
export async function verdicts(d, t, full = true) {
  const w = why(d, t.at);
  const deep = model.deepOnes(d);
  const next = deep.length && !deep.includes(t.at) ? d.ev.filter((_, j) => !deep.includes(j) && kind(d.acts[j]) !== t.does) : []; // the play is compared with the others that count
  const at = next.length ? { ...t, gap: (d.ev[t.at] - Math.max(...next)) / t.pot } : t;
  const r = [...judge(w.lines.slice(0, 1), at, d, REASONS), ...judge(w.lines.slice(1), at, d), ...judge([w.tip], at, d, TIPS)];
  const hc = C.combo(...d.hero.cards);
  // The player's other choices, wrong ones included: the sentences must hold for those as well.
  for (const i of d.acts.keys()) {
    if (i === t.at) continue;
    const x = why(d, i);
    const size = /^The right idea at/.test(x.lines[0]);
    if (size) r.push({ kind: "size", ok: !sizeFault(x.lines[0], t, d, i), text: x.lines[0] }, ...judge([/^First decide/.test(x.tip) && x.tip], t, d, TIPS));
    const same = kind(d.acts[i]) === t.does; // another size of the same idea is compared with the next idea, like the best one
    const other = { ...t, gap: size ? 1 : same ? t.gap : (d.ev[t.at] - d.ev[atBest(d, t, i)]) / t.pot, picked: atBest(d, t, i), ...(!size && !same && { low: d.street > 1 && !d.limits && d.freq[i] < 0.15 ? 0.009 / t.pot : t.noise }) };
    for (const y of [...judge(size ? [] : x.lines.slice(0, 1), other, d, REASONS), ...judge(x.lines.slice(1), other, d), ...(size ? [] : judge([x.tip], other, d, TIPS))]) if (y.ok !== T) r.push({ ...y, kind: `${y.kind} (another choice)` });
  }
  // The same without figures (plain.js): each sentence for each choice, held against the solution by plain-claims.mjs.
  for (const i of d.acts.keys()) {
    const [e, p] = [model.gradedOthers(d, i), why(d, i).plain];
    r.push(...(e && p?.tip ? plainPost(p, await truth(e), e, i, { TIPS, judge, seldom, settled: settledPrice }) : plainPost(p, deep.includes(i) ? t : at, d, i, { TIPS, judge, seldom, settled: settledPrice })));
  }
  if (full) {
    const s = await reasonsFor(d.tree, d.view, d.steps, [[hc, 1]]);
    for (const b of s.bets) r.push(...judge([purpose(b, t.river), blocks(b, "X")], t, d, BETS, t.bets[b.i], b.i));
    const { lines, data } = await reasons(d, t.at);
    const names = facts.optionNames(d);
    for (const l of lines) {
      const o = data.options.find((x) => l.startsWith(`For this hand, ${names[x.i]} is `));
      if (o) r.push(...judge([l], t, d, BETS, t.bets[o.i], o.i));
      else if (/^Blockers: .* the folds/.test(l) && data.options.length === 1) r.push(...judge([l], t, d, BETS, t.bets[data.options[0].i], data.options[0].i));
      else r.push(...judge([l], t, d, TOLD).filter((x) => x.kind !== "unknown"));
    }
  }
  return { w, r };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , what, step] = process.argv;
  const by = new Map();
  let n = 0;
  for await (const { d, t } of sample(process.env.FLOPS, +(step || 1))) {
    n++;
    const { w, r } = await verdicts(d, t, !/^(why|false)/.test(what || ""));
    for (const x of r) {
      const g = by.get(x.kind) || by.set(x.kind, { true: 0, false: 0, trivial: 0, null: 0, eg: [] }).get(x.kind);
      g[x.ok]++;
      if (x.ok === F || x.ok === TRIVIAL) g.eg.push([x, d, t]);
    }
    const hit = what === "why-all" || (what === "false" ? r.some((x) => x.ok === F) : what && r.some((x) => x.kind.includes(what) && x.ok !== T && x.ok !== null));
    if (hit) console.log(`\n${show(d)}\n${w.lines.map((x, i) => `   ${i === w.lead ? "*" : "-"} ${x}`).join("\n")}\n   = ${w.tip}\n   ${r.filter((x) => x.ok !== T && x.ok !== null).map((x) => `${String(x.ok).toUpperCase()} ${x.kind}: ${x.text}`).join("\n   ")}\n   ${JSON.stringify({ ...t, theirs: undefined, bets: undefined, call: undefined, made: undefined, range: undefined }, (k, x) => (typeof x === "number" ? Math.round(x * 100) / 100 : x))}`);
  }
  console.log(`\n${n} decisions`);
  for (const [k, g] of [...by].sort()) console.log(`${k.padEnd(46)} true ${String(g.true).padStart(4)}  trivial ${String(g.trivial).padStart(4)}  false ${String(g.false).padStart(4)}  unchecked ${String(g.null).padStart(3)}  ${Math.round((100 * g.true) / Math.max(1, g.true + g.false + g.trivial))}%`);
  await stop();
}
