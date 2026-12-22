// Stored solutions for pots with three to eight players (made by engine/src/bin/multilib.rs, format described there).
// No page elements here: the drill, the study view and the lessons all read pots through this module.
//
// A pot is one flop after one preflop line. It holds a few solved streets: the flop, and the likeliest turns and
// rivers after it. A place in a pot is written "street.i.j": the number of the street, then the actions taken on it.
import { bb, sum } from "./util.js";
import { COMBOS, parse, prettyAll, read } from "./cards.js";
import { SEATS, STREETS, actLabel, actSay, isAggro } from "./model.js";

const file = (f) => new URL("../data/multi/" + f, import.meta.url).href;
const NC = 1326;

let index;
/** [{id, match, title, kind, solo, players, line, seats, board, pot, stack, streets: [[board, gain]], worst: [flop, turn, river], old}] */
export const multiIndex = () => (index ??= fetch(file("index.json")).then((r) => (r.ok ? r.json() : [])).then((l) => l.map((x) => ({ ...x, live: x.seats.length, names: x.seats.map((s) => SEATS[x.players][s]) }))));

const books = new Map();
export function openPot(id) {
  if (!books.has(id)) {
    const p = fetch(file(id + ".bin")).then((r) => {
      if (!r.ok) throw new Error("That pot could not be loaded.");
      return r.arrayBuffer();
    }).then((b) => new Pot(b));
    books.set(id, p);
    p.catch(() => books.delete(id));
    if (books.size > 8) books.delete(books.keys().next().value);
  }
  return books.get(id);
}

/** "0.1.2" to {k: 0, path: [1, 2]} and back. */
export const readPlace = (t) => {
  const [k, ...path] = String(t || "0").split(".").map(Number);
  return { k, path };
};
export const placeOf = (k, path) => [k, ...path].join(".");

export class Pot {
  constructor(buf) {
    this.data = new DataView(buf);
    const n = this.data.getUint32(0, true);
    Object.assign(this, JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))));
    this.at0 = 4 + n;
    this.names = this.seats.map((s) => SEATS[this.players][s]);
    this.cards = parse(this.board);
    this.streets.forEach((s, k) => {
      s.k = k;
      s.cards = parse(s.board);
      s.by = new Map(s.nodes.map((x) => [x.s.join("."), x]));
      s.pot = s.nodes[0].pot;
      s.found = Math.max(...s.gain);
      s.worst = trusted(s.found, s.board.length / 2);
    });
    this.cache = new Map();
  }

  /** Each live player's range at the start of a street: [Float32Array(1326)]. */
  start(k) {
    const s = this.streets[k];
    return (s.start ??= s.ranges.map(({ n, off }) => {
      const r = new Float32Array(NC);
      for (let i = 0; i < n; i++) r[this.data.getUint16(this.at0 + off + 2 * i, true)] = this.data.getUint16(this.at0 + off + 2 * (n + i), true) / 65535;
      return r;
    }));
  }
  combos(k, p) {
    const { n, off } = this.streets[k].ranges[p];
    return Array.from({ length: n }, (_, i) => this.data.getUint16(this.at0 + off + 2 * i, true));
  }

  has(k, path) {
    return !!this.streets[k]?.by.has(path.join("."));
  }

  /** One decision, or null when it is too rare to be stored. */
  node(k, path = []) {
    const key = placeOf(k, path);
    if (this.cache.has(key)) return this.cache.get(key);
    const s = this.streets[k];
    const x = s?.by.get(path.join("."));
    if (!x) return null;
    const up = path.length ? this.node(k, path.slice(0, -1)) : null;
    const reach = up ? up.reachAfter(path[path.length - 1]) : this.start(k);
    const v = new PotNode(this, s, x, path, reach);
    this.cache.set(key, v);
    if (this.cache.size > 160) this.cache.delete(this.cache.keys().next().value);
    return v;
  }

  /** The solved streets that follow a line: [street number]. */
  after(k, path) {
    const t = path.join(".");
    return this.streets.filter((s) => s.from && s.from[0] === k && s.from[1].join(".") === t).map((s) => s.k);
  }

  /** What has happened up to a place: [{k, card?} | {k, path, i, node}], earlier streets included. */
  trail(k, path) {
    const from = this.streets[k].from;
    const out = from ? [...this.trail(from[0], from[1]), { k, card: this.streets[k].cards.at(-1) }] : [];
    path.forEach((i, j) => out.push({ k, path: path.slice(0, j), i, node: this.node(k, path.slice(0, j)) }));
    return out;
  }

  /** What was done before the flop, as lines of text and as chips per seat. */
  before() {
    return preflopStory(this.line, this.players);
  }
}

