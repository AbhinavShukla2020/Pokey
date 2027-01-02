// Which habits of the player the results prove, how sure that is, and which only look like it. Pure functions.
//
// Everybody makes mistakes, and more of them where the choices are close, so a low score somewhere says little by
// itself. What says something is a mistake of one kind made more often than the player's other mistakes are. So:
//
//   A trap is a kind of action the solver would not take in a spot: folding a hand that has to call, betting one that
//   has to check. For every trap we know what falling for it costs. How often the player falls for traps of each price
//   is their usual rate. A habit is a kind of trap they fall for clearly more often than that.
//   Where the solver would take either of two actions nothing is wrong, but always taking the same one still shows which
//   way a player leans. Those free choices count as evidence for a habit, never as mistakes.
//
// A few dozen kinds are looked at, and looked at again every day, so a clear pattern asks for much more than the usual
// "one in twenty by chance". Weaker ones are called an early sign and are only used to deal more such spots.
// test/progress/ checks all this against simulated players whose habits are known.
import { sum } from "./util.js";
import { read } from "./cards.js";
import { lateLine, readPreKey } from "./model.js";
import { leadFromKey, wrongFromKey } from "./menu.js";
import { deals } from "./multiway-lib.js";
import { drillShut } from "./trust.js";
import { sayingsOf } from "./habits.js";

const kindOf = (t) => (t === "f" ? "fold" : t === "x" ? "check" : t === "c" ? "call" : "raise");
/** Answers looked at: the latest ones, and the same for one kind of trap. */
const LOOK = 900;
const RECENT = 180;
/** Standard errors above the usual rate, and falls, for an early sign and for a clear pattern.
 * One simulated player in five used to be told of a weakness they did not have within four weeks. Nearly all of that was chance: dozens of
 * kinds, looked at every day, held against a usual rate that itself rests on few answers. against() now allows for the last part, which did most,
 * and the limits for the rest. False ones came from raising too much, bet sizes and mistakes of every kind, seldom from folding or checking too
 * much, next to never from one kind of pot, so these differ. Chosen on 700 simulated players. Waiting until a pattern had stood for some days,
 * or on fresh answers alone, cost more and helped less. */
const EARLY = { z: 2.5, falls: 4, rare: 1.5, few: 3 };
/** Chances that come up so seldom that a hint has to come soon (`rare`), or practice never deals enough of them to tell: 3-bet pots, and river bets where folding is wrong. The second is a clear mistake, so three falls (`few`) are enough. */
const RIVER = "facing-fold-river";
const isRare = (x) => x.pot === "3bet" || x.id === RIVER;
const CLEAR = { z: 4.2, passive: 3.8, pot: 3, several: 3.8, pair: 4.2, falls: 6, met: 14 };
const clearZ = (x) => (x.id === "multi-pair" ? CLEAR.pair : x.id === "multi-bluff" || x.id === "area-multi" ? CLEAR.several : x.pot ? CLEAR.pot : !x.area && x.kinds.every((k) => k === "fold" || k === "check") ? CLEAR.passive : CLEAR.z);
/** While there are fewer answers than this, how somebody usually plays is hardly known, so a clear pattern needs more: `more` at first, less with every answer. A sign is shown all the same. */
const YOUNG = { of: 320, more: 1.2 };
/**
 * Somebody who never bluffs makes the same free choice again and again and meets few spots where only a bet is right. Free choices beyond what is
 * expected (see traps) stand in for some of the falls: with them 16 of 20 fresh simulated players of that kind were told after 400 answers, without 11,
 * and of 400 weak players without a habit 7 were told of one within four weeks. Set on others.
 * At least half have to be falls, and both together this many times what falls alone have to be.
 */
const LEANS = 1.25;
/** What used to be a pattern, for `fixed`, which no screen shows. */
const WAS = 3.4;
/** A pattern has to be this much above the usual rate to matter, however many answers there are. */
const MATTERS = 0.08;

/* ---------- traps ---------- */

// Prices as a share of the pot (after the flop). Before it, where there is no price: how near the hand is to a change of
// plan on the chart (`hd`, 2 is nearest; older answers do not have it, and the solver's mix stands in).
const EDGES = [0.012, 0.025, 0.045, 0.08, 0.15, 0.3];
/** What the starting rates are worth in answers, so that somebody who plays one kind of spot only can still be told of a habit there. */
const KNOWN = 30;
/** How often a learner falls for a trap of each price: only a starting point, which the player's own answers replace. */
const START = [0.42, 0.34, 0.27, 0.19, 0.1, 0.05, 0.02, 0.34, 0.27, 0.21, 0.14, 0.08, 0.04, 0.02, 0.12, 0.1, 0.07, 0.03, 0.2, 0.12];
const TWO = EDGES.length + 1; // with only two kinds of action a wrong one is taken more easily than with three
const PRE = 2 * TWO;
const SIZE = PRE + 4;
/** What a preflop mistake costs in bb where the app has no price: the middle of what each grade stands for (see model.js). */
const PREFLOP = { inaccuracy: 0.08, mistake: 0.25, blunder: 0.5 };
/**
 * Wrong plays that a hand looks made for (habits.js) are fallen for more often at the same price. They have price classes of their own, or whoever is dealt more
 * hard hands, by doing well or by choosing them, would seem to have got worse, or to have a habit. LURE: so much further on in START.
 */
const LURE = START.length;
START.push(...START.map((x) => Math.min(0.5, 1.25 * x + 0.02)));
export const costOf = (h) => (typeof h.l === "number" ? h.l : h.s ? 0 : PREFLOP[h.g] || 0);

/**
 * From which price on, as a share of the pot, a seldom play is called wrong in this spot (EARLY in menu.js, lateLine in model.js). Below it such an answer has no grade
 * and is left out, so the right answers there must not count as chances that went well either: it would look as if nobody ever went wrong.
 */
const lineOf = (h) => (h.np > 2 || /^mw/.test(h.k) ? 0 : h.s === 1 ? wrongFromKey(h.k) : lateLine(h.s));

