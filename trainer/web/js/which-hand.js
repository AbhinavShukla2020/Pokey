// "Which is the better call?": two hands in one spot before the flop, and the player picks the one whose call is worth more. No page.
//
//   loadWhich()                  -> the list of pairs, or null where it is not there or belongs to other charts
//   whichQuestion({avoid})       -> a question for askRange() in practice.js: {kind: "question", type: "which", d, ask, options, right, ok, after, hands}
//   whichNow(random)             -> should Endless ask one now? A small share, and never somebody new
//
// The pairs, the rule for them and what each cause means: bot/eval/WHICH-HAND.md; data/which-hand.json is made by trainer/which-hand.mjs. Hard pairs and easier ones come
// about equally often, on Hard too: with hard ones alone "take the prettier hand" would be right seven times in ten. So the list is dealt evenly, and `hard` picks nothing.
// An answer goes to `asks` of its session. It is no hand played, so no score or habit of calling and folding is touched.
import { CLASS, COMBOS, className } from "./cards.js";
import { preflop } from "./engine.js";
import { preKey, preflopDecision } from "./model.js";
import { isBeginner, narrow } from "./beginner.js";

/** Before the flop alone more of them than with all streets. */
export const SHARE = { pre: 0.12, both: 0.05, post: 0 };
const FOLDS = { utg: 0, hj: 1, co: 2, btn: 3 };
const THREE = { "btn-bb3": ["f", "f", "f", "r2.5", "f", "r10"], "btn-sb3": ["f", "f", "f", "r2.5", "r10", "f"], "co-btn3": ["f", "f", "r2.5", "r7.5", "f", "f"] };
const SEAT = { utg: "UTG", hj: "HJ", co: "CO", btn: "BTN", sb: "SB", bb: "BB" };
export const isThree = (spot) => spot in THREE;
/** A spot of the list as a line of actions, and who is who. */
export function spotOf(spot) {
  const [a, b] = spot.split("-");
  if (isThree(spot)) return { line: THREE[spot], me: SEAT[a], foe: SEAT[b.slice(0, -1)], did: "3-bet" };
  const line = [...Array(FOLDS[a]).fill("f"), `r${b}`];
  return { line: [...line, ...Array(5 - line.length).fill("f")], me: "BB", foe: SEAT[a], did: "open" };
}

let list = null;
let asked;
export const loadWhich = () => (asked ??= fetch(new URL("../data/which-hand.json", import.meta.url))
  .then((r) => (r.ok ? r.json() : null))
  .then(async (m) => (list = m?.pairs && m.charts === (await (await import("./seats.js")).openPrint()) ? m.pairs : null))
  .catch(() => ((asked = undefined), (list = null))));
export const whichNow = (c, random = Math.random) => !isBeginner() && !narrow() && random() < (SHARE[c] || 0);

const much = (d) => (d < 0.4 ? "by a little, but surely" : d < 0.8 ? "clearly" : "by a lot");
/** What is said after the answer. A cause only where it was shown to make up at least half of the difference. */
export function whichSay(pair, [spot, best, d, cause]) {
  const [w, l] = [pair.h[best], pair.h[1 - best]];
  const { foe, did } = spotOf(spot);
  const other = pair.s.find((x) => x[1] !== best);
  return [
    `${w} is worth more as a call than ${l} here, ${much(d)}.`,
    cause === "dominated" && `The trouble with ${l} is domination. Too many of the hands ${foe} ${did === "open" ? "opens" : "3-bets"} hold one of its cards with a better one beside it, or are a pair of one. That makes up at least half of the difference.`,
    cause === "suited" && `The shared suit is worth at least half of that lead: ${w.slice(0, 2)}o would be that much closer.`,
    other && ((o) => `${o.did === "open" ? `Against a raise from ${o.foe}` : `Against a 3-bet from ${o.foe}`} it is the other way round: there ${l} is the better call.`)(spotOf(other[0])),
  ].filter(Boolean);
}
const pick = (l, random) => l[Math.floor(random() * l.length)];
const combosOf = (name) => COMBOS.filter((_, i) => className(CLASS[i]) === name);
/** Two hands without a card in common. */
function dealTwo([a, b], random) {
  const x = pick(combosOf(a), random);
  return [x, pick(combosOf(b).filter((c) => !c.some((k) => x.includes(k))), random)].map((c) => [...c].reverse());
}

export async function whichQuestion({ avoid = [], random = Math.random } = {}) {
  if (!(await loadWhich())) return null;
  const had = new Set(avoid);
  const name = (p) => `which:${p.h.join("-")}`;
  const fresh = list.filter((p) => !had.has(name(p)));
  const p = pick(fresh.length ? fresh : list, random);
  // Where the answer turns round with the spot, both ways come up equally often.
  const side = random() < 0.5 ? 0 : 1;
  const s = pick(p.s.some((x) => x[1] === side) ? p.s.filter((x) => x[1] === side) : p.s, random);
  const { line, me, foe, did } = spotOf(s[0]);
  const pf = await preflop(line, { players: 6, stack: 100 });
  const flip = random() < 0.5;
  const hands = dealTwo(p.h, random);
  const order = flip ? [1, 0] : [0, 1];
  const right = order.indexOf(s[1]);
  const title = `${me} vs ${foe} ${did}`;
  const d = preflopDecision(pf, line, hands[order[0]], { key: preKey(line, 100, 6), title, drill: "which-hand", stackSize: 100 });
  return { kind: "question", type: "which", street: 0, d, title, sig: name(p), ask: "Which is the better call?", options: order.map((i) => ({ cards: hands[i] })), right, ok: [right], after: whichSay(p, s), hands: order.map((i) => p.h[i]) };
}
