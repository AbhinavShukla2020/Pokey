// Measures the rules that the lessons on the turn and the river teach (js/late-lessons.js), on turns and rivers solved as the
// app solves them, from the pots in web/data/late-spots.json. Run it after late-data.mjs, then test/learn/late.test.mjs:
//
//   node trainer/late-measure.mjs PARTS_DIR     solve what is missing in PARTS_DIR, then write test/learn/late-spots-measured.json
//                                               (every spot by itself) and web/data/late-rules.json (what the lessons draw)
//   THREADS=1                                   as in lesson-data.mjs
//
// One spot counts as much as another. A kind of hand counts on a spot when it is at least 1% of the range there.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { best, compare, install, nested, rng, stopWorkers } from "./test/core/shim.mjs";

install();
if (process.env.THREADS === "1") nested.helpers = false;
const { COMBOS, name, parse, rank, read, suit } = await import("./web/js/cards.js");
const { cardsFor, goesOn, lateBook, streetOf } = await import("./web/js/late.js");

/* ---------- which spots ---------- */

const pickSome = (l, n, r) => { const d = [...l]; return Array.from({ length: Math.min(n, d.length) }, () => d.splice(r.int(d.length), 1)[0]); };
const seed = (t) => [...t].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) | 0, 7);
/** The same cards every time: three turns at random after each flop, bet or checked, up to two more that are higher than it and up to two that pair it or bring a third card of a suit, three rivers after each turn, the same after a bet and a check there, and up to two more with the third card of a suit. */
export async function plan() {
  const out = [];
  for (const spot of (await lateBook()).spots) for (const s of spot.starts) {
    const deck = cardsFor(s);
    const r = rng(seed(s.board + spot.who[1]));
    const cards = pickSome(deck, 3, r);
    const top = Math.max(...parse(s.board).map(rank));
    if (s.id === "bet" || s.id === "quiet") for (const is of [(c) => rank(c) > top, (c) => cardKind([...parse(s.board), c]) === "pair or suit"]) cards.push(...pickSome(deck.filter((c) => is(c) && !cards.includes(c)), 2, r));
    // Rivers that bring the third card of a suit, only for the rule about them.
    if (/^bet \w+$/.test(s.id)) cards.push(...pickSome(deck.filter((c) => !cards.includes(c) && parse(s.board).filter((x) => suit(x) === suit(c)).length === 2), 2, r));
    cards.forEach((card, i) => out.push({ start: { ...s, spot }, card, extra: i > 2, key: `${spot.who[1]} ${s.board}${name(card)} ${s.id}` }));
  }
  return out;
}

/* ---------- one spot ---------- */

const drawn = (r) => ["flush draw", "straight draw", "gutshot"].find((k) => r.draws.some((d) => d.k === k));
/** Kinds of hands as the lessons name them. */
export const KINDS = {
  "Two pair or better": (r) => r.group >= 5,
  "Overpair or strong top pair": (r) => r.group === 4,
  "Weaker top pair": (r) => r.group === 3 && r.cat === "top pair" && !drawn(r),
  "Second pair": (r) => r.cat === "second pair" && !drawn(r),
  "Low pair": (r) => r.group === 2 && !drawn(r),
  "Flush draw": (r) => r.group < 2 && drawn(r) === "flush draw",
  "Any straight or flush draw": (r) => r.group < 2 && !!drawn(r),
  Gutshot: (r) => r.group < 2 && drawn(r) === "gutshot",
  "Nothing, no draw": (r) => r.group < 2 && !drawn(r),
};
const up = (a) => a.t === "b" || a.t === "r";
const r3 = (x) => Math.round(x * 1e3) / 1e3;
/** What this decision's hands are: [{c, w, r, x: {freq, ev}}] */
const held = (v) => [...v.hands].map(([c, x]) => ({ c, w: v.reach[v.player][c], r: read(COMBOS[c], v.board), x })).filter((h) => h.w > 0);
const total = (l) => l.reduce((a, h) => a + h.w, 0);
const share = (l, f) => l.reduce((a, h) => a + h.w * f(h), 0) / total(l);
/** {kind: [share that does it, size]} for the kinds that are held here. */
function byKind(l, f, least = 0.01) {
  const all = total(l);
  return Object.fromEntries(Object.entries(KINDS).map(([k, is]) => [k, l.filter((h) => is(h.r))]).filter(([, x]) => total(x) > least * all).map(([k, x]) => [k, r3(share(x, f))]));
}

