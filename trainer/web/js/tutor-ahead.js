// The rest of a hand after a decision on the flop or turn: which next cards help it, which hurt it, and how often the solver
// goes on betting it. Nothing here is a rule of thumb. The hand's chance to win on each card is worked out against the hands
// that are left after the solver's own action and a call; what is done on a card is read from a solution of that very card.
// No page elements; the picture is in tutor-plan-card.js.
//
//   aheadOf(d)          -> Ahead, one for each decision, or null where there is no rest of the hand to plan
//   a.chances(alive)    fills in the chance to win on every card (quick), a.solve({waited}) solves card after card, a.stop()
//   a.watch(f) -> off   told on every change
//   a.lines()           what can be said now, [{id, text}]: "cards" from the chances, the rest only once every card is solved
//   a.at(card)          {eq, d, own?, facing?, rivers?} for one card
//   cardWords(list, all)  "any spade, an ace or a king": names exactly the cards of the list
import { pct, sum } from "./util.js";
import { COMBOS, combo, name, pretty, rank, suit } from "./cards.js";
import { STREETS, actLabel, doubtful, isAggro, kindOf, mainOf } from "./model.js";
import { strength } from "./dealer.js";
import { equity } from "./engine.js";
import { likeSuits } from "./study-runouts.js";
import { solveBook } from "./runout-solver.js";
import { and } from "./multiway-lib.js";
import { pairs, treeOf } from "./tutor-facts.js";
import { manyway } from "./tutor-why.js";

/** A card helps or hurts when it moves the chance to win by at least this much. */
export const MOVES = 0.05;
const RANK_WORDS = ["a two", "a three", "a four", "a five", "a six", "a seven", "an eight", "a nine", "a ten", "a jack", "a queen", "a king", "an ace"];
const SUIT_WORDS = ["club", "diamond", "heart", "spade"];
const or = (l) => and(l).replace(/ and ([^,]*)$/, " or $1");

