// How hard a decision is for a person: not what a mistake costs, but whether the usual habits find the answer. Pure, no page, and it touches no grade.
//
//   sayings(d)     -> [{id, kind}]: what a few simple players do here, going by their own cards alone
//   lookOf(d)      -> how many of them are wrong, and what the hand looks like
//   hardSay(d)     -> why a hand was hard, in words
//
// A decision is `clear` when today's rules (grade() in model.js) call the solver's play right and at least one other kind of play wrong.
// It is `hard` when it is clear and at least half of those players are graded wrong, `trivial` when none of them is wrong.
import { COMBOS, classOf, rank, read, suit } from "./cards.js";
import { byKind, counts, grade, kindOf, mainOf, readPreKey } from "./model.js";

const has = (r, ...k) => r.draws.some((x) => k.includes(x.k));

/** What the cards look like at first sight: all that these players go by. */
export function sight(cards, board) {
  const r = read(cards, board);
  return {
    r, sure: r.group >= 6, two: r.group >= 5, top: r.group >= 4 || r.cat === "top pair", pair: r.group >= 2, ace: r.group === 1 && r.cat === "ace high",
    draw: has(r, "flush draw", "straight draw"), thin: has(r, "gutshot"),
  };
}
/** The players after the flop. `first(s, d)`: nobody has bet yet; `facing(s, d)`: somebody has. Each names a kind of play. */
const AFTER = [
  // `sure`: a set, a straight, a flush or better. Nobody just calls with it out of habit, so a hand is not hard for wanting a raise there.
  { id: "rules", say: "bets top pair or better, calls with a pair or a good draw, raises a set or better", first: (s) => (s.top ? "raise" : "check"), facing: (s) => (s.sure ? "raise" : s.pair || s.draw ? "call" : "fold") },
  { id: "sticky", say: "never folds a pair", first: (s) => (s.pair ? "raise" : "check"), facing: (s) => (s.two ? "raise" : s.pair || s.draw || s.thin || s.ace ? "call" : "fold") },
  { id: "tight", say: "folds without a good pair", first: (s) => (s.top ? "raise" : "check"), facing: (s) => (s.two ? "raise" : s.top || (s.draw && s.r.group > 0) ? "call" : "fold") },
  { id: "gives-up", say: "always bets the flop, then gives up", first: (s, d) => (s.two || (d.street === 1 && d.raiser) ? "raise" : "check"), facing: (s) => (s.sure ? "raise" : s.pair || s.draw ? "call" : "fold") },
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
/** The opener against one 3-bet with nobody else in: they have picked the hand to raise with already, and have other habits (written down in bot/eval/VS-THREEBET.md before anything was counted). `last`: they act last after the flop. */
const FINEST = (h) => (h.pair ? h.x >= 8 : h.x === 12 && h.y >= 10);
const PRETTY = (h) => h.y >= 8 || (h.suited && (h.x === 12 || h.x - h.y <= 2));
const AGAINST3 = [
  BEFORE[0],
  { id: "attached", say: "calls with whatever they opened that is suited or a pair", plays: (h) => h.pair || h.suited, up: big },
  { id: "scared", say: "folds all but the best hands", plays: FINEST, up: big },
  { id: "pairs", say: "never folds a pair", plays: (h) => h.pair || FINEST(h), up: big },
  { id: "pretty", say: "calls with pretty hands when they act last", plays: (h, last) => (last ? !h.pair || h.x >= 8 ? PRETTY(h) : false : FINEST(h)), up: big },
];
export const HABITS = { before: BEFORE, against3: AGAINST3, after: AFTER };
/** Is the opener to answer one 3-bet, with nobody else in? Then whether they act last after the flop, else null. */
export function lastAgainst3(line, n = 6) {
  const l = (line || []).map(String);
  const ups = l.flatMap((t, i) => (/^r/.test(t) ? [i] : []));
  if (l.length !== n || ups.length !== 2 || l.some((t, i) => t !== "f" && !ups.includes(i))) return null;
  const [me, foe] = ups.map((i) => (i + 2) % n);
  return me > foe;
}

/** What each of them does, as a kind of play that is on offer. `x`: {street, cards, board, kinds, facing, raiser, open}. */
function plays(x) {
  const kinds = new Set(x.kinds);
  const can = (k) => (kinds.has(k) ? k : k === "raise" && kinds.has("call") ? "call" : k === "fold" && kinds.has("check") ? "check" : k === "call" && kinds.has("check") ? "check" : k === "call" ? "raise" : "fold");
  if (!x.street) {
    const h = seen(x.cards);
    return (typeof x.last === "boolean" ? AGAINST3 : BEFORE).map((p) => ({ id: p.id, kind: can(!p.plays(h, x.last) ? "fold" : x.open || p.up(h) ? "raise" : "call") }));
  }
  const s = sight(x.cards, x.board);
  return AFTER.map((p) => ({ id: p.id, kind: can(x.facing ? p.facing(s) : p.first(s, x)) }));
}
export const sayings = (d) => plays({ street: d.street, cards: d.hero.cards, board: d.board, kinds: d.acts.map(kindOf), facing: d.toCall > 0, raiser: d.raiser ?? raiserOf(d.entry) === d.hero.seat, open: !d.view?.raises, last: d.street ? null : lastAgainst3(d.line, d.seats?.length) });
/** The same for a stored answer (leaks.flatten). Who raised before the flop is not kept with it: in the pots that are dealt by default it was never the big blind. */
export function sayingsOf(h) {
  if (h.c?.length !== 2 || h.np > 2 || /^mw/.test(h.k || "") || (h.s > 0 && (h.b?.length || 0) < 3)) return [];
  const kinds = h.x.map((a) => kindOf(a));
  const line = String(h.k || "").split("|")[1] || "";
  const at = h.s ? null : readPreKey(h.k);
  return plays({ street: h.s, cards: h.c, board: h.b, kinds, facing: kinds.includes("fold"), raiser: h.p !== "BB", open: !/\b[ra]/.test(line), last: at ? lastAgainst3(at.line, at.players) : null });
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
 * all of them have the same one. `plain`: clear, and the basic rules find it. `slip`: a wrong play here costs next to nothing (only with TSolver's charts); `never`: and the chart never makes it.
 */
export function lookOf(d) {
  const marks = {}; // by kind: true right, false wrong, null without a grade
  const slips = []; // the wrong ones by which next to nothing is lost
  let never = true; // does the chart make none of them, not even now and then?
  for (const g of byKind(d)) {
    const x = grade(d, g.i, { simple: true, raw: true });
    marks[g.kind] = counts(x) ? x.score === 100 : null;
    if (x?.slip) slips.push(g.kind), (never &&= d.acts.every((a, i) => kindOf(a) !== g.kind || d.freq[i] < 0.0005));
  }
  const best = kindOf(d.acts[mainOf(d)]);
  const clear = marks[best] === true && Object.values(marks).includes(false);
  const say = sayings(d);
  const votes = {};
  for (const x of say) if (marks[x.kind] === false) votes[x.kind] = (votes[x.kind] || 0) + 1;
  const wrong = Object.values(votes).reduce((a, b) => a + b, 0);
  const right = say.filter((x) => marks[x.kind] === true).length;
  const seems = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0] || null;
  return { n: say.length, wrong, right, trivial: !wrong, hard: clear && 2 * wrong >= say.length, clear, seems, best, look: say.map((x) => x.kind).join(), plain: clear && marks[say[0].kind] === true, marks, say, ...(slips.length && { slip: true, ...(never && { never: true }) }) };
}

/**
 * What a kind of hand mostly does, by street and by whether there is a bet to call: counted over the whole ranges at the 1,048 decisions of the hands solved ahead on 31 December 2026 (top pair facing a
 * river bet calls 60, folds 32, raises 8 in 100). Kinds whose first play does not lead by ten in a hundred are left out.
 */
const USUAL = (() => {
  const on = (o) => Object.fromEntries(Object.entries(o).flatMap(([k, l]) => l.split(", ").map((c) => [c, k])));
  return {
    "2facing": on({ fold: "ace high, no pair, underpair, two overcards", call: "top pair, second pair, overpair, two pair, set, flush, trips, straight, full house", raise: "quads" }),
    "2first": on({ check: "ace high, no pair, top pair, second pair, underpair, low pair, two overcards", raise: "set, overpair, two pair, straight, flush, trips, full house, quads" }),
    "3facing": on({ fold: "underpair, ace high, no pair, low pair, board trips", call: "top pair, overpair, two pair, trips", raise: "quads" }),
    "3first": on({ check: "top pair, second pair, ace high, underpair, low pair, board trips", raise: "flush, full house, trips, set, overpair, quads" }),
  };
})();
/**
 * How much a hand is worth on Hard, and on Adapts to somebody who gets most hard hands right (`strong` of profile()): little where no simple player goes wrong, most where a better one does, who knows what top pair or a
 * missed hand mostly does (`rare`). Only among hands with a clear answer; it chooses, and changes no grade. bot/eval/HARDER.md
 */
export const lureOf = (x) => {
  const kinds = x.facing ? ["fold", "call", "raise"] : ["check", "raise"];
  return (!x.easy && plays({ ...x, kinds }).some((p) => p.kind !== x.best) ? 1 : LURE.dull) * (x.rare ? LURE.rare : 1);
};
export const LURE = { dull: 0.15, rare: 3 };
/** What each kind of hand mostly does at this very decision: {top pair: "call", ...}. `v`: a decision of a solved street. */
export function usualHere(v) {
  const t = {};
  const kinds = v.acts.map(kindOf);
  for (const [c, h] of v.hands) {
    const w = v.reach[v.player][c];
    if (w > 0) h.freq.forEach((q, i) => ((x) => (x[kinds[i]] = (x[kinds[i]] || 0) + w * q))(t[read(COMBOS[c], v.board).cat] ??= {}));
  }
  return Object.fromEntries(Object.entries(t).map(([k, x]) => [k, Object.keys(x).sort((a, b) => x[b] - x[a])[0]]));
}
/** Does this hand go against its own kind at this decision, and is what its kind does wrong with it? `usual`: usualHere() of the decision, `look`: lookOf() of the hand. */
export const isRare = (usual, look, cards, board) => ((u) => !!u && look.clear && u !== look.best && look.marks[u] === false)(usual[read(cards, board).cat]);
/**
 * Is this hand an exception: do most hands of its kind (top pair, no pair ...) play otherwise, those the player can hold at this very decision or those at all such decisions? Hands solved ahead are
 * picked so that habits fail, and hold many of these: top pair calls six rivers in ten there, and among the picked ones never. Who calls it is wrong with this hand, but that says nothing about a
 * habit at a table (patterns.js).
 */
export function isException(d) {
  const v = d.view;
  if (!(d.street > 0) || d.multi || !v?.hands || !v.reach?.[v.player]) return false;
  const best = kindOf(d.acts[mainOf(d)]);
  const { cat } = read(d.hero.cards, d.board);
  const usual = USUAL[`${d.street}${d.toCall > 0 ? "facing" : "first"}`]?.[cat];
  if (usual && usual !== best) return true;
  let [all, same] = [0, 0];
  for (const [c, h] of v.hands) {
    const w = v.reach[v.player][c];
    if (!(w > 0) || read(COMBOS[c], d.board).cat !== cat) continue;
    const t = h.freq.reduce((a, b) => a + b, 0) || 1;
    all += w;
    same += (w * h.freq.reduce((a, b, i) => a + (kindOf(v.acts[i]) === best ? b : 0), 0)) / t;
  }
  return all > 0 && same < 0.5 * all;
}

/* ---------- in words ---------- */

const AS = { fold: "a fold", check: "a check", call: "a call", raise: "a raise" };
/** What the starting hand has going for it, or against it, at first sight. */
function firstSight(c, up) {
  const h = seen(c);
  const good = [h.pair && "it is a pair", h.x === 12 && !h.pair && "it has an ace", !h.pair && h.x < 12 && h.y >= 8 && "both cards are high", h.suited && "the cards share a suit", !h.pair && h.x - h.y === 1 && "the cards are next to each other"].filter(Boolean);
  const bad = [!h.pair && !h.suited && "the suits differ", !h.pair && h.y <= 6 && (h.x <= 6 ? "both cards are low" : h.y < 6 ? "the smaller card is low" : "the smaller card is only an eight"), h.pair && h.x <= 6 && "the pair is small"].filter(Boolean);
  return (up ? good : bad).slice(0, 2).join(" and ");
}
/**
 * Why a hand was hard, in one short sentence, or "" when it was not: the play it looks like, every kind of play that is right, and what the cards look like. Only what the
 * figures of this very hand show. `have(read)`: a hand in words (holding in multiway-lib.js). Nothing is said where a player who thinks would not agree that it looks like that: before the
 * flop a hand without a visible flaw (Q9 suited on the button is no fold at first sight), after it a good draw, which many would bet.
 */
export function hardSay(d, have, l = lookOf(d)) {
  if (!l.hard || !l.seems || l.seems === l.best) return "";
  const as = (k) => (k === "raise" && d.street && !(d.toCall > 0) ? "a bet" : AS[k]);
  if (d.street && l.seems === "check" && l.best === "raise" && sight(d.hero.cards, d.board).draw) return "";
  const why = d.street ? have(read(d.hero.cards, d.board)) : firstSight(d.hero.cards, l.seems !== "fold");
  if (!why) return "";
  const right = [l.best, ...Object.keys(l.marks).filter((k) => k !== l.best && l.marks[k] === true)];
  return `Looks like ${as(l.seems)}, but is ${right.map(as).join(" or ")}: ${why}.`;
}
