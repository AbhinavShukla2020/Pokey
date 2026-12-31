// Stored solutions for pots with three to eight players (made by engine/src/bin/multilib.rs, format described there).
// No page elements here: the drill, the study view and the lessons all read pots through this module. Turns and rivers
// solved on the device join their pot in the same form (multiway-solve.js).
//
// A pot is one flop after one preflop line. It holds a few solved streets: the flop, and the likeliest turns and
// rivers after it. A place in a pot is written "street.i.j": the number of the street, then the actions taken on it.
import { bb, sum } from "./util.js";
import { COMBOS, name, parse, prettyAll, read } from "./cards.js";
import { SEATS, STREETS, actLabel, actSay, isAggro } from "./model.js";
import { listOf, stored } from "./stored.js";
import { strength } from "./dealer.js";
import { json } from "./files.js";

const NC = 1326;

let index;
/** [{id, match, title, kind, solo, players, line, seats, board, pot, stack, streets: [[board, gain]], worst: [flop, turn, river], old}] */
export const multiIndex = () => (index ??= json(listOf("multi"), "The list of multiway pots").catch((e) => (e.status ? [] : Promise.reject(e))).then((l) => l.map((x) => ({ ...x, live: x.seats.length, names: x.seats.map((s) => SEATS[x.players][s]) }))).catch((e) => ((index = undefined), Promise.reject(e))));

const MOST = 12; // streets solved here that a pot keeps before it is opened afresh
const books = new Map();
export function openPot(id, { fresh } = {}) {
  if (fresh && books.get(id)?.pot?.added > MOST) books.delete(id);
  if (!books.has(id)) {
    const p = stored("multi", id, multiIndex).then((b) => new Pot(b));
    books.set(id, p);
    p.then((x) => (p.pot = x), () => {});
    p.catch(() => books.delete(id));
    if (books.size > 8) books.delete(books.keys().next().value);
  }
  return books.get(id);
}

const placeOf = (k, path) => [k, ...path].join(".");

