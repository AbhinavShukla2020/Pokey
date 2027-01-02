// "Same hand, bigger bet": the same two cards on the same stored flop against two sizes of the same player's bet. Does the size change the play, and why? No page.
//
//   betPair(opt)            -> [first, second]: two decisions as Practice deals them. first.begins: the second follows at once. second.pair = {first, same, sizes: true, code, text, rule}
//   sizeReason(small, big)  -> why a hand goes on against the small bet and is folded to the big one, from partsOf() of both (flop-pairs.js), or null: then the pair is not dealt
//   sizeSame(small, big, side)
//   betPairDrill()          -> the drill of its own. Its answers count with "Facing a flop bet", which they are
//
// Both answers are graded by the rules every flop has, and both are sure (sideOf). Only the button bets in several sizes often enough on the stored flops, and only there does a size turn a sure answer around.
// No hand is a sure fold to the small bet and a sure call of the big one. So a pair where the first answer settles the second (a fold, then a bigger bet; a call, then a smaller one) is dealt too, but seldom:
// without any of them the first answer could be told from its size.
import { COMBOS, CLASS, className, read } from "./cards.js";
import { isAggro, kindOf, mainOf, seatsOf } from "./model.js";
import { own, TIMES, verb } from "./plain.js";
import { flops, hardnessOf, replay, sureEntry, tableNow } from "./drills.js";
import { byShare, recolour, tellAt } from "./flop-pool.js";
import { SAY, hold, partsOf, restedOf, seenAs, sideOf, suitsAs } from "./flop-pairs.js";
import { openFlop } from "./tree.js";
import { lookOf } from "./habits.js";
import { onlySure } from "./trust.js";
import { bb, sum } from "./util.js";

/** How many pairs turn around; of the others, how many leave the second answer open. With these, "call the small one, fold the big one" is right in about two of three, and "the same again" is too. */
export const TURNS = 0.36;
export const OPEN = 0.5;
/** A bet counts as one the other player makes from this share of their hands on, and the big one is at least so many times the small one. */
const PLAYED = 0.05;
const BIGGER = 1.4;
/** Hands that get here less often than this, beside the commonest one, are left out, as in flop-pairs.js. */
const HERE = 0.06;
const MATCH = "btn-bb";

const times = (x) => TIMES.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))[1];
/** So far apart may the two chances to win be and still be called about the same. */
const WINS = 0.06;
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const amount = (p) => `${bb(p.d.toCall)} bb`;