/** How often the hands that bet so win when somebody calls or raises, by kind: the four that bet most of each kind against every hand that goes on. */
function whenCalled(l, i, y) {
  const f = y.acts.findIndex((b) => b.t === "f");
  const foes = held(y).map((h) => ({ ...h, w: h.w * (1 - h.x.freq[f]), v: best([...COMBOS[h.c], ...y.board]) })).filter((h) => h.w > 0.02);
  const out = {};
  for (const [k, is] of Object.entries(KINDS)) {
    const mine = l.filter((h) => is(h.r) && h.x.freq[i] > 0.3).sort((a, b) => b.w * b.x.freq[i] - a.w * a.x.freq[i] || a.c - b.c).slice(0, 4);
    let [won, all] = [0, 0];
    for (const h of mine) {
      const v = best([...COMBOS[h.c], ...y.board]);
      for (const q of foes) if (!COMBOS[q.c].some((c) => COMBOS[h.c].includes(c))) {
        const w = h.w * h.x.freq[i] * q.w;
        const d = compare(v, q.v);
        won += d > 0 ? w : d ? 0 : w / 2;
        all += w;
      }
    }
    if (all) out[k] = r3(won / all);
  }
  return out;
}

/** The turn card next to the flop: higher than all of it, pairing it or a third card of a suit, or neither. */
export function cardKind(board) {
  const [f, c] = [board.slice(0, 3), board[3]];
  if (f.some((x) => rank(x) === rank(c)) || f.filter((x) => suit(x) === suit(c)).length > 1) return "pair or suit";
  return rank(c) > Math.max(...f.map(rank)) ? "higher" : "other";
}

const betting = (v) => (h) => v.acts.reduce((a, b, i) => a + (up(b) ? h.x.freq[i] : 0), 0);
const sizing = (v) => (h) => v.acts.reduce((a, b, i) => a + (up(b) ? h.x.freq[i] * (b.to / v.pot) : 0), 0);
/** What the player to act does here, and what the other one folds against each size: {all, size, kinds, sizes, face} */
async function acting(tree, v, steps) {
  const l = held(v);
  const [b, z] = [betting(v), sizing(v)];
  const by = (is) => { const y = l.filter((h) => is(h.r)); return total(y) > 0.01 * total(l) && share(y, b) > 0.1 ? r3(share(y, z) / share(y, b)) : undefined; };
  const out = { all: r3(share(l, b)), kinds: byKind(l, b), sizes: Object.fromEntries(Object.entries(KINDS).map(([k, is]) => [k, by(is)]).filter(([, x]) => x)), face: [] };
  for (const [i, a] of v.acts.entries()) {
    if (a.t !== "b" || v.mix[i] < 0.03 || a.allin) continue;
    const y = await tree.node([...steps, i]);
    const f = y.acts.findIndex((c) => c.t === "f");
    const m = held(y);
    out.face.push({ size: r3(a.to / v.pot), fold: r3(share(m, (h) => h.x.freq[f])), kinds: byKind(m, (h) => h.x.freq[f]) });
  }
  return out;
}
/** Who bets for value with the best of it, who bets with one pair and who has no pair (draws among them). */
const PARTIES = { strong: (r) => r.group >= 5, pairs: (r) => r.group >= 2 && r.group <= 4, bluffs: (r) => r.group < 2 };
/**
 * The sizes the raiser uses here: {sizes: [share of the pot], all, strong, pairs, bluffs: [part of its bets per size], one: what it would lose
 * per hand, as a share of the pot, with its main size only and everything else as it is}, or null when it seldom bets.
 */
