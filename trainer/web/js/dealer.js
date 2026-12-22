// The rules of a no-limit hold'em cash hand: blinds, turns, legal bets, side pots, showdown, rake.
// Pure functions on plain data, no page. A hand can be saved as JSON and carried on later.
//
// Chips are whole numbers, 100 to a big blind. Seats are numbered as in the engine, in postflop
// order: 0 small blind, 1 big blind, ... last the button. Heads-up 0 is the big blind and 1 the
// button, who posts the small blind and acts first before the flop.

export const BB = 100;
export const SB = 50;
/** 5% up to 4 bb, and nothing when the hand ends before the flop. The solver assumes the same. */
export const RAKE = { pct: 0.05, cap: 400 };
export const inBB = (x) => x / BB;
export const toChips = (x) => Math.round(x * BB);

/** A shuffled deck. `random` returns numbers in [0, 1); without it the browser's secure source is used. */
export function shuffled(random) {
  const d = Array.from({ length: 52 }, (_, i) => i);
  const below = random ? (n) => Math.floor(random() * n) : (n) => {
    const lim = Math.floor(2 ** 32 / n) * n;
    const a = new Uint32Array(1);
    do crypto.getRandomValues(a); while (a[0] >= lim);
    return a[0] % n;
  };
  for (let i = 51; i > 0; i--) {
    const j = below(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

/** Deal a new hand. `stacks` are chips by seat. */
export function deal(stacks, { deck = shuffled(), rake = RAKE } = {}) {
  const n = stacks.length;
  if (n < 2 || n > 9) throw new Error("need 2 to 9 players");
  if (stacks.some((x) => !Number.isInteger(x) || x <= 0)) throw new Error("stacks must be whole chips above zero");
  const h = {
    n, start: [...stacks], stack: [...stacks], bet: Array(n).fill(0), total: Array(n).fill(0),
    folded: Array(n).fill(false), holes: stacks.map((_, i) => [deck[2 * i], deck[2 * i + 1]]), deck: deck.slice(2 * n, 2 * n + 5), rake,
    street: 0, board: [], cur: BB, minRaise: BB,
    // Bet each seat had matched when it last acted, or null before it has acted on this street.
    acted: Array(n).fill(null), toAct: -1, done: false, raises: 0, log: [],
  };
  const [sb, bb] = n === 2 ? [1, 0] : [0, 1];
  put(h, sb, SB);
  put(h, bb, BB);
  next(h, bb);
  return h;
}

function put(h, p, x) {
  const y = Math.min(x, h.stack[p]);
  h.stack[p] -= y;
  h.bet[p] += y;
  h.total[p] += y;
}
export const pot = (h) => h.total.reduce((a, b) => a + b, 0);
export const alive = (h) => h.folded.map((f, i) => (f ? -1 : i)).filter((i) => i >= 0);
const canAct = (h, p) => !h.folded[p] && h.stack[p] > 0;

/** What the player to act may do, in chips. Sizes are totals for this street ("raise to"). */
export function legal(h) {
  if (h.done) return null;
  const p = h.toAct;
  const toCall = Math.min(Math.max(0, h.cur - h.bet[p]), h.stack[p]);
  const max = h.bet[p] + h.stack[p];
  // Betting is open to someone who has acted only if the bet has since grown by a full raise,
  // whether by one raise or by several short all-ins together.
  const open = h.acted[p] === null || h.cur - h.acted[p] >= h.minRaise;
  const rival = h.stack.some((_, q) => q !== p && canAct(h, q));
  const canRaise = open && rival && max > h.cur;
  return { seat: p, toCall, canFold: toCall > 0, canRaise, minTo: Math.min(h.cur + h.minRaise, max), maxTo: max };
}

/**
 * Take an action: "f" fold, "x" check, "c" call, {to: chips} for a bet or raise.
 * Anything against the rules throws and changes nothing.
 */
export function act(h, a) {
  const l = legal(h);
  if (!l) throw new Error("the hand is over");
  const p = l.seat;
  const entry = { p, street: h.street };
  if (a === "f") {
    if (!l.canFold) throw new Error("no need to fold: checking is free");
    h.folded[p] = true;
    entry.t = "f";
  } else if (a === "x" || a === "c") {
    if (a === "x" && l.toCall > 0) throw new Error("there is a bet to call");
    if (a === "c" && l.toCall === 0) throw new Error("there is nothing to call");
    put(h, p, l.toCall);
    Object.assign(entry, { t: a, to: h.bet[p], add: l.toCall, allin: a === "c" && h.stack[p] === 0 });
  } else {
    const to = a?.to;
    if (!Number.isInteger(to)) throw new Error("a bet needs a whole number of chips");
    if (!l.canRaise) throw new Error("raising is not allowed here");
    if (to > l.maxTo || to < l.minTo) throw new Error("that size is not allowed");
    const by = to - h.cur;
    entry.t = h.cur > 0 ? "r" : "b";
    entry.add = to - h.bet[p];
    put(h, p, entry.add);
    Object.assign(entry, { to, allin: h.stack[p] === 0 });
    h.minRaise = Math.max(h.minRaise, by);
    h.cur = to;
    h.raises++;
  }
  h.acted[p] = h.cur;
  h.log.push(entry);
  next(h, p);
  return h;
}

/** Pass the turn on, deal the next street, or end the hand. */
function next(h, from) {
  const live = alive(h);
  if (live.length === 1) return end(h);
  const able = live.filter((p) => h.stack[p] > 0);
  // The most a lone player with chips could still have to match.
  const others = (p) => Math.max(...live.filter((q) => q !== p).map((q) => h.bet[q]));
  for (let k = 1; k <= h.n; k++) {
    const p = (from + k) % h.n;
    if (!canAct(h, p)) continue;
    if (able.length === 1 && h.bet[p] >= Math.min(h.cur, others(p))) continue;
    if (h.acted[p] === null || h.bet[p] < h.cur) {
      h.toAct = p;
      return;
    }
  }
  if (h.street === 3) return end(h);
  if (able.length <= 1) {
    // Nobody left to bet: run the rest of the board out.
    h.runout = h.street;
    h.street = 3;
    h.board = [...h.deck];
    return end(h);
  }
  h.street++;
  h.board = h.deck.slice(0, h.street + 2);
  h.bet.fill(0);
  h.acted.fill(null);
  h.cur = 0;
  h.minRaise = BB;
  h.raises = 0;
  h.toAct = h.stack.findIndex((_, p) => canAct(h, p));
}

function end(h) {
  h.done = true;
  h.toAct = -1;
  h.result = settle(h);
}

/** Split the pots. Odd chips go to the first winner left of the button. */
export function settle(h) {
  const live = alive(h);
  const paid = Array(h.n).fill(0);
  const put_ = [...h.total];
  // The part of the biggest bet that nobody matched goes back.
  const top = put_.indexOf(Math.max(...put_));
  const back = put_[top] - Math.max(...put_.filter((_, p) => p !== top));
  put_[top] -= back;
  paid[top] += back;
  const all = put_.reduce((a, b) => a + b, 0);
  const show = live.length > 1;
  const rake = !show && h.street === 0 ? 0 : Math.floor(Math.min(all * h.rake.pct, h.rake.cap));
  const rank = show ? h.holes.map((c, p) => (h.folded[p] ? -1 : strength([...c, ...h.board]))) : null;
  const pots = [];
  let from = 0;
  const levels = [...new Set(live.map((p) => put_[p]))].filter((x) => x > 0).sort((a, b) => a - b);
  levels.forEach((lv, i) => {
    // Money folded above the last live level belongs to the last pot.
    const cap = i === levels.length - 1 ? Infinity : lv;
    const amount = put_.reduce((s, x) => s + Math.min(x, cap) - Math.min(x, from), 0);
    const seats = live.filter((p) => put_[p] >= lv);
    from = lv;
    pots.push({ amount, seats });
  });
  let fee = rake;
  pots.forEach((q, i) => {
    const mine = Math.min(q.amount, i === pots.length - 1 ? fee : Math.min(fee, Math.floor((rake * q.amount) / all)));
    fee -= mine;
    q.rake = mine;
    const best = rank && Math.max(...q.seats.map((p) => rank[p]));
    q.winners = rank ? q.seats.filter((p) => rank[p] === best) : q.seats;
    const net = q.amount - mine;
    const each = Math.floor(net / q.winners.length);
    let odd = net - each * q.winners.length;
    // Seats run from the first after the button, except heads-up where the big blind is seat 0: same order.
    q.winners.forEach((p) => (paid[p] += each + (odd-- > 0 ? 1 : 0)));
  });
  return { paid, net: paid.map((x, p) => x - h.total[p]), pots, rake: rake - fee, back: back ? { seat: top, amount: back } : null, showdown: show, rank };
}

/** Chips each seat holds once the hand is settled. */
export const finalStacks = (h) => h.stack.map((x, p) => x + h.result.paid[p]);

/* ---------- hand strength ---------- */

const straight = (m) => {
  const x = (m << 1) | (m >> 12);
  for (let t = 13; t >= 4; t--) if (((x >> (t - 4)) & 31) === 31) return t;
  return 0;
};
const best = (m, n) => {
  let out = 0;
  for (let r = 12; r >= 0 && n > 0; r--) if (m >> r & 1) (out |= 1 << r), n--;
  return out;
};
/** Bigger is better, equal splits. Takes 5 to 7 cards. */
export function strength(cards) {
  const s = [0, 0, 0, 0];
  const cnt = Array(13).fill(0);
  for (const c of cards) (s[c & 3] |= 1 << (c >> 2)), cnt[c >> 2]++;
  const of = (k) => cnt.reduce((m, n, r) => (n >= k ? m | (1 << r) : m), 0);
  const any = of(1);
  const v = (kind, a, b = 0) => kind * 2 ** 26 + a * 2 ** 13 + b;
  const fl = s.find((m) => best(m, 5) !== best(m, 4));
  if (fl && straight(fl)) return v(8, straight(fl));
  const four = of(4);
  if (four) return v(7, four, best(any & ~four, 1));
  const three = best(of(3), 1);
  const two = best(of(2) & ~three, 1);
  if (three && two) return v(6, three, two);
  if (fl) return v(5, best(fl, 5));
  if (straight(any)) return v(4, straight(any));
  if (three) return v(3, three, best(any & ~three, 2));
  const pairs = best(of(2), 2);
  if (pairs !== best(pairs, 1)) return v(2, pairs, best(any & ~pairs, 1));
  if (pairs) return v(1, pairs, best(any & ~pairs, 3));
  return v(0, best(any, 5));
}

/* ---------- the hand in the engine's words ---------- */

export const token = (e) => (e.t === "b" || e.t === "r" ? e.t + inBB(e.to) : e.t);
/** Actions and board cards so far, as the engine follows them. Holds nothing that is not public. */
export function publicLog(h, upto = h.log.length) {
  const out = [];
  let street = 0;
  const open = (to) => {
    while (street < to) {
      const cs = street === 0 ? h.board.slice(0, 3) : h.board.slice(street + 2, street + 3);
      out.push(cs.map((c) => "23456789TJQKA"[c >> 2] + "cdhs"[c & 3]).join(""));
      street++;
    }
  };
  for (const e of h.log.slice(0, upto)) {
    open(e.street);
    out.push(token(e));
  }
  // Whoever acts next has seen the cards of that street.
  if (upto < h.log.length) open(h.log[upto].street);
  else if (!h.done) open(h.street);
  return out;
}
/** Turn the engine's word for an action into a legal one here. Never folds when checking is free. */
export function fromToken(h, t) {
  const l = legal(h);
  if (t[0] === "f") return l.canFold ? "f" : "x";
  if (t[0] === "b" || t[0] === "r") {
    if (l.canRaise) return { to: Math.min(l.maxTo, Math.max(l.minTo, toChips(parseFloat(t.slice(1))))) };
  }
  return l.toCall > 0 ? "c" : "x";
}
