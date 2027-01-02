// "Which is the better call?": two hands in one spot before the flop, and the player picks the one whose call is worth more. No page.
//
//   loadWhich()                  -> the list of pairs, or null where it is not there or belongs to other charts
//   whichQuestion({avoid, part}) -> a question for askRange() in practice.js: {kind: "question", type: "which", d, ask, options, right, ok, after, hands}
//                                   `part`: "open" (which is the better open?), "three" or "big3" for one drill each, then null once all were had. bot/eval/HARD-MORE.md
//   whichHad(sessions)           -> the names of the pairs asked in the last 30 days, for `avoid`
//   partFor(drill)               -> {part, share}: how often a drill on Hard asks one, or null. Its own hard hands are too few
//   whichNow(random)             -> should Endless ask one now? A small share, and never somebody new
//
// The pairs, the rule for them and what each cause means: bot/eval/WHICH-HAND.md; data/which-hand.json is made by trainer/which-hand.mjs. Hard pairs and easier ones come
// about equally often, on Hard too: with hard ones alone "take the prettier hand" would be right seven times in ten. So the list is dealt evenly, and `hard` picks nothing.
// An answer goes to `asks` of its session. It is no hand played, so no score or habit of calling and folding is touched.
import { CLASS, COMBOS, className } from "./cards.js";
import { preflop } from "./engine.js";
import { preKey, preflopDecision } from "./model.js";
import { isBeginner, narrow } from "./beginner.js";
import { ask } from "./files.js";
import { isOut, loadBB } from "./bb-exact.js";
import { threesOn, tsolverPre } from "./trust.js";

/** Before the flop alone more of them than with all streets. */
export const SHARE = { pre: 0.12, both: 0.05, post: 0 };
const FOLDS = { utg: 0, hj: 1, co: 2, btn: 3 };
const THREE = { "btn-bb3": ["f", "f", "f", "r2.5", "f", "r10"], "btn-sb3": ["f", "f", "f", "r2.5", "r10", "f"], "co-btn3": ["f", "f", "r2.5", "r7.5", "f", "f"] };
const SEAT = { utg: "UTG", hj: "HJ", co: "CO", btn: "BTN", sb: "SB", bb: "BB" };
export const isThree = (spot) => spot in THREE;
export const partFor = (id) => (isBeginner() || narrow() || tsolverPre() ? null : { open: { part: "open", share: 0.4 }, "vs-3bet": { part: "three", share: 0.5 }, "bb-defend": { part: "big3", share: 0.15 } }[id] || null);
/** The share of Endless' questions that is about opening. */
const OPEN = 0.25;
export const endlessPart = (random = Math.random) => (!tsolverPre() && random() < OPEN ? "open" : undefined);
/** A spot of the list as a line of actions, and who is who. */
export function spotOf(spot) {
  const [a, b] = spot.split("-");
  if (isThree(spot)) return { line: THREE[spot], me: SEAT[a], foe: SEAT[b.slice(0, -1)], did: "3-bet" };
  if (!b) return { line: Array(FOLDS[a]).fill("f"), me: SEAT[a], did: "first" };
  const line = [...Array(FOLDS[a]).fill("f"), `r${b}`];
  return { line: [...line, ...Array(5 - line.length).fill("f")], me: "BB", foe: SEAT[a], did: "open" };
}

let list = null;
let parts = {};
let asked;
/** The pairs without the spots that have no grades any more (BLIND_THREES in trust.js) and those with a hand that is left out (isOut() in bb-exact.js). */
const askable = (l) => l.map((p) => ({ ...p, s: p.s.filter(([spot]) => (!isThree(spot) || threesOn()) && !p.h.some((h) => isOut(spotOf(spot).line, 6, CLASS_OF[h]))) })).filter((p) => p.s.length);
export const loadWhich = () => (asked ??= ask(new URL("../data/which-hand.json", import.meta.url))
  .then((r) => (r.ok ? r.json() : null))
  .then(async (m) => {
    await loadBB(); // isOut() asks its lists
    const ok = m?.pairs && m.charts === (await (await import("./seats.js")).openPrint());
    parts = Object.fromEntries(Object.entries((ok && m.parts) || {}).map(([k, l]) => [k, askable(l)]));
    return (list = ok && !tsolverPre() ? askable(m.pairs) : null);
  })
  .catch(() => ((asked = undefined), (list = null))));