/** What the small bet leaves better for a call than the big one, in shares of the pot: what it asks for, the hands that bet it, and what later bets take. They add up to the whole. */
export function sizeShares(x, y) {
  return { price: y.m.need - x.m.need, hands: x.equity - y.equity, later: x.kept - y.kept - (x.equity - y.equity) };
}
/** Price is the reason in nearly all of these hands (65 of 66 looked at), so it is the only one that is told. `tight`: by the cards alone the big bet could be called too, and what later bets take decides. */
export function sizeReason(x, y) {
  if (!x?.call) return null; // it goes on by raising alone: then the price of a call is not the matter
  const s = sizeShares(x, y);
  const all = sum(Object.values(s));
  const [n1, n2] = [times(x.need), times(y.need)];
  if (!(all > 0) || s.price < SAY.most * all || n1 === n2 || Math.abs(s.hands) > WINS) return null;
  const me = own(x.d);
  const [a, b] = [amount(x), amount(y)];
  const win = verb(me, "wins", "win");
  const tight = y.equity >= y.need;
  if (!tight && y.equity > y.need - 0.01) return null; // too near to say either
  const price = `To call ${a} you have to win about ${n1}. To call ${b}, about ${n2}. ${cap(me[0])} ${win} about equally often against both bets.`;
  return {
    code: "price", tight,
    text: `${price} ${tight ? `If nobody bet again, that would do for both. But you act first, and later bets make you fold or pay more. ${cap(a)} leaves room for that, ${b} does not.` : `That pays for the small bet and not for the big one.`}`,
    rule: tight ? "A call has to win more often than the price says when more bets are coming. The bigger the bet, the less room you have." : "Look at the size before you look at your cards. The bigger the bet, the more often you have to win.",
  };
}
export function sizeSame(x, y, side) {
  const me = own(x.d);
  const it = me[0];
  const [a, b] = [amount(x), amount(y)];
  const win = verb(me, "wins", "win");
  if (side === "off") {
    if (x.equity < x.need - 0.01 && y.equity < y.need) return { code: "off", text: `Even the small bet is too much. For ${a} you would have to win about ${times(x.need)}, and ${it} ${win} less often than that. The bigger bet only makes it worse.`, rule: "A cheap call with a hand that wins too seldom still loses money." };
    return x.equity >= x.need && x.kept < x.m.need ? { code: "later", text: `If nobody bet again, ${it} could pay ${a}. But you act first, and later bets make you fold or pay more. That makes even the small bet too much, and the big one all the more.`, rule: "Before you call because it is cheap, think of the bets that come after it." } : null;
  }
  if (!x.call || !y.call || !(x.equity > x.need + 0.06 && y.equity > y.need + 0.06)) return null;
  return { code: "on", text: `A bigger bet is no reason by itself to fold. For ${b} you have to win about ${times(y.need)}, and ${it} ${win} clearly more often than that against the hands ${x.foe} bets that big.`, rule: "Do not fold to the size alone. Ask how often you have to win, and how often you do." };
}

/* ---------- finding one ---------- */

const pick = (l, random) => l[Math.floor(random() * l.length)];
/** Every hand on a flop with a sure answer to both bets: [{c, cls, sees, sides: [to the small one, to the big one]}], for each two bets that are far enough apart. */
export async function sureOn(x) {
  const tree = await openFlop(x.id);
  const root = await tree.node([]);
  const check = root.acts.findIndex((a) => a.t === "x");
  if (check < 0 || !(root.mix[check] >= PLAYED) || !tree.has([check])) return [];
  const v = await tree.node([check]);
  const bets = v.acts.map((a, i) => ({ a, i })).filter(({ a, i }) => isAggro(a) && !a.allin && v.mix[i] >= PLAYED && tree.has([check, i])).sort((p, q) => p.a.to - q.a.to);
  const sides = [];
  for (const { a, i } of bets) {
    const n = await tree.node([check, i]);
    const [c0] = n.hands.keys();
    if (c0 === undefined) continue;
    const d = await replay({ k: `${x.id}|${check}.${i}`, c: COMBOS[c0], p: seatsOf(x)[x.seats[n.player]] });
    if (d.rough || d.view.source !== "library") continue;
    const reach = n.reach[n.player];
    const top = Math.max(...reach);
    sides.push({ to: a.to, steps: [check, i], d, by: new Map([...n.hands.keys()].filter((c) => reach[c] >= HERE * top).map((c) => [c, sideOf(hold(d, c))]).filter(([, s]) => s)) });
  }
  return sides.flatMap((s, i) => sides.slice(i + 1).filter((b) => b.to >= BIGGER * s.to).map((b) => ({
    x, small: s, big: b, hands: [...s.by].filter(([c]) => b.by.has(c)).map(([c, side]) => ({ c, cls: className(CLASS[c]), sees: seenAs(COMBOS[c], s.d.board), kind: read(COMBOS[c], s.d.board).cat, sides: [side, b.by.get(c)] })),
  })));
}

