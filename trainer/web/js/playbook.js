// "My playbook": the player's own short plans, one for each kind of spot after the flop, kept to be looked up, checked and drilled.
// No page in here (playbook-view.js), no solver either (playbook-check.js).
//
//   meta/playbook-<uid>  {kind: "playbook", made, seats, street, facing, pot, players, does, hero?, foe?, role?, side?, before?, flop?, turn?, name?, note?, check?}
//     seats   size of the table the seat names belong to; hero, foe names of seats
//     street  "flop", "turn", "river"; facing "check" (nobody has bet), "bet", "raise"
//     pot     "raised", "3bet", "4bet", "limped"; players 2, or 3 for three and more
//     role    "raiser" or "caller" before the flop; side "ip" (acts last) or "oop"
//     before  on a later street with no bet yet: "bet" (you bet the street before) or "checked" (nobody did)
//     flop    {high?, suits?, shape?}, one word of each of FLOP; turn one of TURN
//     does    what to do with each kind of hand (HANDS): {strong: "big", miss: "check"}. A kind that is missing: the plan says nothing about it
//     note    the player's own words, such as what they think of weak opponents. Nothing checks it, and that is said wherever it is shown
//     check   what the app found (playbook-check.js), with `sign`, the plan it was found for: a plan that was changed since is untested again
// Every other field that is missing means "any". A plan from the playbook is a drill with the id "book-<uid>" (drills.js).
import * as store from "./store.js";
import { agreed, SEATS, actLabel, counts, grade, isAggro, roughSizes } from "./model.js";
import { parse, rank, suit } from "./cards.js";
import { handKind } from "./leaks.js";
import { uid } from "./util.js";
import { FLOP_OPENERS, LATE_PARTS, lateState, openerShut } from "./trust.js";

/* ---------- the words ---------- */

/** Kinds of hands, best first: key, what a row is called, inside a sentence, the name handKind() has for it. */
export const HANDS = [
  ["strong", "Strong hands", "strong hands", "strong made hands", "Two pair or better"],
  ["top", "Top pairs", "top pairs", "top pairs and overpairs", "Overpairs too"],
  ["draw", "Draws", "draws", "draws", "Flush and straight draws"],
  ["weak", "Smaller pairs", "smaller pairs", "middle and small pairs", "Any pair below top pair"],
  ["miss", "Missed hands", "missed hands", "hands that missed", "No pair, no draw"],
];
export const FLOP = {
  high: [["ace", "Ace-high", "ace-high"], ["face", "King or queen", "king- or queen-high"], ["low", "Jack or lower", "jack-high or lower"]],
  suits: [["rainbow", "Three suits", "three suits"], ["two", "Two suits", "two suits"], ["mono", "One suit", "one suit"]],
  shape: [["spread", "Spread out", "spread out"], ["connected", "Connected", "connected"], ["paired", "Paired", "paired"]],
};
export const TURN = [["flush", "Flush comes in", "the flush comes in"], ["straight", "Straight comes in", "a straight comes in"], ["over", "Higher card", "a card higher than the flop comes"], ["pair", "Board pairs", "the board pairs"], ["blank", "Changes little", "the turn changes little"]];
/** What a plan can say, by what the player faces: key, on a button, in a sentence, in the past. */
export const DOES = {
  check: [["check", "Check", "check", "checking"], ["small", "Bet small", "bet small", "betting small"], ["big", "Bet big", "bet big", "betting big"], ["bet", "Bet any size", "bet", "betting"]],
  bet: [["fold", "Fold", "fold", "folding"], ["call", "Call", "call", "calling"], ["raise", "Raise", "raise", "raising"]],
};
DOES.raise = DOES.bet;
export const POTS = [["raised", "Raised once", "raised pot"], ["3bet", "3-bet", "3-bet pot"], ["4bet", "4-bet", "4-bet pot"], ["limped", "Limped", "limped pot"]];
/** A bet up to this much of the pot is a small one: half the pot and less. */
export const SMALL = 0.6;

