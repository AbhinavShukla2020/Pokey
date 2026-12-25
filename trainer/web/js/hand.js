// A hand the player brings to the tutor: plain data that can be typed in, pasted or described, checked against
// the rules (dealer.js), stepped through, and changed for a "what if". No page and no storage in here.
//
// A hand: {n, hero, cards, stacks, sb, bb, cur, live, board, acts, shown, adds}
//   hero    seat (as in model.js), cards [a, b] or null, stacks in bb by seat at the start
//   sb, bb  the blinds in money, cur "$" (or "" for plain chips), live true for a casino game
//   board   every card dealt so far, acts the actions in order as words: f x c b4.5 r12 a (sizes in bb, a all-in)
//   shown   {seat: [a, b]} cards other players showed, notes [string] what was assumed while reading it
import { bb as num } from "./util.js";
import { SEATS, STREETS, order } from "./model.js";
import { act, deal, inBB, legal, pot, toChips, token } from "./dealer.js";
import { historyLines } from "./playbot.js";
import { inChips, wholeDollars } from "./table-money.js";
import { className, classOf, classCombos, COMBOS, prettyAll } from "./cards.js";

export const MOST = 8;
export const seatsOf = (n) => SEATS[n];
/** Seats in the order they act before the flop. */
export const inOrder = (n) => order(n);
const NEED = [0, 3, 4, 5];

export function blank(o = {}) {
  const n = o.n || 6;
  const bb = o.bb || 2;
  return { n, hero: n - 1, cards: null, stacks: Array(n).fill(100), sb: o.sb ?? bb / 2, bb, cur: "$", live: true, board: [], acts: [], shown: {}, notes: [], ...o };
}

/* ---------- money ---------- */

/** A real amount near x. Sizes are kept in bb, so $7 at $1/$3 comes back as 6.99 and has to be put right. */
function tidyMoney(x) {
  for (const step of [1, 0.5, 0.25, 0.1, 0.05, 0.01]) {
    const y = Math.round(x / step) * step;
    if (Math.abs(y - x) <= Math.max(0.004, Math.abs(x) * 0.004)) return Math.round(y * 100) / 100;
  }
  return Math.round(x * 100) / 100;
}
/** "$12" or "$0.25" for an amount in bb; plain bb when the hand has no money. */
export function money(hand, x) {
  if (!hand.cur) return num(x) + " bb";
  const v = tidyMoney(x * hand.bb);
  return hand.cur + (Number.isInteger(v) ? v.toLocaleString("en") : v.toFixed(2));
}
/** An amount the solver chose, in chips this table has: "$8" for 4.2 bb at a live $1/$2. What the player told is written by money(). */
export const inChipsOf = (hand, x) => (hand.cur && wholeDollars(hand) ? hand.cur + inChips(x, hand).toLocaleString("en") : money(hand, x));
/** What something is worth or costs, in the hand's own money. An amount too small for its coins is not called nothing. */
export function worth(hand, x) {
  const all = Math.abs(x * hand.bb);
  if (!hand.cur) return `${x.toFixed(2).replace("-", "\u2212")} bb`;
  if (all < 0.005) return Math.abs(x) < 0.005 ? `${hand.cur}0` : `under ${hand.cur}0.01`;
  return (x < 0 ? "\u2212" : "") + money(hand, Math.abs(x));
}
export const stakesOf = (hand) => (hand.cur ? `${money({ ...hand, bb: 1 }, hand.sb)}/${money({ ...hand, bb: 1 }, hand.bb)}${hand.live ? " live" : " online"}` : hand.live ? "live" : "online");

/* ---------- following a hand ---------- */

const plain = { "the hand is over": "The hand was already over.", "no need to fold: checking is free": "Nobody had bet, so there was nothing to fold to.", "there is a bet to call": "There was a bet, so checking was not possible.", "there is nothing to call": "There was no bet to call.", "raising is not allowed here": "Raising was not possible there.", "that size is not allowed": "That size is not allowed there." };

