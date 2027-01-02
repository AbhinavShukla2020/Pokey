// Turn and river hands solved ahead and shipped with the app (late-pack.mjs writes them into data/late/). A hand comes with its whole street as the solver left it, so that question,
// grade, explanation, Study and tutor read the very decision they would have read had it been solved here: tree.js takes such a street in place of a solve (`given`, `fill`).
//   readyList()                 the list, fetched once: [{name, ids: drills, f: flop, p: seat 0 or 1, steps, c: combo, hard, plain, best, n: file, at: [streets in that file]}], or [] where there is none
//   readyIds()                  the drills that have some, as far as the list is here
//   readyTold()                 is it known yet which there are?
//   readyFor(list, id)          those of one drill
//   readyStreets(x)             -> the streets a hand needs, the turn first. Fails with `missing: true` when the file cannot be had
//   leadTo(l, cards, steps)     -> which of these hands stand in the streets of a decision, in whatever suits
//   give(tree, streets, perm)   puts them into a tree of the flop, in other suits (perm of flop-pool.js between())
//   turned(perm, x)             {steps, c} in those suits
//   nameOf(line, cards, path, hand)   one name for the same hand in any suits: cards of the board in order, path: actions
//   packStreet() / openStreet() a street as text and back. listText() / openList() the same for the list
//   askedStreet() / shortList()  both shorter, for the hosted copy; openStreet() and openList() read every form
import { codeOf, votesOf } from "./agree.js";
import { COMBOS, combo, name, parse } from "./cards.js";
import { json } from "./files.js";
import { Near, Rows, flat, leads, runs, turnsOf, twins } from "./rows.js";

const PERMS = (() => {
  const out = [];
  for (let i = 0; i < 256; i++) {
    const p = [i & 3, (i >> 2) & 3, (i >> 4) & 3, i >> 6];
    if (new Set(p).size === 4) out.push(p);
  }
  return out;
})();
const swap = (p, c) => (c & ~3) | p[c & 3];
const two = (c) => String(c).padStart(2, "0");
export function nameOf(line, cards, path, hand) {
  const up = (l) => [...l].sort((a, b) => b - a).map(two).join("");
  const l = PERMS.map((p) => ((s) => `${up(s(cards.slice(0, 3)))}${s(cards.slice(3)).map(two).join("")}:${up(s(hand))}`)((x) => x.map((c) => swap(p, c))));
  return `${line}|${path.join(".")}|${l.sort()[0]}`;
}

/* ---------- a street as text ---------- */

const text64 = (b) => {
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
};
const bytes64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
const NONE = -32768;
/**
 * The form is kept: other lists written weeks ahead (data/day/) use it too.
 * {exploit, value, sum, nodes} of tree.fill() as an object of plain values. How often as a 250th, the last action being what is left, and values as a hundredth of a big blind, as in the files
 * of the flops; high and low bytes apart, which packs better.
 */
export function packStreet({ exploit, value, sum, nodes, why }) {
  const h = [0, 1].map((p) => [...new Set(nodes.filter((n) => n.player === p).flatMap((n) => [...n.hands.keys()]))].sort((a, b) => a - b));
  const size = nodes.reduce((t, n) => t + (3 * n.acts.length - 1) * h[n.player].length, 0);
  const out = new Uint8Array(size);
  let o = 0;
  for (const n of nodes) {
    const l = h[n.player];
    const a = n.acts.length;
    for (let i = 0; i < a - 1; i++) for (const c of l) out[o++] = Math.round((n.hands.get(c)?.freq[i] ?? 0) * 250);
    const v = n.acts.map((_, i) => l.map((c) => ((x) => (x ? Math.max(-32767, Math.min(32767, Math.round(x.ev[i] * 100))) : NONE) & 0xffff)(n.hands.get(c))));
    for (const s of [8, 0]) for (const r of v) for (const x of r) out[o++] = (x >> s) & 255;
  }
  return { e: exploit, v: value, w: sum, h: h.map(near), n: nodes.map((n) => [n.s.join("."), n.player, n.acts.map(({ t, to }) => (to === undefined ? t : t + to)).join(" ")]), d: text64(out), ...(why && { y: why }), ...votesText(nodes, h) };
}
/* `a`: the verdicts of several sources of starting ranges (bot/eval/LATE-RANGES.md), {decision as in `n`: {kind of play: one digit for each hand of the player who decides, in the order of `h`}}; digits as in agree.js.
   What is missing has no grade. The switch in trust.js decides whether they are used. */
function votesText(nodes, h) {
  const a = {};
  for (const n of nodes) {
    const kinds = new Set([...n.hands.values()].flatMap((x) => Object.keys(x.agree || {})));
    if (kinds.size) a[n.s.join(".")] = Object.fromEntries([...kinds].map((k) => [k, h[n.player].map((c) => codeOf(n.hands.get(c)?.agree?.[k])).join("")]));
  }
  return Object.keys(a).length ? { a } : {};
}
/** The same of a record, or nothing where a text is not as long as its list of hands: then none of it can be believed. */
const votesIn = (x, h) => (x.a && Object.entries(x.a).every(([s, kinds]) => ((n) => n && Object.values(kinds).every((t) => typeof t === "string" && t.length === h[n[1]].length))(x.n.find((n) => n[0] === s))) ? x.a : {});