const tempted = new WeakMap();
/** Is an answer to a hand that most of the simple habits get wrong? `list`: its traps, if they are at hand. */
export function isTough(h, list) {
  if (!tempted.has(h)) {
    const bad = new Set((list || traps(h)).filter((t) => !t.free && t.kind !== "small" && t.kind !== "big").map((t) => t.kind));
    const say = bad.size ? sayingsOf(h) : [];
    const votes = say.filter((x) => bad.has(x.kind));
    tempted.set(h, votes.length > 0 && 2 * votes.length >= say.length ? new Set(votes.map((x) => x.kind)) : null);
  }
  return !!tempted.get(h);
}
/** The traps in an answer: [{h, kind, price: what it costs as a share of the pot or null (of a wrong size the mildest, `usual`: their average), c: price class, fell}], and with `free` also its free choices: [{h, kind, q: how often to expect it, chose}]. `kind` is fold, check, call, raise, or "small"/"big" for a wrong bet size. */
export function traps(h, free = false) {
  if (h.od) return []; // an exception among the hands solved ahead (odd-hands.js): going wrong there is no sign of a habit
  const out = [];
  const pot = Math.max(h.s ? 1 : 5, h.pot || 1);
  const kinds = [...new Set(h.x.map((a) => kindOf(a.t)))];
  const of = (k) => h.x.map((a, i) => (kindOf(a.t) === k ? i : -1)).filter((i) => i >= 0);
  const often = (l) => sum(l.map((i) => h.f[i] || 0));
  const ev = Array.isArray(h.e) && h.e.length === h.x.length && h.e.every((x) => typeof x === "number") ? h.e : null;
  const best = ev && Math.max(...ev);
  const least = Math.max(0.005, h.ac || 0);
  const line = lineOf(h);
  const first = h.s === 1 && !(h.np > 2) && !/^mw/.test(h.k) ? leadFromKey(h.k) : 0; // the first player's first bet has a line of its own (LEAD in menu.js)
  const price = (l) => (best - Math.max(...l.map((i) => ev[i]))) / pot;
  const cls = (p) => EDGES.filter((e) => p >= e).length;
  const top = Math.max(...kinds.map((k) => often(of(k))));
  const open = [];
  for (const k of kinds) {
    const l = of(k);
    const p = ev && price(l);
    if (often(l) >= 15 || (ev && p < least)) {
      open.push(k);
      continue;
    }
    if (ev && p < (k === "raise" ? Math.max(line, first) : line)) continue;
    // As good as the solver's own play, as far as can be told (defend.js): nobody can go wrong with it.
    if (Array.isArray(h.fi) && l.some((i) => h.fi.includes(i))) continue;
    out.push({ h, kind: k, price: ev ? p : null, c: ev ? cls(p) + (kinds.length > 2 ? TWO : 0) : PRE + (often(l) >= 4 ? 0 : h.hd !== undefined && h.hd !== null ? 3 - h.hd : top < 97 ? 1 : 2), fell: h.kind === k && h.lost > 0 });
  }
  if (isTough(h, out)) for (const t of out) if (tempted.get(h).has(t.kind)) t.c += LURE;
  // Somebody without a lean plays a free choice about as the solver does, or as a coin would: in between is expected.
  if (free && open.length > 1) for (const k of open) out.push({ h, kind: k, free: true, q: (Math.min(1, often(of(k)) / 100) + 1 / open.length) / 2, chose: h.kind === k, fell: false });
  // The size of a bet: only where betting is right and was chosen, so that it is not mixed up with betting too much. And only where a wrong one would have
  // been marked. On stored flops sizes have no grade (closeUnder in menu.js), and neither has an answer given without a size (`sm`). Until 28 December 2026
  // such answers counted as chances that went well, and a third of the spots of a re-test of bet sizes were flops, passed whatever was bet.
  const ups = of("raise");
  if (h.kind === "raise" && h.s === 2 && !h.sm && /* river sizes: no rule held (bot/eval/SIZE-LATE.md) */ h.d !== "how-much" && /* there nearly every size is a trap: sizing() in reasoning.js looks at those */ ups.length > 1 && often(ups) >= 50) {
    const fav = ups.reduce((a, b) => (h.f[b] > h.f[a] ? b : a));
    for (const [kind, l] of [["small", ups.filter((i) => h.x[i].to < h.x[fav].to)], ["big", ups.filter((i) => h.x[i].to > h.x[fav].to)]]) {
      const bad = l.filter((i) => h.f[i] < 15 && (!ev || (best - ev[i]) / pot >= Math.max(least, line)));
      if (bad.length) out.push({ h, kind, usual: ev && sum(bad.map((i) => best - ev[i])) / bad.length / pot, price: ev ? (best - Math.max(...bad.map((i) => ev[i]))) / pot : null, c: SIZE + (bad.some((i) => (h.f[i] || 0) >= 5) ? 0 : 1), fell: bad.includes(h.a) && h.lost > 0 });
    }
  }
  return out;
}

/** Traps met and fallen for, by price. */
function tally(list) {
  const n = START.map(() => 0);
  const o = START.map(() => 0);
  for (const t of list) {
    if (t.free) continue;
    n[t.c]++;
    if (t.fell) o[t.c]++;
  }
  return { n, o };
}
/** How often the player falls for traps of each price: `all` without the ones in `not`. Few answers lean on START, moved to the player's level. */
function usual(all, not = null) {
  const n = all.n.map((x, i) => x - (not ? not.n[i] : 0));
  const o = all.o.map((x, i) => x - (not ? not.o[i] : 0));
  const rate = [];
  rate.met = n.map((x) => x + KNOWN); // how many decisions each rests on
  // Before the flop, after it, and sizes each have a level of their own.
  for (const [from, to] of [[0, PRE], [PRE, SIZE], [SIZE, LURE], [LURE, LURE + PRE], [LURE + PRE, LURE + SIZE]]) {
    let [fell, met] = [3, 3];
    for (let i = from; i < to; i++) [fell, met] = [fell + o[i], met + n[i] * START[i]];
    for (let i = from; i < to; i++) rate[i] = Math.min(0.9, (o[i] + 10 * Math.min(2.2, fell / met) * START[i]) / (n[i] + 10));
  }
  return rate;
}

