// Pots with three or more players as a subject of their own: how the player does by number of players and by street, and
// which mistakes come with the crowd, held against the same decisions heads-up. Pure functions on answers from leaks.flatten().
//
// Only answers the solver could really judge count. With several players its values are rougher, and every answer knows by
// how much (`ac`). Where no choice was clearly wrong by that measure the answer proves nothing, however it was graded.
//
// "The same decision" is the same wrong action, on the same street, facing a bet or not, that costs about the same share of
// the pot (`traps` in patterns.js). So somebody who folds too many rivers everywhere has a river problem, not a crowd problem.
import { sum } from "./util.js";
import { compareSets, costOf, outgrown, traps } from "./patterns.js";
import { comesUp, deals, gradedStreets, sawOf } from "./multiway-lib.js";

const SEAT = /\b(SB|BB|UTG\+?1?|LJ|HJ|CO|BTN)\b/g;
const known = new Map(); // pot of the library to its players
/** Everybody who saw the flop of a stored pot, from its id. */
function ofPot(id) {
  if (known.has(id)) return known.get(id);
  const parts = id.toLowerCase().split("-").slice(0, -1);
  const seats = parts.filter((x) => /^(sb|bb|utg1?|lj|hj|co|btn)$/.test(x));
  const n = sawOf(id);
  const out = { n, seats: seats.length === n ? seats.map((x) => x.toUpperCase()) : null }; // not every id names them all
  known.set(id, out);
  return out;
}
/** How many players an answer after the flop is about: {n, seats: their names or null}. n is 0 before the flop. A stored pot counts who saw the flop, a hand from Play who is still in. */
export function playersOf(h) {
  if (!h.s) return { n: 0, seats: null };
  const [head, id] = String(h.k || "").split("|");
  const title = String(h.n || "");
  const names = [...new Set(title.match(SEAT) || [])];
  if (head === "mw" && id) {
    const x = ofPot(id);
    return { n: x.n || 3, seats: x.seats || (names.length === x.n ? names : null) };
  }
  const said = title.match(/\b(\d)(?: players|-?\s?way)\b/i);
  if (said) return { n: +said[1], seats: null };
  if (/multi-?\s?way|\bboth blinds\b/i.test(title)) return { n: 3, seats: null };
  return { n: Math.max(2, names.length), seats: names };
}
export const isCrowd = (h) => playersOf(h).n > 2;
/** Could the solver tell a wrong choice from a right one here? */
export const judged = (h) => traps(h).length > 0;

/** Answers before a square has a number, and before two sets are compared. */
export const MIN_CROWD = 20;
const RECENT = 150;
const LOOK = 900;
const ON = ["", "on the flop", "on the turn", "on the river"];

/* ---------- mistakes that come with the crowd ---------- */

const KINDS = [
  { place: "facing", act: "fold", title: "Folding too much", did: "folded", lesson: "multi-defend", fix: "Look at the price first. More players in also means a bigger pot for the same call." },
  { place: "facing", act: "call", title: "Calling too much", did: "called", lesson: "multi-order", fix: "Before you call, count who can still act behind you, and name the worse hands that would bet into this many players." },
  { place: "facing", act: "raise", title: "Raising too much", did: "raised", lesson: "multi-order", fix: "A bet into several players is usually strong. Raise when worse hands still pay you, else call or fold." },
  { place: "first", act: "check", title: "Checking good bets", did: "checked", lesson: "multi-value", fix: "With a strong hand, bet: more players are there to pay you." },
  { place: "first", act: "raise", title: "Betting too much", did: "bet", lesson: "multi-bluff", fix: "Everybody has to fold for a bluff to work. Bet your strong hands and good draws, and check the rest." },
];
const LIST = KINDS.flatMap((k) => ["any", 1, 2, 3].map((s) => ({ ...k, street: s, id: `crowd-${k.place}-${k.act}${s === "any" ? "" : "-" + ["", "flop", "turn", "river"][s]}` })));
/** Standard errors for an early sign and for a clear weakness, and what else each needs. Set on simulated players, as in patterns.js: with
 * heads-up to compare with, none of 300 was told of one they did not have. */