/* ---------- the same as rows of plain numbers, for the hosted copy ---------- */

// Everything there has to be readable by anybody, so nothing may stand in it as encoded bytes. pack.mjs writes this form, and only where packedStreet() makes the very same record of it again.
// `r` in place of `d`: for each decision its rows, each about the player's hands in the order of `h`: how often in 250ths for every play but the last, then what each play is worth in hundredths
// of a big blind (-32768: the hand is not there). A row is written as rows.js says, looking back among those of the same player and kind. `y` in place of its text: [play, how much was not worked
// out in 500ths, [[answer, lowest worth, how far the highest is from it, a row of 0 to 254, 255 for none], ...]].
//
// A record with a board, `b`, says it shorter: hands that differ only by suits the board treats alike are played alike, so one stands for all (twins() in rows.js), the values come before how often, and `Near` writes the rows.
export const ABOUT = "Turns and rivers solved ahead by Pokey for two players, one street a line. Two cards are one number: with cards numbered 0 = 2c, 1 = 2d, 2 = 2h, 3 = 2s, 4 = 3c up to 51 = As, it is high * (high - 1) / 2 + low. "
  + "b: the board, the flop first. k: the way there from the flop. e: how far from perfect the solution is. v: what each player gets, w: how much of each range is there. "
  + "All hands that the board leaves stand sorted by higher rank, lower rank, suited or not, suits, where of hands that differ only by suits the board treats alike one stands for all. h: for each player how many of these are in the range, how many of the next are not, and so on in turn. "
  + "n: the decisions: the way there in the street, the player, what they can do (x check, b bet, f fold, c call, r raise, with the size in big blinds). g: for each decision how many of the player's hands get there, how many of the next do not, and so on, 0 where all do. "
  + "r: for each decision its rows, in the order of the player's hands: what each play is worth in hundredths of a big blind, then how often each play but the last is made, 250 meaning always. In a row [n] stands for n zeros and [n, x] for n times x. "
  + "The first number of a row is a + 2b + 4q and says how to read the others. a = 1: each as its difference from the one before. b = 1: before that, odd numbers stand for those below zero (1 for -1, 3 for -2) and even ones for those above (2 for 1). "
  + "q = 1 + 2k: to be added to row k of this player and kind, counted from the first decision. q = 2 + 2k: the hands in another order, the lowest first: for a worth by row k of it, for how often by how much more this play is worth than the best of the others. "
  + "A street without b is one where that cannot be told: there h has each hand as its difference from the one before, r first how often and then what it is worth, -32768 where the hand is not there, and the first number of a row is 0 for the numbers as they are, 1 for differences from the one before, 2 + 2k and 3 + 2k for the same from row k. "
  + "y, for some hands of a turn (way:hand): for each play its number, how much was not worked out in 500ths, and for each answer to it: the answer, the lowest worth in hundredths of a big blind, how far the highest is from it, "
  + "and where between the two each hand of the other player lies that shares no card with this one, 254 being the highest, 255 not known. "
  + "z: in such a street only the decisions of n that z names by number (0 is the first) say what the plays are worth; the others have only the rows of how often. u: 1 where hands that differ only by suits are not played alike, so each stands for itself. "
  + "o: for each player how much of each hand is there when the street begins, in hundred-thousandths, in the order of h. q: how seldom each player's least usual play on the way there is, 1 meaning always.";