const wordOf = (list, k, i = 2) => list.find((x) => x[0] === k)?.[i] || "";
export const doing = (p, act, i = 2) => wordOf(DOES[p.facing] || DOES.check, act, i);
const cap = (t) => t && t[0].toUpperCase() + t.slice(1);
const join = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
/** Kinds of hands there are on a street: no draws are left on the river. */
export const handsOn = (street) => HANDS.filter(([k]) => k !== "draw" || street !== "river");

/** The plan itself in a sentence: "Bet big with strong hands, check the rest." */
export function planSay(p) {
  const all = handsOn(p.street);
  const said = all.filter(([k]) => p.does?.[k]);
  if (!said.length) return "Nothing said yet.";
  const acts = [...new Set(said.map(([k]) => p.does[k]))];
  const whole = said.length === all.length;
  if (acts.length === 1 && whole) return `${cap(doing(p, acts[0]))} with every hand.`;
  const of = (a) => said.filter(([k]) => p.does[k] === a);
  // The play most kinds of hands get comes last, as "everything else".
  const rest = whole ? acts.reduce((x, y) => (of(y).length > of(x).length ? y : x)) : null;
  const parts = acts.filter((a) => a !== rest).map((a) => `${doing(p, a)} with ${join(of(a).map((x) => x[2]))}`);
  if (rest) parts.push(of(rest).length > 1 ? `${doing(p, rest)} with everything else` : `${doing(p, rest)} with ${of(rest)[0][2]}`);
  return `${cap(parts.join(", "))}.`;
}
const flopWords = (p) => Object.entries(FLOP).map(([k, l]) => wordOf(l, p.flop?.[k])).filter(Boolean);
/** Where it applies, in short pieces: ["BTN against BB", "you raised", "ace-high flop, three suits"]. */
export function whereSay(p) {
  const f = flopWords(p);
  return [
    p.hero || p.foe ? `${p.hero || "Any seat"}${p.foe ? ` against ${p.foe}` : ""}` : "Any seat",
    p.role && (p.role === "raiser" ? "you raised" : "you called"),
    p.side && (p.side === "ip" ? "you act last" : "you act first"),
    p.players > 2 ? "three or more players" : p.pot !== "raised" && wordOf(POTS, p.pot),
    f.length ? `${p.flop?.high ? `${f[0]} flop${f.length > 1 ? `, ${f.slice(1).join(", ")}` : ""}` : `flop with ${f.join(", ").replace("spread out", "cards spread out").replace("connected", "connected cards").replace("paired", "a pair")}`}` : "any flop",
    p.street !== "flop" && p.turn && wordOf(TURN, p.turn),
    p.street !== "flop" && `on the ${p.street}`,
    p.facing === "bet" ? "facing a bet" : p.facing === "raise" ? "facing a raise" : p.before === "bet" ? "you bet the street before" : p.before === "checked" ? "nobody bet the street before" : p.street === "flop" && "no bet yet",
  ].filter(Boolean);
}
export const planName = (p) => p.name || whereSay(p).slice(0, 5).filter((x) => x !== "any flop").join(", ");

/* ---------- which plan belongs where ---------- */