export class Pot {
  constructor(buf) {
    this.data = new DataView(buf);
    const n = this.data.getUint32(0, true);
    Object.assign(this, JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))));
    this.names = this.seats.map((s) => SEATS[this.players][s]);
    this.cards = parse(this.board);
    this.at0 = 4 + n;
    this.added = 0;
    const all = this.streets;
    this.streets = [];
    all.forEach((s) => this.open(s, this.data, this.at0, this.unit));
    this.cache = new Map();
  }

  /** A hand on its own: one street solved here for the seats `names`, with no pot of the library behind it. */
  static alone(names, r, buf) {
    const pot = Object.assign(Object.create(Pot.prototype), { names, streets: [], cache: new Map(), rake: r.rake });
    pot.open({ ...r.street, live: true, settled: r.settled }, new DataView(buf), 0, r.unit);
    return pot;
  }

  /** Take in a solved street. Its lists only know the players who were still in when it began; everybody else is added. */
  open(s, data, at0, unit, k = this.streets.length) {
    const cards = parse(s.board);
    const all = this.names.length;
    let who = this.names.map((_, q) => q);
    if (s.from) {
      const up = this.streets[s.from[0]].by.get(s.from[1].slice(0, -1).join("."));
      who = who.filter((q) => up.in[q] && !(q === up.p && up.acts[s.from[1].at(-1)].t === "f"));
      // A solve knows only the seats still in, and perhaps one more for the money of those who left.
      if (s.live || s.ranges.length < all) {
        const wide = (l, or) => who.reduce((out, q, i) => ((out[q] = l[i]), out), Array.from({ length: all }, (_, q) => or(q)));
        s.ranges = wide(s.ranges, () => ({ n: 0, off: 0 }));
        s.nodes = s.nodes.map((x) => ({ ...x, p: who[x.p], bets: wide(x.bets, () => 0), stacks: wide(x.stacks, (q) => up.stacks[q]), in: wide(x.in, () => 0), eq: wide(x.eq, () => null) }));
      }
    }
    // Stored streets are named by their number, those solved here by what they follow.
    s.tag = s.live && s.from ? `${[this.streets[s.from[0]].tag, ...s.from[1]].join(".")}~${name(cards.at(-1))}` : String(k);
    Object.assign(s, { k, cards, data, at0, unit, first: undefined, pot: s.nodes[0].pot, by: new Map(s.nodes.map((x) => [x.s.join("."), x])) });
    s.found = s.gain?.length && !s.live ? Math.max(...s.gain) : null;
    s.worst = s.live ? s.gain[0] : s.marks ? s.found : Math.max(s.found ?? 0, s.ref ?? (cards.length < 5 ? UNSURE : 0));
    this.streets[k] = s;
    return k;
  }

  /** The number of a street solved here, or undefined. */
  live(k, path, card) {
    const t = path.join(".");
    return this.streets.find((s) => s.live && s.from[0] === k && s.from[1].join(".") === t && s.cards.at(-1) === card)?.k;
  }
  /** Add a street solved here, or put a better solution in the place of an earlier one. */
  add(k, path, card, s, buf, old) {
    if (old !== undefined) for (const key of this.cache.keys()) if (key.split(".")[0] === String(old)) this.cache.delete(key);
    if (old === undefined) this.added++;
    return this.open({ ...s, from: [k, [...path]], chance: 1 }, new DataView(buf), 0, s.unit, old);
  }
  /**
   * How the table looks once a line has ended its street: {who: still in, stacks, put: chips each has in the pot, pot,
   * reach, agg: which of `who` bet last, or -1}. Null when the line goes on, or ends the hand.
   */
  ending(k, path) {
    const v = path.length && this.node(k, path.slice(0, -1));
    const i = path.at(-1);
    if (!v || !v.acts[i] || this.has(k, path) || v.board.length > 4) return null;
    const a = v.acts[i];
    if (a.t === "b" || a.t === "r") return null; // too rare to be stored, but somebody still has to answer
    const add = a.t === "c" ? Math.min(v.toCall, v.stacks[v.p]) : 0;
    const stacks = v.stacks.map((x, q) => Math.round((q === v.p ? x - add : x) * 100) / 100);
    const who = v.live.filter((q) => a.t !== "f" || q !== v.p);
    if (who.length < 2 || who.filter((q) => stacks[q] > 0.005).length < 2) return null;
    // A line whose next decision was too rare to keep looks finished too: everybody left must have matched the bet, or be all-in.
    const bets = v.bets.map((x, q) => (q === v.p ? x + add : x));
    const top = Math.max(...who.map((q) => bets[q]));
    if (who.some((q) => stacks[q] > 0.005 && bets[q] < top - 0.005)) return null;
    if (!top && v.behind.length) return null; // checked, with somebody still to speak
    const up = path.findLastIndex((x, j) => isAggro(this.node(k, path.slice(0, j)).acts[x]));
    return {
      who, stacks, put: stacks.map((x) => Math.round((this.full - x) * 100) / 100), pot: Math.round((v.pot + add) * 100) / 100, reach: v.reachAfter(i),
      agg: up < 0 ? -1 : who.indexOf(this.node(k, path.slice(0, up)).p),
    };
  }

  /** Each live player's range at the start of a street: [Float32Array(1326)]. */
  start(k) {
    const s = this.streets[k];
    return (s.first ??= s.ranges.map(({ n, off }) => {
      const r = new Float32Array(NC);
      for (let i = 0; i < n; i++) r[s.data.getUint16(s.at0 + off + 2 * i, true)] = s.data.getUint16(s.at0 + off + 2 * (n + i), true) / 65535;
      return r;
    }));
  }
  combos(k, p) {
    const s = this.streets[k];
    const { n, off } = s.ranges[p];
    return Array.from({ length: n }, (_, i) => s.data.getUint16(s.at0 + off + 2 * i, true));
  }

  /** The decision a key names ("0.1.2", or "0.0.0~2s.1" after a street solved here), or null when it is not on hand. */
  place(key) {
    const s = this.streets.filter((x) => key === x.tag || key.startsWith(x.tag + ".")).sort((a, b) => b.tag.length - a.tag.length)[0];
    return s ? this.node(s.k, key.slice(s.tag.length + 1).split(".").filter(Boolean).map(Number)) : null;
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
    this.held = Math.max(street.worst, street.held || 0); // what answers are graded by: more work on this device counts only where that was checked
    this.found = street.found;
    this.ref = street.ref;
    this.solvedHere = !!street.live;
    this.settled = street.settled !== false;
    this.iters = street.iters;
    this.start = street.pot;
    this.key = [street.tag, ...path].join(".");
    this.data = street;
    this.off = x.off;
    this.wide = x.wide;
  }
  get hands() {
    if (this.map) return this.map;
    const { data, at0, unit } = this.data;
    const list = this.from.combos(this.k, this.p);
    const n = list.length;
    const na = this.acts.length;
    const at = at0 + this.off;
    this.map = new Map();
    const { marked } = this;
    const wide = new Map();
    this.wide?.forEach((l, a) => l.forEach((c) => wide.set(c, [...(wide.get(c) || []), a])));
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
      const q = data.getUint8(at + 4 * na * n + i);
      // Where others have the value of a play, a marked flop has 1 for "a big mistake". What a play is worth it does not know.
      if (marked) return void this.map.set(c, { freq, ev: this.acts.map(() => NaN), noise: this.acts.map(() => Infinity), eq: q === 255 ? null : q / 200, marks: this.acts.map((_, a) => a).filter((a) => data.getInt16(at + na * n + 2 * (a * n + i), true) === 1) });
      if (ev.some(Number.isNaN)) return;
      const t = sum(freq) || 1;
      this.map.set(c, { freq: freq.map((f) => f / t), ev, noise, eq: q === 255 ? null : q / 200, ...(wide.has(c) && { wide: wide.get(c) }) });
    });
    return this.map;
  }
  at(c) {
    const x = this.hands.get(c) || null;
    // The figure in the file comes from some 1,500 dealt hands on a river, and one in thirty is off by more than two points.
    if (x && !x.exact && x.eq !== null && this.board.length === 5 && this.live.length <= 3) {
      const eq = this.wins(c);
      if (eq !== null) (x.eq = eq), (x.exact = true);
    }
    return x;
  }
  /** What a hand wins of the pot on a river against the one or two others together: every way they can hold their cards, counted. */
  wins(c) {
    this.ranks ??= COMBOS.map((h) => (h.some((y) => this.board.includes(y)) ? 0 : strength([...h, ...this.board])));
    const out = new Set(COMBOS[c]);
    const me = this.ranks[c];
    const lists = this.live.filter((q) => q !== this.p).map((q) => {
      const l = [];
      this.reach[q].forEach((w, y) => w > 0 && this.ranks[y] && !COMBOS[y].some((z) => out.has(z)) && l.push([w, this.ranks[y], ...COMBOS[y]]));
      return l;
    });
    let [won, all] = [0, 0];
    for (const [w, r, s, t] of lists[0]) {
      if (lists.length === 1) (all += w), (won += r > me ? 0 : r === me ? w / 2 : w);
      else for (const [w2, r2, s2, t2] of lists[1]) {
        if (s === s2 || s === t2 || t === s2 || t === t2) continue; // nobody shares a card
        all += w * w2;
        if (r <= me && r2 <= me) won += (w * w2) / (1 + (r === me) + (r2 === me));
      }
    }
    return all ? won / all : null;
  }
  reachAfter(i) {
    const r = [...this.reach];
    const { data, at0 } = this.data;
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
  /** The limits that DOUBT alone would give (`usual` of a decision), where the pot or the hand (`wide`) has a wider line of its own, else undefined. What is wrong by these and not by the wider ones has no grade (gradeAll() in model.js). */
  usual(h) {
    const line = (this.ownDoubt || h.wide) && doubtOf(this.street, this.many, false, this.from.kind, faced(this.acts));
    return line ? h.ev.map((_, i) => margin(Math.max(this.held, line / 2) * this.start, h.noise[i])) : undefined;
  }
  /** The bets and raises that get no mark here, by SELDOM. */
  get open() {
    return this.acts.map((_, i) => i).filter((i) => isAggro(this.acts[i]) && this.mix[i] < SELDOM.share);
  }
  /** How much an action must lose, in bb, before the solution can be sure that it is worse: see `sure`. */
  margin(h, i) {
    if (this.doubt !== null && this.open.includes(i)) return Infinity;
    if (this.doubt === null) return NEVER * this.start;
    // A wider line of a pot's own only takes marks away or softens them. What loses exactly as much as the line has no grade: without this hair it came out as "good".
    const line = margin(Math.max(this.held, this.doubt / 2) * this.start, h.noise[i]) + (this.ownDoubt || h.wide ? 2e-6 : 0);
    // Plays of a hand whose verdict longer solves did not repeat (`wide` of a stored decision, made by bot/eval/river-steady/keep.mjs): their line is as wide as what they lose, so nothing is said against them.
    return h.wide?.includes(i) ? Math.max(line, Math.max(...h.ev) - h.ev[i] + 0.002) : line;
  }
  /**
   * This decision with values fit to grade by. While a turn gets better, Study may show it with quicker, rougher ones for a while
   * (`draft` in multiway-solve.js); then this is the place in the solution before. Null when it was too rare there.
   */
  priced() {
    const { full } = this.data;
    if (!full) return this;
    const pot = (this.data.before ??= Object.assign(Object.create(this.from), { streets: this.from.streets.map((s, k) => (k === this.k ? full : s)), cache: new Map() }));
    return pot.node(this.k, this.path);
  }
  /** A turn that is not exact enough to show how it is played (EXACT). Its plays can be named, so that the river behind it can be reached. */
  get veiled() {
    return !TURNS.shown && this.street === 2 && this.held > EXACT;
  }
  /** Players in when this street began: what a solve has to deal with. */
  get many() {
    return sum(this.data.nodes[0].in);
  }
  /** Are big mistakes marked here although nothing else is graded (the flops of trainer/three-flops.mjs)? Then `hands` have `marks` and no values. */
  get marked() {
    return !!this.data.marks;
  }
  /** The wider line of OWN_DOUBT for this street of a stored pot, or undefined. */
  get ownDoubt() {
    return this.solvedHere ? undefined : OWN_DOUBT[this.from.id]?.[this.street];
  }
  /** The line of DOUBT for this decision, as a share of the pot, or null where nothing is graded. */
  get doubt() {
    const line = this.marked ? null : doubtOf(this.street, this.many, this.solvedHere, this.from.kind, faced(this.acts));
    const own = this.ownDoubt;
    return line === null || !own ? line : Math.max(line, own);
  }
  /** Why nothing is graded here where that is only the kind of pot or the bet to answer, or "". */
  get notYet() {
    return this.marked ? "" : notYet(this.street, this.many, this.solvedHere, this.from.kind, faced(this.acts));
  }
}