const near = (l) => l.map((c, i) => c - (i ? l[i - 1] : 0));
/** All hands a board leaves, twins in one list. */
const leftBy = (b) => ((on) => ((l) => twins(b, l).map((t) => t.map((i) => l[i])))([...COMBOS.keys()].filter((c) => !COMBOS[c].some((k) => on.has(k)))))(new Set(parse(b)));
const held = (l, turns) => { // those of `l` that `turns` says are there (turnsOf)
  let k = 0;
  const out = turns.flatMap((many, j) => l.slice(k, (k += many)).filter(() => j % 2 === 0));
  if (k !== l.length) throw new Error("a stored solution is not whole");
  return out;
};
/** The lists of hands that `h`, `g` and the rows of a record with a board go by: twins in one, or with `u` each hand alone. */
const listsOf = (x) => ((all) => (x.u ? all.flatMap((w) => w.map((c) => [c])) : all))(leftBy(x.b));
const handsOf = (x) => x.b ? ((all) => x.h.map((t) => held(all, t).flat().sort((a, b) => a - b)))(listsOf(x)) : x.h.map((l) => ((t) => l.map((d) => (t += d)))(0));
const rowsFor = (h) => h.map((l) => [new Rows(l.length, 8), new Rows(l.length, 8)]);
/** A street of packStreet() with starting ranges of its own, {hand: how much of it is there} of each player, in place of those its flop leads to (streets of another solver, trainer/foreign.mjs). */
export const withRanges = (x, there) => ({ ...x, o: handsOf(x).map((l, p) => l.map((c) => ((w) => (w > 0 ? Math.max(1, Math.round(w * START)) : 0))(there[p].get(c)))) });
const places = (l) => l.map((_, i) => i);
const count = (acts) => acts.split(" ").length;
/** `board`: the flop and what has come since; without it, or where twins are not played alike, every hand has its place in the rows. */
export function plainStreet({ d, y, ...x }, board) {
  const h = handsOf(x);
  const b = bytes64(d);
  const why = y && { y: Object.fromEntries(Object.entries(y).map(([k, t]) => [k, plainWhy(bytes64(t), rivals(x, h, k))])) };
  const short = board && shortStreet(x, h, b, board);
  if (short) return { ...short, ...why };
  const by = rowsFor(h);
  let o = 0;
  const r = x.n.map(([, p, acts]) => {
    const [m, a, at] = [h[p].length, count(acts), places(h[p])];
    const freq = Array.from({ length: a - 1 }, () => by[p][0].write(at, [...b.subarray(o, (o += m))]));
    const ev = Array.from({ length: a }, (_, k) => by[p][1].write(at, at.map((i) => ((b[o + k * m + i] << 24) >> 16) | b[o + (a + k) * m + i])));
    o += 2 * a * m;
    return [...freq, ...ev];
  });
  return { ...x, r, ...why };
}
/** `x` with a board: null where its hands or plays are not the same for twins. `h`: the hands, `b`: the bytes behind `d`. */
function shortStreet(x, h, b, board) {
  const all = leftBy(board);
  const sets = h.map((l) => ((on) => all.map((t) => t.filter((c) => on.has(c)).length / t.length))(new Set(l)));
  if (sets.some((l, p) => l.some((n) => n % 1) || l.reduce((s, n, i) => s + n * all[i].length, 0) !== h[p].length)) return null;
  const mine = h.map((l, p) => ((at) => all.filter((_, i) => sets[p][i]).map((t) => t.map((c) => at.get(c))))(new Map(l.map((c, i) => [c, i]))));
  const by = h.map((l) => [new Near(l.length), new Near(l.length)]);
  const g = [];
  const r = [];
  let o = 0;
  for (const [, p, acts] of x.n) {
    const [m, a] = [h[p].length, count(acts)];
    const [f, hi] = [o, o + (a - 1) * m];
    const lo = hi + a * m;
    o = lo + a * m;
    const ev = Array.from({ length: a }, (_, k) => h[p].map((_, i) => ((b[hi + k * m + i] << 24) >> 16) | b[lo + k * m + i]));
    const freq = Array.from({ length: a - 1 }, (_, k) => [...b.subarray(f + k * m, f + (k + 1) * m)]);
    if (mine[p].some(([i, ...l]) => l.some((j) => [...ev, ...freq].some((w) => w[i] !== w[j])))) return null;
    const here = mine[p].map(([i]) => ev[0][i] !== NONE);
    if (mine[p].some(([i], k) => !here[k] && (ev.some((w) => w[i] !== NONE) || freq.some((w) => w[i])))) return null;
    const cells = mine[p].filter((_, k) => here[k]).map(([i]) => i);
    const worth = ev.map((w) => cells.map((i) => w[i]));
    const lead = leads(worth);
    g.push(here.includes(false) ? turnsOf(here) : 0);
    r.push([...worth.map((w) => by[p][1].write(cells, w)), ...freq.map((w, k) => by[p][0].write(cells, cells.map((i) => w[i]), [lead[k]]))]);
  }
  return { b: board, ...x, h: sets.map((l) => turnsOf(l.map((n) => n === 1))), g, r };
}
/** The hands of the other player that `y` is about under this name. */
const rivals = (x, h, k) => ((s, c) => against(h[1 - x.n.find((n) => n[0] === s)[1]], +c))(...k.split(":"));
function plainWhy(b, l) {
  const out = [];
  for (let o = 0; o < b.length; ) {
    const [i, loose, n] = b.subarray(o, (o += 3));
    out.push([i, loose, Array.from({ length: n }, () => {
      const [r, lo, far] = [REPLIES[b[o]], ((b[o + 1] << 24) >> 16) | b[o + 2], (b[o + 3] << 8) | b[o + 4]];
      o += 5;
      return [r, lo, far, ...(far ? [runs([...b.subarray(o, (o += l.length))])] : [])];
    })]);
  }
  return out;
}
const whyBytes = (t, l) => Uint8Array.from(t.flatMap(([i, loose, by]) => [i, loose, by.length, ...by.flatMap(([r, lo, far, row]) => [REPLIES.indexOf(r), (lo >> 8) & 255, lo & 255, far >> 8, far & 255, ...(far ? flat(row, l.length) : [])])]));
/** The bytes behind `d`, from any of the forms. */
function bytesOf(x, h) {
  if (!x.r) return bytes64(x.d);
  const b = new Uint8Array(x.n.reduce((t, [, p, acts]) => t + (3 * count(acts) - 1) * h[p].length, 0));
  let o = 0;
  if (x.b) {
    const all = leftBy(x.b);
    const mine = h.map((l, p) => ((at) => held(all, x.h[p]).map((t) => t.map((c) => at.get(c))))(new Map(l.map((c, i) => [c, i]))));
    const near = h.map((l) => [new Near(l.length), new Near(l.length)]);
    x.n.forEach(([, p, acts], j) => {
      const [m, a] = [h[p].length, count(acts)];
      if (x.r[j].length !== 2 * a - 1) throw new Error("a stored solution is not whole");
      const sets = x.g[j] ? held(mine[p], x.g[j]) : mine[p];
      const cells = sets.map(([i]) => i);
      const hi = o + (a - 1) * m;
      for (let i = 0; i < a * m; i++) b[hi + i] = NONE >> 8; // who is not there; its low byte is 0
      const ev = x.r[j].slice(0, a).map((w) => near[p][1].read(cells, w));
      const lead = leads(ev);
      for (let k = 0; k < a - 1; k++) near[p][0].read(cells, x.r[j][a + k], [lead[k]]).forEach((v, q) => { for (const i of sets[q]) b[o + k * m + i] = v; });
      ev.forEach((w, k) => w.forEach((v, q) => { for (const i of sets[q]) (b[hi + k * m + i] = v >> 8), (b[hi + (a + k) * m + i] = v); }));
      o = hi + 2 * a * m;
    });
    return b;
  }
  const by = rowsFor(h);
  x.n.forEach(([, p, acts], j) => {
    const [m, a, at] = [h[p].length, count(acts), places(h[p])];
    if (x.r[j].length !== 2 * a - 1) throw new Error("a stored solution is not whole");
    for (let k = 0; k < a - 1; k++) b.set(by[p][0].read(at, x.r[j][k]), o), (o += m);
    for (let k = 0; k < a; k++) by[p][1].read(at, x.r[j][a - 1 + k]).forEach((v, i) => ((b[o + k * m + i] = v >> 8), (b[o + (a + k) * m + i] = v)));
    o += 2 * a * m;
  });
  return b;
}
/** And back: the record as packStreet() made it, to the last letter. */
export function packedStreet(x) {
  const { b, g, r, y, ...rest } = x;
  const h = handsOf(x);
  if (b) rest.h = h.map(near);
  return { ...rest, d: text64(bytesOf(x, h)), ...(y && { y: Object.fromEntries(Object.entries(y).map(([k, t]) => [k, text64(whyBytes(t, rivals(x, h, k)))])) }) };
}

