// Why the charts play a hand the way they do. Two kinds of facts are kept apart: what frequencies and equity can show (who
// folds, what goes on, what a call needs), and what only values can show (what a choice earns once the hand is played out).
// The second kind is said only where data/worth.json has the line, which the engine then hands over as d.ev.
//
//   meetPre(d)       -> what a raise runs into, seat after seat (async, kept as d.meet)
//   becausePre(d, i) -> {code, lead, tips: [[id, text]], extra, said} or null
//
// An answer that is out of order with its neighbours on the chart is never explained: it is called uncertain.
// test/tutor/pre-claims.mjs works everything out again and checks each sentence.
import { standing } from "./tsolver.js";
import { bb, pct, sum } from "./util.js";
import { CLASS, COMBOS, className, classOf, combo } from "./cards.js";
import { ROUGH, TELL, aloneOf, disorder, isAggro, isSeveral, kindOf, mainOf, order, outOfOrder, preflopMix, price, readPreKey } from "./model.js";
import { SEVERAL_SAY, aloneSay, tsolverPre } from "./trust.js";
import { chartPreflop, equity, preflop } from "./engine.js";
import { attachWorth, doubtSmallBlind } from "./defend.js";
import { modelLimper } from "./tutor-facts.js";
import { closeOpens, openOf } from "./close-opens.js";
import { recordOf } from "./bb-exact.js";
import { tooBig } from "./open-limit.js";
import { preOpt } from "./seats.js";
import { doesThere } from "./telling.js";

/** What the other seats do: by the very chart the answer comes from, or the reason would be one of another game. Of our own the chart as it is, without what was measured hand by hand. */
const others = (line, opt) => (tsolverPre() ? preflop : chartPreflop)(line, opt);

const token = (a) => (isAggro(a) ? (a.allin ? "a" : "r" + a.to) : a.t);
const foldAt = (pf) => (pf.acts || []).findIndex((a) => a.t === "f");
export { TELL };
/**
 * Two sizes of the first raise have a chart each. What a raise is worth changes little from one to the other, so a hand that one
 * chart plays and the other folds is close, or one of them is badly trained: no grade by either. Gives the two shares, or null.
 * Once the big chart has passed its check, a hand it folds and the small one plays is what a bigger price should do.
 */
const HALF = 0.5;
function sizesDisagree(d) {
  const k = classOf(...d.hero.cards);
  const [a, b] = [d.view, d.view.other].map((pf) => (pf?.grid?.[k] && foldAt(pf) >= 0 ? 1 - pf.grid[k][foldAt(pf)] / (sum(pf.grid[k]) || 1) : null));
  if (d.view.inOrder && a < b) return null;
  return a !== null && b !== null && Math.abs(a - b) >= HALF ? { here: a, usual: b, to: d.view.other.acts.find((x) => x.t === "r" && !x.allin)?.to } : null;
}
const WORTH = 0.02;
const LEFT = Symbol("left");

/** `still`: is anybody waiting for it? Whoever has moved on should not wait for the next spot because of this one. */
export async function meetPre(d, still = () => true) {
  if (d.meet !== undefined) return d.meet;
  if (d.street || !d.view?.grid || !Array.isArray(d.line)) return (d.meet = null);
  try {
    await weigh(d);
    const m = await look(d, () => { if (!still()) throw LEFT; });
    return (d.meet = m);
  } catch (e) {
    if (e === LEFT) return null;
    return (d.meet = null);
  }
}
const optOf = (d) => {
  if (options.has(d)) return options.get(d);
  const { stack, stacks } = readPreKey(d.key) || {};
  return stacks ? { stacks } : preOpt(stack || 100, d.seats.length);
};
/** Who is in, who is still to act, what a call costs: read from the decision itself. */
function scene(d) {
  const pf = d.view;
  const me = pf.seat;
  const n = d.seats.length;
  const mine = d.hero.cards;
  const log = pf.log;
  const did = (s) => log.some((l) => l.seat === s && l.a.t !== "f");
  const up = [...log].reverse().find((l) => isAggro(l.a) && l.seat !== me);
  const o = up || log.find((l) => l.a.t === "c" && l.seat !== me);
  const alive = d.seats.map((_, s) => s).filter((s) => s !== me && !d.seats[s].folded);
  const m = {
    pre: true, foe: o ? d.seats[o.seat].name : null, seat: o?.seat, raised: !!up, first: !o, raises: log.filter((l) => isAggro(l.a)).length,
    closed: false, behind: alive.filter((s) => !did(s)), inn: alive.filter((s) => did(s) && s !== o?.seat), odd: outOfOrder(pf, classOf(...mine)), rough: disorder(pf) > ROUGH,
    equity: d.eq?.hand ?? null, need: d.toCall > 0 ? price(d).need : null, raise: null, opens: null, answers: null,
  };
  // A call that ends the betting: whoever is still in is all-in, or the caller is. Then equity and price decide it alone.
  m.closed = !!up && d.toCall > 0 && !m.behind.length && !m.inn.length && (d.seats[o.seat].stack < 0.01 || d.seats[me].stack - d.toCall < 0.01);
  return m;
}
/** The raise the chart prefers, or its first one. */
const raiseOf = (d) => d.acts.map((_, j) => j).filter((j) => isAggro(d.acts[j])).sort((a, b) => d.freq[b] - d.freq[a])[0];

