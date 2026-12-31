// Two hands in the same decision on the same solved flop: "Which is the better call?" and "Which is the better check-raise?". No page.
// There is none about the flop bet: a bet there is hardly ever graded wrong, so no order between two bluffs is sure.
//
//   sidesOf(d, ask)            -> {yes, no}: the hands for which that play is right, and those for which it is graded wrong itself
//   pairOn(d, ask, opt)        -> {good, bad, why, votes, hard} for a decision with its whole strategy in it, or null. `why`: {code, text}, see reasonOf()
//   flopQuestion(drill, opt)   -> a question for askRange() in practice.js, or null. `drill.make` deals the decision, so it is one Practice may grade (trust.js)
//   asksOf(id)                 -> the questions a drill can put; flopNow(streets) -> the drill Endless should ask one of now, or null
//
// Both sides of the order rest on grades of today (grade() in model.js, sizes left out). The lead of one hand over the other is a sum of three parts, taken from
// meet() in because.js: more folds, more when called, less given up by not betting. A pair is asked only if the largest part is at least half of the lead and
// can be seen in the cards or in what the bet meets. The rule, the simple players and the counts: bot/eval/HARD-FLOP.md.
import { COMBOS, name, pretty, rank, read, suit } from "./cards.js";
import { WORTH, meet } from "./because.js";
import { strength } from "./dealer.js";
import { isBeginner, narrow } from "./beginner.js";
import { sayings } from "./habits.js";
import { byKind, counts, grade, isAggro, kindOf, mainOf } from "./model.js";
import { pct } from "./util.js";

const ASKS = {
  call: { ask: "Which is the better call?", note: "One of these hands can call here, the other should not.", play: "call", noun: "a call" },
  raise: { ask: "Which is the better check-raise?", note: "One of these hands is worth a raise here, the other is not.", play: "raise" },
  recall: { ask: "Which is the better call against the raise?", note: "One of these hands can call here, the other should not.", play: "call", noun: "a call" },
};
const OF = { "vs-cbet": ["raise", "call"], "vs-raise": ["recall"] };
export const asksOf = (id) => OF[id] || [];
/** How often a drill on Hard puts one instead of a hand. */
export const SHARE = { "vs-cbet": 0.3, "vs-raise": 0.4 };
/** The same in Endless, by what it deals. Of ten, seven are about the bet and three about the raise after it, which comes up less often. */
const ENDLESS = { both: 0.04, post: 0.08 };
export const flopNow = (c, random = Math.random) => (!isBeginner() && !narrow() && random() < (ENDLESS[c] || 0) ? (random() < 0.7 ? "vs-cbet" : "vs-raise") : null);

const as = (d, c, x) => {
  const t = x.freq.reduce((a, b) => a + b, 0) || 1;
  return { ...d, hero: { ...d.hero, cards: [...COMBOS[c]].reverse() }, freq: x.freq.map((y) => y / t), ev: x.ev, sig: undefined, meet: undefined, look: undefined };
};
const marksOf = (d) => Object.fromEntries(byKind(d).map((g) => [g.kind, ((x) => (counts(x) ? x.score === 100 : null))(grade(d, g.i, { simple: true }))]));
/** Every hand the player can hold here, as a decision. */
export const handsOf = (d) => {
  const reach = d.view.reach[d.view.player];
  const top = Math.max(...reach);
  return [...d.view.hands].filter(([c]) => reach[c] > top * 0.1).map(([c, x]) => as(d, c, x));
};
export function sidesOf(d, ask, hands = handsOf(d)) {
  const { play } = ASKS[ask];
  const out = { yes: [], no: [] };
  for (const h of hands) {
    const m = marksOf(h);
    const best = kindOf(h.acts[mainOf(h)]);
    // For a call the other play is the fold, and that has to be wrong. A bet or raise only has to be right: with the other hand it is wrong.
    if (best === play && m[play] === true && (play !== "call" || m.fold === false)) out.yes.push(h);
    else if (best !== play && m[best] === true && m[play] === false && (play !== "call" || best === "fold")) out.no.push(h);
  }
  return out;
}

/* ---------- who gets it wrong ---------- */