export const whichNow = (c, random = Math.random) => !isBeginner() && !narrow() && !tsolverPre() && random() < (SHARE[c] || 0);

const much = (d) => (d < 0.4 ? "by a little, but surely" : d < 0.8 ? "clearly" : "by a lot");
/** What is said after the answer. A cause only where it was shown to make up at least half of the difference. */
export function whichSay(pair, [spot, best, d, cause]) {
  const [w, l] = [pair.h[best], pair.h[1 - best]];
  const { foe, did } = spotOf(spot);
  const other = pair.s.find((x) => x[1] !== best);
  return [
    did === "first" ? `${w} is worth more as an open than ${l} here, ${much(d)}.` : `${w} is worth more as a call than ${l} here, ${much(d)}.`,
    cause === "dominated" && `The trouble with ${l} is domination. Too many of the hands ${foe} ${did === "open" ? "opens" : "3-bets"} hold one of its cards with a better one beside it, or are a pair of one. That makes up at least half of the difference.`,
    cause === "suited" && `The shared suit is worth at least half of that lead: ${w.slice(0, 2)}o would be that much closer.`,
    other && ((o) => `${o.did === "open" ? `Against a raise from ${o.foe}` : `Against a 3-bet from ${o.foe}`} it is the other way round: there ${l} is the better call.`)(spotOf(other[0])),
  ].filter(Boolean);
}
const pick = (l, random) => l[Math.floor(random() * l.length)];
const CLASS_OF = Object.fromEntries(CLASS.map((k) => [className(k), k]));
const combosOf = (name) => COMBOS.filter((_, i) => className(CLASS[i]) === name);
/** Two hands without a card in common. */
function dealTwo([a, b], random) {
  const x = pick(combosOf(a), random);
  return [x, pick(combosOf(b).filter((c) => !c.some((k) => x.includes(k))), random)].map((c) => [...c].reverse());
}

/** The names of the pairs asked in the last 30 days, from stored sessions: a drill on Hard does not bring them again. */
export const whichHad = (sessions) => sessions.flatMap((s) => (s.asks || []).filter((r) => r.y === "which" && r.h && r.t > Date.now() - 30 * 864e5).map((r) => r.h.split(" "))).flatMap(([a, b]) => [`which:${a}-${b}`, `which:${b}-${a}`]);

export async function whichQuestion({ avoid = [], part, random = Math.random } = {}) {
  if (!(await loadWhich())) return null;
  const from = part ? parts[part] || [] : list;
  const had = new Set(avoid);
  const name = (p) => `which:${p.h.join("-")}`;
  const fresh = from.filter((p) => !had.has(name(p)));
  if (part && !fresh.length) return null;
  const p = pick(fresh.length ? fresh : from, random);
  // Where the answer turns round with the spot, both ways come up equally often.
  const side = random() < 0.5 ? 0 : 1;
  const s = pick(p.s.some((x) => x[1] === side) ? p.s.filter((x) => x[1] === side) : p.s, random);
  const { line, me, foe, did } = spotOf(s[0]);
  const pf = await preflop(line, { players: 6, stack: 100 });
  const flip = random() < 0.5;
  const hands = dealTwo(p.h, random);
  const order = flip ? [1, 0] : [0, 1];
  const right = order.indexOf(s[1]);
  const open = did === "first";
  const title = open ? `${me}, first in` : `${me} vs ${foe} ${did}`;
  const d = preflopDecision(pf, line, hands[order[0]], { key: preKey(line, 100, 6), title, drill: "which-hand", stackSize: 100 });
  const said = whichSay(p, s);
  // How the weaker one stands by itself, where that was measured well enough to say (close-opens.js).
  const low = p.h[1 - s[1]];
  if (open && ["lean", "even"].includes(pf.measured?.[CLASS_OF[low]]?.how)) said.push(`${low} by itself is close: whether you raise or fold it hardly matters.`);
  return { kind: "question", type: "which", street: 0, d, title, sig: name(p), ask: open ? "Which is the better open?" : "Which is the better call?", note: open ? "A raise to 2.5 bb, everybody before you folded. Even if you would open both, one is worth more." : "Calls only, no raise. Even if you would fold both, or call with both, one call is worth more.", options: order.map((i) => ({ cards: hands[i] })), right, ok: [right], after: said, hands: order.map((i) => p.h[i]) };
}