/* Doubts that need more than the chart in hand. Words and grades both ask here. */
/** Whoever gives up when called loses only the raise. So when folds alone pay for it, folding cannot be right. */
const foldsPay = (kind, r) => kind === "fold" && !!r && r.fold > r.need + 0.02;
const shortJam = (d, kind, r) => kind === "raise" && !!r && r.eq !== null && !!d.acts[r.i].allin && r.fold < r.need && r.eq < 0.5 && r.full < -TELL;
const offPrice = (kind, m) => m.closed && m.equity !== null && (kind === "fold" ? m.equity - m.need > 0.02 : kind === "call" && m.equity - m.need < -0.02);
/**
 * Find out whether the chart's answer can be right, before the player is graded by it: sets d.unsure and returns d. Only a fold
 * where a raise was possible, an all-in, and a call that ends the betting need a look; everything else costs nothing. `opt` is
 * what engine.preflop() was asked with. Whoever makes a decision that will be graded calls this first.
 */
export async function weigh(d, opt) {
  if (opt) options.set(d, opt);
  if (!weighed.has(d)) weighed.set(d, weighUp(d));
  return weighed.get(d);
}
const weighed = new WeakMap();
const options = new WeakMap(); // the stacks a decision was made with, where its key does not say
async function weighUp(d) {
  if (d.street || d.unsure !== undefined || !d.view?.grid || !d.view.known || !Array.isArray(d.line) || !d.freq) return d;
  if ((await tooBig(d.line, { players: d.seats.length, ...optOf(d) }))?.asks) d.unsure = "open too big";
  if (d.unsure) return d;
  if (tsolverPre()) { d.unsure = standing(d)?.at.graded ? null : doubtSmallBlind(d).unsure ?? null; return d; } // what the checks below suspect of our chart is no doubt about the one we grade by
  await closeOpens();
  if (doubtSmallBlind(d).unsure) return d;
  if (d.line.every((t) => t === "f")) {
    if (openOf(d)) return (d.unsure = null), d; // the hand itself was measured: that settles what the checks below can only suspect
  }
  if (recordOf(d)?.three) return (d.unsure = null), d; // the same: a call against a fold was measured on solved flops
  await attachWorth(d);
  if (sizesDisagree(d)) d.unsure = "sizes disagree";
  if (d.unsure) return d;
  try {
    const kind = kindOf(d.acts[mainOf(d)]);
    const m = scene(d);
    const i = raiseOf(d);
    if (m.closed && (kind === "fold" || kind === "call")) {
      m.equity = d.eq?.hand ?? (await equity({ a: [[combo(...d.hero.cards), 1]], b: Array.from(d.view.seats[m.seat].reach) })).equity;
      if (offPrice(kind, m)) d.unsure = "against the price";
      else if (m.equity !== null) d.sure = true;
    }
    if (!d.unsure && i !== undefined && (kind === "fold" || (kind === "raise" && d.acts[i].allin))) {
      const r = await raiseInto(d, i, optOf(d), () => {}, kind === "fold");
      if (foldsPay(kind, r)) d.unsure = "folds pay";
      else if (shortJam(d, kind, r)) d.unsure = "short all-in";
    }
  } catch { /* no answer: the chart is taken as it is */ }
  d.unsure ??= null;
  return d;
}