const drawOf = (d) => Math.max(0, ...read(d.hero.cards, d.board).draws.map((x) => ({ "flush draw": 4, "straight draw": 3, gutshot: 2, backdoor: 1 })[x.k] || 0));
const ranks = (d) => d.hero.cards.map(rank).sort((a, b) => b - a);
export const ORDERS = {
  stronger: (d) => strength([...d.hero.cards, ...d.board]),
  draw: drawOf,
  higher: (d) => ((r) => 13 * r[0] + r[1])(ranks(d)),
  connected: (d) => ((r) => -(r[0] - r[1] || 9))(ranks(d)),
  suited: (d) => +(suit(d.hero.cards[0]) === suit(d.hero.cards[1])),
};
const votesOf = (good, bad) => Object.fromEntries(Object.entries(ORDERS).map(([k, f]) => [k, Math.sign(f(good) - f(bad))]));
/** Each of the five simple players (habits.js) goes by what it would do with each hand, and where that is the same takes the stronger one. Hard: most of them are wrong. */
function isHard(good, bad, play) {
  const [x, y] = [sayings(good), sayings(bad)];
  const weaker = ORDERS.stronger(good) <= ORDERS.stronger(bad);
  return 2 * x.filter(({ kind }, i) => ((kind === play) === (y[i].kind === play) ? weaker : kind !== play)).length > x.length;
}

/* ---------- the reason ---------- */

const cardsOf = (d) => d.hero.cards.map(name).join("");
const AN = { "open-ended straight draw": "an open-ended straight draw", "nut flush draw": "the nut flush draw" };
/** What the hand can still become that the other cannot: in words, or "". */
function more(a, b) {
  const [x, y] = [a, b].map((d) => read(d.hero.cards, d.board));
  const best = (r) => r.draws.map((q) => q.k);
  const own = x.draws.filter((q) => !best(y).includes(q.k));
  if (own.length && drawOf(a) > drawOf(b)) return own.slice(0, 2).map((q) => AN[q.text] || `a ${q.text}`).join(" and ");
  const top = Math.max(...a.board.map(rank));
  const over = (d) => ranks(d).filter((r) => r > top).length;
  if (x.group < 2 && drawOf(a) >= drawOf(b) && over(a) > over(b)) return over(a) > 1 ? "two cards higher than the board" : "a card higher than the board";
  return "";
}
/** A lead larger than this, in equity or in worse hands that go on, is no question for anybody: a set against nothing. */
const PLAIN = { call: 0.35, raise: 0.6 };
/** Why `a` is better for this play than `b`, or null where no single reason makes up half of the lead or it cannot be seen. */
export async function reasonOf(a, b, ask) {
  const [m, n] = [await meet(a), await meet(b)];
  if (!m || !n) return null;
  const [A, B] = [a, b].map((d) => d.hero.cards.map(pretty).join(""));
  const foe = m.foe;
  if (ASKS[ask].play === "call") {
    const lead = m.equity - n.equity;
    if (!(lead >= 0.04 && lead <= PLAIN.call)) return null;
    const end = `By the end ${A} wins ${pct(m.equity)} of the time, ${B} ${pct(n.equity)}. The price asks for ${pct(m.need)}.`;
    const can = more(a, b);
    if (m.beats - n.beats >= 0.1 && m.beats - n.beats >= lead / 2) return { code: "ahead", text: [`${A} already beats more of the hands ${foe} ${ask === "recall" ? "raises" : "bets"} with: ${pct(m.beats)}, against ${pct(n.beats)} for ${B}.`, end] };
    const now = n.beats - m.beats >= 0.05 ? `${B} beats more of the hands ${foe} ${ask === "recall" ? "raises" : "bets"} with now, but it wins less often by the end.` : "";
    return can ? { code: "become", text: [`${A} has more ways to get better: ${can}, and ${B} does not.`, now, end].filter(Boolean) } : null;
  }
  const i = a.ev.reduce((k, x, j) => (isAggro(a.acts[j]) && (k < 0 || x > a.ev[k]) ? j : k), -1);
  const [p, q] = [m.bets[i], n.bets[i]];
  if (!p || !q || p.called === null || q.called === null || p.eq === null || q.eq === null) return null;
  const rest = (d) => Math.max(...d.ev.filter((_, j) => !isAggro(d.acts[j])));
  const parts = { folds: (p.fold - q.fold) * (a.pot - (p.called + q.called) / 2), called: (1 - (p.fold + q.fold) / 2) * (p.called - q.called), given: rest(b) - rest(a) };
  const lead = parts.folds + parts.called + parts.given;
  const [code, x] = Object.entries(parts).sort((s, t) => t[1] - s[1])[0];
  if (!(lead > 0) || x < lead / 2) return null;
  if (code === "folds") return p.fold - q.fold < WORTH ? null : { code, text: [`The cards of ${A} take away hands that would go on. ${foe} folds ${pct(p.fold)} of the time to a raise with it, and ${pct(q.fold)} with ${B}.`] };
  if (code === "called") {
    // A strong hand raises for what worse hands pay, any other for what it can still become.
    if (p.beats >= 0.5 && p.beats - q.beats >= 0.1) return p.beats - q.beats > PLAIN.raise ? null : { code: "value", text: [`${A} raises for value: ${pct(p.beats)} of the hands ${foe} goes on with are worse. For ${B} it is only ${pct(q.beats)}.`] };
    const can = p.eq - q.eq >= 0.05 && more(a, b);
    return can ? { code, text: [`A raise gets called too, and then ${A} still has ${can}. ${B} does not.`, `When ${foe} goes on, ${A} wins ${pct(p.eq)} of the time by the end, ${B} ${pct(q.eq)}.`] } : null;
  }
  if (n.beats - m.beats < 0.1 && n.equity - m.equity < 0.05) return null;
  if (kindOf(b.acts[mainOf(b)]) === "fold") return null; // a fold gives nothing up
  return { code, text: [n.beats - m.beats >= 0.1 ? `${B} does not need a raise: it already beats ${pct(n.beats)} of the hands ${foe} can have, ${A} only ${pct(m.beats)}.` : `${B} does not need a raise: just calling, it wins ${pct(n.equity)} of the time by the end, ${A} only ${pct(m.equity)}.`, `So ${A} gives up less when it raises.`] };
}