/* ---------- what is looked for ---------- */

/** A small bet, by its price: how often a call has to win. Up to about two fifths of the pot; a third of the pot asks for a fifth. The solved turns
 * have none, their smallest bet is half the pot. Older answers do not have `tc`. */
const SMALL = 0.225;
/** What is true of an answer that a habit can hang on. */
function placeOf(h) {
  if (!h.s) {
    const line = readPreKey(h.k)?.line || [];
    const up = (t) => t[0] === "r" || t === "a";
    const ups = line.filter(up).length;
    const limp = ups > 1 && line.slice(0, line.findIndex(up)).includes("c"); // a limp, a raise and a re-raise: no 3-bet pot, and no drill deals it
    return { pre: true, place: "pre", street: 0, blind: h.p === "BB" || h.p === "SB", spot: limp ? "relimp" : ups > 1 ? "vs3bet" : ups ? "raised" : line.includes("c") ? "limped" : "open" };
  }
  const n = String(h.n || "");
  const names = new Set(n.match(/\b(SB|BB|UTG\+?1?|LJ|HJ|CO|BTN)\b/g) || []);
  const pot = String(h.k).startsWith("mw|") || names.size > 2 || /multiway|players|way/i.test(n) ? "multi" : /4-?bet/i.test(n) ? "4bet" : /3-?bet/i.test(n) ? "3bet" : /limp/i.test(n) ? "limped" : "raised";
  const r = h.c?.length === 2 ? read(h.c, h.b || []) : null;
  const hand = !r ? null : r.group >= 5 ? "strong" : r.group >= 2 ? "pair" : r.draws.some((x) => x.k !== "backdoor") ? "draw" : "air";
  return { place: h.x.some((a) => a.t === "f") ? "facing" : "first", street: h.s, pot, hand, small: h.tc > 0 && h.tc / ((h.pot || 0) + h.tc) <= SMALL };
}
/** The kind of pot an answer after the flop was in: "raised", "3bet", "4bet", "limped" or "multi". */
export const potOf = (h) => placeOf(h).pot;
const ON = ["", "on the flop", "on the turn", "on the river"];
const NOUN = ["", "flop", "turn", "river"];
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const weak = (p) => p.hand === "air" || p.hand === "draw";

/**
 * Everything that is looked for. `kinds`: traps that count, `has(place)`: where. `short` names it as what the player does,
 * `where` and `did` make the sentence "<where> you <did> 45 of 72 times". `fix` is general advice, one thing to do.
 */