/** For files without a figure from the exact checker (`ref`): flops and turns are never taken for better than this share of the pot. */
const UNSURE = 0.025;
export const trusted = (found, cards) => (cards < 5 ? Math.max(found, UNSURE) : found);
/**
 * THE table for "Uncertain" with three or more players: how much an action must lose, as a share of the pot the street began with, before
 * the solution can say that it is worse. Rows are streets, columns how many players saw the street. null: no answer is graded,
 * no such spot is dealt in Practice, and answers given there earlier no longer count. Any line can be set to null by itself; everything
 * else follows (`gradedStreets`, `doubtOf`). A street whose own check found more (`gain`) gets twice that instead, and the noise of the single
 * hand comes on top (`margin`). Practice, Play, lessons and the tutor all go by this.
 *
 * The other lines are twice what one player could still win by changing all of their play, a stand-in: what single actions are off
 * by has been measured only where it says so. Where the figures come from:
 * - Flops, 3 players: NOT GRADED. Until the end of 2026 the line was 20% where nobody had bet yet. A review found that it rested on
 *   about 54 marks on five flops, and that the "truth" they were held against shared the flop solve that made the marks, so it could
 *   not show that solve to be wrong. In the stored pots it marked only 8 of 16,080 answers. With four players a fresh test that
 *   shared nothing gave 4.4% wrong marks where 1% was allowed. To grade such flops again it takes a test like that, not another line.
 *   `limped` and `facing` have no say while this is null. They stay for the day it is not:
 * - Flops, 3 players, facing a bet (`facing`). The limit for wrong marks is 5%. Of the calls marked, 12.8 to 16.2% were wrong
 *   on KhKc7s, 12.7% on Kd7c2s, 4.6 to 6.1% on Qh8h4c, 2.7% on Js9d4s and about 1% on 9s8s6d, all in raised pots and against a coarse
 *   setting; a finer one is expected to add 1 to 3 points. Of the raises, by the exact checker on Qh8h4c, 3 to 4% with the player's own play on
 *   later streets and 12 to 16% with the best play there. Of the folds 0 to 0.3%. Folds alone are not graded either: then only
 *   spots where folding is wrong could be dealt, and the player would know the answer.
 * - Flops of limped pots, 3 players (`limped`): never checked exactly, and the weakest in every rougher check.
 *   On the flops with `marks` in data/multi/index.json, after the button's raise and both blinds' call, big mistakes are MARKED all the same (`PotNode.marked`,
 *   trainer/three-flops.mjs). That is no line of this table and changes none: only plays that two solutions and an exact judge of each put far behind, also with the best play on turn and river, have
 *   a mark, and a play without one is not called right, because about half of the big mistakes get none. In the test, 0.9 to 1.7% of the marks of one
 *   solution alone were wrong where 5% was allowed. 8s6s3s failed the same test. No other flop has marks before it has passed it by itself.
 * - Flops, 4 and more players: NOT GRADED. The fresh test named above: 4.4% wrong marks where 1% was allowed.
 * - 2 players: the pots to compare with (Study and the lessons; Practice deals none). They had the column for 3 players until it was
 *   closed on flops, and keep those figures. What the flop line rests on is being checked by itself.
 * - Flops solved on the device: 5% and more left after 40,000 rounds. Not graded.
 * - Turns, 3 players, stored: NOT GRADED. The line was 5%. Held against the exact solution with the best play later, where 5% of the marks may
 *   be wrong, and 7.5% on a single board: 3.1% were on 9s8s6d3d, and on Kd8c5h2s 2.2, 4.8 and 8.9%, by who was in the pot.
 * - Turns, 4 and more players, stored: NOT GRADED. The check could not show that the marks hold.
 * - Rivers, 3 players: 1.6% of the marks wrong by the exact check, 6.1% on the worst board.
 * - Rivers, 4 and more players, stored: every mark of the only two there are (co-btn-sb-bb and limp4, both Kd8c5h2sTh) was priced exactly,
 *   against the stored play and against a second solve: 0.16% of 66,376 were wrong. The line rests on those two rivers. A pot with four or more
 *   players that is added to the library needs its own check first; `test/multiway/pots.test.mjs` fails until then.
 * - Turns and rivers solved on the device, 4 and more players: NOT GRADED. Never held against an exact price.
 *   What a player could still win was sampled on eight rivers with four players (two pots, all Kd8c5h2s): 0.29 to 0.74% of the pot after the app's 877
 *   rounds. That says how good the play is on average, and nothing about single prices.
 * - Turns solved on the device, 3 players: seven raised ones with the app's own engine, two seeds: 0.44 and 1.13% of the marks wrong, 5.0% on the
 *   worst board, where the limits are 5 and 7.5%. All followed a checked flop. The line is wide there: twice `gain`, near 20%.
 * - Rivers: nearly exact, but with no floor a river 0.2% from the end marked 5.6% of answers wrongly by a longer solve.
 * - Turns and rivers solved on the device: `gain` is the measured figure for that much work, and always the larger one on turns.
 *   examples/crowdgrade.rs graded answers this way against long solves: at most 0.17% were marked wrongly.
 *   The exact checker on one limped turn with 3 players (Kd7h5s2c, a browser's memory, two solve seeds): at most 0.2% of the marks were wrong
 *   with the player's own play on the river, 0.7% with the best play there.
 *   With three times the work a turn measured 6.8% from the end instead of 10%, but only with more memory than a browser has. It is NOT
 *   graded by (`held` keeps the first figure): on that limped turn 0.8 and 1.4% of the marks were then wrong.
 * - Until a price counts the hand going on as well as it can (bot/eval/FOLLOW-UP.md), three-player TURNS solved on the device are NOT GRADED.
 */