function howBig(v) {
  const l = held(v);
  const is = v.acts.map((_, i) => i).filter((i) => up(v.acts[i]));
  const parts = (m) => { const b = share(m, betting(v)); return b > 0.1 ? is.map((i) => r3(share(m, (h) => h.x.freq[i]) / b)) : undefined; };
  const all = parts(l);
  if (!all) return null;
  const main = is[all.indexOf(Math.max(...all))];
  const x = v.acts.findIndex((a) => a.t === "x");
  const out = { sizes: is.map((i) => r3(v.acts[i].to / v.pot)), all, one: Math.round(share(l, (h) => Math.max(...h.x.ev) - Math.max(h.x.ev[x], h.x.ev[main])) / v.pot * 1e5) / 1e5 };
  for (const [k, t] of Object.entries(PARTIES)) { const m = l.filter((h) => t(h.r)); if (total(m) > 0.01 * total(l) && parts(m)) out[k] = parts(m); }
  return out;
}
/** A turn after a flop that both checked: the big blind first (`probe`), then the raiser when the big blind checks again (`late`). */
async function quietTurn(tree, root, out) {
  out.quiet = cardKind(root.board);
  out.probe = await acting(tree, root, []);
  const x = root.acts.findIndex((a) => a.t === "x");
  if (root.mix[x] > 0.05) {
    const v = await tree.node([x]);
    out.late = await acting(tree, v, [x]);
    out.how = howBig(v);
  }
  return out;
}

export async function measure({ start, card }) {
  const tree = streetOf(start, card);
  const root = await tree.node([]);
  const x = root.acts.findIndex((a) => a.t === "x");
  const out = { exploit: r3(root.exploit) };
  if (start.id === "quiet") return quietTurn(tree, root, out);
  if (root.mix[x] < 0.05) return out;
  const v = await tree.node([x]);
  const l = held(v);
  const bets = (h) => v.acts.reduce((a, b, i) => a + (up(b) ? h.x.freq[i] : 0), 0);
  const size = (h) => v.acts.reduce((a, b, i) => a + (up(b) ? h.x.freq[i] * (b.to / v.pot) : 0), 0);
  out.bet = { all: r3(share(l, bets)), kinds: byKind(l, bets) };
  out.how = howBig(v);
  if (v.board.length === 4) out.card = cardKind(v.board);
  else {
    const sized = (is) => { const y = l.filter((h) => is(h.r)); return total(y) && share(y, bets) > 0.1 ? r3(share(y, size) / share(y, bets)) : null; };
    out.sizes = { best: sized((r) => r.group >= 5), pairs: sized((r) => r.group === 3 || r.group === 4), nothing: sized((r) => r.group === 0) };
  }
  out.face = [];
  for (const [i, a] of v.acts.entries()) {
    if (a.t !== "b" || v.mix[i] < 0.03 || a.allin) continue;
    const y = await tree.node([x, i]);
    const f = y.acts.findIndex((b) => b.t === "f");
    const m = held(y);
    out.face.push({ size: r3(a.to / v.pot), fold: r3(share(m, (h) => h.x.freq[f])), kinds: byKind(m, (h) => h.x.freq[f]) });
  }
  if (v.board.length === 5) {
    const i = v.acts.map((_, k) => k).filter((k) => v.acts[k].t === "b").reduce((a, b) => (v.mix[b] > v.mix[a] ? b : a));
    const air = l.filter((h) => h.r.group === 0);
    if (v.mix[i] >= 0.03) out.called = whenCalled(l, i, await tree.node([x, i]));
    if (v.mix[i] >= 0.03 && air.length >= 12 && total(air) > 0.03 * total(l)) {
      const y = await tree.node([x, i]);
      for (const h of air) h.on = goesOn(y, COMBOS[h.c]);
      air.sort((a, b) => a.on - b.on || a.c - b.c);
      const n = Math.floor(air.length / 3);
      const [few, many] = [air.slice(0, n), air.slice(-n)];
      out.bluffs = { few: r3(share(few, bets)), many: r3(share(many, bets)), on: [few, many].map((q) => r3(share(q, (h) => h.on))), gain: r3(share(air, (h) => Math.abs(Math.max(...h.x.ev.filter((_, k) => up(v.acts[k]))) - h.x.ev[v.acts.findIndex((a) => a.t === "x")]) / v.pot)) };
      const own = [0, 1, 2, 3].find((s) => v.board.filter((c) => suit(c) === s).length === 3);
      const [a, b] = [air.filter((h) => COMBOS[h.c].some((c) => suit(c) === own)), air.filter((h) => !COMBOS[h.c].some((c) => suit(c) === own))];
      if (own !== undefined && Math.min(total(a), total(b)) > 0.05 * total(air)) out.bluffs.suit = [r3(share(a, bets)), r3(share(b, bets))];
      // What did not hold: a high card, and a straight draw that missed.
      const split = (t) => { const [p, q] = [air.filter(t), air.filter((h) => !t(h))]; return Math.min(total(p), total(q)) > 0.05 * total(air) ? [r3(share(p, bets)), r3(share(q, bets))] : undefined; };
      out.bluffs.high = split((h) => Math.max(...COMBOS[h.c].map(rank)) >= 8);
      out.bluffs.straight = split((h) => read(COMBOS[h.c], v.board.slice(0, 4)).draws.some((d) => /straight|gutshot/.test(d.k)));
    }
  }
  return out;
}