/* `y`, on a turn only: {"steps in the street:combo": text}, what each play of that hand is worth against every hand of the other player, by the answer (why-parts.js). It rests on every river,
   and those are not kept. How often a hand answers so is in the street already. Plays the range hardly makes are left out: nothing is ever said of them.
   For each play: its number, how much of the other range was not worked out (in 500ths), how many answers; for each answer its letter, its lowest worth and how far the highest is from it, in
   hundredths of a big blind, and unless that is 0, a byte for each hand between the two (255: none), in the order of `h` without those that share a card with the hand. */
const REPLIES = ["end", "fold", "check", "call", "bet", "raise"];
const against = (l, c) => l.filter((x) => !COMBOS[x].some((y) => COMBOS[c].includes(y)));
/** `parts` of turnParts() for combo `c`, `hands`: the other player's in the street, `mix`: how often the range makes each play. Null where there is nothing worth keeping. */
export function packWhy(parts, c, hands, mix) {
  const l = against(hands, c);
  const at = new Map(parts.foe.map(([x], k) => [x, k]));
  const out = [];
  const word = (x) => out.push((x >> 8) & 255, x & 255);
  parts.acts.forEach((a, i) => {
    if (!a || a.loose > 0.05 || (mix[i] < 0.05 && (!a.by.end || a.deals))) return;
    const by = Object.entries(a.by);
    out.push(i, Math.ceil(a.loose * 500), by.length);
    for (const [r, { p, v }] of by) {
      const row = l.map((x) => ((k) => (k === undefined || !(p[k] > 0) ? null : Math.round(v[k] * 100)))(at.get(x)));
      const some = row.filter((x) => x !== null);
      const [lo, hi] = some.length ? [some.reduce((x, y) => Math.min(x, y)), some.reduce((x, y) => Math.max(x, y))] : [0, 0];
      out.push(REPLIES.indexOf(r));
      word(lo);
      word(hi - lo);
      if (hi > lo) for (const x of row) out.push(x === null ? 255 : Math.round((254 * (x - lo)) / (hi - lo)));
    }
  });
  return out.length ? text64(Uint8Array.from(out)) : null;
}
/** -> [{i, loose, by: {answer: Map(combo -> worth)}}] */
function openWhy(text, c, hands) {
  const l = against(hands, c);
  const b = typeof text === "string" ? bytes64(text) : whyBytes(text, l);
  const out = [];
  let o = 0;
  while (o < b.length) {
    const a = { i: b[o], loose: b[o + 1] / 500, by: {} };
    let n = b[o + 2];
    o += 3;
    for (; n > 0; n--) {
      const [r, lo, far] = [REPLIES[b[o]], ((b[o + 1] << 24) >> 16) | b[o + 2], (b[o + 3] << 8) | b[o + 4]];
      o += 5;
      a.by[r] = new Map(l.flatMap((x, k) => (!far ? [[x, lo / 100]] : b[o + k] === 255 ? [] : [[x, (lo + (far * b[o + k]) / 254) / 100]])));
      if (far) o += l.length;
    }
    out.push(a);
  }
  return out;
}

/* ---------- a street that is only practised ---------- */

// Values are most of a street, and a grade and its reasons read only those of the decision asked. So the hosted copy keeps how often every play is made on the way there and everywhere after it,
// and what the plays are worth only at the decisions asked and at those the same player comes to later on the street (the hand can be played on). `z` names them. Any other decision is `bare`:
// its hands have no worth (NaN, never a 0 somebody could believe), and Tree.node() solves the street here before it gives such a decision to anybody; only Tree.peek() shows it as it is.