/** Seats counted from the button, so that a six-handed name and an eight-handed one can be compared: the button 0, the seat before it 1. */
export function seatNo(name, n) {
  const i = SEATS[n]?.indexOf(name) ?? -1;
  return i < 0 ? null : i < 2 && n > 2 ? -2 + i : n - 1 - i;
}
/** The three words for a flop. */
export function flopKind(cards) {
  const r = cards.slice(0, 3).map(rank).sort((a, b) => b - a);
  const s = new Set(cards.slice(0, 3).map(suit)).size;
  return { high: r[0] === 12 ? "ace" : r[0] > 9 ? "face" : "low", suits: ["", "mono", "two", "rainbow"][s], shape: new Set(r).size < 3 ? "paired" : r[0] - r[2] <= 4 ? "connected" : "spread" };
}
/** Pairs of ranks that make a straight with these board cards, the ace low as well. */
const straights = (board) => {
  const has = new Set(board.flatMap((c) => (rank(c) === 12 ? [12, -1] : [rank(c)])));
  const out = new Set();
  for (let low = -1; low < 9; low++) {
    const gap = [0, 1, 2, 3, 4].map((i) => low + i).filter((x) => !has.has(x)).map((x) => (x < 0 ? 12 : x));
    if (gap.length < 3) for (let a = 0; a < 13; a++) for (let b = 0; b <= a; b++) if (gap.every((x) => x === a || x === b)) out.add(`${a},${b}`);
  }
  return out;
};
/** Does the turn card bring straights that players draw to? One that only a single gutshot makes, such as QJ when a ten comes on K92, is none. */
const straightens = (flop, card) => {
  const before = straights(flop);
  return [...straights([...flop, card])].filter((x) => !before.has(x)).length > 1;
};
/** Everything a turn card does: a higher card can bring the flush as well. */
export function turnKinds(flop, card) {
  const out = [];
  if (flop.filter((c) => suit(c) === suit(card)).length > 1) out.push("flush");
  if (straightens(flop, card)) out.push("straight");
  if (flop.every((c) => rank(card) > rank(c))) out.push("over");
  if (flop.some((c) => rank(c) === rank(card))) out.push("pair");
  return out.length ? out : ["blank"];
}
export const flopFits = (p, cards) => ((k) => Object.keys(FLOP).every((x) => !p.flop?.[x] || p.flop[x] === k[x]))(flopKind(cards));
export const turnFits = (p, flop, card) => !p.turn || turnKinds(flop, card).includes(p.turn);

/** Does a plan speak about this spot (spotOf)? A higher number says more exactly so, 0 not at all. */
export function fits(p, s) {
  if (p.street !== s.street || p.facing !== s.facing || (p.players > 2) !== (s.players > 2) || p.pot !== s.pot) return 0;
  let n = 1;
  for (const k of ["hero", "foe"]) if (p[k]) {
    if (seatNo(p[k], p.seats) !== seatNo(s[k], s.seats)) return 0;
    n++;
  }
  for (const k of ["role", "side", "before"]) if (p[k]) {
    if (p[k] !== s[k]) return 0;
    n++;
  }
  if (!flopFits(p, s.board) || (p.turn && !(s.board.length > 3 && turnFits(p, s.board.slice(0, 3), s.board[3])))) return 0;
  return n + Object.values(p.flop || {}).filter(Boolean).length + !!p.turn;
}

const UP = / (bets|raises to) /;
/**
 * The spot of a decision after the flop (model.js), or null: {seats, hero, foe, role, side, pot, players, street, facing, before, board}.
 * Read from what was told at the table, so that every kind of decision has one.
 */
export function spotOf(d) {
  if (!d?.street || !(d.board?.length > 2) || !Array.isArray(d.history) || !d.seats?.length) return null;
  const parts = [[]]; // actions by street
  for (const t of d.history) /^(Flop|Turn|River)\b/.test(t) ? parts.push([]) : parts.at(-1).push(t);
  const ups = parts.map((l) => l.filter((t) => UP.test(t)).map((t) => t.split(" ")[0]));
  const live = d.seats.map((s, i) => ({ ...s, i })).filter((s) => !s.folded);
  const me = d.seats[d.hero.seat].name;
  const now = ups[d.street] || [];
  const last = ups[d.street - 1]?.at(-1);
  const many = d.multi || d.limits || live.length > 2;
  return {
    seats: d.seats.length, hero: me, ...(!many && { foe: live.find((s) => s.name !== me)?.name }), players: many ? 3 : 2,
    pot: ["limped", "raised", "3bet", "4bet"][Math.min(3, ups[0].length)], ...(ups[0].length && { role: ups[0].at(-1) === me ? "raiser" : "caller" }), side: live.at(-1).name === me ? "ip" : "oop",
    street: ["", "flop", "turn", "river"][d.street], facing: !now.length || !(d.toCall > 0) ? "check" : now.length > 1 ? "raise" : "bet",
    ...(d.street > 1 && !now.length && (last === me || !last) && { before: last ? "bet" : "checked" }), board: [...d.board],
  };
}
/** The same for a place in Study: {line, seats: [oop, ip], players} of the flop, the acts so far [{p, street, a}], and the decision there. */
export function studySpot({ line, seats, players = 6 }, past, v) {
  const names = SEATS[players];
  const up = line.map(String).filter((t) => /^(r|a)/.test(t)).length;
  let [s, last] = [2, null];
  const out = new Set();
  for (const t of line.map(String)) {
    while (out.has(s)) s = (s + 1) % players;
    if (t === "f") out.add(s);
    if (/^(r|a)/.test(t)) last = s;
    s = (s + 1) % players;
  }
  const p = v.player;
  const on = (st) => past.filter((x) => x.street === st && isAggro(x.a));
  const [now, before] = [on(v.street), on(v.street - 1).at(-1)?.p];
  return {
    seats: players, hero: names[seats[p]], foe: names[seats[1 - p]], players: 2, pot: ["limped", "raised", "3bet", "4bet"][Math.min(3, up)], ...(last !== null && { role: last === seats[p] ? "raiser" : "caller" }), side: p ? "ip" : "oop",
    street: ["", "flop", "turn", "river"][v.street], facing: !now.length ? "check" : now.length > 1 ? "raise" : "bet", ...(v.street > 1 && !now.length && (before === p || before === undefined) && { before: before === p ? "bet" : "checked" }), board: [...v.board],
  };
}
/** A plan to be filled in for such a spot. */
export function planFrom(s) {
  const { board, ...x } = s;
  return { ...x, flop: flopKind(board), ...(board.length > 3 && { turn: turnKinds(board.slice(0, 3), board[3])[0] }), does: {} };
}
/** An empty one. */
export const blank = (seats) => ({ seats, street: "flop", facing: "check", pot: "raised", players: 2, does: {} });