const EARLY = { z: 2.5, falls: 4 };
const CLEAR = { z: 3.4, falls: 6, met: 14 };
const MATTERS = 0.1;

const placeOf = (h) => (h.x.some((a) => a.t === "f") ? "facing" : "first");
/** Falls into the same traps with a crowd and heads-up (Mantel-Haenszel): {n, o, e: what the rate heads-up would give, z, share}. */
function against(many, two) {
  const cell = new Map();
  [many, two].forEach((l, i) => l.forEach((t) => {
    const k = `${t.h.s}${t.kind}${t.c}`;
    const c = cell.get(k) || [0, 0, 0, 0];
    c[2 * i]++;
    if (t.fell) c[2 * i + 1]++;
    cell.set(k, c);
  }));
  let [n, o, e, gap, v] = [0, 0, 0, 0, 0];
  for (const [a, x, b, y] of cell.values()) {
    if (!a || !b) continue;
    const p = (x + y) / (a + b);
    n += a;
    o += x;
    e += (a * y) / b;
    gap += x - p * a;
    v += (a * b * p * (1 - p)) / (a + b - 1);
  }
  return { n, o, e, z: v > 0 ? (gap - 0.5) / Math.sqrt(v) : 0, share: n / Math.max(1, many.length) };
}

const limped = (h) => /limp/i.test(`${h.k} ${h.n}`);
/** The drill that deals such spots, or null while there is none (they are not graded). */
const drillFor = (place, street, falls) => ((id) => (comesUp(id, street) ? id : null))(falls.length && falls.filter(limped).length >= 0.7 * falls.length ? "mw-limp" : street > 1 ? "mw-late" : place === "facing" ? "mw-face" : "mw-bet");
const mostly = (l) => [1, 2, 3].map((s) => [s, l.filter((h) => h.s === s).length]).sort((a, b) => b[1] - a[1])[0][0];

/** [{...as a leak of leaks.js, falls}] the strongest first. weights: drill id to how much its spots matter. */
function finds(recent, weights, old) {
  const set = [[], []];
  for (const h of recent) if (h.s) for (const t of traps(h)) if (!old(t) && t.kind !== "small" && t.kind !== "big") set[isCrowd(h) ? 0 : 1].push({ ...t, place: placeOf(h) });
  const count = new Map();
  recent.forEach((h) => count.set(h.d, (count.get(h.d) || 0) + 1));
  const worth = (d) => weights.get(d) ?? 0.8;
  const whole = sum([...count.keys()].map(worth)) || 1;
  const tests = LIST.map((x) => {
    const [many, two] = set.map((l) => l.filter((t) => t.kind === x.act && t.place === x.place && (x.street === "any" || t.h.s === x.street)));
    return { x, many: many.slice(-180), ...against(many.slice(-180), two.slice(-400)) };
  }).filter((t) => t.share >= 0.6 && t.z >= EARLY.z && t.o >= EARLY.falls && (t.o - t.e) / t.n >= MATTERS && t.o > 1.3 * t.e).sort((a, b) => b.z - a.z);
  const out = [];
  for (const t of tests) {
    if (out.some((y) => y.focus.act === t.x.act && y.focus.place === t.x.place)) continue; // the same idea in a narrower or wider form
    const falls = t.many.filter((y) => y.fell).map((y) => y.h);
    const { x } = t;
    const street = x.street === "any" ? mostly(falls) : x.street;
    const drill = drillFor(x.place, street, falls);
    const at = x.street === "any" ? "" : ` ${ON[x.street]}`;
    const cost = falls.filter((h) => typeof h.l === "number").length >= 5 ? sum(falls.map(costOf)) / falls.length : 0;
    out.push({
      id: x.id, title: `${x.title}${at} when three or more players are in`, sure: t.z >= CLEAR.z && t.o >= CLEAR.falls && t.n >= CLEAR.met ? "sure" : "early", fix: x.fix, topic: "multiway", lesson: x.lesson, drill, drills: [drill].filter(Boolean),
      detail: `With three or more players in${at}, ${x.place === "facing" ? "facing a bet" : "when nobody had bet"}, you ${x.did} ${t.o} of the ${t.n} times it was clearly wrong${cost >= 0.05 ? `, about ${cost < 1 ? cost.toFixed(2) : cost.toFixed(1)} bb each` : ""}. At the rate you do it heads-up, on the same kind of decision, it would be about ${Math.round(t.e)}.`,
      figure: `You ${x.did} ${t.o} of the ${t.n} times it was clearly wrong. Against one player it would be about ${Math.round(t.e)}.`,
      versus: `Heads-up you do this less: at that rate it would be about ${Math.round(t.e)} times and not ${t.o}, on the same kind of decision.`,
      weight: Math.round((10000 * (1 - t.e / t.o) * sum(falls.map((h) => (h.lost * worth(h.d)) / Math.max(4, count.get(h.d))))) / whole) / 100, n: t.n, wrong: t.o, usual: t.e, z: t.z,
      focus: { street, pos: null, act: x.act, hands: null, key: falls.at(-1)?.k || null, place: x.place, pot: "multi" }, falls,
    });
  }
  return out;
}

