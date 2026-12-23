// Equity in a pot with several players, for every hand of every player and for every next card. No page here, no solver.
//
// Two ways, because one is not good enough for both. crowdHands deals: the other players get hands that do not share a card, as at a
// table, and every hand of a player is held against that deal at once. It is right on average and has only the noise of the deals.
// crowdCards goes through every way the board can end instead, and leaves out that the others take cards from one another. For a whole
// range that costs next to nothing, and no luck is left in the difference between two cards. For single hands it would be far off.
import { COMBOS } from "./cards.js";
import { strength } from "./dealer.js";

const NC = COMBOS.length;
/** How far the figures can be off, as shares of the pot: one hand, and a range after one card (test/multiway/equity.test.mjs holds both). */
export const CROWD_OFF = { hand: 0.015, card: 0.01 };
/** Deals for each player. */
export const DEALS = 40000;
// Four points integrate polynomials up to degree seven exactly, enough for a tie among eight.
const NODES = [0.06943184420297371, 0.33000947820757187, 0.6699905217924281, 0.9305681557970263];
const WEIGHTS = [0.17392742256872692, 0.32607257743127307, 0.32607257743127307, 0.17392742256872692];

/** Every way to finish a board, in an order that is spread out, so that what is known halfway is fair. */
function endings(board) {
  const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !board.includes(c));
  const all = board.length === 5 ? [[]] : board.length === 4 ? deck.map((c) => [c]) : deck.flatMap((a, i) => deck.slice(0, i).map((b) => [a, b]));
  let step = Math.max(1, Math.floor(all.length * 0.618));
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  while (gcd(step, all.length) > 1) step++;
  return all.map((_, i) => all[(i * step) % all.length]);
}

/** The ranges of the players still in, the largest weight 1, without what the board takes and what is as good as never there. */
const weights = (reach, live, board) => live.map((q) => {
  const top = Math.max(...reach[q]) || 1;
  return Float64Array.from(reach[q], (x, c) => (x > top * 0.002 && !board.includes(COMBOS[c][0]) && !board.includes(COMBOS[c][1]) ? x / top : 0));
});
const inPlay = (w) => Array.from({ length: NC }, (_, c) => c).filter((c) => w.some((x) => x[c] > 0));

/** Small and quick chance, the same every time, so that a figure does not change when the page is drawn again. */
function chance(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Equity of every hand. reach: [weights of the 1326 combos] by player, live: the players still in, board: 3 to 5 cards, want: whose hands.
 * Returns {step(ms) -> done?, read() -> {part: 0..1, by: {player: Map(combo -> share)}}}.
 */
export function crowdHands(reach, live, board, want = live, deals = DEALS, seed = 20011) {
  const w = weights(reach, live, board);
  const mine = inPlay(w);
  const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !board.includes(c));
  const rnd = chance(seed);
  // Each range as running totals, to draw a hand from.
  const lists = w.map((x) => {
    const cs = mine.filter((c) => x[c] > 0);
    let t = 0;
    return { cs, sums: Float64Array.from(cs, (c) => (t += x[c])), own: Int16Array.from(cs), num: new Float64Array(NC), den: new Float64Array(NC) };
  });
  const draw = ({ cs, sums }) => {
    const x = rnd() * sums[sums.length - 1];
    let [lo, hi] = [0, sums.length - 1];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sums[mid] > x) hi = mid;
      else lo = mid + 1;
    }
    return cs[lo];
  };
  const A = Int8Array.from(COMBOS, (x) => x[0]);
  const B = Int8Array.from(COMBOS, (x) => x[1]);
  const power = new Map(); // by the cards that end the board: the strength of every hand
  const strengths = (end) => {
    const key = end.length ? Math.min(...end) * 52 + Math.max(...end) : 0;
    let s = power.get(key);
    if (!s) {
      s = new Float64Array(NC);
      for (const c of mine) if (!end.includes(A[c]) && !end.includes(B[c])) s[c] = strength([A[c], B[c], ...board, ...end]);
      power.set(key, s);
    }
    return s;
  };
  const used = new Uint8Array(52);
  const who = live.map((q, i) => i).filter((i) => want.includes(live[i]) && lists[i].cs.length);
  const all = who.length && lists.every((l) => l.cs.length) ? who.length * deals : 0;
  let [at, tries] = [0, 0];
  const most = all * 200; // ranges that can hardly be held together: then there is no figure
  function deal(p) {
    used.fill(0);
    const held = [];
    for (let q = 0; q < lists.length; q++) {
      if (q === p) continue;
      const c = draw(lists[q]);
      if (used[A[c]] || used[B[c]]) return false;
      used[A[c]] = used[B[c]] = 1;
      held.push(c);
    }
    const end = [];
    while (end.length < 5 - board.length) {
      const c = deck[Math.floor(rnd() * deck.length)];
      if (used[c]) continue;
      used[c] = 1;
      end.push(c);
    }
    const s = strengths(end);
    let [top, n] = [0, 0];
    for (const c of held) s[c] > top ? ((top = s[c]), (n = 1)) : s[c] === top && n++;
    const { own, num, den } = lists[p];
    const tie = 1 / (n + 1);
    for (let i = 0; i < own.length; i++) {
      const c = own[i];
      if (used[A[c]] || used[B[c]]) continue;
      den[c]++;
      if (s[c] > top) num[c]++;
      else if (s[c] === top) num[c] += tie;
    }
    return true;
  }
  return {
    step(ms = 12) {
      const until = performance.now() + ms;
      while (at < all && tries < most) {
        tries++;
        if (deal(who[at % who.length])) at++;
        if (!(tries & 7) && performance.now() > until) break;
      }
      return at >= all || tries >= most;
    },
    read: () => ({ part: all ? at / all : 1, by: Object.fromEntries(who.map((i) => [live[i], new Map(lists[i].cs.filter((c) => lists[i].den[c] > Math.max(200, at / who.length / 10)).map((c) => [c, lists[i].num[c] / lists[i].den[c]]))])) }),
  };
}