/* ---------- what a plan says about a hand ---------- */

/** The kind of a hand on a board: a key of HANDS. */
export const kindOfHand = (cards, board) => ((k) => HANDS.find((x) => x[3] === k)?.[0])(handKind({ s: board.length - 2, c: cards, b: board }));
/** The actions of a decision that are what the plan's word means. Where only one size is on offer, `sized` is false: then only betting itself can be judged. */
export function meant(word, d) {
  const by = (f) => d.acts.flatMap((a, i) => (f(a) ? [i] : []));
  const kind = { check: "x", fold: "f", call: "c" }[word];
  if (kind) return { all: by((a) => a.t === kind), sized: true };
  const ups = by(isAggro);
  if (word === "bet" || word === "raise") return { all: ups, sized: false };
  const own = ups.filter((i) => (d.acts[i].to / d.pot <= SMALL) === (word === "small"));
  return own.length ? { all: own, sized: true } : { all: ups, sized: false };
}
/** What the plan does with the hand of this decision: {hand, word, all, sized, i}, `i` the action it comes to. Null where it says nothing. */
export function says(p, d) {
  const hand = kindOfHand(d.hero.cards, d.board);
  const word = p.does?.[hand];
  if (!word) return null;
  const m = meant(word, d);
  if (!m.all.length) return null; // no raise is left to make, say
  return { hand, word, ...m, i: m.all.reduce((x, y) => (d.freq[y] > d.freq[x] || (d.freq[y] === d.freq[x] && d.ev && d.ev[y] > d.ev[x]) ? y : x)) };
}
/** Did the player do what the plan says? true, false, or null where it says nothing. `simple`: answered without a size. */
export function followed(p, d, i, { simple } = {}) {
  const s = says(p, d);
  if (!s) return null;
  return s.all.includes(i) || (!!simple && isAggro(d.acts[i]) && isAggro(d.acts[s.i]));
}

/* ---------- kept on the account ---------- */

/** Which flops, turns and rivers have grades (trust.js): a check made while others had them says nothing any more. */
const gradedNow = () => [...Object.keys(LATE_PARTS).flatMap((p) => Object.keys(FLOP_OPENERS).map((who) => lateState(p, who))), ...Object.keys(FLOP_OPENERS).map((x) => +openerShut(x))].join();
/** Everything the check rests on. */
export const signOf = (p) => JSON.stringify([p.seats, p.hero, p.foe, p.role, p.side, p.pot, p.players, p.street, p.facing, p.before, p.flop?.high, p.flop?.suits, p.flop?.shape, p.turn, ...HANDS.map(([k]) => p.does?.[k]), gradedNow()].map((x) => x ?? 0));
/** The last check, if the plan is still the one that was checked. */
export const checkOf = (p) => (p.check && p.check.sign === signOf(p) ? p.check : null);

