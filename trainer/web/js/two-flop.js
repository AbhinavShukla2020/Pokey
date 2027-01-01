// Two hands in the same decision on the same solved flop: "Which is the better call?" and "Which is the better check-raise?". No page.
// And on a turn solved ahead, after a flop nobody bet or a flop bet that got called: which is the better hand to bet (bot/eval/HARD-LATE.md). Without those turns (late-ready.js) there is no such question.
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
import { readyPlace } from "./drills.js";
import { isBeginner, narrow } from "./beginner.js";
import { sayings } from "./habits.js";
import { byKind, counts, grade, isAggro, kindOf, mainOf } from "./model.js";
import { pct } from "./util.js";
import { drillPart, lateOwn } from "./trust.js";

const ASKS = {
  call: { ask: "Which is the better call?", note: "One of these hands can call here, the other should not.", play: "call", noun: "a call" },
  raise: { ask: "Which is the better check-raise?", note: "One of these hands is worth a raise here, the other is not.", play: "raise", noun: "a raise", does: "raises", rest: "just calling" },
  bet: { ask: "Which is the better bet?", note: "One of these hands is worth a bet here, the other should check.", play: "raise", noun: "a bet", does: "bets", rest: "after a check", late: true },
  again: { ask: "Which is the better hand to bet again?", note: "Your flop bet got called. One of these hands is worth a second bet, the other should check.", play: "raise", noun: "a bet", does: "bets", rest: "after a check", late: true },
  recall: { ask: "Which is the better call against the raise?", note: "One of these hands can call here, the other should not.", play: "call", noun: "a call" },
};
const OF = { "vs-cbet": ["raise", "call"], "vs-raise": ["recall"], "turn-probe": ["bet"], "turn-barrel": ["again"] };
/** Drills whose turns solved ahead have such a decision, for those that ask on turns: which hand of it is in the list does not matter. */
const PLACES = { bet: ["turn-probe"], again: ["turn-barrel", "turn-again"] };
export const asksOf = (id) => OF[id] || [];
/** How often a drill on Hard puts one instead of a hand. */
export const SHARE = { "vs-cbet": 0.3, "vs-raise": 0.4, "turn-probe": 0.4, "turn-barrel": 0.3 };
/** The same in Endless, by what it deals, and on Hard. Of ten, five are about the flop bet, two about the raise after it, and three about a turn. */
const ENDLESS = { both: 0.055, post: 0.11 };
const HARDER = 2;
const WHICH = [[0.5, "vs-cbet"], [0.7, "vs-raise"], [0.85, "turn-probe"], [1, "turn-barrel"]];
export const flopNow = (c, random = Math.random, hard = false) => {
  if (isBeginner() || narrow() || !(random() < (ENDLESS[c] || 0) * (hard ? HARDER : 1))) return null;
  const x = random();
  const id = WHICH.find(([y]) => x < y)[1];
  return drillPart(id) && !lateOwn(drillPart(id)) ? WHICH[+(x >= 0.5)][1] : id; // no grades on a turn (LATE_PARTS in trust.js): then one on a flop
};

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
/** Players who put two of these together: a draw before nothing, a big draw before a small pair, all of it in steps, and any draw before everything below top pair. Where that says nothing they take the stronger hand. */
const made = (d) => ((r) => (r.group >= 4 || r.cat === "top pair" ? 5 : drawOf(d) > 2 ? 4 : r.group >= 2 ? 3 : drawOf(d) > 1 || r.cat === "ace high" ? 2 : 1))(read(d.hero.cards, d.board));
const pair = (d) => read(d.hero.cards, d.board).group >= 2;
const MIXED = {
  over: (a, b) => (drawOf(a) > 1 && !pair(b) && drawOf(b) < 2 ? 1 : 0),
  small: (a, b) => (made(a) === 4 && made(b) < 4 ? 1 : 0),
  ladder: (a, b) => +(made(a) > made(b)),
  any: (a, b) => (drawOf(a) > 1 && made(a) < 5 && drawOf(b) < 2 && made(b) < 5 ? 1 : 0),
};
export const votesOf = (good, bad) => {
  const v = Object.fromEntries(Object.entries(ORDERS).map(([k, f]) => [k, Math.sign(f(good) - f(bad))]));
  for (const [k, f] of Object.entries(MIXED)) v[k] = f(good, bad) - f(bad, good) || v.stronger;
  return v;
};
/** Each of the five simple players (habits.js) goes by what it would do with each hand, and where that is the same takes the stronger one. Hard: most of them are wrong. */
export function isHard(good, bad, play) {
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
  const { noun, does, rest: else_ } = ASKS[ask];
  const i = a.ev.reduce((k, x, j) => (isAggro(a.acts[j]) && (k < 0 || x > a.ev[k]) ? j : k), -1);
  const [p, q] = [m.bets[i], n.bets[i]];
  if (!p || !q || p.called === null || q.called === null || p.eq === null || q.eq === null) return null;
  const rest = (d) => Math.max(...d.ev.filter((_, j) => !isAggro(d.acts[j])));
  const parts = { folds: (p.fold - q.fold) * (a.pot - (p.called + q.called) / 2), called: (1 - (p.fold + q.fold) / 2) * (p.called - q.called), given: rest(b) - rest(a) };
  const lead = parts.folds + parts.called + parts.given;
  const [code, x] = Object.entries(parts).sort((s, t) => t[1] - s[1])[0];
  if (!(lead > 0) || x < lead / 2) return null;
  if (code === "folds") return p.fold - q.fold < WORTH ? null : { code, text: [`The cards of ${A} take away hands that would go on. ${foe} folds ${pct(p.fold)} of the time to ${noun} with it, and ${pct(q.fold)} with ${B}.`] };
  if (code === "called") {
    // A strong hand raises for what worse hands pay, any other for what it can still become.
    if (p.beats >= 0.5 && p.beats - q.beats >= 0.1) return p.beats - q.beats > PLAIN.raise ? null : { code: "value", text: [`${A} ${does} for value: ${pct(p.beats)} of the hands ${foe} goes on with are worse. For ${B} it is only ${pct(q.beats)}.`] };
    const can = p.eq - q.eq >= 0.05 && more(a, b);
    return can ? { code, text: [`${noun[0].toUpperCase()}${noun.slice(1)} gets called too, and then ${A} still has ${can}. ${B} does not.`, `When ${foe} goes on, ${A} wins ${pct(p.eq)} of the time by the end, ${B} ${pct(q.eq)}.`] } : null;
  }
  if (n.beats - m.beats < 0.1 && n.equity - m.equity < 0.05) return null;
  if (kindOf(b.acts[mainOf(b)]) === "fold") return null; // a fold gives nothing up
  return { code, text: [n.beats - m.beats >= 0.1 ? `${B} ${n.beats < 0.5 ? `can win without ${noun}` : `does not need ${noun}`}: it already beats ${pct(n.beats)} of the hands ${foe} can have, ${A} only ${pct(m.beats)}.` : `${B} does not need ${noun}: ${else_}, it wins ${pct(n.equity)} of the time by the end, ${A} only ${pct(m.equity)}.`, `So ${A} gives up less when it ${does}.`] };
}