async function look(d, check) {
  check();
  const pf = d.view;
  const me = pf.seat;
  const n = d.seats.length;
  const mine = d.hero.cards;
  const opt = optOf(d);
  const m = scene(d);
  const { log } = pf;
  const o = m.first ? null : {};
  const up = m.raised && [...log].reverse().find((l) => isAggro(l.a) && l.seat !== me);
  // The price of a call when nobody has come in yet, as for the small blind: against whoever is left.
  if (!o && m.behind.length === 1) check(), m.equity = (await equity({ a: [[combo(...mine), 1]], b: Array.from(pf.seats[m.behind[0]].reach) })).equity;
  const i = raiseOf(d);
  if (i !== undefined) m.raise = await raiseInto(d, i, opt, check);
  // How often the player's hand wins against each single hand of the raiser and of what goes on. "Ahead" before the flop is the
  // favourite hand by hand: 22 has 49% against big cards and is not behind them.
  const mix = new Map(m.raise?.on || []);
  if (m.seat !== undefined) COMBOS.forEach((_, c) => { const w = pf.seats[m.seat].reach[CLASS[c]]; if (w > 1e-4) mix.set(c, 1); });
  const all = [...mix.keys()].filter((c) => !COMBOS[c].some((x) => mine.includes(x)));
  check();
  m.duel = all.length ? new Map((await equity({ a: all.map((c) => [c, 1]), b: [[combo(...mine), 1]], combos: true })).combos.map(([c, e]) => [c, 1 - e])) : new Map();
  const f = foldAt(pf);
  m.plays = f < 0 ? null : 1 - preflopMix(pf).mix[f];
  m.seats = await elsewhere(d, m, opt).catch(() => null);
  // The same table's other charts, for rules about seats: said only when they really go that way.
  const ord = order(n);
  const at = ord.indexOf(me);
  if (!o && n > 2 && at < n - 1) m.opens = await Promise.all(ord.slice(0, at + 1).map((_, k) => playShare(Array(k).fill("f"), d.view.other ? { ...opt, big: true } : opt)));
  if (up && m.raises === 1 && log.every((l) => l === up || l.a.t === "f") && n > 2) {
    m.answers = (await Promise.all(ord.slice(0, at).map(async (s, k) => {
      const pre = Array(k).fill("f");
      const a = (await preflop(pre, opt)).acts?.find((x) => x.t === "r" && !x.allin);
      return a ? [s, await playShare([...pre, token(a), ...Array(at - k - 1).fill("f")], opt)] : [s, null];
    }))).filter((x) => x[1] !== null);
  }
  return m;
}
/**
 * What the seats before the small blind do with this very hand when it is folded to them, or, for the big blind against one raise, whose raise of this
 * size it plays: [{name, does, here, gain: what playing earns over folding, where measured, far: a seat only bigger tables have, whose chart nobody measured}] from the first seat to the last (doesThere() in telling.js), or null where the spot is no such one.
 */
async function elsewhere(d, m, opt) {
  const n = d.seats.length;
  const ord = order(n);
  const at = ord.indexOf(d.view.seat);
  const k = classOf(...d.hero.cards);
  const up = d.line.filter((t) => t !== "f");
  const answers = !m.first && at === n - 1 && up.length === 1 && /^r/.test(up[0]) && ord.indexOf(m.seat) < n - 2;
  if (n < 4 || !(m.first ? at < n - 2 : answers)) return null;
  return Promise.all(ord.slice(0, n - 2).map(async (s, j) => {
    const here = m.first ? j === at : s === m.seat;
    const pf = here ? d.view : await preflop(m.first ? Array(j).fill("f") : [...Array(j).fill("f"), up[0], ...Array(n - j - 2).fill("f")], opt);
    return { name: d.seats[s].name, does: outOfOrder(pf, k) === null ? doesThere(pf, k) : null, here, gain: pf.measured?.[k]?.value, far: j < n - 6 };
  }));
}
/**
 * What separates the hand from its neighbours in this very spot, said only of hands whose side is clear (doesThere() in telling.js):
 *   {plays, twin}   the same two cards suited, or offsuit, go the other way
 *   {below, close}  the hand is played, and the next kicker or two down is a fold like all under it, or the very next one is close
 *   {down}          the hand is played, and so is every one of its kind down to this one
 *   {from, kind, high, only}  the hand is a fold, and from this one up every hand of its kind is played
 *   {even, close}   the hand is a fold, and so is this better one of its kind, or it is close
 * Only first in, and for the big blind against one raise: those charts were trained most, and most of their hands measured one by one.
 */