/** opt: {avoid: signatures not to deal, flops: flops of this sitting, signal, looks: no more flops than so many looked into, random, want: {turn, side, first} to ask for one sort}. Throws when none is found. Nothing is solved. */
export async function betPair({ avoid, flops: past = [], signal, looks = Infinity, random = Math.random, want = {} } = {}) {
  const all = flops().filter((e) => e.match === MATCH && !e.live && e.root && e.reply && (!onlySure() || sureEntry(e)) && e.reply.acts.filter((a, i) => isAggro(a) && e.reply.mix[i] >= PLAYED).length > 1);
  const list = all.filter(restedOf(all, past)); // a flop that rests is never asked about, as in flop-pairs.js
  // Drawn once, before any flop is looked at: a new draw for every try would favour what is easier to find.
  const turn = want.turn ?? random() < TURNS;
  const open = random() < OPEN;
  const bigFirst = want.first ? want.first === "big" : random() < 0.5;
  const side = want.side || (turn ? "" : open === bigFirst ? "off" : "on");
  const no = new Set();
  for (let go = 0; go < 40 && go < looks; go++) {
    if (signal?.aborted) throw new Error("cancelled");
    const x = byShare(list.filter((e) => !no.has(e.id)), { random });
    if (!x) break;
    no.add(x.id);
    const some = (await sureOn(x).catch((e) => { if (e.newer) throw e; return []; })).map((p) => ({ ...p, hands: p.hands.filter((h) => (turn ? h.sides[0] === "on" && h.sides[1] === "off" : h.sides.every((s) => s === side))) })).filter((p) => p.hands.length);
    if (!some.length) continue;
    const p = pick(some, random);
    for (let t = 0; t < 4; t++) {
      // A kind of hand first, then one by its two ranks: else small pairs, of which there are most, come nearly every time.
      const ofKind = ((k) => p.hands.filter((h) => h.kind === k))(pick([...new Set(p.hands.map((h) => h.kind))], random));
      const cls = pick([...new Set(ofKind.map((h) => h.cls))], random);
      const { c } = pick(ofKind.filter((h) => h.cls === cls), random);
      const [s, b] = [await partsOf(hold(p.small.d, c)), await partsOf(hold(p.big.d, c))];
      const why = s && b && (turn ? sizeReason(s, b) : sizeSame(s, b, side));
      if (!why || (!turn && lookOf(s.d).trivial && lookOf(b.d).trivial)) continue;
      const two = await dealt(p, c, random);
      // Where the hand goes on, it goes on by calling: a raise here and a call there would be no "same play", and the price of a call would not be what matters.
      if (!two || two.some((d) => avoid?.has(d.sig) || kindOf(d.acts[mainOf(d)]) === "raise")) continue;
      if (bigFirst) two.reverse();
      two[0].begins = true;
      two[1].pair = { first: two[0], same: !turn, sizes: true, ...why };
      return two;
    }
  }
  throw new Error("No hand came up that shows what the size of a bet does. Try again.");
}
/** Both as Practice deals them: at the player's table, in new suits, the same ones for both. */
async function dealt(p, c, random) {
  const entry = recolour(tellAt(p.x, tableNow()) || p.x, random);
  const cards = suitsAs(p.x.board, entry.board, COMBOS[c], null);
  if (!cards) return null;
  const out = [];
  for (const y of [p.small, p.big]) {
    const d = await replay({ k: `${entry.id}|${y.steps.join(".")}`, c: cards, p: seatsOf(entry)[entry.seats[y.d.view.player]], d: "vs-cbet" });
    if (d.rough || d.proxy || !sideOf(d)) return null;
    out.push(Object.assign(d, { look: lookOf(d), hard: hardnessOf(d) }));
  }
  return out;
}

export function betPairDrill() {
  let second = null;
  return {
    id: "bet-pairs", name: "Same hand, bigger bet", group: "Flop", street: 1, weight: 0, own: false, quick: true, available: true, pairs: true,
    blurb: "The same hand on the same flop against a small bet and a big one. Does the size change your play, and why?",
    make: async (opt = {}) => {
      if (second) {
        const d = second;
        second = null;
        return d;
      }
      const [a, b] = await betPair(opt);
      second = b;
      return a;
    },
  };
}