/** What every next card does to the averages: {step(ms) -> done?, read() -> {part, avg: {player: share}, cards: Map(card -> {player: share})}}. */
export function crowdCards(reach, live, board) {
  const runs = endings(board);
  const n = live.length;
  const w = weights(reach, live, board);
  const mine = inPlay(w);
  const [num, den] = [w.map(() => new Float64Array(NC)), w.map(() => new Float64Array(NC))];
  const [cardNum, cardDen] = [w.map(() => new Float64Array(52)), w.map(() => new Float64Array(52))];
  const order = new Float64Array(mine.length);
  const make = () => w.map(() => new Float64Array(52));
  const [taken, below, level] = [make(), make(), make()];
  const [all, under, same] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  const [L, E] = [new Float64Array(n), new Float64Array(n)];
  let at = 0;

  function deal(end) {
    let m = 0;
    for (const a of [taken, below, level]) a.forEach((x) => x.fill(0));
    [all, under, same].forEach((x) => x.fill(0));
    for (let i = 0; i < mine.length; i++) {
      const [x, y] = COMBOS[mine[i]];
      if (end.includes(x) || end.includes(y)) continue;
      order[m++] = strength([x, y, ...board, ...end]) * 2048 + mine[i];
      for (let q = 0; q < n; q++) {
        const z = w[q][mine[i]];
        if (z) (all[q] += z), (taken[q][x] += z), (taken[q][y] += z);
      }
    }
    const list = order.subarray(0, m).sort();
    for (let i = 0; i < m;) {
      const power = Math.floor(list[i] / 2048);
      let j = i;
      for (; j < m && Math.floor(list[j] / 2048) === power; j++) {
        const c = list[j] % 2048;
        const [x, y] = COMBOS[c];
        for (let q = 0; q < n; q++) {
          const z = w[q][c];
          if (z) (same[q] += z), (level[q][x] += z), (level[q][y] += z);
        }
      }
      for (let k = i; k < j; k++) {
        const c = list[k] % 2048;
        const [x, y] = COMBOS[c];
        for (let q = 0; q < n; q++) {
          const t = all[q] - taken[q][x] - taken[q][y] + w[q][c];
          L[q] = t > 1e-9 ? Math.max(0, under[q] - below[q][x] - below[q][y]) / t : NaN;
          E[q] = t > 1e-9 ? Math.max(0, same[q] - level[q][x] - level[q][y] + w[q][c]) / t : NaN;
        }
        for (let p = 0; p < n; p++) {
          const z = w[p][c];
          if (!z) continue;
          // How often the others can hold hands at all next to this one, and what is won when they do.
          let there = 1;
          let win = 0;
          for (let q = 0; q < n; q++) if (q !== p) there *= Number.isNaN(L[q]) ? 0 : (all[q] - taken[q][x] - taken[q][y] + w[q][c]) / all[q];
          if (!there) continue;
          for (let g = 0; g < 4; g++) {
            let u = WEIGHTS[g];
            for (let q = 0; q < n; q++) if (q !== p) u *= L[q] + E[q] * NODES[g];
            win += u;
          }
          num[p][c] += there * win;
          den[p][c] += there;
          for (const e of end) (cardNum[p][e] += z * there * win), (cardDen[p][e] += z * there);
        }
      }
      for (let q = 0; q < n; q++) {
        if (!same[q]) continue;
        under[q] += same[q];
        same[q] = 0;
      }
      for (let k = i; k < j; k++) {
        const c = list[k] % 2048;
        const [x, y] = COMBOS[c];
        for (let q = 0; q < n; q++) {
          const z = w[q][c];
          if (z) (below[q][x] += z), (below[q][y] += z), (level[q][x] = 0), (level[q][y] = 0);
        }
      }
      i = j;
    }
  }

  return {
    step(ms = 12) {
      const until = performance.now() + ms;
      while (at < runs.length && performance.now() < until) deal(runs[at++]);
      return at >= runs.length;
    },
    read() {
      // Left as they are the shares miss the whole pot by a hair, because of what is left out; they are brought to add up.
      const raw = live.map((_, p) => {
        let [a, b] = [0, 0];
        mine.forEach((c) => (a += w[p][c] * num[p][c], b += w[p][c] * den[p][c]));
        return b ? a / b : 0;
      });
      const tot = raw.reduce((a, b) => a + b, 0) || 1;
      const avg = Object.fromEntries(live.map((q, p) => [q, raw[p] / tot]));
      const cards = new Map();
      if (board.length < 5) for (let c = 0; c < 52; c++) {
        const l = live.map((_, p) => (cardDen[p][c] ? cardNum[p][c] / cardDen[p][c] : 0));
        const t = l.reduce((a, b) => a + b, 0);
        if (t) cards.set(c, Object.fromEntries(live.map((q, p) => [q, l[p] / t])));
      }
      return { part: at / runs.length, avg, cards };
    },
  };
}

/**
 * Does one of these jobs in small pieces, so that the page stays alive. hear(result, done) is told now and then and at the end.
 * Returns a function that gives it up.
 */
export function inPieces(job, hear) {
  let on = true;
  let told = performance.now();
  const go = () => {
    if (!on) return;
    const done = job.step(14);
    if (done || performance.now() - told > 500) {
      told = performance.now();
      hear(job.read(), done);
    }
    if (!done) setTimeout(go, 4);
  };
  setTimeout(go, 0);
  return () => (on = false);
}