export const DOUBT = {
  stored: { 1: { 2: 0.2, 3: null, 4: null, limped: null, facing: null }, 2: { 2: 0.05, 3: null, 4: null }, 3: { 2: 0.04, 3: 0.04, 4: 0.04 } },
  device: { 1: { 2: null, 3: null, 4: null }, 2: { 2: 0.05, 3: null, 4: null }, 3: { 2: 0.04, 3: 0.04, 4: null } },
};
/**
 * Stored pots with a wider line of their own on a street, {pot: {street: line}}. It can only be more careful than DOUBT, and opens nothing.
 * The river of 9s8s6d3d2h (button and both blinds): with the best play after it, 16.4 and 9.6% of the marks at 4% truly cost less than that, held against
 * two solves. At 6% it is 7.1 and 0.9%. Of the marks 89% stay, or 66% counted by how often their
 * spots come up.
 */
export const OWN_DOUBT = { "btn-sb-bb-9s8s6d": { 3: 0.06 } };
/**
 * A bet or raise that less than this share of the whole range makes gets no mark: the solution has no reason to work out how the others answer a bet that
 * nobody makes, so what it costs is open. Another solver with the same values of the game put such a bet at 2 to 10% of the pot where ours had 20%
 * (bot/eval/GTOPEN-THREE.md). It never stands in the way of the grade of another play. 0: off. It holds wherever three or more players are graded.
 */
