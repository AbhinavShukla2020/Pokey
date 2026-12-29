// How hard a decision is for a person: not what a mistake costs, but whether the usual habits find the answer. Pure, no page, and it touches no grade.
//
//   sayings(d)     -> [{id, kind}]: what a few simple players do here, going by their own cards alone
//   lookOf(d)      -> how many of them are wrong, and what the hand looks like
//   hardSay(d)     -> why a hand was hard, in words
//
// A decision is `clear` when today's rules (grade() in model.js) call the solver's play right and at least one other kind of play wrong.
// It is `hard` when it is clear and at least half of those players are graded wrong, `trivial` when none of them is wrong.
import { classOf, rank, read, suit } from "./cards.js";
import { byKind, counts, grade, kindOf, mainOf } from "./model.js";

const has = (r, ...k) => r.draws.some((x) => k.includes(x.k));

/** What the cards look like at first sight: all that these players go by. */
export function sight(cards, board) {
  const r = read(cards, board);
  return {
    r, two: r.group >= 5, top: r.group >= 4 || r.cat === "top pair", pair: r.group >= 2, ace: r.group === 1 && r.cat === "ace high",
    draw: has(r, "flush draw", "straight draw"), thin: has(r, "gutshot"),
  };
}
/** The players after the flop. `first(s, d)`: nobody has bet yet; `facing(s, d)`: somebody has. Each names a kind of play. */
const AFTER = [
  { id: "rules", say: "bets top pair or better, calls with a pair or a good draw", first: (s) => (s.top ? "raise" : "check"), facing: (s) => (s.pair || s.draw ? "call" : "fold") },
  { id: "sticky", say: "never folds a pair", first: (s) => (s.pair ? "raise" : "check"), facing: (s) => (s.two ? "raise" : s.pair || s.draw || s.thin || s.ace ? "call" : "fold") },
  { id: "tight", say: "folds without a good pair", first: (s) => (s.top ? "raise" : "check"), facing: (s) => (s.two ? "raise" : s.top || (s.draw && s.r.group > 0) ? "call" : "fold") },
  { id: "gives-up", say: "always bets the flop, then gives up", first: (s, d) => (s.two || (d.street === 1 && d.raiser) ? "raise" : "check"), facing: (s) => (s.pair || s.draw ? "call" : "fold") },
  { id: "passive", say: "never raises or bluffs", first: (s) => (s.two ? "raise" : "check"), facing: (s) => (s.pair || s.draw || s.thin ? "call" : "fold") },
];
/** Before the flop: three charts by look, the same from every seat. x, y: the ranks, high one first. */
const seen = (c) => {
  const [x, y] = c.map(rank).sort((a, b) => b - a);
  return { x, y, pair: x === y, suited: suit(c[0]) === suit(c[1]) };
};
const LOOKS = {
  usual: (h) => h.pair || (h.x === 12 && (h.suited || h.y >= 7)) || (h.suited ? h.y >= 8 || (h.x - h.y === 1 && h.y >= 3) : h.y >= 8 && h.x >= 10),
  tight: (h) => (h.pair ? h.x >= 5 : h.x === 12 ? h.y >= (h.suited ? 8 : 9) : h.x === 11 && h.y === 10),
  loose: (h) => h.pair || h.x === 12 || h.y >= 7 || (h.suited && (h.x >= 10 || h.x - h.y <= 2)),
};
const big = (h) => (h.pair ? h.x >= 10 : h.x === 12 && h.y === 11);
const BEFORE = [
  { id: "looks", say: "plays what looks good", plays: LOOKS.usual, up: big },
  { id: "careful", say: "plays only strong hands", plays: LOOKS.tight, up: big },
  { id: "loose", say: "plays any ace, any two high cards and most suited ones", plays: LOOKS.loose, up: () => false },
];
export const HABITS = { before: BEFORE, after: AFTER };