/** A deck that deals the known cards to the right places. */
function deckFor(hand) {
  const holes = Array.from({ length: hand.n }, (_, p) => (p === hand.hero ? hand.cards : hand.shown?.[p]) || null);
  const used = new Set([...holes.flat(), ...hand.board].filter((c) => c !== null && c !== undefined));
  const rest = Array.from({ length: 52 }, (_, c) => c).filter((c) => !used.has(c));
  const five = [...hand.board];
  while (five.length < 5) five.push(rest.pop());
  return [...holes.flatMap((h) => h || [rest.pop(), rest.pop()]), ...five, ...rest];
}
/** An action word as dealer.js wants it. Sizes a hair outside the limits, from rounding money, are let through. */
function move(l, t) {
  if (t === "a") return l.canRaise ? { to: l.maxTo } : l.toCall > 0 ? "c" : "x";
  if (!/^[br]\d/.test(t)) return t;
  const to = toChips(parseFloat(t.slice(1)));
  const slack = Math.max(2, to * 0.012);
  return { to: to > l.maxTo && to - l.maxTo <= slack ? l.maxTo : to < l.minTo && l.minTo - to <= slack ? l.minTo : to };
}

/** The table as model.js describes it, just before an action. Unknown cards stay unknown. */
function view(hand, h) {
  const l = legal(h);
  const nm = SEATS[hand.n];
  return {
    street: h.street, board: hand.board.slice(0, NEED[h.street]), pot: inBB(pot(h)), toCall: l ? inBB(l.toCall) : 0, actor: l ? l.seat : -1,
    seats: h.stack.map((x, i) => ({ name: nm[i], stack: inBB(x), bet: h.done ? 0 : inBB(h.bet[i]), folded: h.folded[i], button: i === hand.n - 1, hero: i === hand.hero })),
    hero: { seat: hand.hero, cards: hand.cards || [] }, history: historyLines(h),
  };
}

/**
 * Follow the hand from the deal. Returns
 *   steps  the table before each action and once at the end: {street, board, pot, toCall, actor, seats, hero, history, act}
 *   h      the dealer's hand after the last action, taken: how many actions were legal
 *   need   the street whose cards are missing before play can go on (1 to 3), or 0
 *   legal  what the next player may do, in bb, or null when the hand is over or waits for a card
 *   error  words, when an action was against the rules; everything before it still counts
 */
export function follow(hand, upto = Infinity) {
  let h;
  try {
    h = deal(hand.stacks.map((x) => toChips(x)), { deck: deckFor(hand) });
  } catch {
    return { steps: [], h: null, taken: 0, need: 0, legal: null, error: "The stacks do not make sense." };
  }
  const steps = [];
  const wants = () => (!h.done && hand.board.length < NEED[h.street] ? h.street : 0);
  let error = "";
  let taken = 0;
  for (const t of hand.acts.slice(0, upto)) {
    if (wants()) {
      error = `The ${STREETS[h.street].toLowerCase()} is missing.`;
      break;
    }
    const step = { ...view(hand, h), at: taken };
    try {
      const l = legal(h);
      if (!l) throw new Error("the hand is over");
      act(h, move(l, t));
    } catch (e) {
      error = `${step.actor >= 0 ? `${SEATS[hand.n][step.actor]}, ${STREETS[step.street].toLowerCase()}: ` : ""}${plain[e.message] || e.message}`;
      break;
    }
    steps.push({ ...step, act: h.log[h.log.length - 1] });
    taken++;
  }
  const need = wants();
  const end = view(hand, h);
  // Once nobody can bet any more, the rest of the board is worth showing.
  if (h.done) end.board = hand.board.slice(0, Math.max(NEED[steps.at(-1)?.street || 0], h.runout !== undefined ? hand.board.length : 0));
  const l = need ? null : legal(h);
  return {
    steps: [...steps, { ...end, at: taken, end: true }], h, taken, need, error, over: h.done,
    legal: l && { seat: l.seat, toCall: inBB(l.toCall), canFold: l.canFold, canRaise: l.canRaise, minTo: inBB(l.minTo), maxTo: inBB(l.maxTo), bet: h.cur > 0, pot: inBB(pot(h)) },
  };
}