export function beside(d) {
  const m = d.meet;
  const pf = d.view;
  if (!m?.pre || d.unsure || m.odd !== null || m.rough || !(m.first || (m.raises === 1 && !m.behind.length && !m.inn.length && d.seats[d.hero.seat].name === "BB"))) return null;
  const mine = classOf(...d.hero.cards);
  const at = (k) => (k === undefined || outOfOrder(pf, k) !== null ? null : doesThere(pf, k));
  const here = at(mine);
  if (here !== (kindOf(d.acts[mainOf(d)]) === "fold" ? "fold" : "play")) return null;
  const [a, b] = d.hero.cards.map((c) => Math.floor(c / 4)).sort((x, y) => y - x);
  const suited = d.hero.cards[0] % 4 === d.hero.cards[1] % 4;
  const of = (x, y, s) => classOf(4 * x, 4 * y + (s ? 0 : 1));
  const plays = here === "play";
  const twin = a === b ? null : of(a, b, !suited);
  if (plays) {
    if (twin !== null && suited && at(twin) === "fold") return { plays, twin };
    const low = a === b ? Array.from({ length: a }, (_, x) => of(x, x)) : Array.from({ length: b }, (_, y) => of(a, y, suited));
    const near = low.slice(-2).filter((k) => at(k) === "fold").at(-1);
    if (near !== undefined && low.slice(0, low.indexOf(near)).every((k) => at(k) === "fold")) return { below: near };
    if (low.length && at(low.at(-1)) === "close") return { below: low.at(-1), close: true };
    // The line runs further down: how far every hand of the kind is still played.
    const j = low.findLastIndex((k) => at(k) !== "play");
    return j < low.length - 1 && m.raise?.eq < 0.5 ? { down: low[j + 1] } : null; // a hand that wins when called needs no word on how far down one goes
  }
  // From which hand on every better one of the same kind is played. A hand below that is played too would make it no line.
  const from = (list) => {
    const j = Math.max(-1, ...list.map((k, i) => (at(k) === "play" ? -1 : i)));
    if (j >= 0 && at(list[j]) === null) return null; // not known whether the line runs one hand lower
    return j < list.length - 1 && !list.slice(0, j + 1).some((k) => at(k) === "play") ? { from: list[j + 1], only: j === list.length - 2 } : null;
  };
  const up = (l) => Array.from({ length: Math.max(0, l) }, (_, y) => y + 1);
  const steps = !suited && a !== b ? [] : up(12 - a).map((y) => of(a + y, b + y, suited)); // pairs, and suited cards as far apart
  const kin = a === b ? [] : up(a - b - 1).map((y) => of(a, b + y, suited));
  const s = a === b || a - b <= 2 ? from(steps) : null;
  if (s) return { ...s, kind: a === b ? "pair" : a - b === 1 ? "row" : "gap" };
  const x = from(kin);
  if (x) return { ...x, kind: suited ? "suited" : "offsuit", high: a };
  if (twin !== null && !suited && at(twin) === "play") return { plays, twin };
  // No clear line: then how far even better hands of the kind fall short.
  const near = kin.length ? kin : a - b <= 2 ? steps : [];
  if (at(near[0]) === "close") return { even: near[0], close: true };
  let top = -1;
  while (top + 1 < near.length && at(near[top + 1]) === "fold") top++;
  if (top >= 0) return { even: near[top], close: false };
  return better(a, b, suited, at, of);
}
/** For a fold with no line among its own kind: a hand that is better in every way, and that is a fold too or only close. The same cards suited say most, then both cards
 * moved up together, then a higher first card. Hands that nobody knows are passed over, and where one that close is played, there is no such word. */
function better(a, b, suited, at, of) {
  if (a === b) return null;
  if (!suited && at(of(a, b, true)) === "close") return { even: of(a, b, true), close: true };
  const l = [1, 2, 3].filter((y) => a + y <= 12).map((y) => of(a + y, b + y, suited));
  let even = null;
  for (const k of l) {
    const does = at(k);
    if (does === "play") break;
    if (does === "close") return { even: k, close: true };
    if (does === "fold") even = { even: k, close: false };
  }
  if (even) return even;
  const high = a < 12 ? of(a + 1, b, suited) : null;
  return high === null || !["fold", "close"].includes(at(high)) ? null : { even: high, close: at(high) === "close" };
}
/** By the charts themselves: seats are compared with each other, and only some were measured hand by hand. */
async function playShare(line, opt) {
  const pf = await others(line, opt);
  const f = foldAt(pf);
  return pf.over || !pf.known || f < 0 ? null : 1 - preflopMix(pf).mix[f];
}
/** Every seat's answer to the raise, one after another, as long as all fold: {i, risk, need, fold, fold0, eq}. */
async function raiseInto(d, i, opt, check, foldsOnly) {
  const mine = d.hero.cards;
  const me = d.hero.seat;
  let line = [...d.line, token(d.acts[i])];
  let [fold, fold0] = [1, 1];
  let [adds, went] = [0, 0]; // what whoever goes on has to put in
  const on = new Map(); // what goes on first, whoever holds it
  for (let go = 0; go < 12; go++) {
    const pf = await others(line, opt);
    if (pf.over || pf.seat === me) break;
    const f = foldAt(pf);
    if (f < 0 || !pf.known || !pf.grid?.some(Boolean)) return null; // never trained: silence, not "folds 0%"
    const reach = pf.seats[pf.seat].reach;
    let [all, out, all0, out0] = [0, 0, 0, 0];
    const stay = [];
    COMBOS.forEach((x, c) => {
      const k = CLASS[c];
      const q = pf.grid[k];
      if (!q || !(reach[k] > 1e-4)) return;
      (all0 += reach[k]), (out0 += reach[k] * q[f]);
      if (x.some((y) => mine.includes(y))) return;
      (all += reach[k]), (out += reach[k] * q[f]);
      if (q[f] < 1) stay.push([c, reach[k] * (1 - q[f])]);
    });
    if (!all) return null;
    for (const [c, w] of stay) on.set(c, (on.get(c) || 0) + (fold * w) / all);
    const goes = fold * (1 - out / all);
    adds += goes * Math.min(d.acts[i].to - d.seats[pf.seat].bet, d.seats[pf.seat].stack);
    went += goes;
    fold *= out / all;
    fold0 *= out0 / all0;
    line = [...line, "f"];
  }
  const risk = d.acts[i].to - d.seats[me].bet;
  const most = Math.max(0, ...on.values());
  check();
  const eq = !foldsOnly && most > 1e-6 ? (await equity({ a: [[combo(...mine), 1]], b: [...on].map(([c, w]) => [c, w / most]).filter((x) => x[1] > 1e-4) })).equity : null;
  // With one caller and no more betting, in bb: what folds and equity are worth together.
  const full = eq === null ? null : fold * d.pot + (1 - fold) * (eq * (d.pot + risk + adds / went) - risk);
  return { i, risk, need: risk / (risk + d.pot), fold, fold0, eq, full, on: [...on] };
}