/* ---------- all of them together ---------- */

const mean = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
const near = (x, z) => Math.abs(Math.log(x / z)) < 0.25;
/** What the lessons draw and say, from the single spots: {rule: {columns: [[name, spots]], rows: [[kind, share per column]], held: {name: [spots where it held, spots]}}} */
export function rules(spots) {
  const l = Object.entries(spots).map(([key, s]) => ({ key, ...s }));
  const turns = l.filter((s) => s.card);
  const avg = (list, k) => { const x = list.map((o) => o.kinds[k]).filter((y) => y !== undefined); return x.length >= 10 ? r3(mean(x)) : null; };
  const table = (cols, kinds, all) => ({ columns: cols.map(([n, x]) => [n, x.length]), rows: [...kinds.map((k) => [k, ...cols.map(([, x]) => avg(x, k))]), ...(all ? [["Every hand", ...cols.map(([, x]) => r3(mean(x.map((o) => o.all ?? o.fold))))]] : [])] });
  const held = (list, t) => { const x = list.map(t).filter((y) => y !== null && y !== undefined); return [x.filter(Boolean).length, x.length]; };
  const cards = { higher: "Higher than the flop", other: "Lower, changes little", "pair or suit": "Pairs it or third of a suit" };
  const none = "Nothing, no draw";
  const strong = "Overpair or strong top pair";
  const facing = (list, z) => list.flatMap((s) => (s.face || []).filter((f) => near(f.size, z)));
  const against = (k, z, t) => held(facing(turns, z), (f) => (f.kinds[k] === undefined ? null : t(f.kinds[k])));
  const rivers = { two: l.filter((s) => / bet bet$/.test(s.key) && s.bet && !s.extra), one: l.filter((s) => / bet quiet$/.test(s.key) && s.bet && !s.extra) };
  const suited = l.filter((s) => s.bluffs?.suit); // these with the rivers picked for it
  const same = rivers.one.map((s) => [s, rivers.two.find((t) => t.key === s.key.replace("bet quiet", "bet bet"))]).filter((x) => x[1]);
  const more = (k) => held(same, ([a, b]) => (a.bet.kinds[k] === undefined || b.bet.kinds[k] === undefined ? null : a.bet.kinds[k] >= b.bet.kinds[k] - 0.03));
  const bl = [...rivers.two, ...rivers.one].filter((s) => s.bluffs);
  const PAIRS = ["Two pair or better", "Overpair or strong top pair", "Weaker top pair", "Second pair", "Low pair"];
  const all = [...rivers.two, ...rivers.one];
  const CALLS = [...PAIRS, none];
  return {
    turncard: {
      ...table(Object.entries(cards).map(([k, n]) => [n, turns.filter((s) => s.card === k).map((s) => s.bet)]), ["Two pair or better", "Overpair or strong top pair", "Second pair", "Any straight or flush draw", none], true),
      held: {
        "higher card: nothing bets at least half": held(turns.filter((s) => s.card === "higher"), (s) => (s.bet.kinds[none] === undefined ? null : s.bet.kinds[none] >= 0.5)),
        "other cards: nothing bets less than half": held(turns.filter((s) => s.card !== "higher"), (s) => (s.bet.kinds[none] === undefined ? null : s.bet.kinds[none] < 0.5)),
        "strong top pair bets at least half on a higher card": held(turns.filter((s) => s.card === "higher"), (s) => (s.bet.kinds[strong] === undefined ? null : s.bet.kinds[strong] >= 0.5)),
        "strong top pair bets less than half when the card pairs or suits": held(turns.filter((s) => s.card === "pair or suit"), (s) => (s.bet.kinds[strong] === undefined ? null : s.bet.kinds[strong] < 0.5)),
        "draws bet more than nothing": held(turns, (s) => (s.bet.kinds[none] === undefined || s.bet.kinds["Any straight or flush draw"] === undefined ? null : s.bet.kinds["Any straight or flush draw"] > s.bet.kinds[none])),
        "two pair or better bets at least half": held(turns, (s) => (s.bet.kinds["Two pair or better"] === undefined ? null : s.bet.kinds["Two pair or better"] >= 0.5)),
      },
    },
    secondbet: {
      ...table([["Half the pot", 0.5], ["The pot", 1], ["1.5 times the pot", 1.5]].map(([n, z]) => [n, facing(turns.filter((s) => !s.extra), z)]), ["Overpair or strong top pair", "Weaker top pair", "Second pair", "Low pair", "Flush draw", "Gutshot", none], true),
      held: {
        "low pairs fold more than half, any size": held([0.5, 1, 1.5].flatMap((z) => facing(turns, z)), (f) => (f.kinds["Low pair"] === undefined ? null : f.kinds["Low pair"] > 0.5)),
        "strong top pair goes on at least half, any size": held([0.5, 1, 1.5].flatMap((z) => facing(turns, z)), (f) => (f.kinds["Overpair or strong top pair"] === undefined ? null : f.kinds["Overpair or strong top pair"] <= 0.5)),
        "low pairs fold more than half against half the pot": against("Low pair", 0.5, (x) => x > 0.5),
        "strong top pair goes on at least half, up to the pot": held([0.5, 1].flatMap((z) => facing(turns, z)), (f) => (f.kinds[strong] === undefined ? null : f.kinds[strong] <= 0.5)),
        "strong top pair goes on at least half against 1.5 pots": against(strong, 1.5, (x) => x <= 0.5),
        "gutshots fold more than half against half the pot": against("Gutshot", 0.5, (x) => x > 0.5),
        "gutshots fold more than half against the pot": against("Gutshot", 1, (x) => x > 0.5),
        "gutshots fold more than half against 1.5 pots": against("Gutshot", 1.5, (x) => x > 0.5),
        "gutshots fold more than half, any size": held([0.5, 1, 1.5].flatMap((z) => facing(turns, z)), (f) => (f.kinds.Gutshot === undefined ? null : f.kinds.Gutshot > 0.5)),
        "second pair goes on more than half against half the pot": against("Second pair", 0.5, (x) => x < 0.5),
        "second pair folds more than half against 1.5 pots": against("Second pair", 1.5, (x) => x > 0.5),
        "dropped: second pair folds more than half against the pot": against("Second pair", 1, (x) => x > 0.5),
        "flush draws go on more than half against half the pot": against("Flush draw", 0.5, (x) => x < 0.5),
        "flush draws fold more than half against 1.5 pots": against("Flush draw", 1.5, (x) => x > 0.5),
        "second pair folds more to the big bet than to half the pot": held(turns, (s) => { const [a, b] = [0.5, 1.5].map((z) => facing([s], z)[0]?.kinds["Second pair"]); return a === undefined || b === undefined ? null : b >= a; }),
      },
    },
    thin: {
      ...table([["After a checked turn", rivers.one.map((s) => s.bet)], ["After two calls", rivers.two.map((s) => s.bet)]], PAIRS),
      called: [rivers.one, rivers.two].map((x) => Object.fromEntries(PAIRS.map((k) => { const y = x.map((s) => s.called?.[k]).filter((z) => z !== undefined); return [k, [r3(mean(y)), y.length]]; }))),
      sizes: { "After a checked turn": ["best", "pairs"].map((k) => r3(mean(rivers.one.map((s) => s.sizes[k]).filter((x) => x !== null)))), "After two calls": ["best", "pairs"].map((k) => r3(mean(rivers.two.map((s) => s.sizes[k]).filter((x) => x !== null)))) },
      held: {
        "strong top pair bets as often or more after a checked turn, same cards": more("Overpair or strong top pair"),
        "weaker top pair, the same": more("Weaker top pair"),
        "second pair, the same": more("Second pair"),
        "strong top pair bets at least half after a checked turn": held(rivers.one, (s) => (s.bet.kinds["Overpair or strong top pair"] === undefined ? null : s.bet.kinds["Overpair or strong top pair"] >= 0.5)),
        "weaker top pair bets at least half after a checked turn": held(rivers.one, (s) => (s.bet.kinds["Weaker top pair"] === undefined ? null : s.bet.kinds["Weaker top pair"] >= 0.5)),
        "second pair checks more than half after two calls": held(rivers.two, (s) => (s.bet.kinds["Second pair"] === undefined ? null : s.bet.kinds["Second pair"] < 0.5)),
        "low pairs check more than half after a checked turn": held(rivers.one, (s) => (s.bet.kinds["Low pair"] === undefined ? null : s.bet.kinds["Low pair"] < 0.5)),
        "second pair that bets after a checked turn wins at least half when called": held(rivers.one, (s) => (s.called?.["Second pair"] === undefined ? null : s.called["Second pair"] >= 0.5)),
        "a low pair that bets after two calls loses at least three times in four when called": held(rivers.two, (s) => (s.called?.["Low pair"] === undefined ? null : s.called["Low pair"] <= 0.25)),
        "after a checked turn pairs bet smaller than better hands": held(rivers.one, (s) => (s.sizes.best && s.sizes.pairs ? s.sizes.pairs < s.sizes.best : null)),
      },
    },
    betterbluff: {
      columns: [["Two calls before", rivers.two.filter((s) => s.bluffs).length], ["A checked turn before", rivers.one.filter((s) => s.bluffs).length]],
      rows: [["Take most calls away", "few"], ["Take fewest away", "many"]].map(([n, k]) => [n, ...[rivers.two, rivers.one].map((x) => r3(mean(x.filter((s) => s.bluffs).map((s) => s.bluffs[k]))))]),
      on: [rivers.two, rivers.one].map((x) => [0, 1].map((i) => r3(mean(x.filter((s) => s.bluffs).map((s) => s.bluffs.on[i]))))),
      gain: r3(mean(bl.map((s) => s.bluffs.gain))),
      suit: [0, 1].map((i) => r3(mean(suited.map((s) => s.bluffs.suit[i])))),
      held: {
        "the third that takes most calls away bluffs more than the other end": held(bl, (s) => s.bluffs.few > s.bluffs.many),
        "one card of the suit bluffs more when a flush is possible": held(suited, (s) => s.bluffs.suit[0] > s.bluffs.suit[1]),
        "dropped: a ten or higher bluffs more": held(bl, (s) => s.bluffs.high && s.bluffs.high[0] > s.bluffs.high[1]),
        "dropped: a missed straight draw bluffs more": held(bl, (s) => s.bluffs.straight && s.bluffs.straight[0] > s.bluffs.straight[1]),
      },
    },
    checkedflop: (() => {
      const q = l.filter((s) => s.quiet);
      const [first, late] = [q.map((s) => s.probe), q.map((s) => s.late).filter(Boolean)];
      const does = (list, k, t) => held(list, (s) => (s.kinds[k] === undefined ? null : t(s.kinds[k])));
      const folds = (list, z, k, t) => does(facing(list, z), k, t);
      const [much, few] = [(x) => x >= 0.5, (x) => x < 0.5];
      const best = "Two pair or better";
      return {
        ...table([["Big blind first", first], ["Raiser, after a check", late]], [best, strong, "Weaker top pair", "Second pair", "Low pair", "Flush draw", "Gutshot", none], true),
        facing: table([["Half the pot", 0.5], ["The pot", 1], ["1.5 times the pot", 1.5]].map(([n, z]) => [n, facing(first, z)]), [strong, "Weaker top pair", "Second pair", "Low pair", "Flush draw", "Gutshot", none], true),
        held: {
          "big blind first: flush draws bet at least half": does(first, "Flush draw", much),
          "big blind first: second pair checks more than half": does(first, "Second pair", few),
          "big blind first: weaker top pair checks more than half": does(first, "Weaker top pair", few),
          "big blind first: nothing checks more than half": does(first, none, few),
          "raiser: two pair or better bets at least half": does(late, best, much),
          "raiser: strong top pair bets at least half": does(late, strong, much),
          "raiser: flush draws bet at least half": does(late, "Flush draw", much),
          "raiser: second pair checks more than half": does(late, "Second pair", few),
          "raiser: weaker top pair checks more than half": does(late, "Weaker top pair", few),
          "with nothing the raiser bets more than the big blind did": held(q.filter((s) => s.late), (s) => (s.probe.kinds[none] === undefined || s.late.kinds[none] === undefined ? null : s.late.kinds[none] > s.probe.kinds[none])),
          "against the raiser's bet nothing folds more than half": held(late.flatMap((s) => s.face), (f) => (f.kinds[none] === undefined ? null : f.kinds[none] > 0.5)),
          "against the raiser's bet strong top pair goes on more than half": held(late.flatMap((s) => s.face), (f) => (f.kinds[strong] === undefined ? null : f.kinds[strong] < 0.5)),
          "second pair goes on more than half against half the pot": folds(first, 0.5, "Second pair", few),
          "nothing folds more than half against half the pot": folds(first, 0.5, none, (x) => x > 0.5),
          "second pair folds more than half against 1.5 pots": folds(first, 1.5, "Second pair", (x) => x > 0.5),
          "low pairs fold more than half against the pot or more": held([...facing(first, 1), ...facing(first, 1.5)], (f) => (f.kinds["Low pair"] === undefined ? null : f.kinds["Low pair"] > 0.5)),
        },
      };
    })(),
    howbig: (() => {
      const main = (w) => w.indexOf(Math.max(...w));
      const size = (h, k = "all") => h.sizes.reduce((a, z, i) => a + z * h[k][i], 0);
      const of = (id) => l.filter((s) => s.key.split(" ").slice(2).join(" ") === id && s.how);
      const plainly = (list) => list.filter((s) => !s.extra); // without the cards picked for other rules
      const [turn, quiet] = [of("bet"), of("quiet")];
      const [first, waited, two, one] = [turn, quiet, rivers.two.filter((s) => s.how), rivers.one.filter((s) => s.how)].map(plainly);
      const river = [...two, ...one];
      const both = (s, a, b) => s.how[a] && s.how[b];
      const same = (list) => held(list, (s) => (both(s, "strong", "bluffs") ? main(s.how.strong) === main(s.how.bluffs) : null));
      const thinner = (list) => held(list, (s) => (both(s, "strong", "pairs") ? size(s.how, "pairs") < size(s.how, "strong") : null));
      const twin = (list, a, b) => list.map((s) => [s, l.find((t) => t.key === s.key.replace(a, b) && t.how)]).filter((x) => x[1]);
      const bigger = (list) => held(list, ([a, b]) => size(a.how) > size(b.how));
      const flop = (s) => s.key.split(" ")[1].slice(0, 6);
      const cards = turn.filter((s) => s.card === "higher").flatMap((a) => turn.filter((b) => b.card === "pair or suit" && flop(a) === flop(b)).map((b) => [a, b]));
      const cols = [["Turn, flop bet and called", first], ["Turn, flop checked", waited], ["River, two calls", two], ["River, turn checked", one]];
      return {
        columns: cols.map(([n, x]) => [n, x.length]),
        rows: [["Two pair or better", "strong"], ["One pair", "pairs"], ["No pair", "bluffs"]].map(([n, k]) => [n, ...cols.map(([, x]) => { const y = x.filter((s) => s.how[k]); return y.length >= 10 ? r3(mean(y.map((s) => size(s.how, k)))) : null; })]),
        one: [[...first, ...waited], river].map((x) => Math.round(mean(x.map((s) => s.how.one)) * 1e5) / 1e5),
        held: {
          "turn: strong hands and bluffs have the same main size": same([...first, ...waited]),
          "river: strong hands and bluffs have the same main size": same(river),
          "turn after a flop bet: one pair bets smaller than strong hands": thinner(first),
          "river after two calls: one pair bets smaller than strong hands": thinner(two),
          "river after a checked turn: one pair bets smaller than strong hands": thinner(one),
          "river: bigger after two calls than after a checked turn, same cards": bigger(twin(two, "bet bet", "bet quiet")),
          "turn: bigger after a flop bet than after a checked flop, same cards": bigger(twin(first, " bet", " quiet")),
          "turn after a flop bet: the main size is the pot or more": held(first, (s) => s.how.sizes[main(s.how.all)] > 0.9),
          "river after two calls: the main size is the pot or more": held(two, (s) => s.how.sizes[main(s.how.all)] > 0.9),
          "river after a checked turn: the main size is three quarters of the pot or less": held(one, (s) => s.how.sizes[main(s.how.all)] < 0.85),
          "turn: bigger on a higher card than when it pairs or suits, same flop": bigger(cards),
          "turn: one size costs less than 1% of the pot": held([...first, ...waited], (s) => s.how.one < 0.01),
          "river: one size costs less than 1% of the pot": held(river, (s) => s.how.one < 0.01),
        },
      };
    })(),
    rivercall: {
      ...table([["A third", 0.33], ["Three quarters", 0.75], ["1.3 times", 1.3]].map(([n, z]) => [n, facing(all, z)]), CALLS, true),
      lines: table([["After a checked turn", facing(rivers.one, 0.75)], ["After two bets", facing(rivers.two, 0.75)]], CALLS, true),
      held: {
        "all in all folds bet / (pot + bet), to within 8 points": held(all.flatMap((s) => s.face), (f) => Math.abs(f.fold - f.size / (1 + f.size)) < 0.08),
        "strong top pair goes on more often than second pair": held(all.flatMap((s) => s.face), (f) => { const [a, b] = ["Overpair or strong top pair", "Second pair"].map((k) => f.kinds[k]); return a === undefined || b === undefined ? null : a <= b; }),
        "second pair folds less when the turn was checked, same cards and size": held(same.flatMap(([a, b]) => a.face.map((f) => [f, b.face.find((g) => near(g.size, f.size))])), ([f, g]) => (!g || f.kinds["Second pair"] === undefined || g.kinds["Second pair"] === undefined ? null : f.kinds["Second pair"] <= g.kinds["Second pair"])),
      },
    },
  };
}