/** Preflop tokens to words, for any number of players: ["UTG folds", "BTN raises to 2.5", ...] */
export function preflopStory(line, n) {
  const names = SEATS[n];
  const out = new Set();
  const says = [];
  let s = n === 2 ? 1 : 2;
  for (const t of line) {
    while (out.has(s)) s = (s + 1) % n;
    if (t === "f") out.add(s);
    says.push(actSay(names[s], t[0] === "r" ? { t: "r", to: +t.slice(1) } : { t }));
    s = (s + 1) % n;
  }
  return says;
}

/**
 * One decision.
 *   p, name: who acts (place among the live players, and the seat's name); acts, mix; pot, toCall, bets, stacks, in
 *   reach: [Float32Array] every live player's range here; eq: [share or null] each player's share of the pot if the
 *   rest were dealt out; hands: Map(combo -> {freq, ev, noise, eq}); gain: the most any one player could still win
 *   by changing their own play on this street, as a share of the pot it started with
 */
export class PotNode {
  constructor(pot, street, x, path, reach) {
    Object.assign(this, { from: pot, k: street.k, path, p: x.p, acts: x.acts, bets: x.bets, stacks: x.stacks, in: x.in.map(Boolean), pot: x.pot, toCall: x.call, mix: x.mix, odds: x.odds, eq: x.eq, reach });
    this.board = street.cards;
    this.street = this.board.length - 2;
    this.name = pot.names[x.p];
    this.gain = street.worst;
    this.found = street.found;
    this.start = street.pot;
    this.key = placeOf(this.k, path);
    this.off = x.off;
  }
  get hands() {
    if (this.map) return this.map;
    const { data, at0, unit } = this.from;
    const list = this.from.combos(this.k, this.p);
    const n = list.length;
    const na = this.acts.length;
    const at = at0 + this.off;
    this.map = new Map();
    list.forEach((c, i) => {
      if (this.reach[this.p][c] <= 0) return;
      const freq = [];
      const ev = [];
      const noise = [];
      for (let a = 0; a < na; a++) {
        freq.push(data.getUint8(at + a * n + i) / 200);
        const v = data.getInt16(at + na * n + 2 * (a * n + i), true);
        // A fold is worth nothing by definition; the stored figure carries the chance of its sample.
        ev.push(this.acts[a].t === "f" ? 0 : v === -32768 ? NaN : v * unit);
        const e = data.getUint8(at + 3 * na * n + a * n + i);
        noise.push(e === 255 ? Infinity : e * unit);
      }
      if (ev.some(Number.isNaN)) return;
      const t = sum(freq) || 1;
      const q = data.getUint8(at + 4 * na * n + i);
      this.map.set(c, { freq: freq.map((f) => f / t), ev, noise, eq: q === 255 ? null : q / 200 });
    });
    return this.map;
  }
  at(c) {
    return this.hands.get(c) || null;
  }
  reachAfter(i) {
    const r = [...this.reach];
    const { data, at0 } = this.from;
    const list = this.from.combos(this.k, this.p);
    const mine = new Float32Array(NC);
    list.forEach((c, j) => (mine[c] = this.reach[this.p][c] * (data.getUint8(at0 + this.off + i * list.length + j) / 200)));
    r[this.p] = mine;
    return r;
  }
  /** What follows action i: {node: path} here, {cards: [street]} solved next cards, or null where the store ends. */
  next(i) {
    const path = [...this.path, i];
    if (this.from.has(this.k, path)) return { node: path };
    const l = this.from.after(this.k, path);
    return l.length ? { cards: l } : null;
  }
  /** Players who still have to act after this one before the betting can close, not counting those all-in. */
  get behind() {
    const n = this.in.length;
    const out = [];
    const done = new Set();
    // Everybody who has acted since the last bet is finished, unless somebody bets again.
    const line = this.path.map((_, j) => this.from.node(this.k, this.path.slice(0, j)));
    line.forEach((x, j) => {
      if (isAggro(x.acts[this.path[j]])) done.clear();
      done.add(x.p);
    });
    for (let d = 1; d < n; d++) {
      const q = (this.p + d) % n;
      if (this.in[q] && !done.has(q) && this.stacks[q] > 0.005) out.push(q);
    }
    return out;
  }
  get live() {
    return this.in.map((x, q) => (x ? q : -1)).filter((q) => q >= 0);
  }
  /** How much an action must lose, in bb, before the solution can be sure that it is worse: see `sure`. */
  margin(h, i) {
    return margin(this.gain * this.start, h.noise[i]);
  }
}