/** Plain words for a set of cards out of `all` that can come. Whole suits first, then whole ranks, then single cards; what is left is counted. */
export function cardWords(list, all) {
  if (list.length === all.length) return "any card";
  const some = wording(list, all);
  if (list.length <= all.length / 2) return some.text;
  const not = wording(all.filter((c) => !list.includes(c)), all);
  return not.cost < some.cost && !/others|single|\(/.test(not.text) ? `any card except ${not.text.replace(/^any /, "a ").replace(/, but no /, " that is no ")}` : some.text;
}
function wording(list, all) {
  const inside = new Set(list);
  const say = (but) => {
    const deck = but === null ? all : all.filter((c) => suit(c) !== but);
    const left = new Set(list);
    const suits = [];
    const odd = []; // a suit but for one or two of its cards, mostly those that pair the board
    for (let s = 0; s < 4; s++) {
      const l = deck.filter((c) => suit(c) === s);
      const out = l.filter((c) => !inside.has(c));
      if (l.length - out.length < 5 || out.length > 2) continue;
      out.length ? odd.push([s, out]) : suits.push(s);
      l.forEach((c) => left.delete(c));
    }
    const ranks = [];
    for (let r = 12; r >= 0; r--) {
      const l = deck.filter((c) => rank(c) === r);
      if (l.length && l.every((c) => inside.has(c)) && l.some((c) => left.has(c))) ranks.push(r), l.forEach((c) => left.delete(c));
    }
    return { but, suits, odd, ranks, left: [...left] };
  };
  const cost = (x) => x.suits.length + sum(x.odd.map(([, out]) => 1 + 1.5 * out.length)) + x.ranks.length + 2 * x.left.length + (x.but === null ? 0 : 1);
  // "An ace or a king, but no spade": fair only when the suit left out is really none of the list.
  const ways = [null, 0, 1, 2, 3].filter((s) => s === null || (!list.some((c) => suit(c) === s) && all.some((c) => suit(c) === s))).map(say);
  const best = ways.reduce((a, b) => (cost(b) < cost(a) ? b : a));
  const parts = [];
  if (best.suits.length) parts.push(`any ${or(best.suits.map((s) => SUIT_WORDS[s]))}`);
  for (const [s, out] of best.odd) parts.push(`any ${SUIT_WORDS[s]} (not ${or(out.map((c) => `the ${pretty(c)}`))})`);
  // Four ranks in a row or more read better as a span.
  const rows = [];
  for (const r of best.ranks) rows.at(-1)?.at(-1) === r + 1 ? rows.at(-1).push(r) : rows.push([r]);
  for (const l of rows) l.length > 3 ? parts.push(l[0] === 12 ? `${RANK_WORDS[l.at(-1)]} or higher` : l.at(-1) === 0 ? `${RANK_WORDS[l[0]]} or lower` : `${RANK_WORDS[l.at(-1)]} up to ${RANK_WORDS[l[0]]}`) : parts.push(...l.map((r) => RANK_WORDS[r]));
  const rest = best.left.sort((a, b) => b - a);
  if (rest.length && rest.length <= 2) parts.push(...rest.map((c) => `the ${pretty(c)}`));
  const but = best.but !== null && best.ranks.length ? `, but no ${SUIT_WORDS[best.but]}` : "";
  if (rest.length > 2) return { cost: cost(best), text: parts.length ? `${parts.join(", ")}${but && `${but},`} and ${rest.length} others` : `${rest.length} single cards` };
  return { cost: cost(best), text: or(parts) + but };
}

const swap = (c, s, t) => (suit(c) === s ? c - s + t : suit(c) === t ? c - t + s : c);
const main = (n, ok) => n.acts.reduce((m, a, i) => (ok(a) && (m < 0 || n.mix[i] > n.mix[m]) ? i : m), -1);
const has = (c, cards) => COMBOS[c].some((x) => cards.includes(x));

/** Where the hand goes on after the solver's main action and a call: {i, board, pot, stacks, reach, me, said}. Null when nothing is left to plan. */
async function onward(d) {
  const i = mainOf(d);
  const a = d.acts[i];
  if (!a || a.t === "f") return null;
  const { tree, steps } = await treeOf(d);
  const v = d.view;
  const me = v.player;
  let n = v;
  let last = i;
  let said = a.t === "c" ? "After your call" : "";
  if (n.next(i) === "node") {
    const at = [...steps, i];
    if (!tree.has(at)) return null;
    n = await tree.node(at);
    last = n.acts.findIndex((x) => x.t === (isAggro(a) ? "c" : "x"));
    if (last < 0 || n.next(last) !== "card") return null;
    said = isAggro(a) ? `After your ${a.t === "r" ? "raise" : "bet"} and a call` : "When they check too";
  } else if (n.next(i) !== "card") return null;
  else if (a.t === "x") said = "After your check";
  const m = n.after(last);
  const back = m.bets.map((b, p) => Math.max(0, b - m.bets[1 - p]));
  const stacks = m.stacks.map((x, p) => x + back[p]);
  if (Math.min(...stacks) < 0.01) return null; // all the money is in
  return { i, bet: isAggro(a), me, said, board: d.board, pot: m.pot - sum(back), stacks, reach: n.reachAfter(last), rake: tree.rake, sizes: tree.sizes };
}

/** What a solved street says about one hand: how it is opened, how a bet is answered, and on a turn how the river goes on. */
export async function readStreet(book, hand, me) {
  const root = await book.node([]);
  if (!root) return null;
  const c = combo(...hand);
  const x = (n) => n.acts.findIndex((a) => a.t === "x");
  const mineAt = root.player === me ? [] : [x(root)];
  const own = await book.node(mineAt);
  const h = own?.at(c);
  if (!h) return null;
  const ups = own.acts.map((a, i) => i).filter((i) => isAggro(own.acts[i]));
  const j = ups.reduce((m, i) => (m < 0 || h.freq[i] > h.freq[m] ? i : m), -1);
  const bet = sum(ups.map((i) => h.freq[i]));
  const out = { bet, label: j < 0 ? "" : actLabel(own.acts[j], { pot: own.pot }), ev: sum(h.freq.map((f, i) => f * h.ev[i])), value: null, facing: null, exploit: book.exploit };
  /** Is a bet mostly called by worse hands? */
  const forValue = async (at, b, board, cards) => {
    const n = await book.node([...at, b]);
    const f = n ? n.acts.findIndex((a) => a.t === "f") : -1;
    if (f < 0) return null;
    const stay = pairs(n.reach[1 - me]).filter(([k]) => !has(k, cards)).map(([k, w]) => [k, w * (1 - (n.at(k)?.freq[f] ?? 1))]).filter(([, w]) => w > 1e-6);
    if (!stay.length) return null;
    if (board.length < 5) return (await equity({ a: [[combo(...cards), 1]], b: stay, board: board.map(name).join("") })).equity >= 0.5;
    const pow = strength([...cards, ...board]);
    return sum(stay.map(([k, w]) => w * (1 + Math.sign(pow - strength([...COMBOS[k], ...board]))) / 2)) >= sum(stay.map(([, w]) => w)) / 2;
  };
  if (j >= 0 && bet > 0.005) out.value = await forValue(mineAt, j, own.board, hand);
  // Facing the bet the other player makes most.
  const before = root.player === me ? [x(root)] : [];
  const theirs = await book.node(before);
  const b = theirs ? main(theirs, isAggro) : -1;
  if (b >= 0) {
    const n = await book.node([...before, b]);
    const q = n?.at(c);
    const f = n?.acts.findIndex((a) => a.t === "f");
    if (q && f >= 0) out.facing = { often: sum(theirs.mix.filter((_, i) => isAggro(theirs.acts[i]))), label: actLabel(theirs.acts[b], { pot: theirs.pot }), fold: q.freq[f], up: sum(q.freq.filter((_, i) => isAggro(n.acts[i]))) };
  }
  if (own.board.length > 4) return out;
  /** The river after a line: how often this hand is bet there, and how much of that is for value. */
  const suits = likeSuits(book.spot.ranges, book.spot.board);
  const river = async (at) => {
    const deck = Array.from({ length: 52 }, (_, k) => k).filter((k) => !own.board.includes(k) && !hand.includes(k));
    let [all, bets, value] = [0, 0, 0];
    for (const r of deck) {
      // Suits that cannot be told apart are solved once; the hand is then read in the suits of the solved one.
      let [card, cards, top] = [r, hand, null];
      for (const s of [suit(r), ...[0, 1, 2, 3].filter((s) => s !== suit(r) && suits[s] === suits[suit(r)])]) {
        card = r - suit(r) + s;
        cards = hand.map((k) => swap(k, suit(r), s));
        if ((top = await book.node([...at, name(card)]))) break;
      }
      if (!top) continue;
      const mine = [...at, name(card), ...(top.player === me ? [] : [x(top)])];
      const n = await book.node(mine);
      const q = n?.at(combo(...cards));
      if (!q) continue;
      const l = n.acts.map((a, i) => i).filter((i) => isAggro(n.acts[i]));
      const y = sum(l.map((i) => q.freq[i]));
      all++;
      bets += y;
      if (y > 0.005 && (await forValue(mine, l.reduce((m, i) => (q.freq[i] > q.freq[m] ? i : m)), n.board, cards))) value += y;
    }
    return all > deck.length / 2 ? { bet: bets / all, value: bets ? value / bets : 0, n: all } : null;
  };
  const child = j < 0 ? null : await book.node([...mineAt, j]);
  const call = child ? child.acts.findIndex((a) => a.t === "c") : -1;
  out.afterBet = call >= 0 && child.next(call) === "card" ? await river([...mineAt, j, call]) : null;
  const check = x(own);
  let at = [...mineAt, check];
  if (check >= 0 && own.next(check) === "node") {
    const n = await book.node(at);
    at = n && x(n) >= 0 ? [...at, x(n)] : null;
  }
  out.afterCheck = check >= 0 && at ? await river(at) : null;
  return out;
}

const plans = new WeakMap();
export function aheadOf(d) {
  if (!d || !(d.street === 1 || d.street === 2) || d.hero?.cards?.length !== 2 || !d.freq?.length) return null;
  if (d.proxy || d.rough || (!d.multi && doubtful(d, mainOf(d))) || kindOf(d.acts[mainOf(d)]) === "fold") return null;
  if (!d.multi && !(d.view?.reach && typeof d.view.at === "function")) return null;
  if (!plans.has(d)) plans.set(d, new Ahead(d));
  return plans.get(d);
}

class Ahead {
  constructor(d) {
    const own = d.hero.cards;
    this.d = d;
    this.many = d.multi ? d.multi.node.live.length : 2;
    this.street = STREETS[d.street + 1].toLowerCase(); // the one that comes next
    this.deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !d.board.includes(c) && !own.includes(c));
    this.cards = new Map();
    this.hear = new Set();
    this.now = null; // the chance to win before the card
    this.solved = false;
    this.running = false;
    this.error = "";
  }
  watch(f) {
    this.hear.add(f);
    return () => this.hear.delete(f);
  }
  tell() {
    this.hear.forEach((f) => f());
  }
  at(c) {
    return this.cards.get(c) || null;
  }
  start() {
    return (this.from ??= this.many > 2 ? Promise.resolve({ i: mainOf(this.d), said: "With everybody still in" }) : onward(this.d));
  }
  /** Resolves to false when there is nothing to plan. */
  chances(alive = () => true) {
    return (this.quick ??= this.reckon(alive).then((ok) => (ok || (this.quick = null), ok), (e) => ((this.quick = null), Promise.reject(e))));
  }
  async reckon(alive) {
    const { d } = this;
    const s = await this.start();
    if (!s) return false;
    const own = d.hero.cards;
    let one;
    if (this.many > 2) {
      const v = d.multi.node;
      const lists = v.live.filter((q) => q !== v.p).map((q) => pairs(v.reach[q]));
      let seed = 7; // the same hand gets the same figures every time
      const dice = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
      one = async (board, runs) => manyway(own, lists, board, runs, dice);
      this.now = d.multi.hand?.eq ?? (await one(d.board, 12000));
    } else {
      const theirs = pairs(s.reach[1 - s.me]).filter(([c]) => !has(c, own));
      const at = (board) => theirs.filter(([c]) => !has(c, board));
      one = async (board) => (at(board).length ? (await equity({ a: [[combo(...own), 1]], b: at(board), board: board.map(name).join("") })).equity : null);
      this.now = await one(d.board);
      const w = (c) => sum(theirs.filter(([k]) => !COMBOS[k].includes(c)).map(([, x]) => x));
      this.w = new Map(this.deck.map((c) => [c, w(c)])); // a card the other player often holds comes less often
    }
    if (this.now === null) return false;
    const put = async (c) => {
      const eq = await one([...d.board, c], 2500);
      if (eq !== null) this.cards.set(c, { ...this.cards.get(c), eq, d: eq - this.now });
    };
    if (this.many > 2) for (const c of this.deck) {
      if (!alive()) return false;
      await put(c);
      await new Promise((r) => setTimeout(r));
    } else await Promise.all(this.deck.map(put));
    this.ready = true;
    this.tell();
    return true;
  }
  weight(c) {
    return this.w?.get(c) ?? 1;
  }
  /** Solve every card, one after another. Called again it goes on where it stopped. With more players nothing is solved. */
  solve({ waited = false } = {}) {
    if (this.many > 2 || this.solved) return Promise.resolve(this.solved);
    if (this.running) return this.running;
    const stop = (this.control = new AbortController());
    this.error = "";
    return (this.running = this.work(stop.signal, waited).catch((e) => {
      if (!e.stopped) this.error = "The solver could not work out every card.";
    }).then(() => {
      if (this.control === stop) this.running = false;
      this.tell();
      return this.solved;
    }));
  }
  stop() {
    this.control?.abort();
    this.running = false;
  }
  async work(signal, waited) {
    const s = await this.start();
    if (!s) return;
    const own = this.d.hero.cards;
    const suits = likeSuits(s.reach, s.board);
    // The first card of each rank comes first, so that a half-finished picture already covers them all.
    const order = [...this.deck].sort((a, b) => suit(b) - suit(a) || rank(b) - rank(a));
    for (const c of order) {
      if (signal.aborted) return;
      if (this.cards.get(c)?.own) continue;
      const card = c - suit(c) + suits[suit(c)];
      const hand = own.map((k) => swap(k, suit(c), suits[suit(c)]));
      const key = `${card}|${combo(...hand)}`;
      this.known ??= new Map();
      if (!this.known.has(key)) {
        const ranges = s.reach.map((r) => r.map((x, k) => (COMBOS[k].includes(card) ? 0 : x)));
        this.known.set(key, await solveBook({ board: [...s.board, card], pot: s.pot, stacks: s.stacks, ranges, rake: s.rake, sizes: s.sizes }, { signal, waited, read: (book) => readStreet(book, hand, s.me) }));
      }
      const r = this.known.get(key);
      this.cards.set(c, { ...this.cards.get(c), own: r || { none: true } });
      this.tell();
    }
    this.solved = true;
  }
  get done() {
    return [...this.cards.values()].filter((x) => x.own).length;
  }
  /** Averages over all cards, each as often as it comes. Null until every card is solved. */
  sums() {
    if (!this.solved) return null;
    const l = [...this.cards].filter(([, x]) => x.own && !x.own.none).map(([c, x]) => ({ c, w: this.weight(c), ...x.own }));
    if (l.length < this.deck.length * 0.8) return null; // the hand hardly gets there
    const t = sum(l.map((x) => x.w));
    const mean = (f) => sum(l.map((x) => x.w * f(x))) / t;
    const first = mean((x) => x.bet);
    const river = (x) => x.bet * (x.afterBet?.bet || 0) + (1 - x.bet) * (x.afterCheck?.bet || 0);
    const value = (x) => x.bet * (x.value ? 1 : 0) + x.bet * (x.afterBet ? x.afterBet.bet * x.afterBet.value : 0) + (1 - x.bet) * (x.afterCheck ? x.afterCheck.bet * x.afterCheck.value : 0);
    const more = first + mean(river);
    const f = l.filter((x) => x.facing);
    const often = sum(f.map((x) => x.w * x.facing.often));
    return {
      n: l.length, first, more, value: more ? mean(value) / more : 0, worst: Math.max(...l.map((x) => x.exploit)),
      bets: l.filter((x) => x.bet >= 0.5).map((x) => x.c), faced: f.length ? often / sum(f.map((x) => x.w)) : null,
      stays: often ? sum(f.map((x) => x.w * x.facing.often * (1 - x.facing.fold))) / often : null, folds: f.filter((x) => x.facing.fold >= 0.5).map((x) => x.c),
    };
  }
  good() {
    return [...this.cards].filter(([, x]) => x.d >= MOVES).map(([c]) => c);
  }
  bad() {
    return [...this.cards].filter(([, x]) => x.d <= -MOVES).map(([c]) => c);
  }
  lines() {
    const out = [];
    if (this.ready) {
      const [g, b] = [this.good(), this.bad()];
      const all = this.deck;
      if (g.length) out.push({ id: "good", text: `Good ${this.street} cards: ${cardWords(g, all)}.` });
      if (b.length) out.push({ id: "bad", text: `Bad ${this.street} cards: ${cardWords(b, all)}.` });
      const flat = all.length - g.length - b.length;
      if (!g.length && !b.length) out.push({ id: "flat", text: `No ${this.street} card changes much for this hand.` });
      else if (flat > all.length / 2) out.push({ id: "flat", text: `The other ${flat} cards change little.` });
    }
    const s = this.sums();
    if (!s) return out;
    out.unshift({ id: "plan", text: headline(s, this) });
    if (this.d.street === 1 && s.more >= 0.1) out.push({ id: "streets", text: `If the other player only checks and calls, the solver bets this hand ${s.more.toFixed(1)} more times on average, on the turn and river together.` });
    if (this.d.street === 2 && s.first >= 0.05) out.push({ id: "streets", text: `When it can bet the river, the solver does so ${pct(s.first)} of the time with this hand.` });
    const n = s.bets.length;
    if (n && n < s.n) out.push({ id: "bets", text: `It mostly bets the ${this.street} on ${n} of ${this.deck.length} cards: ${cardWords(s.bets, this.deck)}.` });
    if (s.stays !== null) {
      const on = this.deck.filter((c) => (this.cards.get(c).own.facing?.fold ?? 1) < 0.5);
      const few = on.length <= s.folds.length;
      out.push({ id: "facing", text: `If they bet the ${this.street}, it goes on ${pct(s.stays)} of the time${!s.folds.length || !on.length ? "" : few ? `, mostly on ${cardWords(on, this.deck)}` : `, and mostly folds on ${cardWords(s.folds, this.deck)}`}.` });
    }
    return out;
  }
}