const LIST = [
  ...["any", 1, 2, 3].flatMap((s) => {
    const at = s === "any" ? "" : " " + ON[s];
    const has = (p) => p.place === "facing" && (s === "any" || p.street === s);
    const seen = (p) => p.place === "first" && (s === "any" || p.street === s);
    const id = s === "any" ? "" : "-" + NOUN[s];
    const drill = s === "any" ? null : { facing: ["", "vs-cbet", "turn-defence", "river-call"][s], first: ["", "cbet-ip", "turn-barrel", "river-bet"][s] };
    const topic = s === "any" ? null : { facing: ["", "facing-cbet", "turn-defence", "river-call"][s], first: ["", "cbet", "turn-barrel", "river-bet"][s] };
    return [
      { id: "facing-fold" + id, title: `Folding too much to bets${at}`, kinds: ["fold"], has, act: "fold", place: "facing", street: s, did: "folded", where: `Facing a bet${at}`, drill: drill?.facing, topic: topic?.facing,
        fix: "Before you fold, work out the price: a bet of half the pot needs you to win one time in four." },
      { id: "facing-call" + id, title: `Calling bets too often${at}`, kinds: ["call"], has, act: "call", place: "facing", street: s, did: "called", where: `Facing a bet${at}`, drill: drill?.facing, topic: topic?.facing,
        fix: "Before you call, name the worse hands that would bet like this. If you find none, let it go." },
      { id: "facing-raise" + id, title: `Raising bets too often${at}`, kinds: ["raise"], has, act: "raise", place: "facing", street: s, did: "raised", where: `Facing a bet${at}`, drill: s === 1 ? "vs-raise" : drill?.facing, topic: topic?.facing,
        fix: "Before you raise, ask which worse hands stay in. If there are none and your hand can win later, call." },
      { id: "first-check" + id, title: `Checking when you should bet${at}`, kinds: ["check"], has: seen, act: "check", place: "first", street: s, did: "checked", where: `With no bet yet${at}`, drill: drill?.first, topic: topic?.first,
        fix: "When it is checked to you, look for a bet first: worse hands that call, or better ones that fold." },
      { id: "first-raise" + id, title: `Betting when you should check${at}`, kinds: ["raise"], has: seen, act: "raise", place: "first", street: s, did: "bet", where: `With no bet yet${at}`, drill: drill?.first, topic: topic?.first,
        fix: "Before you bet, name a worse hand that calls or a better one that folds. If you cannot, check." },
    ];
  }),
  { id: "facing-fold-small", title: "Folding too much to small bets", kinds: ["fold"], has: (p) => p.place === "facing" && p.small, act: "fold", place: "facing", street: "any", did: "folded", where: "Facing a small bet", drills: ["vs-cbet", "river-call"], topic: "facing-cbet",
    fix: "A bet of a third of the pot needs you to win only one time in five. Look for a reason to go on before you fold: a pair, a draw, or two high cards on the flop." },
  { id: "bluff-check", title: "Not bluffing enough", kinds: ["check"], has: (p) => p.place === "first" && weak(p), act: "check", place: "first", street: "any", did: "checked", where: "With missed hands and draws, when nobody had bet,", hands: "draws", drills: ["cbet-ip", "turn-barrel", "river-bet"], topic: "turn-barrel",
    fix: "Do not check only because you missed. A draw, or a hand that cannot win if it is checked down, is the best one to bluff with." },
  { id: "value-check", title: "Checking good hands that should bet", kinds: ["check"], has: (p) => p.place === "first" && !weak(p), act: "check", place: "first", street: "any", did: "checked", where: "With a made hand, when nobody had bet,", drills: ["cbet-ip", "river-bet", "turn-barrel"], topic: "river-bet",
    fix: "With a good hand, ask which worse hands would call. If there are some, bet." },
  { id: "multi-pair", title: "Putting too much money in with one pair when several players are in", kinds: ["call", "raise"], has: (p) => p.pot === "multi" && p.hand === "pair", act: "call", place: "facing", pot: "multi", street: "any", did: "bet, called or raised", where: "With one pair in pots with three or more players", hands: "top pairs and overpairs", drills: ["mw-bet", "mw-face", "mw-late"], topic: "multiway",
    fix: "With three or more players in, one pair is worth less. Keep the pot small unless your pair is a strong one." },
  { id: "multi-fold", title: "Folding too much when several players are in", kinds: ["fold"], has: (p) => p.pot === "multi" && p.place === "facing", act: "fold", place: "facing", pot: "multi", street: "any", did: "folded", where: "Facing a bet in pots with three or more players", drills: ["mw-face", "mw-limp"], topic: "multiway",
    fix: "Look at the price first. More players in also means a bigger pot for the same call." },
  { id: "multi-bluff", title: "Bluffing into several players", kinds: ["raise"], has: (p) => p.pot === "multi" && weak(p), act: "raise", place: "first", pot: "multi", street: "any", did: "bet or raised", where: "With weak hands in pots with three or more players", drills: ["mw-bet", "mw-late"], topic: "multiway",
    fix: "Somebody has something more often when more players are in. Bluff less, and mostly with hands that can still improve." },
  ...[["pre", "before the flop", () => true, null, "ranges"], ["blinds", "from the blinds", (p) => p.blind && p.spot === "raised", ["bb-defend", "blinds"], "bb-defence"], ["open", "when nobody has opened", (p) => p.spot === "open", ["open"], "opening"],
    ["vs-open", "against a raise, outside the blinds", (p) => p.spot === "raised" && !p.blind, ["vs-open", "squeeze"], "threebet"], ["vs-3bet", "against a 3-bet or more", (p) => p.spot === "vs3bet", ["vs-3bet", "vs-4bet"], "facing-threebet"], ["limpers", "against limpers", (p) => p.spot === "limped", ["limpers"], "limpers"]].flatMap(([k, at, ok, drills, topic]) => {
    const has = (p) => !!p.pre && ok(p);
    const id = k === "pre" ? "pre-" : `pre-${k}-`;
    return [
      { id: id + "fold", title: `Folding too much ${at}`, kinds: ["fold"], has, act: "fold", place: "pre", street: 0, spot: k, did: "folded", where: cap(at), drills, topic, fix: k === "blinds" ? "In the big blind you already have money in. Work out the price before you let a hand go." : "Before you fold, ask who raised and what the price is." },
      { id: id + "call", title: k === "open" ? "Limping instead of raising or folding" : `Calling too much ${at}`, kinds: ["call", "check"], has, act: "call", place: "pre", street: 0, spot: k, did: k === "limpers" ? "called or checked" : k === "open" ? "limped" : "called", where: cap(at), drills, topic, fix: k === "open" ? "When nobody has opened, raise the hands you want to play and fold the rest. Only the small blind has some hands that may limp." : k === "blinds" ? "Let go of weak hands with no pair, no suit and no connection. You will play them out of position." : "If a hand is not good enough to raise, ask what it wants to hit and how often it does." },
      { id: id + "raise", title: `Raising too much ${at}`, kinds: ["raise"], has, act: "raise", place: "pre", street: 0, spot: k, did: "raised", where: cap(at), drills, topic, fix: "Count the players still to act before you raise, and drop the weakest hands first." },
    ];
  }),
  { id: "sizing-small", title: "Betting too small", kinds: ["small"], has: (p) => !p.pre, act: "raise", street: "any", did: "chose a small size for", what: "bets that should be bigger", topic: "sizing", drills: ["turn-barrel"], fix: "Settle what the bet is for, then the size. Strong hands and bluffs on the turn often want a bigger one." },
  { id: "sizing-big", title: "Betting too big", kinds: ["big"], has: (p) => !p.pre, act: "raise", street: "any", did: "chose a big size for", what: "bets that should be smaller", topic: "sizing", drills: ["turn-barrel"], fix: "Settle what the bet is for, then the size. A bet with many kinds of hands wants a small one." },
  // Places where all kinds of mistakes pile up.
  ...[["3bet", "3-bet pots", (p) => p.pot === "3bet", ["3bet-pots"], "threebet-pots", "The pot is big and the stacks are short, so decide on the flop which hands you are ready to play for everything."],
    ["4bet", "4-bet pots", (p) => p.pot === "4bet", ["4bet-pots"], "four-bet", "You are close to all-in already. A pair is often enough, and folding late costs the most."],
    ["limped", "limped pots", (p) => p.pot === "limped", ["blinds", "river-bet"], "limpers", "Nobody has shown strength, so do not take a small pair for a big hand."],
    ["multi", "pots with three or more players", (p) => p.pot === "multi", ["mw-bet", "mw-face", "mw-limp", "mw-late"], "multiway", "Play straightforwardly: bet your good hands, check and fold the rest."]].map(([pot, name, ok, drills, topic, fix]) =>
    ({ id: "area-" + pot, title: `Mistakes of every kind in ${name}`, area: true, kinds: ["fold", "check", "call", "raise"], has: (p) => !p.pre && ok(p), pot, street: "any", did: "took", where: `In ${name}`, drills, topic, fix })),
  ...[1, 2, 3].flatMap((s) => [["facing", "facing a bet"], ["first", "with no bet yet"]].map(([place, at]) => ({ id: `area-${NOUN[s]}-${place}`, title: `Mistakes of every kind ${ON[s]}, ${at}`, area: true, kinds: ["fold", "check", "call", "raise"], has: (p) => p.place === place && p.street === s, place, street: s, did: "took", where: `${cap(ON[s])}, ${at},`,
    drills: [place === "facing" ? ["", "vs-cbet", "turn-defence", "river-call"][s] : ["", "cbet-ip", "turn-barrel", "river-bet"][s]], topic: place === "facing" ? ["", "facing-cbet", "turn-defence", "river-call"][s] : ["", "cbet", "turn-barrel", "river-bet"][s], fix: "Take a moment longer here: say what you beat and what beats you before you choose." }))),
  ...[["open", "opening the pot", (p) => p.spot === "open", ["open"], "opening"], ["blinds", "the blinds against a raise", (p) => p.spot === "raised" && p.blind, ["bb-defend", "blinds"], "bb-defence"], ["vs-open", "facing a raise outside the blinds", (p) => p.spot === "raised" && !p.blind, ["vs-open", "squeeze"], "threebet"],
    ["vs-3bet", "facing a 3-bet or more", (p) => p.spot === "vs3bet", ["vs-3bet", "vs-4bet"], "facing-threebet"], ["limpers", "playing against limpers", (p) => p.spot === "limped", ["limpers"], "limpers"]].map(([k, at, ok, drills, topic]) =>
    ({ id: "area-pre-" + k, title: `Mistakes of every kind ${k === "open" || k === "limpers" ? "when " + at : k === "blinds" ? "in " + at : "when " + at}`, area: true, kinds: ["fold", "check", "call", "raise"], has: (p) => !!p.pre && ok(p), place: "pre", street: 0, spot: k, did: "took", where: k === "blinds" ? "In the blinds against a raise" : cap(at) + ",", drills, topic, fix: "Look at the chart for this spot once in Study, then play it again." })),
];