/* ---------- words ---------- */

const ING = { fold: "folding", check: "checking", call: "calling", raise: "raising" };
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const two = (x) => Math.abs(x).toFixed(2);
const and = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a.at(-1));
const PATTERN = [["pattern", "When a chart breaks its own pattern, trust the pattern. Compare the price with your equity, and give one odd hand no weight."], ["pattern2", "One odd entry is no reason to change your play. Do with it what the hands around it do."]];

export function becausePre(d) {
  const x = reasonPre(d);
  // Doubts that these checks raise about our own chart say nothing about the one that grades here: then what it does, and no reason made up for it.
  return x && DOUBTS.includes(x.code) && tsolverPre() && standing(d)?.at.graded ? { ...x, code: "standard", lead: `${standardMix(d)}.`, tips: [], extra: "", said: false } : x;
}
const DOUBTS = ["odd", "rough", "other size", "odd raiser", "3-bet in doubt", "sizes disagree", "folds pay", "against the price", "short all-in", "noise"];
/** What the chart does with this hand, in words: "The chart calls 76s here 60% of the time and folds it 40%". For a new player (`simple`) without percentages: "The chart mostly calls 76s here and often folds it". */
export function standardMix(d, simple) {
  const { at, k } = standing(d);
  const l = at.kinds.map((kind) => [kind, at.mix(k, kind)]).filter((x) => x[1] >= 0.005).sort((a, b) => b[1] - a[1]);
  const does = { fold: "folds", call: "calls", raise: "raises" };
  if (!l.length) return `The chart has no answer for ${className(k)} here`;
  const often = (x) => (x >= 0.85 ? "nearly always" : x >= 0.5 ? "mostly" : x >= 0.15 ? "often" : x >= 0.03 ? "now and then" : "hardly ever");
  if (simple && l.length > 1 && l[0][1] < 0.995) return `The chart ${often(l[0][1])} ${does[l[0][0]]} ${className(k)} here and ${l.slice(1).map(([kind, x]) => `${often(x)} ${does[kind]} it`).join(" and ")}`;
  return l.length === 1 || l[0][1] >= 0.995 ? `The chart always ${does[l[0][0]]} ${className(k)} here` : `The chart ${does[l[0][0]]} ${className(k)} here ${pct(l[0][1])} of the time and ${l.slice(1).map(([kind, x]) => `${does[kind]} it ${l.length === 2 ? `${100 - Math.round(100 * l[0][1])}%` : pct(x)}`).join(" and ")}`;
}
function reasonPre(d) {
  const m = d.meet;
  if (!m?.pre) return null;
  const top = mainOf(d);
  const best = d.acts[top];
  const kind = kindOf(best);
  const hand = className(classOf(...d.hero.cards));
  const out = (code, lead, tips = [], extra = "") => ({ code, lead, tips, extra: extra || more(d, m, kind, code), top, said: /equity|the price asks/.test(lead) });
  const plays = (k) => (d.view.grid[k] ? 1 - d.view.grid[k][foldAt(d.view)] : 0);

  if (isSeveral(d)) return out("several in", `Take this answer as uncertain. ${SEVERAL_SAY}`, PATTERN.slice(0, 0));
  if (aloneOf(d)) return out("alone", `Take this answer as uncertain. ${aloneSay(aloneOf(d))}`, PATTERN.slice(0, 0));
  if (m.odd !== null) {
    const k = classOf(...d.hero.cards);
    const mine = plays(k) >= 0.5;
    const twin = Math.floor(k / 13) === m.odd % 13 && k % 13 === Math.floor(m.odd / 13);
    const word = twin ? (mine ? "the same cards suited" : "the same cards offsuit") : mine ? "a better hand of the same kind" : "a weaker hand of the same kind";
    return out("odd", `Take this answer as uncertain. The chart mostly ${mine ? "plays" : "folds"} ${hand} and ${mine ? "folds" : "plays"} ${className(m.odd)}, ${word}. Training leaves such gaps, and there is nothing to learn from them.`, PATTERN);
  }
  if (m.rough) return out("rough", "Take this answer as uncertain. Training seldom got to this spot, and its chart contradicts itself in many places.", PATTERN.slice(0, 1));
  if (d.unsure === "other size") return out("other size", "Take this answer as uncertain. We checked the big blind's answers for raises to 2, 2.5 and 3 bb, not for this size, so take the chart as a rough guide here.", PATTERN.slice(0, 0));
  if (d.unsure === "odd raiser") return out("odd raiser", "Take this answer as uncertain. Our small blind raises an odd mix of hands, so take the chart as a rough guide here.", PATTERN.slice(0, 0));
  if (d.unsure === "3-bet in doubt") return out("3-bet in doubt", `Take this answer as uncertain. A chart mostly 3-bets ${hand} here, but that probably earns less, and what is best instead is not known.`, PATTERN.slice(0, 0));
  const apart = sizesDisagree(d);
  if (apart) return out("sizes disagree", `Take this answer as uncertain. For a raise of this size the chart plays ${hand} ${pct(apart.here)} of the time, and for a raise to ${bb(apart.to)} bb ${pct(apart.usual)}. The size alone should not change that much, so the hand is close or one of the charts is wrong.`, PATTERN.slice(0, 1));
  const r = m.raise;
  const all = m.first || m.behind.length || m.inn.length ? "Everyone" : m.foe;
  if (foldsPay(kind, r)) return out("folds pay", `Take this answer as uncertain. On these charts ${all === "Everyone" ? "everyone" : all} folds to a raise ${pct(r.fold)} of the time, and the raise needs only ${pct(r.need)}. So a raise should pay, yet the chart folds.`, [["pays", "A raise pays by folds alone when they come more often than its risk divided by risk plus pot."]]);

  if (m.closed && m.equity !== null && (kind === "fold" || kind === "call")) {
    const ahead = m.equity - m.need;
    const facts = `A call ends the betting here, so equity and price decide it. You have ${pct(m.equity)} equity against ${m.foe}'s range and need ${pct(m.need)}`;
    if (offPrice(kind, m)) return out("against the price", `Take this answer as uncertain. ${facts}, yet the chart mostly ${kind}s.`, PATTERN.slice(0, 1));
    return out("all-in", `${facts}.${Math.abs(ahead) <= 0.02 ? " That is close." : ""}`, [["last bet", "When a call ends the betting, compare your equity with the price and do what it says. Nothing after it can change the sum."]]);
  }

  // What only values can show.
  if (d.ev) {
    const rest = d.ev.map((e, j) => [e, j]).filter(([, j]) => kindOf(d.acts[j]) !== kind).sort((a, b) => b[0] - a[0])[0];
    if (rest) {
      // A kind of action is worth what its best size is.
      const gap = Math.max(...d.ev.filter((_, j) => kindOf(d.acts[j]) === kind)) - rest[0];
      const other = ING[kindOf(d.acts[rest[1]])];
      if (gap < -2 * TELL) return out("noise", `Take this answer as uncertain. The chart prefers ${ING[kind]}, yet ${other} comes out ${two(gap)} bb ahead when the hand is played out many times.`, PATTERN.slice(0, 1));
      if (gap < TELL) return out("same", `${cap(ING[kind])} and ${other} are worth about the same here, ${two(gap)} bb apart when the hand is played out many times.`, [["pre same", "When two choices are worth the same, it does not matter which you took. Save your effort for hands where they differ."]]);
    }
  }
  if (kind === "raise") return raising(d, m, r, out, all, hand);
  if (kind === "fold") return folding(d, m, r, out, all);
  if (kind === "check") return out("free", `Checking is free here.${r?.eq != null ? ` After a raise ${all === "Everyone" ? "everyone" : all} folds ${pct(r.fold)} of the time, and against the hands that go on you have ${pct(r.eq)} equity.` : ""}`, [["free", "A free flop is worth taking with a hand that would not like a call."]]);
  return calling(d, m, r, out);
}