/**
 * The check for what a player could still gain finds too little when it runs out of time, and before the river it often does:
 * with four players it came out at or below nothing for some seats. So flops and turns are never taken for better than the
 * well-checked three-player ones, 2.5% of the pot.
 */
const UNSURE = 0.025;
export const trusted = (found, cards) => (cards < 5 ? Math.max(found, UNSURE) : found);
/**
 * The line between "worse" and "too close to call". The solve leaves each player up to `gain` bb on average, and a
 * single hand can carry more than its share of that, so twice the gain is allowed for, plus two standard errors of
 * the measured value. Never under 0.05 bb.
 */
export const margin = (gain, noise) => Math.max(0.05, 2 * gain + 2 * noise);

/** What an answer gave up and whether that says anything: {loss, limit, sure}. */
export function judge(ev, limits, i) {
  const loss = Math.max(0, Math.max(...ev) - ev[i]);
  return { loss, limit: limits[i], sure: loss > limits[i] };
}

/* ---------- counting ---------- */

const KINDS = [["strong", "Two pair or better"], ["top", "Top pair or overpair"], ["pair", "Weaker pairs"], ["draw", "Straight and flush draws"], ["air", "Nothing yet"]];
export const kindNames = (street) => KINDS.map(([k, t]) => [k, k === "air" && street === 3 ? "Nothing" : t]).filter(([k]) => k !== "draw" || street < 3);
const sorts = new Map();
/** Which of the kinds above every combo is on a board. */
export function kindOf(c, board) {
  const key = board.join();
  if (!sorts.has(key)) {
    if (sorts.size > 12) sorts.delete(sorts.keys().next().value);
    sorts.set(key, new Map());
  }
  const m = sorts.get(key);
  if (!m.has(c)) {
    const r = read(COMBOS[c], board);
    m.set(c, r.group >= 5 ? "strong" : r.group === 4 ? "top" : r.draws.some((x) => x.k !== "backdoor") ? "draw" : r.group >= 2 ? "pair" : "air");
  }
  return m.get(c);
}
/** Shares of a range by kind. */
export function makeup(reach, board) {
  const m = Object.fromEntries(KINDS.map(([k]) => [k, 0]));
  let tot = 0;
  reach.forEach((w, c) => {
    if (w < 0.002 || COMBOS[c].some((x) => board.includes(x))) return;
    m[kindOf(c, board)] += w;
    tot += w;
  });
  for (const k in m) m[k] /= tot || 1;
  return m;
}
/** How each kind of hand plays a decision: {kind: {share, mix, eq}} and `all`. */
export function byKind(v) {
  const out = {};
  const put = (k, w, h) => {
    const e = (out[k] ??= { w: 0, mix: v.acts.map(() => 0), eq: 0, ew: 0 });
    e.w += w;
    h.freq.forEach((f, i) => (e.mix[i] += w * f));
    if (h.eq !== null) (e.eq += w * h.eq), (e.ew += w);
  };
  for (const [c, h] of v.hands) {
    const w = v.reach[v.p][c];
    if (w < 0.002) continue;
    put(kindOf(c, v.board), w, h);
    put("all", w, h);
  }
  const tot = out.all?.w || 1;
  for (const e of Object.values(out)) Object.assign(e, { share: e.w / tot, mix: e.mix.map((x) => x / e.w), eq: e.ew ? e.eq / e.ew : null });
  return out;
}
export const betShare = (v, mix = v.mix) => sum(mix.filter((_, i) => isAggro(v.acts[i])));
export const foldShare = (v, mix = v.mix) => sum(mix.filter((_, i) => v.acts[i].t === "f"));