/** Every id a finding can have; crowd.js has more. */
export const FINDINGS = LIST.map((x) => x.id);

/* ---------- what a finding rests on ---------- */

/** So large a part of the mistakes in one kind of place, and the finding is about that place and named after it. */
const NEARLY = 0.9;
/** Answers with three or more players that a habit named after such pots needs. */
const SEVERAL = 20;
const POTS = { "3bet": ["in 3-bet pots", ["3bet-pots"], "threebet-pots"], "4bet": ["in 4-bet pots", ["4bet-pots"], "four-bet"], limped: ["in limped pots", null, null] };
/**
 * A finding of LIST cut down to the kind of spot its mistakes come from: {x: a thing like those of LIST, least: answers it needs}, or null when its name already says it. No habit may be named
 * broader than what it rests on: since January 2027 turns and rivers against one player have no grade, and "Folding too much to bets on the river" rested on pots with three or more players alone.
 */
function narrowed(x, list) {
  const own = list.filter((t) => t.fell || (t.free && t.chose));
  const most = (ok) => own.length > 0 && own.filter((t) => ok(t.p, t.h)).length >= NEARLY * own.length;
  const both = (ok) => (p, h) => x.has(p, h) && ok(p, h);
  if (x.place === "pre" || own[0]?.p.pre) {
    const k = x.spot === "pre" && LIST.find((y) => y.spot && y.spot !== "pre" && !y.area && y.act === x.act && most(y.has));
    const y = k || x;
    const big = y.spot === "blinds" && most((p, h) => h.p === "BB");
    if (!k && !big) return null;
    return { x: big ? { ...y, title: y.title.replace("the blinds", "the big blind"), where: y.where.replace("the blinds", "the big blind"), has: (p, h) => y.has(p) && h.p === "BB" } : y, least: 0 };
  }
  const street = x.street === "any" ? [1, 2, 3].find((s) => most((p) => p.street === s)) : x.street;
  const on = street && x.street === "any" ? ` ${ON[street]}` : "";
  const multi = most((p) => p.pot === "multi");
  const pot = !multi && !x.pot && Object.keys(POTS).find((k) => most((p) => p.pot === k));
  if (!on && !pot && (!multi || x.pot === "multi")) return null;
  const has = both((p) => (!on || p.street === street) && (!multi || p.pot === "multi") && (!pot || p.pot === pot));
  const plain = /^(facing|first)-(fold|check|call|raise)(-(flop|turn|river))?$/.test(x.id);
  const st = street || "any";
  const put = (text, more) => text && text.replace(/,?$/, (c) => more + c);
  if (multi) {
    // The ids of crowd.js, which finds the same by holding such pots against those with one other player.
    const id = plain ? `crowd-${x.place}-${x.act}${street ? "-" + NOUN[street] : ""}` : x.id.startsWith("area-") ? "area-multi" : x.id;
    const said = x.pot === "multi" ? "" : x.area && x.place === "first" ? " and three or more players in" : " with three or more players in";
    return { x: { ...x, id, has, street: st, pot: "multi", title: x.title + (on && / are in$/.test(x.title) ? "," : "") + on + said, where: put(x.where, on + said), what: put(x.what, on + said), topic: "multiway", drill: null, drills: finding(id)?.pot === "multi" ? finding(id).drills : ["mw-bet", "mw-face", "mw-late"].filter((d) => deals(d)) }, least: SEVERAL };
  }
  const y = on && plain ? LIST.find((z) => z.id === `${x.id}-${NOUN[street]}`) : null; // the same habit on one street has an entry of its own
  const base = y || { ...x, street: st, title: x.title + on, where: put(x.where, on), what: put(x.what, on) };
  const [say, drills, topic] = POTS[pot] || [];
  return { x: !pot ? { ...base, has } : { ...base, has, pot, title: `${base.title} ${say}`, where: put(base.where, ` ${say}`), what: put(base.what, ` ${say}`), ...(drills && { drill: null, drills, topic }) }, least: 0 };
}

/* ---------- the test ---------- */

/** How much spots of one price class still differ in how hard they are, as a variance. Before the flop there are no prices and the classes are rough, so it
 * is more there, but no more than half the usual rate: a mistake hardly anybody makes is no harder in one spot than in the next. Weak players were told of
 * habits before the flop that were only the harder spots. */