/* ---------- pairs ---------- */

const any = (l, random) => l[Math.floor(random() * l.length)];
/** `draw: -1`: only one where the other hand has the bigger draw. `hard`: true or false, or undefined for either. `tries`: how many pairs are looked at closely, each may take some milliseconds. `rate`: of four pairs the one with the lowest figure is taken. */
export async function pairOn(d, ask, { hard, draw, random = Math.random, tries = 12, rate, sides = sidesOf(d, ask) } = {}) {
  const { yes, no } = sides;
  if (!yes.length || !no.length) return null;
  const had = new Set();
  const found = [];
  for (let go = 0, looks = 0; go < 400 && looks < tries; go++) {
    const [good, bad] = [any(yes, random), any(no, random)];
    const id = `${cardsOf(good)} ${cardsOf(bad)}`;
    if (had.has(id) || good.hero.cards.some((c) => bad.hero.cards.includes(c))) continue;
    had.add(id);
    const votes = votesOf(good, bad);
    const tough = isHard(good, bad, ASKS[ask].play);
    if (hard !== undefined && tough !== hard) continue;
    if (draw && votes.draw !== draw) continue;
    looks++;
    const why = await reasonOf(good, bad, ask);
    if (why) found.push({ good, bad, why, votes, hard: tough });
    if (found.length >= (rate ? 4 : 1)) break;
  }
  return found.length > 1 ? found.reduce((a, b) => (rate(b) < rate(a) ? b : a)) : found[0] || null;
}
const EVEN = 0.9;
/** How often each simple order was right and wrong in the questions of this visit, by kind: of several pairs the one that keeps them all near half is asked. */
const tally = {};
const tallied = (t, votes) => Object.entries(votes).reduce((a, [k, v]) => { const [r, w] = t[k] || [0, 0]; return a + (v ? ((r + (v > 0) + 1) / (r + w + 3) - 0.5) ** 2 : ((r + 1) / (r + w + 2) - 0.5) ** 2); }, 0);
const enter = (t, votes) => Object.entries(votes).forEach(([k, v]) => v && ((t[k] ??= [0, 0])[v > 0 ? 0 : 1]++));
export async function flopQuestion(drill, { random = Math.random, ...opt } = {}) {
  const asks = asksOf(drill.id);
  const had = new Set(opt.avoid || []);
  const hard = random() < 0.5;
  const ask = any(asks, random);
  const t = (tally[ask] ??= {});
  for (let go = 0; asks.length && go < 10; go++) {
    if (opt.signal?.aborted) return null;
    // Dealt as the drill deals without a wish for hard hands: what is hard here is the pair.
    const d = await drill.make({ ...opt, street: 1, hard: undefined, avoid: undefined }).catch((e) => (e.lost || e.newer || e.message === "cancelled" ? Promise.reject(e) : null));
    if (!d || d.street !== 1 || !d.view?.hands || d.multi) continue;
    // In most hard pairs the weaker hand with the bigger draw is right. So in most easier ones the hand with the bigger draw is wrong, or going by draws would be a trick.
    const x = await pairOn(d, ask, { hard, random, rate: (x) => tallied(t, x.votes), ...(!hard && random() < EVEN && { draw: -1 }) });
    if (!x) continue;
    const l = random() < 0.5 ? [x.good, x.bad] : [x.bad, x.good];
    const right = l.indexOf(x.good);
    const hands = l.map(cardsOf);
    const sig = `two:${ask}:${d.key}:${[...hands].sort().join("-")}`;
    if (had.has(sig)) continue;
    enter(t, x.votes);
    return { kind: "question", type: "which", street: 1, d: x.good, title: d.title, sig, ask: ASKS[ask].ask, note: ASKS[ask].note, options: l.map((h) => ({ cards: h.hero.cards })), right, ok: [right], after: x.why.text, hands, flop: d.flop, board: d.board, about: { ask, code: x.why.code, votes: x.votes, hard: x.hard } };
  }
  return null;
}