export const SELDOM = { share: 0 };
export const LIMPED = "limped pot";
/** Is a bet faced? By the choices, as they are or as they are stored ("f", "c", "r9"): only then is there a fold among them. */
export const faced = (acts) => !!acts?.some((a) => (a?.t ?? a) === "f");
/**
 * The entry for a street; column 4 stands for "4 or more". `kind` of pot and `facing` a bet (with three players or
 * more) can have lines of their own; where several hold, the most careful one counts.
 */
export function doubtOf(street, many, here, kind, facing) {
  const row = DOUBT[here ? "device" : "stored"][street];
  const all = [row[many > 3 ? 4 : many === 2 ? 2 : 3], kind === LIMPED ? row.limped : undefined, facing && many !== 2 ? row.facing : undefined].filter((x) => x !== undefined);
  return all.includes(null) ? null : Math.max(...all);
}
/**
 * The drills with three or more players: which spots each one deals. multiway.js makes the drills from this; whoever only has to know
 * whether a drill has anything to deal asks `deals()`.
 */
export const CROWD_DRILLS = { "mw-bet": { facing: "check" }, "mw-face": { facing: "bet" }, "mw-limp": { kind: LIMPED }, "mw-late": { street: [2, 3] } };
/**
 * The streets on which spots of a plan ({street, kind, facing: "check", "bet", "crowd" or nothing for all}) can be graded with three or more
 * players. `saw`: how many players, `here`: solved on this device and not stored.
 */