const LISTS = { street: ["flop", "turn", "river"], facing: ["check", "bet", "raise"], pot: POTS.map((x) => x[0]), role: ["raiser", "caller"], side: ["ip", "oop"], before: ["bet", "checked"], turn: TURN.map((x) => x[0]) };
/** What can be read of a stored plan. Anything odd is left out, and what is not a plan at all gives null. */
export function tidy(x) {
  if (!x || typeof x !== "object" || x.kind !== "playbook") return null;
  const p = { ...blank(SEATS[x.seats] ? x.seats : 6), made: x.made || 0 };
  for (const [k, l] of Object.entries(LISTS)) if (l.includes(x[k])) p[k] = x[k];
  for (const k of ["hero", "foe"]) if (SEATS[p.seats].includes(x[k])) p[k] = x[k];
  p.players = x.players > 2 ? 3 : 2;
  if (p.street === "flop") delete p.turn;
  if (p.street === "flop" || p.facing !== "check") delete p.before;
  const flop = Object.fromEntries(Object.entries(FLOP).flatMap(([k, l]) => (l.some((y) => y[0] === x.flop?.[k]) ? [[k, x.flop[k]]] : [])));
  if (Object.keys(flop).length) p.flop = flop;
  for (const [k] of handsOn(p.street)) if (DOES[p.facing].some((y) => y[0] === x.does?.[k])) p.does[k] = x.does[k];
  for (const [k, n] of [["name", 60], ["note", 400]]) if (typeof x[k] === "string" && x[k].trim()) p[k] = x[k].trim().slice(0, n);
  if (x.check && typeof x.check === "object") p.check = x.check;
  return x.id ? { ...p, id: x.id } : p;
}
export const plans = () => store.all("meta").filter((m) => m.kind === "playbook" && /^playbook-/.test(m.id)).map(tidy).filter(Boolean).sort((a, b) => b.made - a.made);
/** One by its uid, or null. */
export const planOf = (u) => ((x) => (x ? tidy({ ...x, id: "playbook-" + u }) : null))(store.get("meta", "playbook-" + u));
export const uidOf = (p) => p.id?.slice(9);
/** Keeps a plan and gives its uid. A check for another plan than this is dropped. */
export function savePlan(plan) {
  const u = uidOf(plan) || uid();
  const p = tidy({ ...plan, kind: "playbook", made: plan.made || Date.now() });
  delete p.id;
  if (!checkOf(p)) delete p.check;
  store.put("meta", "playbook-" + u, { kind: "playbook", ...p });
  return u;
}
/** Sentences to remember, kept from the tutor's questions: {id, text, from, made}. No plans: they are about how to think and are not checked again. */
export const rules = () => store.all("meta").filter((m) => m.kind === "rule" && typeof m.text === "string" && m.text.trim()).map((m) => ({ id: m.id, text: m.text.slice(0, 400), from: typeof m.from === "string" ? m.from.slice(0, 120) : "", made: m.made || 0 })).sort((a, b) => b.made - a.made);
export function keepRule({ text, from = "" }) {
  const old = rules().find((r) => r.text === text);
  if (old) return old.id;
  const id = "rule-" + uid();
  store.put("meta", id, { kind: "rule", text: String(text).slice(0, 400), from: String(from).slice(0, 120), made: Date.now() });
  return id;
}
export const dropRule = (id) => /^rule-/.test(id) && store.remove("meta", id);
export const dropPlan = (u) => store.remove("meta", "playbook-" + u);
/** Put a result with a plan, unless the plan was changed or deleted while it was worked out. */
export function keepCheck(u, check) {
  const p = planOf(u);
  if (!p || signOf(p) !== check.sign) return false;
  savePlan({ ...p, check });
  return true;
}
/** The plans for a spot, the most exact first. */
export const plansFor = (s, list = plans()) => (s ? list.map((p) => [fits(p, s), p]).filter(([n]) => n).sort((a, b) => b[0] - a[0]).map(([, p]) => p) : []);
/** Between two hands: the plans that may matter for a seat and a flop ({seat, n, flop: {high?, suits?, shape?}}). A plan that leaves something open stays in, after the exact ones. */
export function lookUp({ seat, n, flop = {} }, list = plans()) {
  const score = (p) => {
    let s = 1;
    if (seat && p.hero) {
      if (seatNo(p.hero, p.seats) !== seatNo(seat, n)) return 0;
      s++;
    }
    for (const k of Object.keys(FLOP)) if (flop[k] && p.flop?.[k]) {
      if (flop[k] !== p.flop[k]) return 0;
      s++;
    }
    return s;
  };
  const at = { flop: 0, turn: 1, river: 2 };
  return list.map((p) => [score(p), p]).filter(([s]) => s).sort((a, b) => b[0] - a[0] || at[a[1].street] - at[b[1].street]).map(([, p]) => p);
}

