// How the numbers of a solved flop or multiway pot stand in the hosted copy: plain JSON, every number exact, but nothing said twice. trainer/plain.mjs writes it with
// this file and js/stored.js reads it. The hands stand in an order in which neighbours play alike, a row says how it differs from one before it,
// and equal numbers next to each other are counted. That takes 40% of the text of a list of all numbers, and 55% of its way through the network.
import { COMBOS, parse } from "./cards.js";

const PERMS = [];
for (let i = 0; i < 256; i++) {
  const p = [i & 3, (i >> 2) & 3, (i >> 4) & 3, i >> 6];
  if (new Set(p).size === 4) PERMS.push(p);
}
/** The places of `hands` (numbers of two cards) by rank, then suited or not, then suits. Suits that the board treats alike count as one, so twins stand together. */
export function order(board, hands) {
  const b = parse(board);
  const as = (p) => b.map((c) => (c & ~3) | p[c & 3]).sort((x, y) => x - y).join();
  const key = placed(PERMS.filter((p) => as(p) === as([0, 1, 2, 3])), hands);
  return [...hands.keys()].sort((x, y) => key[x] - key[y]);
}
/** A number for each hand to sort by; those of twins under the changes of suits `same` differ only by the hand itself, which is what is left over 1326. */
function placed(same, hands) {
  const place = (c) => {
    let best = Infinity;
    for (const p of same) {
      const [x, y] = COMBOS[c].map((k) => (k & ~3) | p[k & 3]);
      best = Math.min(best, x > y ? x * 52 + y : y * 52 + x);
    }
    const [x, y] = [Math.floor(best / 52), best % 52];
    return (((x >> 2) * 13 + (y >> 2)) * 32 + ((x & 3) === (y & 3) ? 16 : 0) + (x & 3) * 4 + (y & 3)) * 1326 + c;
  };
  return hands.map(place);
}
/** The same order with every twin in one list: [[place, place, ...], ...]. Twins are hands that differ only by suits the board treats alike, the turn and the river being told from the flop: a solution plays them alike. */
export function twins(board, hands) {
  const b = parse(board);
  const as = (p) => ((l) => [...l.slice(0, 3).sort((x, y) => x - y), ...l.slice(3)].join())(b.map((c) => (c & ~3) | p[c & 3]));
  const key = placed(PERMS.filter((p) => as(p) === as([0, 1, 2, 3])), hands);
  const out = [];
  let last;
  for (const i of [...hands.keys()].sort((x, y) => key[x] - key[y])) {
    const k = Math.floor(key[i] / 1326);
    if (k === last) out.at(-1).push(i);
    else out.push([i]), (last = k);
  }
  return out;
}

/** Who of a sorted list is there (`here`: true or false for each), told in turns: so many are, so many of the next are not, and so on. */
export function turnsOf(here) {
  const out = [];
  for (let k = 0, is = true; k < here.length; is = !is) {
    const from = k;
    while (k < here.length && here[k] === is) k++;
    out.push(k - from);
  }
  return out;
}
/** And back: those of `sorted` who are there; without `turns` all of them. */
export function cellsOf(sorted, turns) {
  if (!turns) return sorted;
  let k = 0;
  const out = turns.flatMap((many, j) => sorted.slice(k, (k += many)).filter(() => j % 2 === 0));
  if (k !== sorted.length) throw new Error("a stored solution is not whole");
  return out;
}

/** A list with its runs counted: [n] is n times 0, [n, x] is n times x. */
export function runs(row) {
  const out = [];
  for (let i = 0, j; i < row.length; i = j) {
    for (j = i + 1; j < row.length && row[j] === row[i]; ) j++;
    const x = row[i];
    if (j - i > (x ? 3 : 1)) out.push(x ? [j - i, x] : [j - i]);
    else for (let k = i; k < j; k++) out.push(x);
  }
  return out;
}
/** And back, `n` numbers. `from`: where the list begins in `row`. */
export function flat(row, n, from = 0) {
  const out = new Int32Array(n);
  let at = 0;
  for (let i = from; i < row.length; i++) {
    const x = row[i];
    if (typeof x === "number") out[at++] = x;
    else at += x[0], x[1] && out.fill(x[1], at - x[0], at);
  }
  if (at !== n) throw new Error("a stored solution is not whole");
  return out;
}

/**
 * Rows of one player and one kind, each written the shortest way. `cells`: which hands a row is about, as places among `size` hands. The first number of
 * a row says how to read it: 0 the numbers themselves, 1 each as its difference from the one before; 2 + 2k and 3 + 2k the same for what it differs by from
 * row k of this player and kind, counted from the first decision of the flop (hands that were not there count 0).
 */