export function gradedStreets(plan = {}, { saw = [3, 4], here = false } = {}) {
  const bet = !plan.facing ? [false, true] : [plan.facing !== "check"];
  return (plan.street || [1, 2, 3]).filter((s) => saw.some((n) => bet.some((b) => doubtOf(s, n, here, plan.kind, b) !== null)));
}
/** Can a drill deal anything from the stored pots, on this street if one is named? Drills that are not in CROWD_DRILLS always can, as far as this file knows. */
export function deals(id, street) {
  if (!CROWD_DRILLS[id]) return true;
  const l = gradedStreets(CROWD_DRILLS[id]);
  return street ? l.includes(street) : l.length > 0;
}
/** Does a street come up in a drill at all: stored, or solved on the device while the drill goes on with what is stored? Too slow to build a re-test on. */
export const comesUp = (id, street) => deals(id, street) || (deals(id) && street > 1 && gradedStreets(CROWD_DRILLS[id], { here: true }).includes(street));
/** What is not graded with three or more players, for the player: ["flops", "turns with three players"]. */
export function notGraded() {
  return [1, 2, 3].flatMap((s) => {
    const [three, more] = [3, 4].map((n) => !gradedStreets({ street: [s] }, { saw: [n] }).length);
    const name = `${STREETS[s].toLowerCase()}s`;
    return three && more ? [name] : three ? [`${name} with three players`] : more ? [`${name} with four or more players`] : [];
  });
}
/** Turns with three players solved on the device, while their line in DOUBT is closed (see there). */
export const CHECKING = "Turns with three players solved on the device are not graded: we are checking how these costs are counted.";
/** Why nothing is graded where it is not simply the number of players, or "". */
export function notYet(street, many, here, kind, facing) {
  if (doubtOf(street, many, here) === null) return here && street === 2 && many === 3 ? CHECKING : "";
  const what = doubtOf(street, many, here, kind) === null ? `Limped pots on the ${STREETS[street].toLowerCase()} are not graded yet`
    : doubtOf(street, many, here, kind, facing) === null ? `${STREETS[street]}s with ${NUMBERS[many].toLowerCase()} players are not graded yet when you face a bet` : "";
  return what && `${what}: the solution has not been checked closely enough.`;
}
/** How many players saw the flop of a stored pot, by its id ("co-btn-sb-bb-Kd8c5h", "limp4-9s8s6d"; multilib.rs has them all). 0 if it does not say. */
export function sawOf(id) {
  const some = /^(?:limp|raise)(\d)/.exec(id);
  if (some) return +some[1];
  const parts = id.toLowerCase().split("-").slice(0, -1);
  return parts.includes("squeeze") ? 3 : parts.filter((x) => /^(sb|bb|utg1?|lj|hj|co|btn|limp)$/.test(x)).length;
}
/** What the key of a stored answer or card ("mw|limp3-Kd8c5h|0.0") says about its pot: {kind, saw: how many saw the flop, here: was the street solved on the device}, undefined where it does not say. */
export function potOf(key) {
  const [head, id] = String(key).split("|");
  return head === "mw" && id ? { kind: /^limp/.test(id) ? LIMPED : undefined, saw: sawOf(id) || undefined, here: String(key).includes("~") } : {};
}
/**
 * Turns are not solved on the device for now, and those kept on the device are not shown: in 14 of them a player could still win 3 to 11% of the pot
 * against the solution (best reply on both streets, every river card dealt; bot/exact). The limit in crowd.rs asks for no more than 10%.
 * Every way to a solved street leads through multiway-solve.js. `shown` is for tests, and for the day turns are exact enough.
 */