const under = (a, b) => a === "" || a === b || b.startsWith(`${a}.`);
/**
 * A street of packStreet() for practice alone. `board`: the flop and what has come since. `asked`: the decisions of the street that hands are asked at, `past`: those it is left from for the next street.
 * `o`, `q`: what the street began with, where that is not what our own flop leads to (foreignStreet).
 */
export function askedStreet(x, board, { asked = [], past = [], o = x.o && handsOf(x).map((l, p) => l.map((c, i) => [c, x.o[p][i] / START])), q = x.q } = {}) {
  const h = handsOf(x);
  const b = bytes64(x.d);
  const who = new Map(x.n.map(([s, p]) => [s, p]));
  if (!asked.concat(past).length || asked.concat(past).some((s) => !who.has(s))) throw new Error("a decision that is not in its street");
  const keep = [];
  let at = 0;
  x.n.forEach(([s, p, acts], j) => {
    const [m, a] = [h[p].length, count(acts)];
    if (past.some((w) => under(s, w)) || asked.some((w) => under(s, w) || under(w, s))) keep.push({ j, s, p, acts, a, m, at, worth: asked.some((w) => under(w, s) && who.get(w) === p) });
    at += (3 * a - 1) * m;
  });
  const rows = keep.map(({ a, m, at: f, worth }) => {
    const hi = f + (a - 1) * m;
    const ev = Array.from({ length: a }, (_, k) => h_(b, hi, k, a, m));
    return { freq: Array.from({ length: a - 1 }, (_, k) => b.subarray(f + k * m, f + (k + 1) * m)), ev, worth };
  });
  const starts = o?.map((l, p) => ((w) => h[p].map((c) => w.get(c) || 0))(new Map(l)));
  // Twins stand for each other only where every number that is kept is the same for them.
  let sets = h.map((l) => twins(board, l));
  const alike = keep.every(({ p }, i) => sets[p].every(([c, ...more]) => more.every((d) => (rows[i].ev[0][c] === NONE) === (rows[i].ev[0][d] === NONE) && [...rows[i].freq, ...(rows[i].worth ? rows[i].ev : [])].every((r) => r[c] === r[d]))))
    && (!starts || sets.every((l, p) => l.every(([c, ...more]) => more.every((d) => starts[p][c] === starts[p][d]))));
  const all = leftBy(board);
  const whole = h.every((l) => ((on) => all.every((w) => ((n) => n === 0 || n === w.length)(w.filter((c) => on.has(c)).length)))(new Set(l)));
  const single = !alike || !whole;
  if (single) sets = sets.map((l) => l.flatMap((w) => w.map((c) => [c])));
  const by = h.map((l) => [new Near(l.length), new Near(l.length)]);
  const [g, r] = [[], []];
  keep.forEach(({ p, a }, i) => {
    const { freq, ev, worth } = rows[i];
    const here = sets[p].map(([c]) => ev[0][c] !== NONE);
    const cells = sets[p].filter((_, k) => here[k]).map(([c]) => c);
    const w = worth ? ev.map((l) => cells.map((c) => l[c])) : [];
    const lead = worth && leads(w);
    g.push(here.includes(false) ? turnsOf(here) : 0);
    r.push([...w.map((l) => by[p][1].write(cells, l)), ...freq.map((l, k) => by[p][0].write(cells, cells.map((c) => l[c]), lead ? [lead[k]] : undefined))]);
  });
  const names = new Set(keep.map((n) => n.s));
  const only = (y) => y && ((l) => (l.length ? Object.fromEntries(l) : undefined))(Object.entries(y).filter(([k]) => names.has(k.split(":")[0])));
  const [y, a] = [only(x.y), only(x.a)];
  const list = (single ? all.flatMap((w) => w.map((c) => [c])) : all);
  return {
    b: board, k: x.k, e: x.e, v: x.v, w: x.w, ...(single && { u: 1 }), h: h.map((l) => ((on) => turnsOf(list.map(([c]) => on.has(c))))(new Set(l))), n: keep.map((n) => [n.s, n.p, n.acts]),
    z: keep.flatMap((n, i) => (n.worth ? [i] : [])), g, r, ...(a && { a }), ...(starts && { o: starts.map((l, p) => runs(sets[p].map(([c]) => (l[c] > 0 ? Math.max(1, Math.round(l[c] * START)) : 0)))) }), ...(q && { q }), ...(x.t && { t: x.t }),
    ...(y && { y: Object.fromEntries(Object.entries(y).map(([k, v]) => [k, plainWhy(bytes64(v), rivals(x, h, k))])) }),
  };
}
const START = 1e5;
const h_ = (b, hi, k, a, m) => Int16Array.from({ length: m }, (_, i) => (b[hi + k * m + i] << 8) | b[hi + (a + k) * m + i]);
function openAsked(x) {
  const all = listsOf(x);
  const sets = x.h.map((t) => held(all, t)); // in lists of hands, not of places
  const h = handsOf(x);
  const at = h.map((l) => new Map(l.map((c, i) => [c, i])));
  const by = h.map((l) => [new Near(l.length), new Near(l.length)]);
  const votes = votesIn(x, h);
  const worth = new Set(x.z);
  const nodes = x.n.map(([s, player, acts], j) => {
    const as = actsOf(acts);
    const a = as.length;
    const rows = x.r[j];
    if (rows.length !== (worth.has(j) ? 2 * a : a) - 1) throw new Error("a stored solution is not whole");
    const here = x.g[j] ? held(sets[player], x.g[j]) : sets[player];
    const cells = here.map(([c]) => at[player].get(c));
    const ev = worth.has(j) ? rows.slice(0, a).map((w) => by[player][1].read(cells, w)) : null;
    const lead = ev && leads(ev.map((w) => [...w]));
    const freq = rows.slice(ev ? a : 0).map((w, k) => by[player][0].read(cells, w, lead ? [lead[k]] : undefined));
    const hands = new Map();
    const bare = as.map(() => NaN);
    here.forEach((w, i) => {
      const f = sharesOf(freq.map((l) => l[i]));
      for (const c of w) hands.set(c, { freq: [...f], ev: ev ? ev.map((l) => l[i] / 100) : bare, ...(votes[s] && { agree: votesOf(votes[s], at[player].get(c)) }) });
    });
    return { s: stepsIn(s), player, acts: as, hands: new Map([...hands].sort((p, q) => p[0] - q[0])), ...whyIn(x, s, h[1 - player]), ...(!ev && { bare: true }) };
  });
  const reach = x.o?.map((t, p) => ((w) => Float32Array.from({ length: COMBOS.length }, (_, c) => w.get(c) || 0))(new Map(((l) => sets[p].flatMap((w, i) => w.map((c) => [c, l[i] / START])))(flat(t, sets[p].length)))));
  return { exploit: x.e, value: x.v, sum: x.w, nodes, ...(reach && { reach }), ...(x.q && { seldom: x.q }), ...(x.t && { charts: x.t }) };
}
/** How often from 250ths, the last play being what is left. */
function sharesOf(l) {
  const f = l.map((v) => v / 250);
  f.push(Math.max(0, 1 - f.reduce((y, z) => y + z, 0)));
  const t = f.reduce((y, z) => y + z, 0) || 1;
  return f.map((y) => y / t);
}
const actsOf = (acts) => acts.split(" ").map((t) => (t.length > 1 ? { t: t[0], to: +t.slice(1) } : { t }));
const stepsIn = (s) => (s ? s.split(".").map(Number) : []);
const whyIn = (x, s, foe) => ((l) => (l.length ? { why: new Map(l) } : {}))(Object.entries(x.y || {}).filter(([k]) => k.split(":")[0] === s).map(([k, t]) => ((c) => [c, openWhy(t, c, foe)])(+k.split(":")[1])));
export function openStreet(x) {
  if (x.z) return openAsked(x);
  const h = handsOf(x);
  const b = bytesOf(x, h);
  const votes = votesIn(x, h);
  let o = 0;
  const nodes = x.n.map(([s, player, acts]) => {
    const as = actsOf(acts);
    const l = h[player];
    const [a, m] = [as.length, l.length];
    const [f, hi] = [o, o + (a - 1) * m];
    const lo = hi + a * m;
    o = lo + a * m;
    const hands = new Map();
    l.forEach((c, i) => {
      const ev = as.map((_, k) => ((b[hi + k * m + i] << 24) >> 16) | b[lo + k * m + i]);
      if (ev[0] === NONE) return;
      hands.set(c, { freq: sharesOf(Array.from({ length: a - 1 }, (_, k) => b[f + k * m + i])), ev: ev.map((y) => y / 100), ...(votes[s] && { agree: votesOf(votes[s], i) }) });
    });
    return { s: stepsIn(s), player, acts: as, hands, ...whyIn(x, s, h[1 - player]) };
  });
  if (x.o?.some((l, p) => l.length !== h[p].length)) throw new Error("a stored solution is not whole");
  const reach = x.o?.map((l, p) => ((to) => (l.forEach((w, i) => (to[h[p][i]] = w / START)), to))(new Float32Array(COMBOS.length)));
  return { exploit: x.e, value: x.v, sum: x.w, nodes, ...(reach && { reach }), ...(x.q && { seldom: x.q }), ...(x.t && { charts: x.t }) };
}