const SPREAD = { post: 0.0006, pre: 0.003, half: 0.5 };
/** Falls against what the usual rate would give: {n traps, o falls, e expected, over: free choices beyond what is expected, z, more: how far above, per chance}. Free choices add to `z` and `more`. */
function against(list, rate) {
  let [e, v, o, n, over, free] = [0, 0, 0, 0, 0, 0];
  const by = new Map();
  for (const t of list) {
    const r = t.free ? t.q : rate[t.c];
    v += r * (1 - r);
    if (t.free) (free++, (over += t.chose - r));
    else (n++, (e += r), (o += t.fell), by.set(t.c, (by.get(t.c) || 0) + 1));
  }
  // What to expect is itself only an estimate, and a poor one where few other decisions had that price. The added parts allow for it.
  if (rate.met) for (const [c, k] of by) v += (k ** 2 * rate[c] * (1 - rate[c])) / rate.met[c];
  return { n, o, e, over, z: (o - e + over - 0.5) / Math.sqrt(v + (list[0]?.h.s ? SPREAD.post * n ** 2 : Math.max(SPREAD.post * n ** 2, Math.min(SPREAD.pre * n ** 2, (SPREAD.half * e) ** 2))) + 0.001 * free ** 2 + 0.5), more: (o - e + over) / Math.max(1, list.length) };
}
/** The part of a list since the player got better at it, if they clearly did: then the older part no longer counts. */
function since(l, rate) {
  let best = null;
  for (const k of [15, 25, 40, 60, 100, 150]) {
    if (l.length < k + 15) break;
    const [old, now] = [against(l.slice(0, -k), rate), against(l.slice(-k), rate)];
    const [a, b] = [old.o / Math.max(old.e, 0.5), now.o / Math.max(now.e, 0.5)];
    const p = (old.o + now.o) / (old.e + now.e);
    // Falls as a multiple of the usual rate, before and after.
    const z = (a - b) / Math.sqrt(p / Math.max(old.e, 0.5) + p / Math.max(now.e, 0.5));
    if (old.z >= EARLY.z && now.z < 1 && z >= 2.6 && (!best || z > best.z)) best = { z, k, old, now };
  }
  return best;
}

/**
 * all: flattened answers (leaks.js), oldest first. weights: drill id to how much its spots matter (drills.js).
 * gone: weaknesses a re-test has shown to be better, id to when (retest.js): older answers of that kind no longer count.
 * Returns {found: [pattern], fixed: [{id, title, before: {o, n}, now: {o, n}}]}. A pattern: {id, title, sure: "early" | "sure", n, o, e, z, weight, bb, each, falls: [answers], ...what LIST says}
 */
export function patterns(all, weights = new Map(), gone = new Map()) {
  const old = outgrown(gone);
  const recent = all.filter((h) => !h.od).slice(-LOOK);
  const list = [];
  const places = recent.map((h) => [h, placeOf(h)]);
  for (const [h, p] of places) {
    for (const t of traps(h, true)) if (!old(t)) list.push({ ...t, p });
  }
  const count = new Map();
  recent.forEach((h) => count.set(h.d, (count.get(h.d) || 0) + 1));
  // Practice deals some spots more than play does, so an answer counts by how much its kind of spot matters over how often it was dealt.
  const share = (h) => (weights.get(h.d) ?? 0.8) / Math.max(4, count.get(h.d));
  const whole = sum([...count.keys()].map((d) => weights.get(d) ?? 0.8)) || 1;
  const found = [];
  const fixed = [];
  for (const t of list) t.of = LIST.map((x) => x.kinds.includes(t.kind) && !(t.free && x.area) && x.has(t.p)); // which of the things looked for it speaks to
  let left = list;
  const test = (x, i, all) => {
    const mine = left.filter((t) => t.of[i]);
    if (mine.length < 8) return null;
    const l = mine.slice(-RECENT);
    const rate = usual(all, tally(mine));
    const then = since(mine.slice(-2 * RECENT), rate);
    const at = then ? against(l.slice(-then.k), rate) : against(l, rate);
    return { x, i, l: then ? l.slice(-then.k) : l, rate, then, ...at };
  };
  // Mistakes of every kind are the weaker explanation, and spots differ in more ways than the price: they need more proof.
  const strong = (t, x = t.bar || t.x) => t.z * (x.area && x.pot !== "3bet" ? 0.9 : 1);
  // After the flop only: before it there are no values that tell which choices are free.
  const enough = (t, falls) => t.o >= falls || (!t.x.area && t.x.place !== "pre" && t.o >= falls / 2 && t.o + t.over >= falls * LEANS);
  const early = (t) => strong(t) >= (isRare(t.bar || t.x) ? EARLY.rare : EARLY.z) && enough(t, (t.bar || t.x).id === RIVER ? EARLY.few : EARLY.falls);
  for (let round = 0; round < 5; round++) {
    const all = tally(left);
    const tests = LIST.map((x, i) => test(x, i, all)).filter(Boolean);
    if (!round) for (const t of tests) if (t.then && !t.x.area && t.then.old.z >= WAS && t.then.z >= 3) fixed.push({ id: t.x.id, title: t.x.title, did: t.x.did, where: t.x.where, topic: t.x.topic, before: { o: t.then.old.o, n: t.then.old.n }, now: { o: t.then.now.o, n: t.then.now.n }, z: t.then.old.z });
    const good = tests.filter((t) => early(t) && t.more >= MATTERS && t.o > 1.3 * t.e).sort((a, b) => strong(b) - strong(a));
    const t = good[0];
    if (!t) break;
    left = left.filter((y) => !y.of[t.i]);
    const cut = narrowed(t.x, t.l);
    if (cut) {
      const l = t.l.filter((y) => cut.x.has(y.p, y.h));
      const { z } = t;
      Object.assign(t, { bar: t.x, x: cut.x, l }, against(l, t.rate)); // what it takes to be proven stays that of the wider one
      // Too few answers, or no longer clear where it does come from: then it is not named at all.
      if (new Set(l.map((y) => y.h)).size < cut.least || !early(t) || t.more < MATTERS || t.o <= 1.3 * t.e || found.some((f) => f.id === t.x.id)) continue;
      t.z = Math.max(z, t.z); // proven already by the same mistakes: the name gets narrower, not the proof weaker
    }
    const falls = t.l.filter((y) => y.fell).map((y) => y.h);
    const more = 1 - t.e / t.o;
    // The plain count: of all answers where this could be done, how often was it, and how often does the solver.
    const from = t.l[0].h.t;
    const spots = t.x.area || t.x.id.startsWith("sizing") ? null : places.filter(([h, p]) => h.t >= from && t.x.has(p, h) && h.x.some((a) => t.x.kinds.includes(kindOf(a.t)))).map(([h]) => h);
    const seen = spots && { of: spots.length, you: spots.filter((h) => t.x.kinds.includes(h.kind)).length, solver: sum(spots.map((h) => sum(h.x.map((a, i) => (t.x.kinds.includes(kindOf(a.t)) ? h.f[i] || 0 : 0))))) / 100 };
    const each = sum(falls.map(costOf)) / falls.length;
    found.push({
      ...t.x, has: undefined, sure: strong(t) >= clearZ(t.bar || t.x) + YOUNG.more * Math.max(0, 1 - recent.length / YOUNG.of) && enough(t, CLEAR.falls) && t.l.length >= CLEAR.met ? "sure" : "early", n: t.n, o: t.o, e: t.e, z: t.z, falls, seen,
      priced: falls.filter((h) => h.s && typeof h.l === "number").length, each,
      weight: (100 * more * sum(falls.map((h) => h.lost * share(h)))) / whole,
    });
  }
  fixed.sort((a, b) => b.z - a.z);
  // One idea is named once, by its widest or strongest form.
  const once = fixed.filter((f, i) => !fixed.slice(0, i).some((g) => g.did === f.did && g.id.split("-")[0] === f.id.split("-")[0]) && !found.some((g) => g.did === f.did && g.id.split("-")[0] === f.id.split("-")[0]));
  return { found: found.sort((a, b) => (b.sure === "sure") - (a.sure === "sure") || b.weight - a.weight), fixed: once };
}