/* ---------- the whole subject ---------- */

/** Can an answer on a street be graded with so many players, in a stored pot or in one solved on the device? */
const graded = (s, n) => [false, true].some((here) => gradedStreets({ street: [s] }, { here, ...(n && { saw: [n] }) }).length > 0);

const NAME = { 2: "Two players", 3: "Three players", 4: "Four players", 5: "Five or more" };
/** Standard errors before "better" or "worse" is said about a street: three are looked at, every day. */
const SAY = 3;
/**
 * {n: answers with three or more players, judged, open: how many the solver could not judge,
 *  rows: [{players, name, n, cells: [flop, turn, river] of {n, score, enough}}], fewest players first
 *  streets: [{street, n, say: "none" | "few" | "same" | "worse" | "better", here, two, drill}] the crowd against the same decisions heads-up; "none": not graded
 *    with this many players, so there will never be any (the table DOUBT). The cells of the rows have `none` for the same. `drill` is null where none deals that street
 *  finds: weaknesses that come with the crowd, in the form of analyse().leaks, `sure` or `early`}
 */
export function crowd(all, weights = new Map(), gone = new Map()) {
  const post = all.filter((h) => h.s > 0);
  const many = post.filter(isCrowd);
  const fair = post.filter(judged);
  const by = (n) => fair.filter((h) => Math.min(5, playersOf(h).n) === n);
  const rows = [2, 3, 4, 5].map((p) => {
    const l = by(p);
    return { players: p, name: NAME[p], n: l.length, cells: [1, 2, 3].map((s) => {
      const x = l.filter((h) => h.s === s).slice(-RECENT);
      return { n: x.length, ...(p > 2 && !graded(s, p) && { none: true }), enough: x.length >= MIN_CROWD, score: x.length ? Math.round(sum(x.map((h) => h.score)) / x.length) : null };
    }) };
  }).filter((r) => r.n || r.players < 4);
  const streets = [1, 2, 3].map((s) => {
    const [here, two] = [fair.filter((h) => h.s === s && isCrowd(h)).slice(-RECENT), fair.filter((h) => h.s === s && !isCrowd(h)).slice(-400)];
    const drill = s > 1 ? "mw-late" : here.filter((h) => placeOf(h) === "facing" && h.lost).length > here.filter((h) => placeOf(h) === "first" && h.lost).length ? "mw-face" : "mw-bet";
    const base = { street: s, n: here.length, two: two.length, drill: comesUp(drill, s) ? drill : null };
    if (!graded(s)) return { ...base, say: "none" };
    if (here.length < MIN_CROWD || two.length < MIN_CROWD) return { ...base, say: "few" };
    const c = compareSets(here, two);
    if (c.share < 0.6 || c.now === null) return { ...base, say: "few", unlike: true };
    const gap = c.now - c.before;
    return { ...base, here: Math.round(c.now), heads: Math.round(c.before), say: Math.abs(c.z) >= SAY && Math.abs(gap) >= 6 && c.z * gap > 0 ? (gap < 0 ? "worse" : "better") : "same" };
  });
  const own = many.filter(judged).length;
  return { n: many.length, judged: own, open: many.length - own, rows, streets, finds: own >= MIN_CROWD ? finds(all.slice(-LOOK), weights, outgrown(gone)) : [] };
}