/** The plan in a few words. The number is the average over every card, rounded. */
export function headline(s, a) {
  const why = s.value >= 0.7 ? "for value" : s.value <= 0.3 ? "mostly to make them fold" : "partly for value, partly to make them fold";
  if (a.d.street === 2) return s.first >= 0.75 ? `Bet most rivers, ${why}.` : s.first >= 0.25 ? `Bet some rivers, ${why}, and check the others.` : "Mostly check the river.";
  if (s.more >= 1.5) return `Plan two more bets, ${why}.`;
  if (s.more >= 0.8) return `Plan one more bet, ${why}.`;
  if (s.more >= 0.35) return "Bet once more on some cards, and check the others.";
  return s.stays === null ? "Check from here." : `Check from here${s.stays >= 0.65 ? ", and mostly go on against a bet." : s.stays <= 0.35 ? ", and mostly fold to a bet." : ". Against a bet it depends on the card."}`;
}
/** How far the plan can be trusted. */
export function aheadExact(a) {
  if (a.many > 2) return `Chances to win against all ${a.many - 1} opponents at once, dealt at random and right to about two points. How the ${a.street} is played here has not been solved card by card, so no plan for betting is given.`;
  const s = a.sums();
  return s ? `Every ${a.street} card was solved on this device, ${a.d.behind ? "behind a flop that this device solved too. That is rougher than a stored flop" : `each within ${pct(s.worst, 1)} of the pot of perfect play`}, for a few bet sizes.` : `Chances to win come from the solver's ranges. What to do on each card needs its own solution.`;
}