/** A street of a file as give() takes it. */
export const readStreet = (x) => ({ steps: steps_(x.k), ...openStreet(x) });
const steps_ = (s) => s.split(".").map((x) => (/^\d+$/.test(x) ? +x : x));
const KIND = ["fold", "check", "call", "raise"];
/** {flops: [id], drills: [id], hands: [[drills, flop, seat, steps, combo, 1 hard + 2 plain + 4 * kind of play + 16 easy (every simple player is right: there so that its kind of hand has more than one right answer) + 32 rare (most of its kind play otherwise at this decision, and that is wrong with it), file, streets, name, for the drill "How much?" which size is right: 0 smallest, 1, 2 biggest]]} */
// Files with streets from other charts are named beside the list, {file: charts}: a file has one kind only. A hand then says `charts` before its file is loaded.
const chartsText = (l) => ((o) => (Object.keys(o).length ? `,"charts":${JSON.stringify(o)}` : ""))(Object.fromEntries(l.filter((x) => x.charts).map((x) => [x.n, x.charts])));
export function listText(l) {
  const [flops, drills] = [[...new Set(l.map((x) => x.f))], [...new Set(l.flatMap((x) => x.ids))]];
  return `{"flops":${JSON.stringify(flops)},"drills":${JSON.stringify(drills)},"hands":[\n${l.map((x) => JSON.stringify([x.ids.map((d) => drills.indexOf(d)), flops.indexOf(x.f), x.p, x.steps.join("."), x.c, (x.hard ? 1 : 0) + (x.plain ? 2 : 0) + 4 * KIND.indexOf(x.best) + (x.easy ? 16 : 0) + (x.rare ? 32 : 0), x.n, x.at, x.name, ...(x.slot === undefined ? [] : [x.slot])])).join(",\n")}\n]${chartsText(l)}}\n`;
}
/**
 * The same list said shorter, for the hosted copy: thousands of hands have to be there before the first one is dealt. {flops, lines: [the pot of each flop, as in a name], drills, sets: [drills that go together],
 * rows: [[flop, seat, steps, file, streets, combo, drills (a place in sets), marks, combo, ...]]}: one row for each decision. Names are not told: they follow from the rest, and are made when somebody asks.
 */