const sha = (f) => createHash("sha256").update(fs.readFileSync(new URL(f, import.meta.url))).digest("hex").slice(0, 12);
const { LATE, TURN } = await import("./web/js/tree.js");
/** The engine by name; one that was shown to give the very answers of an older one (test/core/same-engine.mjs) goes by the older one's name, so what was measured with that stands. */
export const engineName = () => {
  const [now, list] = [sha("./web/data/engine.wasm"), new URL("./engine/same-answers.json", import.meta.url)];
  return (fs.existsSync(list) && JSON.parse(fs.readFileSync(list))[now]?.as) || now;
};
/** The charts, the engine, the bets a turn may have and the pots. A measurement made from others says nothing about the app as it is. */
export const madeFrom = () => ({ preflop: sha("./web/data/preflop.bin"), engine: engineName(), bets: JSON.stringify([TURN, LATE]), pots: sha("./web/data/late-spots.json") });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) throw new Error("say where to keep the parts");
  const from = madeFrom();
  const file = path.join(dir, `measured-${createHash("sha256").update(JSON.stringify(from)).digest("hex").slice(0, 12)}.jsonl`);
  fs.mkdirSync(dir, { recursive: true });
  const spots = Object.fromEntries(fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((t) => JSON.parse(t)) : []);
  // Parts from before the sizes were looked at get only what is missing, so that nothing else in them moves.
  const sized = (s, x) => x.how !== undefined || (s.extra && s.card !== undefined && parse(s.start.board).length === 4) || (!x.bet && !x.late);
  for (const s of await plan()) if (spots[s.key] && !sized(s, spots[s.key])) {
    spots[s.key] = { ...spots[s.key], how: (await measure(s)).how ?? null };
    fs.appendFileSync(file, JSON.stringify([s.key, spots[s.key]]) + "\n");
  } else if (!spots[s.key]) {
    spots[s.key] = { ...(await measure(s)), ...(s.extra && { extra: true }) };
    fs.appendFileSync(file, JSON.stringify([s.key, spots[s.key]]) + "\n");
  }
  await stopWorkers();
  const out = rules(spots);
  fs.writeFileSync(new URL("./test/learn/late-spots-measured.json", import.meta.url), JSON.stringify({ ...from, spots }).replace(/("[A-Z]+ \w+ [a-z ]+":)/g, "\n$1") + "\n");
  fs.writeFileSync(new URL("./web/data/late-rules.json", import.meta.url), JSON.stringify({ made: new Date().toLocaleDateString("sv"), ...from, rules: out }, null, 1) + "\n");
  console.log(JSON.stringify(out, null, 1));
}