export class Rows {
  /** `far`: how many rows back write() looks for one that is like it. */
  constructor(size, far = Infinity) {
    this.size = size;
    this.far = far;
    this.past = [];
  }
  keep(cells, row) {
    const all = new Int32Array(this.size);
    cells.forEach((c, i) => (all[c] = row[i]));
    this.past.push(all);
    return row;
  }
  write(cells, row) {
    let best;
    const tried = (how, r) => {
      const text = [how, ...runs(r)];
      const size = JSON.stringify(text).length;
      if (!best || size < best.size) best = { text, size };
    };
    const both = (how, r) => (tried(how, r), tried(how + 1, r.map((x, i) => x - (i ? r[i - 1] : 0))));
    both(0, row);
    this.past.forEach((old, k) => k >= this.past.length - this.far && both(2 + 2 * k, row.map((x, i) => x - old[cells[i]])));
    this.keep(cells, row);
    return best.text;
  }
  read(cells, text) {
    const how = text[0];
    const r = flat(text, cells.length, 1);
    if (how & 1) for (let i = 1; i < r.length; i++) r[i] += r[i - 1];
    if (how > 1) {
      const old = this.past[(how >> 1) - 1];
      if (!old) throw new Error("a stored solution is not whole");
      for (let i = 0; i < r.length; i++) r[i] += old[cells[i]];
    }
    return this.keep(cells, r);
  }
}

/** How much better each play is than the best of the others, for each hand. `ev`: a row for each play. */
export const leads = (ev) => ev.map((row, a) => row.map((v, i) => v - ev.reduce((m, r, b) => (b === a ? m : Math.max(m, r[i])), -32768)));

const chars = (x) => (x < 0 ? 1 : 0) + ((x = Math.abs(x)) < 10 ? 1 : x < 100 ? 2 : x < 1000 ? 3 : String(x).length);
/** How long runs(row) is as text, without the brackets around it. */
function long(row) {
  let s = -1;
  for (let i = 0, j; i < row.length; i = j) {
    for (j = i + 1; j < row.length && row[j] === row[i]; ) j++;
    const [n, x] = [j - i, row[i]];
    s += n > (x ? 3 : 1) ? 3 + chars(n) + (x ? 1 + chars(x) : 0) : n * (1 + chars(x));
  }
  return s;
}
/**
 * The same as Rows with two more ways, for rows that say twins once. The first number of a row is a + 2b + 4q. a = 1: each number as its difference from the one before. b = 1: then numbers below
 * zero stand as odd ones, -1 as 1, -2 as 3, and those above as even ones, 1 as 2. q = 0: the hands as they stand. q = 1 + 2k: what it differs by from row k. q = 2 + 2k: the hands in the order of
 * list k, the lowest first: for values those are the rows before it, and for how often a play is made there is one, how much better it is than the other plays.
 */
export class Near {
  constructor(size) {
    this.size = size;
    this.past = [];
  }
  keep(cells, row) {
    const all = new Int32Array(this.size);
    cells.forEach((c, i) => (all[c] = row[i]));
    this.past.push(all);
  }
  static by(cells, list) {
    return [...cells.keys()].sort((x, y) => list[x] - list[y] || x - y);
  }
  /** `lists`: for each something to sort by, in the order of `cells`; left out: the rows before. */
  write(cells, row, lists) {
    let best;
    const tried = (how, r) => {
      const size = String(how).length + long(r);
      if (!best || size < best.size) best = { how, r, size };
    };
    const all = (q, r) => {
      for (const [a, x] of [[0, r], [1, r.map((v, i) => v - (i ? r[i - 1] : 0))]]) {
        tried(a + 4 * q, x);
        if (x.some((v) => v < 0)) tried(a + 2 + 4 * q, x.map((v) => (v < 0 ? -2 * v - 1 : 2 * v)));
      }
    };
    all(0, row);
    const past = this.past.map((old) => cells.map((c) => old[c]));
    past.forEach((old, k) => all(1 + 2 * k, row.map((v, i) => v - old[i])));
    (lists || past).forEach((l, k) => all(2 + 2 * k, Near.by(cells, l).map((i) => row[i])));
    this.keep(cells, row);
    return [best.how, ...runs(best.r)];
  }
  read(cells, text, lists) {
    const [how, q] = [text[0], text[0] >> 2];
    let r = flat(text, cells.length, 1);
    if (how & 2) r = r.map((v) => (v & 1 ? -(v + 1) / 2 : v / 2));
    if (how & 1) for (let i = 1; i < r.length; i++) r[i] += r[i - 1];
    const k = (q - 1) >> 1;
    if (q & 1) {
      const old = this.past[k];
      if (!old) throw new Error("a stored solution is not whole");
      for (let i = 0; i < r.length; i++) r[i] += old[cells[i]];
    } else if (q) {
      const l = lists ? lists[k] : this.past[k] && cells.map((c) => this.past[k][c]);
      if (!l) throw new Error("a stored solution is not whole");
      const out = new Int32Array(r.length);
      Near.by(cells, l).forEach((i, j) => (out[i] = r[j]));
      r = out;
    }
    this.keep(cells, r);
    return r;
  }
}