/** The decision a seat faces on a street once everybody before it has checked, or null. */
export function checkedTo(pot, name, k = 0) {
  let v = pot.node(k);
  while (v && v.name !== name) {
    const x = v.acts.findIndex((a) => a.t === "x");
    v = x < 0 ? null : pot.node(k, [...v.path, x]);
  }
  return v;
}
/** Follow tokens from a decision: "x" check, "f" fold, "c" call, "b" the most common bet or raise. */
export function follow(v, tokens) {
  for (const t of tokens) {
    if (!v) return null;
    const list = v.acts.map((a, i) => [a, i]).filter(([a]) => (t === "b" ? isAggro(a) : a.t === t));
    if (!list.length) return null;
    const i = list.sort((a, b) => v.mix[b[1]] - v.mix[a[1]])[0][1];
    v = v.from.node(v.k, [...v.path, i]);
  }
  return v;
}

/* ---------- words ---------- */

export const and = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
export const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
const one = (x) => (x < 0.1 ? x.toFixed(2) : x.toFixed(1)) + "%";
/** How exact a street is, in one plain sentence. */
export function exactness(v) {
  if (v.found < v.gain) return `The check found at most ${one(v.found * 100)} of the pot for a player to gain by changing only their own play. Before the river it can miss some, so this is treated as ${one(v.gain * 100)} (${(v.gain * v.start).toFixed(2)} bb).`;
  const g = v.gain * 100;
  const cost = v.gain * v.start;
  const what = g < 0.005 ? "Nobody could win more here by changing only their own play, as far as the check can tell" : `By changing only their own play, no player was found to win more than ${one(g)} of the pot (${cost < 0.005 ? "under 0.01" : cost.toFixed(2)} bb) extra`;
  return v.street === 3 ? `${what}.` : `${what}. That check sees later streets only roughly, so the true figure can be higher.`;
}
export const accuracyTag = (v) => (v.gain * 100 < 0.05 ? "under 0.1% to gain" : `${one(v.gain * 100)} to gain`);

export const label = (v, a) => actLabel(a, { pot: v.pot });
/** The story of a pot up to a decision, one line of text per action, in the form the table and the coach read. */
export function history(pot, k, path) {
  const out = [...pot.before(), `Flop ${prettyAll(pot.cards)}`];
  for (const t of pot.trail(k, path)) out.push(t.card !== undefined ? `${STREETS[pot.streets[t.k].cards.length - 2]} ${prettyAll([t.card])}` : actSay(t.node.name, t.node.acts[t.i]));
  return out;
}
/** Everybody at the table, for the drawing: folded seats included. */
export function seatsAt(v, hero = v.p) {
  const pot = v.from;
  return SEATS[pot.players].map((name, i) => {
    const q = pot.seats.indexOf(i);
    return { name, stack: q < 0 ? pot.full : v.stacks[q], bet: q < 0 ? 0 : v.bets[q], folded: q < 0 || !v.in[q], button: i === pot.players - 1, hero: q === hero };
  });
}
export { bb };