const STREET = ["", "flop", "turn", "river"];
const cap = (t) => t[0].toUpperCase() + t.slice(1);
/** One street against heads-up, as a sentence. */
export function streetSay(x) {
  if (x.say === "none") return "Not graded: our solutions are too rough here to call a single play right or wrong.";
  if (x.say === "few") return x.unlike ? "Too few decisions alike to compare with heads-up yet." : x.n < MIN_CROWD ? `${x.n} of the ${MIN_CROWD} spots it takes to compare.` : `Too few heads-up spots to compare with: ${x.two} of ${MIN_CROWD}.`;
  return `${x.here} of 100 here, ${x.heads} on the same decisions heads-up. ${{ same: Math.abs(x.here - x.heads) < 10 ? "A gap that small can be chance." : "Not proven on this street alone: too few decisions are alike.", worse: "That is more than chance explains.", better: "You do better here, by more than chance explains." }[x.say]}`;
}
/** The subject in one sentence for the top of Progress. */
export function crowdSay(c) {
  const spots = `${c.judged} spot${c.judged === 1 ? "" : "s"}`;
  if (c.streets.every((x) => x.say === "none")) return "Not graded: our solutions are too rough with this many players.";
  if (c.judged < MIN_CROWD) return `${c.judged ? `Only ${spots} so far that the solver could judge` : "None played yet"}, too few to say how you do.${["mw-bet", "mw-face", "mw-limp", "mw-late"].some((id) => deals(id)) ? " Today's session deals some." : ""}`;
  const sure = c.finds.find((f) => f.sure === "sure");
  if (sure) return `${sure.title}.`;
  const worse = c.streets.filter((x) => x.say === "worse").map((x) => STREET[x.street]);
  if (worse.length) return `On the ${worse.join(" and the ")} you do worse than against one player on the same decisions, by more than chance explains.`;
  if (c.streets.every((x) => ["few", "none"].includes(x.say))) return `${cap(spots)} so far, too few on any one street to compare with pots against one player.`;
  return `In ${spots} no weakness shows that you do not also have against one player.`;
}
/** For Claude, exact lines. */
export function crowdFacts(c) {
  const shut = (c?.streets || []).filter((x) => x.say === "none").map((x) => STREET[x.street]);
  const none = shut.length ? [`With three or more players nothing is graded on the ${shut.join(" and the ")}, so there are no results of the player's there: say nothing about how they do.`] : [];
  if (!c?.n) return ["Pots with three or more players: none played yet, so say nothing about how the player does in them.", ...none];
  const few = c.judged < MIN_CROWD;
  return [
    `Pots with three or more players: ${c.n} answers after the flop, of which the solver could judge ${c.judged}. ${few ? "Too few to say how the player does in them." : crowdSay(c)}`,
    ...(few ? [] : c.streets.filter((x) => !["few", "none"].includes(x.say)).map((x) => `With three or more players, ${STREET[x.street]}: ${streetSay(x)}`)),
    ...none,
  ];
}