/** Everything wrong with a hand, in words, or "" when it can be used. */
export function problem(hand) {
  if (!hand || !(hand.n >= 2 && hand.n <= MOST) || hand.stacks?.length !== hand.n) return "The table needs 2 to 8 players.";
  if (!(hand.hero >= 0 && hand.hero < hand.n)) return "Say which seat was yours.";
  if (hand.stacks.some((x) => !(x >= 1 && x <= 2000))) return "Every stack must be between 1 and 2,000 big blinds.";
  if (!(hand.bb > 0) || !(hand.sb >= 0)) return "The blinds do not make sense.";
  if (!hand.cards || hand.cards.length !== 2) return "Your two cards are missing.";
  const all = [...hand.cards, ...hand.board, ...Object.values(hand.shown || {}).flat()];
  if (all.some((c) => !Number.isInteger(c) || c < 0 || c > 51)) return "A card could not be read.";
  if (new Set(all).size !== all.length) return "The same card appears twice.";
  if (![0, 3, 4, 5].includes(hand.board.length)) return "The board needs 3, 4 or 5 cards.";
  if (!Array.isArray(hand.acts) || hand.acts.length > 120 || hand.acts.some((t) => !/^([fxca]|[br]\d+(\.\d+)?)$/.test(t))) return "An action could not be read.";
  return follow(hand).error;
}

/** Keep as much of a changed hand as is still possible, and drop cards of streets that are not reached. */
export function fit(hand) {
  const f = follow(hand);
  const acts = hand.acts.slice(0, f.taken);
  const reach = f.h ? (f.h.done ? (f.h.runout !== undefined ? 5 : NEED[f.steps.at(-2)?.street || 0]) : NEED[f.h.street]) : 0;
  return { hand: { ...hand, acts, board: hand.board.slice(0, reach) }, dropped: hand.acts.length - acts.length };
}

/** Actions with the player's own decisions marked: [{at, seat, name, street, act, mine}] */
export const actions = (hand) => follow(hand).steps.filter((s) => s.act).map((s) => ({ at: s.at, seat: s.act.p, name: s.seats[s.act.p].name, street: s.street, act: s.act, mine: s.act.p === hand.hero }));

/** "raises to $15", in the hand's own money. */
export function says(hand, a) {
  const all = a.allin ? ", all-in" : "";
  return { f: "folds", x: "checks", c: "calls", b: `bets ${money(hand, inBB(a.to || 0))}`, r: `raises to ${money(hand, inBB(a.to || 0))}` }[a.t] + all;
}

export function titleOf(hand) {
  const c = hand.cards && className(classOf(...hand.cards));
  return `${c || "A hand"} in ${SEATS[hand.n][hand.hero]}${hand.board.length ? `, ${prettyAll(hand.board.slice(0, 3))}` : ""}`;
}

/* ---------- from a hand history ---------- */

/** hhparse's hand as one of ours, or {error}. Antes and straddles change the price of everything, so they are refused. */
export function fromHistory(x) {
  const odd = { ante: "It has an ante, which the solver does not know.", straddle: "It has a straddle, which the solver does not know.", post: "Somebody posted an extra blind, which the solver does not know." };
  const bad = x.notes.find((k) => odd[k]);
  if (bad) return { error: odd[bad] };
  const hand = blank({
    n: x.n, hero: x.hero, cards: x.cards, stacks: x.stacks, sb: x.sb, bb: x.bb, cur: x.cur || "", live: x.site === OWN && x.live !== false, board: x.board, shown: x.shown || {},
    acts: x.acts.map((a) => (a.t === "b" || a.t === "r" ? (a.allin ? "a" : a.t + a.to) : a.t)), notes: [...(x.unsure || [])],
  });
  const error = problem(hand);
  return error ? { error } : { hand };
}