const steal = (d, r) => ["steal", `To see whether a raise pays by folds, divide what you risk by risk plus pot. Here that is ${bb(r.risk)} bb out of ${bb(r.risk + d.pot)} bb.`];

function raising(d, m, r, out, all, hand) {
  if (!r || r.eq === null) return null;
  const what = d.acts[r.i].allin ? "Going all-in" : m.first ? "An open" : "A raise";
  const folds = `${all} folds ${pct(r.fold)} of the time`;
  if (r.fold >= r.need) return out("pays", `${folds}, and ${what.toLowerCase()} needs ${pct(r.need)} to pay for itself. So the folds alone pay for it.`, [
    steal(d, r)]);
  if (r.eq >= 0.5) return out("value", `${what} is for value: against the hands that go on, ${hand} has ${pct(r.eq)} equity.`, [
    ["glad", "Raise with hands that are glad to be called: they still win at least half the time against what goes on."],
    ["ask", "Before you raise, ask which hands go on, and whether yours is ahead of them on average."]]);
  if (shortJam(d, "raise", r)) return out("short all-in", `Take this answer as uncertain. ${folds}, and against the hands that go on ${hand} has ${pct(r.eq)} equity. Together that does not pay for going all-in, and no more betting can make up for it.`, PATTERN.slice(0, 1));
  if (r.full <= 0 && !d.acts[r.i].allin) return out("open question", `${folds}, and ${what.toLowerCase()} needs ${pct(r.need)} to pay by folds alone. Against the hands that go on ${hand} has ${pct(r.eq)} equity. Together that is not quite enough, so the rest has to come from the betting after the flop.${d.ev ? "" : " Whether it does, the charts do not say."}`, [steal(d, r)]);
  return out("both", `${what} works in two ways. ${folds}, less than the ${pct(r.need)} that would pay for it alone, and against the hands that go on ${hand} still has ${pct(r.eq)} equity.`, [
    ["two ways", "A raise can win at once or after a call. With a hand that is behind when called, you need plenty of both."], steal(d, r)]);
}