/** What a hunch may be about, after the flop: {id of LIST: the drills to deal more of}. */
const HUNCHES = {
  "facing-fold-river": ["river-call"], "facing-call-river": ["river-call"], "facing-fold-turn": ["turn-defence"], "facing-call-turn": ["turn-defence"],
  "bluff-check": ["river-bet", "turn-barrel", "turn-probe"], "value-check": ["river-bet", "turn-barrel"], "first-raise-river": ["river-bet"],
};
/**
 * What the mix should try next, before there is a sign: {id, drills} or null. Rivers solved ahead are mostly exceptions, which say nothing about a habit at a table and are left out above, so a player who folds every river
 * was dealt some two hundred hands before the mix turned there. Here they count, held against how often this player goes wrong on hands as tempting elsewhere, and little is asked for. So it is often wrong, and never told
 * to anybody: it only says which kind of spot to deal more of, not which answer.
 */
export function hunch(all) {
  const list = all.slice(-300).flatMap(seenAs);
  const whole = tally(list);
  let best = null;
  for (const x of LIST) {
    if (!HUNCHES[x.id]) continue;
    const mine = list.filter((t) => x.kinds.includes(t.kind) && x.has(t.p)).slice(-40);
    if (mine.length < 5) continue;
    const at = against(mine, usual(whole, tally(mine)));
    if ((at.o >= 3 ? at.z >= HUNCH.z : at.o === 2 && at.z >= HUNCH.two) && at.more >= HUNCH.more && (!best || at.z > best.z)) best = { id: x.id, drills: HUNCHES[x.id], z: at.z };
  }
  return best;
}
const HUNCH = { z: 1.3, two: 1.6, more: 0.15 };
const sightings = new WeakMap(); // answer -> its traps, exceptions included
function seenAs(h) {
  if (!sightings.has(h)) {
    const x = h.od ? { ...h, od: undefined } : h;
    const p = placeOf(x);
    sightings.set(h, p.pre ? [] : traps(x, true).map((t) => ({ ...t, p })));
  }
  return sightings.get(h);
}

/* ---------- like with like ---------- */

/** Which traps may be compared: the same wrong action, in the same kind of place, at about the same price. */
const sort = (t) => `${t.h.s ? (t.h.x.some((a) => a.t === "f") ? "f" : "n") + t.h.s : "p" + (t.h.p === "BB" || t.h.p === "SB" ? "b" : "")}${t.kind}${t.c}`;
/**
 * Two sets of answers over the same traps (the Mantel-Haenszel test): {z, now, before, share}. `z` above 0: fewer falls
 * now. `now` and `before` are points out of 100 over the mix of spots in `now`, `share` how much of it could be compared.
 */
export function compareSets(now, before, only = () => true) {
  const cell = new Map();
  [now, before].forEach((l, i) => l.forEach((h) => traps(h).filter(only).forEach((t) => {
    const k = sort(t);
    const c = cell.get(k) || [[0, 0, 0], [0, 0, 0]];
    c[i][0]++;
    if (t.fell) (c[i][1]++, (c[i][2] += h.lost));
    cell.set(k, c);
  })));
  let [gap, v, lost, was, met, all] = [0, 0, 0, 0, 0, 0];
  for (const [[n, o, x], [m, q, y]] of cell.values()) {
    all += n;
    if (!n || !m) continue;
    met += n;
    const p = (o + q) / (n + m);
    gap += p * n - o;
    v += n + m > 1 ? (n * m * p * (1 - p)) / (n + m - 1) : 0;
    lost += x;
    was += (y / m) * n;
  }
  const over = now.length * (met / Math.max(1, all));
  // Bet sizes count as a trap of their own, so one answer may appear twice; points are over answers.
  const points = (x) => (over ? Math.max(0, 100 * (1 - x / over)) : null);
  return { z: v > 0 ? (Math.sign(gap) * Math.max(0, Math.abs(gap) - 0.5)) / Math.sqrt(v) : 0, now: points(lost), before: points(was), share: met / Math.max(1, all), fell: [now, before].map((_, i) => ({ n: sum([...cell.values()].map((c) => c[i][0])), o: sum([...cell.values()].map((c) => c[i][1])) })) };
}