/** Where a hand came from when the player entered it, in place of a poker site. */
export const OWN = "Entered by you";
/** A hand entered here in the form of hhparse.js, so that Review my hands keeps and shows it like any other. `net` is null while nobody can know who won. */
export function toHistory(hand, { id, when = null } = {}) {
  const f = follow(hand);
  const r2 = (x) => Math.round(x * 100) / 100;
  const done = f.steps.filter((s) => s.act);
  const live = f.over ? f.h.folded.flatMap((x, p) => (x ? [] : [p])) : [];
  const known = f.over && (f.h.folded[hand.hero] || live.length === 1 || (hand.board.length === 5 && live.every((p) => p === hand.hero || hand.shown?.[p]?.length === 2)));
  return {
    site: OWN, id, when, live: hand.live, sb: hand.sb, bb: hand.bb, cur: hand.cur, n: hand.n, hero: hand.hero, cards: hand.cards, stacks: hand.stacks.map(r2),
    posts: f.steps[0].seats.flatMap((s, p) => (s.bet > 0 ? [{ p, x: s.bet }] : [])),
    acts: done.map(({ street, act: a }) => ({ s: street, p: a.p, t: a.t, ...(a.t !== "f" && a.t !== "x" && { to: r2(inBB(a.to)) }), ...(a.allin && { allin: true }) })),
    board: hand.board, shown: Object.fromEntries(Object.entries(hand.shown || {}).filter(([, c]) => c?.length === 2)), net: known && !hand.straddle ? r2(inBB(f.h.result.net[hand.hero])) : null, notes: hand.straddle ? ["straddle"] : [],
    ...(hand.notes?.length && { unsure: hand.notes }),
  };
}
/** The sizes the player did not remember: "the size of the button's bet on the flop". `hand.unsure` holds the numbers of those actions. */
export const unsureWords = (hand) => actions(hand).filter((a) => hand.unsure?.includes(a.at)).map((a) => `${a.mine ? "Your" : `${a.name}'s`} ${a.act.t === "r" ? "raise" : "bet"} ${a.street ? `on the ${STREETS[a.street].toLowerCase()}` : "before the flop"}, taken as ${money(hand, inBB(a.act.to))}`);

/* ---------- suits the player forgot ---------- */


/** A suit for a card of this rank (0 is a two) that makes the least of a flush with the cards `beside` it, or null when all four are gone. */
export function plainSuit(rank, beside, taken = (c) => beside.includes(c)) {
  const free = [0, 1, 2, 3].map((s) => rank * 4 + s).filter((c) => !taken(c));
  const n = (c) => beside.filter((x) => (x & 3) === (c & 3)).length;
  return free.sort((a, b) => n(a) - n(b))[0] ?? null;
}
/**
 * Two cards for a hand of which only "AKs", "AKo" or "77" is known: suits that are free and make the least of a flush on this board, or null
 * when none are free. They only stand in: whoever shows them says so, and picks again when the board grows.
 */
export function standIn(name, board = [], gone = board) {
  const [a, b] = [...name.slice(0, 2)].map((r) => "23456789TJQKA".indexOf(r));
  const on = (s) => board.filter((c) => (c & 3) === s).length;
  const all = [0, 1, 2, 3].flatMap((x) => [0, 1, 2, 3].filter((y) => (name[2] === "s" ? x === y : a === b ? x > y : x !== y)).map((y) => [x, y]))
    .filter(([x, y]) => !gone.includes(a * 4 + x) && !gone.includes(b * 4 + y));
  const [best] = all.sort((p, q) => Math.max(on(p[0]), on(p[1])) - Math.max(on(q[0]), on(q[1])) || on(p[0]) + on(p[1]) - on(q[0]) - on(q[1]));
  return best ? [a * 4 + best[0], b * 4 + best[1]] : null;
}
/**
 * The hand with every guessed suit (`hand.suits`, the cards) looked at again now that all cards are known: a flush or a draw to one would
 * have been remembered, so none may come from a guess.
 */
export function settleSuits(hand) {
  let out = hand;
  let suits = (hand.suits || []).filter((c) => [...(hand.cards || []), ...hand.board].includes(c));
  for (const c of [...suits]) {
    const near = [...out.cards, ...out.board];
    if (near.filter((x) => (x & 3) === (c & 3)).length < 3) continue;
    const all = [...near, ...Object.values(out.shown || {}).flat()];
    const to = plainSuit(c >> 2, near.filter((x) => x !== c), (x) => x !== c && all.includes(x));
    const put = (l) => l.map((x) => (x === c ? to : x));
    out = { ...out, cards: put(out.cards), board: put(out.board) };
    suits = put(suits);
  }
  return { ...out, suits };
}
export const suitWords = (hand) => (hand.suits || []).map((c) => `The suit of ${hand.cards.includes(c) ? "your" : "the"} ${"23456789TJQKA"[c >> 2].replace("T", "10")}${hand.cards.includes(c) ? "" : ` on the ${STREETS[Math.max(1, hand.board.indexOf(c) - 1)].toLowerCase()}`}, taken as ${["clubs", "diamonds", "hearts", "spades"][c & 3]}`);

/* ---------- from words, by way of Claude ---------- */

const ALIAS = { BU: "BTN", BUTTON: "BTN", D: "BTN", DEALER: "BTN", CUTOFF: "CO", HIJACK: "HJ", MP: "HJ", MP2: "HJ", LOJACK: "LJ", MP1: "LJ", EP: "UTG", "UTG+1": "UTG1", "UTG 1": "UTG1", "UNDER THE GUN": "UTG", SMALLBLIND: "SB", "SMALL BLIND": "SB", BIGBLIND: "BB", "BIG BLIND": "BB" };
/** Seat number of a name at a table of n. A lojack at a six-handed table is the first seat to act. */
export function seatOf(n, name) {
  const t = String(name ?? "").trim().toUpperCase();
  const list = SEATS[n];
  const k = list.indexOf(t) >= 0 ? t : ALIAS[t] || t;
  const i = list.indexOf(k);
  if (i >= 0) return i;
  if (n === 2 && k === "SB") return 1;
  if ((k === "LJ" || k === "UTG1") && n > 3) return 2;
  if (k === "HJ" && n === 5) return 2;
  return -1;
}
/** Cards written as "AhKd", "Ah Kd" or a class like "AKs"; suits that were not said are picked clear of the others. */
export function readCards(text, parse, taken = []) {
  const t = String(text ?? "").trim();
  const cs = parse(t);
  if (cs && cs.length) return { cards: cs };
  const m = /^(10|[2-9TJQKA])(10|[2-9TJQKA])\s*(s|o|suited|offsuit|off)?$/i.exec(t.replace(/\s+/g, ""));
  if (!m) return null;
  const up = (r) => (r === "10" ? "T" : r.toUpperCase());
  const [a, b] = [up(m[1]), up(m[2])];
  const want = a + b + (a === b ? "" : /^s/i.test(m[3] || "") ? "s" : "o");
  const swapped = b + a + want.slice(2);
  const k = COMBOS.findIndex(([x, y], c) => c >= 0 && [want, swapped].includes(className(classOf(x, y))) && !taken.includes(x) && !taken.includes(y));
  return k < 0 ? null : { cards: [...COMBOS[classCombos(classOf(...COMBOS[k])).find((c) => COMBOS[c].every((x) => !taken.includes(x)))]].reverse(), guessed: true };
}

const STREET = { preflop: 0, pre: 0, flop: 1, turn: 2, river: 3 };
/**
 * Build a hand from the plain description Claude writes (see hand-words.js). Players it leaves out fold, or check
 * where that is free; every such guess is listed in `notes`. Throws words that Claude or the player can act on.
 */
export function assemble(x, parse) {
  const no = (t) => { throw new Error(t); };
  const n = Math.round(+x.players || 6);
  if (n < 2 || n > MOST) no("The table must have 2 to 8 players.");
  const names = SEATS[n];
  const seat = (s) => {
    const i = seatOf(n, s);
    return i < 0 ? no(`There is no seat "${String(s).slice(0, 12)}" at a table of ${n}. Use ${inOrder(n).map((p) => names[p]).join(", ")}.`) : i;
  };
  const notes = (Array.isArray(x.assumed) ? x.assumed : []).map((t) => String(t).slice(0, 140)).filter(Boolean).slice(0, 8);
  const big = +x.stakes?.bb || 0;
  const cur = big > 0 ? (String(x.stakes.currency ?? "$").match(/^[$\u20ac\u00a3]$/)?.[0] ?? "$") : "";
  const unit = x.unit === "bb" || !big ? 1 : big;
  const hero = seat(x.hero);
  const board = x.board ? parse(String(x.board)) : [];
  if (!board || ![0, 3, 4, 5].includes(board.length)) no("The board must be 3, 4 or 5 different cards, like Kd8c5h 2s.");
  const mine = readCards(x.cards, parse, board) || no("The player's two cards could not be read. Write them like AhKd.");
  if (mine.cards.length !== 2) no("The player holds exactly two cards.");
  if (mine.guessed) notes.push("Suits of your cards");
  const size = (v) => {
    const y = parseFloat(String(v).replace(/[^\d.]/g, ""));
    return y > 0 ? y / unit : NaN;
  };
  const stacks = Array(n).fill(100);
  const given = x.stacks && typeof x.stacks === "object" ? x.stacks : {};
  if (given.all !== undefined) stacks.fill(size(given.all));
  else if (Object.keys(given).length < n) notes.push(Object.keys(given).length ? "100 bb for the stacks you did not mention" : "100 bb stacks");
  for (const [k, v] of Object.entries(given)) if (k !== "all") stacks[seat(k)] = size(v);
  if (stacks.some((s) => !(s >= 1 && s <= 2000))) no("A stack could not be read. Give stacks in the same unit as the bets.");
  const shown = {};
  for (const [k, v] of Object.entries(x.shown && typeof x.shown === "object" ? x.shown : {})) {
    const c = parse(String(v));
    if (c?.length === 2 && seat(k) !== hero) shown[seat(k)] = c;
  }
  const known = [...mine.cards, ...board, ...Object.values(shown).flat()];
  if (new Set(known).size !== known.length) no("The same card appears twice.");
  let hand = blank({ n, hero, cards: mine.cards, stacks, bb: big || 1, sb: big ? +x.stakes?.sb || big / 2 : 0.5, cur, live: x.stakes?.live !== false, board, shown, notes });
  const filled = new Set();
  let street = 0;
  for (const a of (Array.isArray(x.actions) ? x.actions : []).slice(0, 80)) {
    const s = STREET[String(a.street ?? "").toLowerCase()] ?? street;
    if (s < street) no("The actions are not in order.");
    street = s;
    const who = seat(a.seat);
    let word = null;
    for (let guard = 0; guard < 40; guard++) {
      const f = follow(hand);
      if (f.error) no(f.error);
      if (f.need) no(`The ${STREETS[f.need].toLowerCase()} cards are missing.`);
      if (!f.legal) no(`${names[who]} acts, but the hand is already over.`);
      const l = f.legal;
      const now = f.h.street;
      if (now > s) no(`${names[who]}'s action belongs to the ${STREETS[s].toLowerCase()}, but that street is already finished.`);
      if (now === s && l.seat === who) {
        const kind = String(a.action ?? a.a ?? "").toLowerCase();
        if (/fold/.test(kind)) word = "f";
        else if (/check/.test(kind)) word = "x";
        else if (/all.?in|shove|jam/.test(kind)) word = "a";
        else if (/call|limp/.test(kind)) word = "c";
        else if (/bet|raise|open/.test(kind)) {
          const to = size(a.to ?? a.amount ?? a.size);
          if (!(to > 0)) no(`${names[who]}'s ${kind} on the ${STREETS[s].toLowerCase()} has no size. Give the total in "to".`);
          word = (l.bet ? "r" : "b") + Math.round(to * 1000) / 1000;
          if (to >= l.maxTo - 0.011) word = "a";
        } else no(`"${kind.slice(0, 20)}" is not an action.`);
        if (word === "f" && !l.canFold) word = "x";
        break;
      }
      // Somebody was left out.
      hand = { ...hand, acts: [...hand.acts, l.canFold ? "f" : "x"] };
      if (l.seat === hero) no(`It is the player's turn (${names[hero]}) on the ${STREETS[now].toLowerCase()} before ${names[who]} acts. Say what the player did.`);
      if (!(now === 0 && l.canFold)) filled.add(`${names[l.seat]} ${l.canFold ? "folds" : "checks"} on the ${STREETS[now].toLowerCase()}`);
    }
    const next = { ...hand, acts: [...hand.acts, word] };
    const f = follow(next);
    if (f.taken < next.acts.length) no(f.error);
    hand = next;
  }
  // Players left behind on the last street without a word, when the board shows that play went on.
  for (let guard = 0; guard < 30; guard++) {
    const f = follow(hand);
    if (!f.legal || NEED[f.h.street] >= hand.board.length || f.legal.seat === hero) break;
    hand = { ...hand, acts: [...hand.acts, f.legal.canFold ? "f" : "x"] };
    filled.add(`${names[f.legal.seat]} ${f.legal.canFold ? "folds" : "checks"} on the ${STREETS[f.h.street].toLowerCase()}`);
  }
  hand.notes = [...new Set([...notes, ...filled])].slice(0, 10);
  const out = fit(hand).hand;
  if (out.board.length < board.length) out.notes.push("Later board cards were left out, because the betting does not reach them");
  const bad = problem(out);
  return bad ? no(bad) : out;
}

/* ---------- what if ---------- */

/** The same story told with the player in another seat: the two seats trade places, and every street is played in the new order. */
export function moveSeat(hand, to) {
  const from = hand.hero;
  if (to === from) return hand;
  const trade = (p) => (p === from ? to : p === to ? from : p);
  const plans = [0, 1, 2, 3].map(() => new Map());
  for (const a of actions(hand)) {
    const m = plans[a.street];
    const p = trade(a.seat);
    m.set(p, [...(m.get(p) || []), token(a.act)]);
  }
  const stacks = [...hand.stacks];
  [stacks[from], stacks[to]] = [stacks[to], stacks[from]];
  const shown = Object.fromEntries(Object.entries(hand.shown || {}).map(([p, c]) => [trade(+p), c]));
  let out = { ...hand, hero: to, stacks, shown, acts: [] };
  for (let guard = 0; guard < 120; guard++) {
    const f = follow(out);
    if (!f.legal) break;
    const l = f.legal;
    const plan = plans[f.h.street].get(l.seat) || [];
    if (!plan.length && f.h.street > 0 && ![...plans[f.h.street].values()].some((x) => x.length)) break;
    let word = null;
    while (plan.length && !word) {
      const t = plan.shift();
      if (t === "f" && l.canFold) word = "f";
      else if (t === "x" && !l.canFold) word = "x";
      else if (t === "c" && l.toCall > 0) word = "c";
      else if (/^[br]/.test(t) && l.canRaise) {
        const x = parseFloat(t.slice(1));
        word = x >= l.maxTo ? "a" : x >= l.minTo ? (l.bet ? "r" : "b") + x : l.toCall > 0 ? "c" : null;
      } else if (/^[br]/.test(t) && l.toCall > 0) word = "c";
    }
    out = { ...out, acts: [...out.acts, word || (l.canFold ? "f" : "x")] };
  }
  return fit(out).hand;
}

/**
 * Change one thing. change: {cards, flop, turn, river (card numbers), seat, stack (bb, everyone), act: {at, word}}.
 * Returns {hand, label, dropped}, or throws words.
 */
export function vary(hand, change) {
  const no = (t) => { throw new Error(t); };
  let out = { ...hand, notes: [] };
  const said = [];
  if (change.cards) {
    out.cards = change.cards;
    said.push(`You hold ${prettyAll(change.cards)}`);
  }
  const board = [...hand.board];
  if (change.flop) (board.splice(0, 3, ...change.flop), said.push(`Flop ${prettyAll(change.flop)}`));
  for (const [k, i, w] of [["turn", 3, "Turn"], ["river", 4, "River"]]) {
    if (change[k] === undefined || change[k] === null) continue;
    if (board.length < i) no(`The hand has no ${w.toLowerCase()} to change.`);
    board[i] = change[k];
    said.push(`${w} ${prettyAll([change[k]])}`);
  }
  out.board = board;
  if (change.stack) (out.stacks = out.stacks.map(() => change.stack), said.push(`${num(change.stack)} bb stacks`));
  if (change.seat !== undefined && change.seat !== hand.hero) (out = moveSeat(out, change.seat), said.push(`You in ${SEATS[hand.n][change.seat]}`));
  if (change.act) {
    const { at, word } = change.act;
    const was = actions(out)[at] || no("There is no such action in the hand.");
    const l = follow({ ...out, acts: out.acts.slice(0, at) }).legal;
    let t = word;
    if (/^[br]/.test(t)) t = parseFloat(t.slice(1)) >= l.maxTo - 0.011 ? "a" : (l.bet ? "r" : "b") + t.slice(1);
    const one = follow({ ...out, acts: [...out.acts.slice(0, at), t] });
    if (one.taken <= at) no(one.error);
    out.acts = [...out.acts.slice(0, at), t, ...out.acts.slice(at + 1)];
    said.push(`${was.name} ${says(out, one.steps[at].act)}`);
  }
  const dup = [...(out.cards || []), ...out.board, ...Object.values(out.shown || {}).flat()];
  if (new Set(dup).size !== dup.length) no("That card is already in the hand.");
  const f = fit(out);
  const bad = problem(f.hand);
  if (bad) no(bad);
  if (!said.length) no("Nothing was changed.");
  return { hand: f.hand, label: said.join(", "), dropped: f.dropped };
}

/** Players still in at the start of a street, and before an action. */
export const liveAt = (step) => step.seats.filter((s) => !s.folded).length;