/** What stands against a call that the price would allow: only what can be seen at the table. */
const troubles = (d, m) => [
  m.behind.length && `${m.behind.length === 1 ? `${d.seats[m.behind[0]].name} can` : `${m.behind.length} players can`} still raise`,
  m.inn.length && `${and(m.inn.map((s) => d.seats[s].name))} ${m.inn.length > 1 ? "are" : "is"} in as well`,
  actsFirst(d, m) && `you act first after the flop`,
].filter(Boolean);
/** The seats are listed in the order they act after the flop, the button last. */
const actsFirst = (d, m) => m.seat !== undefined && d.hero.seat < m.seat;

function folding(d, m, r, out, all) {
  if (m.first) {
    if (!r || r.eq === null) return null;
    return out("no open", `An open would win the pot at once ${pct(r.fold)} of the time, and it needs ${pct(r.need)} to pay by folds alone. When somebody goes on, this hand has ${pct(r.eq)} equity.`, [
      steal(d, r)]);
  }
  if (m.equity === null || m.need === null) return null;
  const facts = `You have ${pct(m.equity)} equity against ${m.foe}'s range, and the price asks for ${pct(m.need)}`;
  const price = ["price", `Compare your equity with the price. A call of ${bb(d.toCall)} bb for a final pot of ${bb(price_(d))} bb needs ${pct(m.need)}.`];
  // By less than the count can tell, the price decides nothing: what follows the call does.
  if (m.equity < m.need) return out("price", m.equity > m.need - 0.01 && troubles(d, m).length ? `${facts}. By itself that is about even. What speaks against a call: ${and(troubles(d, m))}.` : `${facts}. That is too little for a call by itself.`, [price]);
  const call = d.acts.findIndex((a) => a.t === "c");
  if (d.ev && call >= 0 && d.ev[call] < -TELL) return out("loses", `${facts}. Yet played to the end a call loses ${two(d.ev[call])} bb: with betting still to come, this hand does not win its full share.`, [["share", "Equity is what you would win if nobody bet again. Weak hands that act first win less than that."], price].slice(actsFirst(d, m) ? 0 : 1));
  const but = troubles(d, m);
  if (call < 0) return null;
  return out("price allows", `${facts}. So the price is not the reason to fold.${but.length ? ` What speaks against a call: ${and(but)}.` : ""}${d.ev || d.worth?.[call] != null ? "" : " How much a call would lose, the charts do not say."}`, [m.equity >= m.need + 0.04
    ? ["not only price", "The price is the least a call needs, not enough by itself. More bets are still to come."]
    : ["only just", "A call that only just gets its price is a fold while more bets are still to come."]]);
}
const price_ = (d) => price(d).win + d.toCall;