/** What each of them does, as a kind of play that is on offer. `x`: {street, cards, board, kinds, facing, raiser, open}. */
function plays(x) {
  const kinds = new Set(x.kinds);
  const can = (k) => (kinds.has(k) ? k : k === "raise" && kinds.has("call") ? "call" : k === "fold" && kinds.has("check") ? "check" : k === "call" && kinds.has("check") ? "check" : k === "call" ? "raise" : "fold");
  if (!x.street) {
    const h = seen(x.cards);
    return BEFORE.map((p) => ({ id: p.id, kind: can(!p.plays(h) ? "fold" : x.open || p.up(h) ? "raise" : "call") }));
  }
  const s = sight(x.cards, x.board);
  return AFTER.map((p) => ({ id: p.id, kind: can(x.facing ? p.facing(s) : p.first(s, x)) }));
}
export const sayings = (d) => plays({ street: d.street, cards: d.hero.cards, board: d.board, kinds: d.acts.map(kindOf), facing: d.toCall > 0, raiser: d.raiser ?? raiserOf(d.entry) === d.hero.seat, open: !d.view?.raises });
/** The same for a stored answer (leaks.flatten). Who raised before the flop is not kept with it: in the pots that are dealt by default it was never the big blind. */
export function sayingsOf(h) {
  if (h.c?.length !== 2 || h.np > 2 || /^mw/.test(h.k || "") || (h.s > 0 && (h.b?.length || 0) < 3)) return [];
  const kinds = h.x.map((a) => kindOf(a));
  const line = String(h.k || "").split("|")[1] || "";
  return plays({ street: h.s, cards: h.c, board: h.b, kinds, facing: kinds.includes("fold"), raiser: h.p !== "BB", open: !/\b[ra]/.test(line) });
}
/** The seat that raised last before the flop, or null in a limped pot. */
export function raiserOf(e) {
  if (!e?.line) return null;
  const n = e.players || 6;
  const out = new Set();
  let last = null;
  let s = 2;
  for (const t of e.line.map(String)) {
    while (out.has(s)) s = (s + 1) % n;
    if (t === "f") out.add(s);
    if (t[0] === "r" || t === "a") last = s;
    s = (s + 1) % n;
  }
  return last;
}

/**
 * {n, wrong, right, trivial, hard, clear, seems, best, look, plain}. `seems`: the wrong play that most of them make. `look`: hands that look the same to
 * all of them have the same one. `plain`: clear, and the basic rules find it.
 */
export function lookOf(d) {
  const marks = {}; // by kind: true right, false wrong, null without a grade
  for (const g of byKind(d)) {
    const x = grade(d, g.i, { simple: true });
    marks[g.kind] = counts(x) ? x.score === 100 : null;
  }
  const best = kindOf(d.acts[mainOf(d)]);
  const clear = marks[best] === true && Object.values(marks).includes(false);
  const say = sayings(d);
  const votes = {};
  for (const x of say) if (marks[x.kind] === false) votes[x.kind] = (votes[x.kind] || 0) + 1;
  const wrong = Object.values(votes).reduce((a, b) => a + b, 0);
  const right = say.filter((x) => marks[x.kind] === true).length;
  const seems = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0] || null;
  return { n: say.length, wrong, right, trivial: !wrong, hard: clear && 2 * wrong >= say.length, clear, seems, best, look: say.map((x) => x.kind).join(), plain: clear && marks[say[0].kind] === true, marks, say };
}

/* ---------- in words ---------- */

const NOW = { fold: "Folding", check: "Checking", call: "Calling", raise: "Raising" };
const AS = { fold: "a fold", check: "a check", call: "a call", raise: "a raise" };
/** What the starting hand has going for it, or against it, at first sight. */
function firstSight(c, up) {
  const h = seen(c);
  const good = [h.pair && "it is a pair", h.x === 12 && !h.pair && "it has an ace", !h.pair && h.x < 12 && h.y >= 8 && "both cards are high", h.suited && "the cards share a suit", !h.pair && h.x - h.y === 1 && "the cards are next to each other"].filter(Boolean);
  const bad = [!h.pair && !h.suited && "the suits differ", !h.pair && h.y <= 6 && `the ${h.y < 6 ? "smaller" : "second"} card is low`, h.pair && h.x <= 6 && "the pair is small"].filter(Boolean);
  return (up ? good : bad).slice(0, 2).join(" and ");
}
/**
 * Why a hand was hard, in a sentence or two, or "" when it was not: what the cards look like, and which play is right all the same. Only what the
 * figures of this very hand show. `have(read)`: a hand in words that fit after "you have" (holding in multiway-lib.js).
 */
export function hardSay(d, have, l = lookOf(d)) {
  if (!l.hard || !l.seems || l.seems === l.best) return "";
  const bet = (k) => k === "raise" && d.street && !(d.toCall > 0);
  const as = (k) => (bet(k) ? "a bet" : AS[k]);
  const now = (k) => (bet(k) ? "Betting" : NOW[k]);
  const why = d.street ? `you have ${have(read(d.hero.cards, d.board))}` : firstSight(d.hero.cards, l.seems !== "fold");
  // A fold is worth nothing, so against it a play is worth more than nothing, or loses.
  const end = l.best === "fold" ? `${now(l.seems)} is a mistake all the same.` : l.seems === "fold" ? `${now(l.best)} is worth it all the same.` : `${now(l.best)} is still the better play.`;
  return `Looks like ${as(l.seems)}${why ? `: ${why}` : ""}. ${end}`;
}