/* ---------- pairs ---------- */

const one = (l, random) => l[Math.floor(random() * l.length)];
/** `want(votes)`: only one where the simple players do that. `hard`: true or false, or undefined for either. `tries`: how many pairs are looked at closely, each may take some milliseconds. `rate`: of six pairs the one with the lowest figure is taken. */
export async function pairOn(d, ask, { hard, want, random = Math.random, tries = 18, rate, sides = sidesOf(d, ask) } = {}) {
  const { yes, no } = sides;
  if (!yes.length || !no.length) return null;
  const had = new Set();
  const found = [];
  for (let go = 0, looks = 0; go < 400 && looks < tries; go++) {
    const [good, bad] = [one(yes, random), one(no, random)];
    const id = `${cardsOf(good)} ${cardsOf(bad)}`;
    if (had.has(id) || good.hero.cards.some((c) => bad.hero.cards.includes(c))) continue;
    had.add(id);
    const votes = votesOf(good, bad);
    if (want && !want(votes)) continue;
    const tough = isHard(good, bad, ASKS[ask].play);
    if (hard !== undefined && tough !== hard) continue;
    looks++;
    const why = await reasonOf(good, bad, ask);
    if (why) found.push({ good, bad, why, votes, hard: tough });
    if (found.length >= (rate ? 6 : 1)) break;
  }
  return found.length > 1 ? found.reduce((a, b) => (rate(b) < rate(a) ? b : a)) : found[0] || null;
}
const EVEN = { draw: 0.9, ladder: 0.95, over: 0.8, any: { call: 0.7, recall: 0.7, raise: 0.2, bet: 0.4, again: 0.55 }, lower: { call: 0.4 } };
/** How often each simple order was right and wrong in the questions of this visit, by kind: of several pairs the one that keeps them all near half is asked. */
const tally = {};
/** Where the counts begin: orders that come out right too often when a visit is short, as if they had already been so. Without this the first questions of every visit lean the same way. */
const LEAN = { call: { higher: [8, 3], connected: [8, 3], suited: [6, 3] }, recall: { draw: [7, 3], suited: [7, 3], stronger: [3, 7] } };
const tallied = (t, votes) => Object.entries(votes).reduce((a, [k, v]) => { const [r, w] = t[k] || [0, 0]; return a + (v ? ((r + (v > 0) + 1) / (r + w + 3) - 0.5) ** 2 : ((r + 1) / (r + w + 2) - 0.5) ** 2); }, 0);
const enter = (t, votes) => Object.entries(votes).forEach(([k, v]) => v && ((t[k] ??= [0, 0])[v > 0 ? 0 : 1]++));
export async function flopQuestion(drill, { random = Math.random, count = tally, ...opt } = {}) {
  const asks = asksOf(drill.id);
  const had = new Set(opt.avoid || []);
  const hard = random() < 0.5;
  const ask = one(asks, random);
  const t = (count[ask] ??= structuredClone(LEAN[ask] || {}));
  const late = ASKS[ask]?.late;
  // `any`: an easier pair where a pair beats a draw, which goes against who takes every draw.
  // An easier pair is one that the ladder gets right, so a hard one is nearly always one that it gets wrong. In most of those the hand with the bigger draw is right:
  // in most easier pairs of the flop it is wrong, or going by draws would be a trick. On the turn there are hard pairs of both kinds.
  const over = !late && random() < EVEN.over;
  const any = random() < EVEN.any[ask];
  const low = random() < (EVEN.lower[ask] || 0); // an easier pair where the hand with the higher cards is wrong
  const call = ASKS[ask]?.play === "call";
  // Who takes every draw goes by the stronger hand where both have one, and may be wrong there too: for a call it has to be the draw that is wrong, or the bigger draw is right too often.
  const plain = any ? (v) => v.any < 0 && (!call || v.draw < 0) : !late && random() < EVEN.draw && ((v) => v.draw < 0);
  const want = hard ? random() < EVEN.ladder && ((v) => v.ladder < 0 && (!over || v.over < 0)) : low ? (v) => v.higher < 0 && (!plain || plain(v)) : plain;
  // Where 14 flops have no such pair, one that is hard, or not, will do. For a call an easier one still not with the bigger draw right.
  const last = call && !hard && ((v) => v.draw <= 0);
  for (let go = 0; asks.length && go < 24; go++) {
    if (opt.signal?.aborted) return null;
    // Dealt as the drill deals without a wish for hard hands: what is hard here is the pair.
    const make = () => (late ? readyPlace(drill, opt, PLACES[ask]) : drill.make({ ...opt, street: 1, hard: undefined, avoid: undefined }));
    const d = await make().catch((e) => (e.lost || e.newer || e.message === "cancelled" ? Promise.reject(e) : null));
    if (!d || d.street !== drill.street || !d.view?.hands || d.multi) continue;
    const x = await pairOn(d, ask, { hard, want: go < 14 ? want : last, random, rate: (x) => tallied(t, x.votes) });
    if (!x) continue;
    const l = random() < 0.5 ? [x.good, x.bad] : [x.bad, x.good];
    const right = l.indexOf(x.good);
    const hands = l.map(cardsOf);
    const sig = `two:${ask}:${d.key}:${[...hands].sort().join("-")}`;
    if (had.has(sig)) continue;
    enter(t, x.votes);
    return { kind: "question", type: "which", street: d.street, d: x.good, title: d.title, sig, ask: ASKS[ask].ask, note: ASKS[ask].note, options: l.map((h) => ({ cards: h.hero.cards })), right, ok: [right], after: x.why.text, hands, flop: d.flop, board: d.board, about: { ask, code: x.why.code, votes: x.votes, hard: x.hard } };
  }
  return null;
}