function calling(d, m, r, out) {
  if (m.equity === null || m.need === null) return null;
  const who = m.foe || d.seats[m.behind[0]]?.name;
  const facts = `You have ${pct(m.equity)} equity against ${who}'s range, and the price asks for ${pct(m.need)}`;
  const raise = r && r.eq !== null && r.eq < 0.45 && r.fold < r.need && sum(d.freq.filter((_, j) => isAggro(d.acts[j]))) < 0.15 ? ` A raise would leave the better hands in: against those you have ${pct(r.eq)}.` : "";
  const tips = [["price", `Compare your equity with the price. A call of ${bb(d.toCall)} bb for a final pot of ${bb(price_(d))} bb needs ${pct(m.need)}.`], raise && ["leave in", "A raise folds out the hands you beat and keeps the ones that beat you. With a hand in the middle, just call."]].filter(Boolean);
  if (m.equity >= m.need) return out("price", `${facts}.${raise}`, raise ? tips.reverse() : tips);
  // The answer first and the price as what has to be made up for: said the other way round it reads like a reason to fold.
  const short = m.need - m.equity < 0.035 ? "a little short" : "short";
  const equal = facts.replace(/^You have/, "you have");
  const o = openOf(d);
  const call = d.acts.findIndex((a) => a.t === "c");
  if (d.ev && d.ev[call] > TELL) return out("earns", `A call earns ${two(d.ev[call])} bb when the hand is played to the end, although the price alone falls ${short}: ${equal}. This hand wins more after the flop than its equity says.`, [["implied", "Some hands seldom win, but win big pots when they hit. They can call for a little less than the price asks."]]);
  return out("short", o?.side === "call" && o.how === "clear" ? `A call earns more than a fold here, although the price alone falls ${short}: ${equal}. Played out on many flops, this hand wins enough after the flop to make up for that.` : `The price alone falls ${short}: ${equal}. So a call lives on what you win after the flop.${d.ev || o ? "" : " The chart calls, but how much that is worth it does not say."}`, [["beyond the price", "Equity and price are only the start: a call can also win more money after the flop, or lose more."]]);
}

/** One more fact, when there is one. */
function more(d, m, kind, code) {
  const r = m.raise;
  if (code === "odd" || code === "rough" || code === "noise") return "";
  if (kind === "raise" && r && r.fold - r.fold0 >= WORTH && r.eq < 0.5) return `Your own cards help: you hold cards the others would need to go on, so they fold ${pct(r.fold)} of the time instead of ${pct(r.fold0)}.`;
  if (kind !== "raise" && m.inn.length && m.need !== null && code !== "price allows") return `${and(m.inn.map((s) => d.seats[s].name))} ${m.inn.length > 1 ? "are" : "is"} in as well, so your real chance is lower.`;
  if (m.foe) return modelLimper(d, m.foe) ? `The solver never limps from ${m.foe}, so the app assumes a loose player there: about ${pct(share(d, m))} of hands, without the best ones.` : `${m.foe} gets here with ${pct(share(d, m))} of hands.`;
  if (m.plays !== null) return `With ${m.behind.length} ${m.behind.length === 1 ? "player" : "players"} still to act, ${d.seats[d.hero.seat].name} plays ${pct(m.plays)} of hands here.`;
  return "";
}
const share = (d, m) => sum(COMBOS.map((_, c) => d.view.seats[m.seat].reach[CLASS[c]])) / 1326;

/** Ideas about seats and raises that go with the line on the chart. Each is left out where these very charts do not bear it out. */
export function ideas(d) {
  const m = d.meet;
  if (!m?.pre) return [];
  const seat = d.seats[d.hero.seat].name;
  const kind = kindOf(d.acts[mainOf(d)]);
  const up = (l) => l.length > 1 && l.every((x, i) => x !== null && (!i || x >= l[i - 1] - 0.005)) && l.at(-1) > l[0] + 0.02;
  if (m.first) {
    if (seat === "SB" && d.seats.length > 2) return [["one left", "Only one player is left, but you act first after the flop."]];
    return [up(m.opens || []) && ["later seat", "The later the seat, the more hands you can play."]].filter(Boolean);
  }
  if (!m.raised) return kind === "call" ? [["limp along", "Playing does not always mean raising: this hand mostly calls."]] : kind === "raise" && m.raise?.eq >= 0.5 ? [["glad limp", "Raise with hands that are glad to be called by worse."]] : [];
  const out = [];
  const blinds = d.seats.length > 2 && seat.endsWith("B") && m.foe.endsWith("B");
  if (blinds) out.push(actsFirst(d, m) ? ["blind first", `Against ${m.foe} you act first after the flop.`] : ["blind last", `Against ${m.foe} you act last after the flop.`]);
  else if (m.raises > 1) out.push(["further raise", "Each further raise stands for stronger hands, so fewer of yours go on."]);
  else if (m.answers?.length > 1 && up(m.answers.map((x) => x[1]))) out.push(kind === "fold" ? ["early raiser", "The earlier the raiser's seat, the fewer hands go on."] : ["late raiser", "The later the raiser's seat, the more hands go on."]);
  if (!out.length && m.plays !== null) out.push(["goes on", `${seat} goes on with ${pct(m.plays)} of its hands here.`]);
  return out;
}