/* ---------- an answer and the plan ---------- */

/** The plan whose drill a decision comes from. */
export const planBehind = (d) => (/^book-/.test(d?.drill || "") ? planOf(d.drill.slice(5)) : null);

/** The words under an answer: {plan, did, text}, or null where no plan speaks about the hand. `did`: was it followed? `write` puts an action into words. */
export function besideThePlan(e, plan = planBehind(e.d) || plansFor(spotOf(e.d)).find((p) => says(p, e.d)), write = actLabel) {
  const s = plan && says(plan, e.d);
  if (!s) return null;
  const did = followed(plan, e.d, e.i, { simple: e.a?.sm });
  const own = grade(e.d, s.i, { simple: e.a?.sm || !s.sized });
  const [right, planRight] = [counts(e.g) ? e.g.score === 100 : null, counts(own) ? own.score === 100 : null];
  // On a flop solved with one river size only the kind of play is graded, never the size.
  const sized = roughSizes(e.d) && isAggro(e.d.acts[s.i]) && s.sized;
  const kind = e.d.toCall > 0 ? "raise" : "bet";
  if (sized && plan.pot === "raised" && plan.players < 3 && (did || isAggro(e.d.acts[e.i]))) {
    const on = right === null ? `Nobody can grade this hand, so it says nothing about the plan.` : `To ${kind} was ${right ? "right" : "wrong"} here.`;
    return { plan, did, text: `${did ? "" : `It says ${wordOf(DOES[plan.facing], s.word)}. `}${on}${right === null ? "" : " How much is not judged on this flop."}` };
  }
  const does = sized ? kind : write(e.d.acts[s.i], { pot: e.d.pot }).toLowerCase();
  // Where our answers are rough they may grade a hand, when the player asks for such spots, but they do not judge a plan (cannot() in playbook-check.js).
  const text = (plan.pot !== "raised" && !agreed(e.d)) || plan.players > 2 ? `${did ? "" : `It says ${does}. `}Our answers are too rough in this kind of pot to say whether the plan is right.` : did
    ? right === null ? "Nobody can grade this hand, so it says nothing about the plan." : right ? "And the play was right." : "But the plan is wrong for this hand."
    : planRight === null ? `Your plan says ${does}. Nobody can say here whether that is right.`
      : planRight ? right ? `Your plan says ${does}. That is right as well.` : `Your plan says ${does}, and that ${own.grade === "best" ? "was right" : "would have been fine"}.`
        : right ? `Your plan says ${does}. You did well to leave it: that is wrong for this hand.` : `Your plan says ${does}. That is wrong here too.`;
  return { plan, did, text };
}
/** After a run of plan drill: how often the plan was followed, and how the play did then and otherwise. */
export function runSay(all) {
  const l = all.map((e) => ({ did: e.a?.pf, ok: counts(e.g) ? e.g.score === 100 : null })).filter((x) => x.did !== undefined);
  if (!l.length) return "";
  const at = (did) => l.filter((x) => !!x.did === did && x.ok !== null);
  const right = (x) => `${x.filter((y) => y.ok).length} of ${x.length} right`;
  const [on, off] = [at(true), at(false)];
  return `You followed your plan in ${l.filter((x) => x.did).length} of ${l.length} hand${l.length === 1 ? "" : "s"}${on.length ? `: ${right(on)}` : ""}.${off.length ? ` When you left it: ${right(off)}.` : ""}`;
}