export const TURNS = { shown: false };
export const noTurn = (many = 3) => `On turns ${many > 2 ? "with three or more players" : "in these pots"} our solver on this device is not exact enough yet: a player could still win about a tenth of the pot against it. So we show no solution here. The flop before it and rivers are not affected.`;
/** The most a player may still win against a turn that is shown, as a share of the pot. Stored turns say 1.8 to 3.9% themselves. */
const EXACT = 0.015;
/** Why the solution of this turn, stored or solved here, is not shown: with its own figure. */
export const turnSay = (v) => `Our solution for this turn is not exact enough: by our own measure a player could still win ${one(v.held * 100)} of the pot against it, and the true figure can be higher. So we show no solution here, only which plays there are, so that you can go on to the river. The river is solved for itself.`;
export const FROM_TURN = "The ranges that reach this river come from our solution of the turn, which is less exact than the river itself.";
/** Is this kept answer or card from a turn with several players? Its shares are not shown again either. */
export const shutTurn = (a) => !TURNS.shown && a?.s === 2 && (/^mw\|/.test(a.k) || (!!a.here && a.np > 2));
const NEVER = 99; // times the pot: no action loses that much
/**
 * The line between "worse" and "too close to call". The solve leaves each player up to `gain` bb on average, and a
 * single hand can carry more than its share of that, so twice the gain is allowed for, plus two standard errors of
 * the measured value. Never under 0.05 bb.
 */