export function shortList(l) {
  const no = (list, key) => ((k) => (k < 0 ? list.push(key) - 1 : k))(list.indexOf(key));
  const [flops, lines, drills, sets, rows] = [[], [], [], [], new Map()];
  for (const x of l) {
    const line = x.name.split("|").slice(0, 2).join("|");
    const f = no(flops, x.f);
    if ((lines[f] ??= line) !== line) throw new Error(`two lines for ${x.f}`);
    const key = JSON.stringify([f, x.p, x.steps.join("."), x.n, x.at]);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(x.c, no(sets, JSON.stringify(x.ids.map((d) => no(drills, d)))), marksOf(x));
  }
  return `{"flops":${JSON.stringify(flops)},"lines":${JSON.stringify(lines)},"drills":${JSON.stringify(drills)},"sets":[${sets.join()}],"rows":[\n${[...rows].map(([k, v]) => `${k.slice(0, -1)},${v.join()}]`).join(",\n")}\n]${chartsText(l)}}\n`;
}
/** A hand of the short list: its name is made when it is first asked for. What the board can be turned into is the same for all hands of a decision. */
class Listed {
  constructor(o, of) {
    Object.assign(this, o);
    Object.defineProperty(this, "of", { value: of });
  }
  get name() {
    const o = this.of;
    if (!o.first) {
      const cards = [...parse(this.f.split("-").at(-1)), ...this.steps.filter((s) => typeof s === "string").map((s) => parse(s)[0])];
      const l = PERMS.map((p) => ((x) => [`${high(x.slice(0, 3))}${x.slice(3).map(two).join("")}`, p])(cards.map((c) => swap(p, c))));
      const first = l.reduce((a, [t]) => (t < a ? t : a), l[0][0]);
      Object.assign(o, { first: `${o.line}|${this.steps.filter((s) => typeof s === "number").join(".")}|${first}:`, perms: l.filter((x) => x[0] === first).map((x) => x[1]) });
    }
    const name = o.first + o.perms.map((p) => high(COMBOS[this.c].map((c) => swap(p, c)))).reduce((a, b) => (b < a ? b : a));
    Object.defineProperty(this, "name", { value: name, enumerable: true });
    return name;
  }
}
const high = (l) => [...l].sort((a, b) => b - a).map(two).join("");
const marksOf = (x) => (x.hard ? 1 : 0) + (x.plain ? 2 : 0) + 4 * KIND.indexOf(x.best) + (x.easy ? 16 : 0) + (x.rare ? 32 : 0) + (x.slot === undefined ? 0 : 64 * (x.slot + 1));
const marks = (k) => ({ hard: !!(k & 1), plain: !!(k & 2), best: KIND[(k >> 2) & 3], ...(k & 16 && { easy: true }), ...(k & 32 && { rare: true }), ...(k >> 6 && { slot: (k >> 6) - 1 }) });
export const openList = (j) => { const l = j.rows ? openRows(j) : openLong(j); if (j.charts) for (const x of l) if (j.charts[x.n]) x.charts = j.charts[x.n]; return l; };
const openRows = (j) => j.rows.flatMap(([f, p, s, n, at, ...l]) => {
  const of = { line: j.lines[f] };
  const steps = steps_(s);
  return Array.from({ length: l.length / 3 }, (_, i) => new Listed({ ids: j.sets[l[3 * i + 1]].map((d) => j.drills[d]), f: j.flops[f], p, steps, c: l[3 * i], ...marks(l[3 * i + 2]), n, at }, of));
});
const openLong = (j) => j.hands.map(([d, f, p, s, c, k, n, at, nm, slot]) => ({ ids: d.map((i) => j.drills[i]), f: j.flops[f], p, steps: steps_(s), c, ...marks(k & 63), n, at, name: nm, ...(slot !== undefined && { slot }) }));

/* ---------- fetching ---------- */