/** Habits that show only in spots practice leaves out while it keeps to the reliable ones (trust.js), though their drills are dealt: open limps come from the small blind alone. */
const RARE = new Set(["pre-open-call", "area-limped"]);
/** One of the things looked for, by its id: {id, kinds, area, has(answer), drills, rare} or null. Also those of crowd.js. `drills` is empty where such spots are not graded any more. */
export function finding(id) {
  const [, place, kind, street] = /^crowd-(facing|first)-(fold|check|call|raise)(?:-(flop|turn|river))?$/.exec(id) || [];
  if (place) {
    const s = street && NOUN.indexOf(street);
    return { id, kinds: [kind], area: false, pot: "multi", has: (h) => ((p) => p.pot === "multi" && p.place === place && (!s || p.street === s))(placeOf(h)), drills: (s > 1 ? ["mw-late"] : s ? [place === "facing" ? "mw-face" : "mw-bet"] : [place === "facing" ? "mw-face" : "mw-bet", "mw-late"]).filter((d) => deals(d, s)) };
  }
  const x = LIST.find((y) => y.id === id);
  if (!x) return null;
  const wide = x.place === "pre" ? ["open", "vs-open", "bb-defend", "blinds", "vs-3bet"] : x.place === "facing" ? ["vs-cbet", "turn-defence", "river-call"] : ["cbet-ip", "turn-barrel", "river-bet"];
  return { id, kinds: x.kinds, area: !!x.area, pot: x.pot || null, ...(RARE.has(id) && { rare: true }), has: (h) => x.has(placeOf(h)), drills: (x.drills || (x.drill ? [x.drill] : wide)).filter((d) => deals(d) && !drillShut(d)) };
}
/** Does a trap belong to a weakness that has been overcome since? gone: Map of id to when. */
export function outgrown(gone) {
  const l = [...gone].map(([id, t]) => [finding(id), t]).filter(([x]) => x);
  return (t) => l.some(([x, at]) => t.h.t < at && x.kinds.includes(t.kind) && x.has(t.h));
}
/** Is a trap one that nobody falls for by a close call? After the flop from 4.5% of the pot on, before it away from the edge of a chart. */
export const clearTrap = (t) => (t.price === null ? t.c % LURE !== PRE && t.c !== SIZE : t.price >= EDGES[2]);
/** The player's usual rate for traps of each price class, from all answers but without the traps `not` picks. */
export const usualRate = (all, not) => usual(...((l) => [tally(l), tally(l.filter(not))])(all.slice(-LOOK).flatMap((h) => traps(h))));

/** Is a finding going better since a moment? Only its own kind of mistake counts, like spots against like. {z, now: {n chances, o mistakes}, before: {n, o}} or null for an unknown one. */
export function gainOf(id, all, at, latest = 60) {
  const x = finding(id);
  if (!x) return null;
  // Only answers with a chance to go wrong this way, and of those since then the latest: a habit takes weeks to go.
  const mine = all.filter((h) => x.has(h) && traps(h).some((t) => x.kinds.includes(t.kind)));
  const c = compareSets(mine.filter((h) => h.t > at).slice(-latest), mine.filter((h) => h.t <= at).slice(-2 * RECENT), (t) => x.kinds.includes(t.kind));
  return { z: c.z, share: c.share, now: c.fell[0], before: c.fell[1] };
}

/** When each chance to go wrong this way came, oldest first. */
export function chancesOf(id, all) {
  const x = finding(id);
  return x ? all.filter((h) => x.has(h) && traps(h).some((t) => x.kinds.includes(t.kind))).map((h) => h.t) : [];
}

/** Is a wrong answer one of those a pattern is about? For the order in which missed ideas come back. */
export function speaksTo(id, h) {
  const x = LIST.find((y) => y.id === id);
  return !!x && x.has(placeOf(h)) && traps(h).some((t) => t.fell && x.kinds.includes(t.kind));
}

const QUICK = 8000;
/** Hours and haste: does the player do clearly worse when answering fast, or late at night? [{id, title, detail, fix, n, now, other}] */
export function moods(all) {
  const recent = all.slice(-LOOK);
  // Time to think, or where that was not kept the time since the answer before, which can only be longer.
  const took = recent.map((h, i) => (typeof h.ms === "number" ? h.ms : i && h.t > recent[i - 1].t ? h.t - recent[i - 1].t : null));
  const parts = [
    { id: "quick", title: "Answering too fast", in: recent.filter((_, i) => took[i] !== null && took[i] < QUICK), out: recent.filter((_, i) => took[i] !== null && took[i] >= QUICK), say: `When you answer within ${QUICK / 1000} seconds`, other: "with more time", fix: "Take one breath on every decision and say the price or the plan to yourself before you click." },
    { id: "late", title: "Playing late at night", in: recent.filter((h) => lateAt(h.t)), out: recent.filter((h) => !lateAt(h.t)), say: "Between eleven at night and five in the morning", other: "at other hours", fix: "Keep late sessions short, and leave the big decisions of the week for the day." },
  ];
  return parts.flatMap((p) => {
    if (p.in.length < 40 || p.out.length < 40) return [];
    const c = compareSets(p.in, p.out);
    if (c.z > -2.8 || c.before - c.now < 6 || c.share < 0.6) return [];
    return [{ id: p.id, title: p.title, detail: `${p.say} you score ${Math.round(c.now)} of 100, ${p.other} ${Math.round(c.before)} on spots just as hard.`, fix: p.fix, n: p.in.length, now: c.now, other: c.before }];
  });
}
const lateAt = (t) => {
  const h = new Date(t).getHours();
  return h >= 23 || h < 5;
};