export const margin = (gain, noise) => Math.max(0.05, 2 * gain + 2 * noise);

/** What an answer gave up and whether that says anything: {loss, limit, sure}. A loss as large as the limit, up to rounding, is not sure: grade() and rival() in model.js draw the same line. */
export function judge(ev, limits, i) {
  const loss = Math.max(0, Math.max(...ev) - ev[i]);
  return { loss, limit: limits[i], sure: loss > limits[i] + 1e-6 };
}

/* ---------- counting ---------- */

const KINDS = [["strong", "Two pair or better"], ["top", "Good top pair or overpair"], ["pair", "Smaller pair or weaker top pair"], ["draw", "Straight and flush draws"], ["air", "Nothing yet"]];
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
/** "top pair, good kicker and a flush draw", from read() of cards.js. */
export const holding = (r) => and([r.text, ...r.draws.filter((x) => x.k !== "backdoor").map((x) => (/^open/.test(x.text) ? "an " : x.k === "flush draw" && /^nut/.test(x.text) ? "the " : "a ") + x.text)]);
export const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"];
const one = (x) => (x < 0.1 ? x.toFixed(2) : x.toFixed(1)) + "%";
/** How exact a street is, in plain words: what was measured, and on what. */
const FEW_TESTED = (many) => ` Most of those test spots had three players. ${many > 4 ? "With five or more, how exact a river is has not been measured" : "With four only eight rivers were tried, all after the same flop and turn"}, so nothing is graded on it.`;
export function exactness(v) {
  // More work on this device makes a turn better, but by how much differs: a limped one went from 8.2 to only 7.8% of the pot with a browser's
  // memory, where 6.8% was expected. So the figure of the first answer (`held`) is the one that is said.
  const far = Math.max(v.gain, v.held || 0);
  const cost = far * v.start;
  const most = `${one(far * 100)} of the pot (${cost < 0.005 ? "under 0.01" : cost.toFixed(2)} bb)`;
  if (v.marked) return `Two solutions were made for this flop. In neither did a check over eight turn cards find a player who could win more than ${most} extra by changing only their flop play. That is an average over all hands. A single play can be off by more.`;
  if (v.solvedHere) return `Solved on this device. After as much work on test spots, a check found that a player could win at most ${most} more by changing only their own play.${far > v.gain ? " It has been solved further since, which helps some turns more than others." : ""}${v.settled ? "" : " That is too rough to grade answers by, so take it as a first impression."}${v.street === 3 && v.many > 3 ? FEW_TESTED(v.many) : ""}`;
  if (v.ref && !(v.found > v.ref)) return v.street === 1
    ? `On test flops solved with as much work, an exact check found that a player could win up to ${most} more by changing only their flop play. The turns and rivers it expects are rougher still, so read a flop as a guide.${v.live.length > 3 ? " That check covers three players. With more it is probably rougher." : ""}`
    : `On test spots solved with as much work, a check found that a player could win at most ${most} more by changing only their own play.`;
  const g = v.gain * 100;
  const what = g < 0.005 ? "Nobody could win more here by changing only their own play, as far as the check can tell" : `By changing only their own play, no player was found to win more than ${most} extra`;
  return v.street === 3 || v.ref ? `${what}.` : `${what}. That check sees later streets only roughly, so the true figure can be higher.`;
}
export const accuracyTag = (v) => ((v.held || v.gain) * 100 < 0.05 ? "under 0.1% to gain" : `${one(Math.max(v.gain, v.held || 0) * 100)} to gain`);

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
  const post = pot.players === 2 ? [1, 0.5] : [0.5, 1]; // who folded before the flop is short of the blind, in the pots stored so far of nothing else
  return SEATS[pot.players].map((name, i) => {
    const q = pot.seats.indexOf(i);
    return { name, stack: q < 0 ? pot.full - (post[i] || 0) : v.stacks[q], bet: q < 0 ? 0 : v.bets[q], folded: q < 0 || !v.in[q], button: i === pot.players - 1, hero: q === hero };
  });
}
export { bb };