// On the hosted copy the files have names made from their content, and the list says which is which (pack.mjs).
const kit = () => globalThis.window?.pokeyData?.late;
const get = (f) => json(new URL(`../${f}`, import.meta.url), "This hand");
let list;
let files;
const ids = new Set();
export const readyIds = () => ids;
let told = false;
let lost = false;
/** Could the list not be had the last time it was asked for? */
export const readyLost = () => lost;
/** Has it been said which hands there are? Not before the list has come, or has failed. */
export const readyTold = () => told;
export const readyList = () => (list ??= get(kit() || "data/late/index.json").then((j) => {
  files = j.files;
  const l = openList(j);
  for (const x of l) x.ids.forEach((d) => ids.add(d));
  told = true;
  lost = false;
  return l;
}).catch((e) => {
  lost = e.message !== "missing";
  if (lost) list = undefined; // no connection: asked again with the next hand
  told = true;
  return [];
}));
export const readyFor = (l, id) => l.filter((x) => x.ids.includes(id));
const had = new Map();
export async function readyStreets(x) {
  if (!had.has(x.n)) {
    const p = get(files?.[x.n] || `data/late/${x.n}.json`);
    had.set(x.n, p);
    p.catch(() => had.delete(x.n));
    if (had.size > 4) had.delete(had.keys().next().value);
  }
  const l = await had.get(x.n).catch((e) => { throw Object.assign(e, { missing: true }); });
  return x.at.map((i) => readStreet((l.streets || l)[i]));
}

/* ---------- into a tree ---------- */

const card = (p, s) => (typeof s === "string" ? name(swap(p, parse(s)[0])) : s);
const hold = (p, c) => combo(swap(p, COMBOS[c][0]), swap(p, COMBOS[c][1]));
export const turned = (p, x) => ({ steps: x.steps.map((s) => card(p, s)), c: hold(p, x.c) });
const sorted = (l) => [...l].sort((a, b) => a - b).join();
/**
 * Hands of the list whose streets lead to the decision `steps` on this flop (three cards), those of the decision itself first, then those asked before it, the nearest first: [{x, p: the suits (see give), own: that very decision?}].
 * `l`: hands of this pot. The last of their streets is the one the decision is on, or one on the way to it.
 */
export function leadTo(l, flop, steps) {
  const path = steps.map(String);
  const out = [];
  for (const x of l) {
    if (x.steps.length > steps.length || x.steps.some((s, i) => typeof s !== typeof steps[i] || (typeof s === "number" && s !== steps[i]))) continue;
    const own = parse(x.f.split("-").at(-1));
    const p = PERMS.find((q) => sorted(own.map((c) => swap(q, c))) === sorted(flop) && x.steps.every((s, i) => card(q, s) === steps[i]));
    if (p) out.push({ x, p, own: x.steps.length === path.length });
  }
  return out.sort((a, b) => b.x.steps.length - a.x.steps.length);
}
export function give(tree, streets, p) {
  tree.given ??= new Map();
  // Solved from other charts than the tree is: never mixed (late-tree.js has the tree for it).
  if (streets.some((g) => g.charts !== tree.lateCharts)) throw new Error("a street from other charts belongs into a tree of its own");
  for (const { steps, ...g } of streets) {
    const key = steps.map((s) => card(p, s)).join(".");
    // One that is there already stays: two hands of one street may each bring other parts of it.
    const old = tree.given.get(key);
    // What was solved here before it came gives way, with all behind it: else the numbers would depend on what was looked at first.
    if (!old && tree.cache.has(key)) for (const k of [...tree.cache.keys()]) if (k === key || k.startsWith(`${key}.`)) tree.cache.delete(k);
    const mine = g.nodes.map((n) => ({ ...n, hands: new Map([...n.hands].map(([c, h]) => [hold(p, c), h])), ...(n.why && { why: new Map([...n.why].map(([c, l]) => [hold(p, c), l.map((a) => ({ ...a, by: Object.fromEntries(Object.entries(a.by).map(([r, m]) => [r, new Map([...m].map(([x, v]) => [hold(p, x), v]))])) }))])) }) }));
    // What another hand of the same street brings along is kept, also where the street itself is there already and has been read.
    for (const n of mine) if (n.why) for (const o of [old?.nodes.find((q) => q.s.join() === n.s.join()), tree.cache.get([key, ...n.s].join("."))]) if (o) o.why = new Map([...(o.why || []), ...n.why]);
    // The verdicts of one decision can stand in another record of the same solution.
    if (old) for (const n of mine) for (const o of [old.nodes.find((q) => q.s.join() === n.s.join()), tree.cache.get([key, ...n.s].join("."))]) if (o) for (const [c, x] of n.hands) {
      const y = x.agree && o.hands.get(c);
      if (y && !y.agree && y.ev.join() === x.ev.join() && y.freq.join() === x.freq.join()) y.agree = x.agree;
    }
    // A decision that was bare gives way to one that says what its plays are worth.
    const more = old ? mine.filter((n) => !old.nodes.some((o) => o.s.join() === n.s.join() && (!o.bare || n.bare))) : mine;
    if (old && !more.length) continue;
    const stay = (old?.nodes || []).filter((o) => !more.some((n) => n.s.join() === o.s.join()));
    const reach = g.reach?.map((r) => ((to) => (r.forEach((w, c) => w && (to[hold(p, c)] = w)), to))(new Float32Array(r.length)));
    tree.given.set(key, { ...g, ...(reach && { reach }), nodes: [...stay, ...more].sort((a, b) => a.s.length - b.s.length) });
    if (tree.cache.has(key) && tree.cache.get(key).source === "live") for (const n of more) if (((c) => !c || (c.bare && !n.bare))(tree.cache.get([key, ...n.s].join(".")))) { tree.cache.delete(key); break; } // read again, with what is new
  }
}
