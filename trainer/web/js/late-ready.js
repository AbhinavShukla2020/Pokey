// Turn and river hands solved ahead and shipped with the app (late-pack.mjs writes them into data/late/). A hand comes with its whole street as the solver left it, so that question,
// grade, explanation, Study and tutor read the very decision they would have read had it been solved here: tree.js takes such a street in place of a solve (`given`, `fill`).
//   readyList()                 the list, fetched once: [{name, ids: drills, f: flop, p: seat 0 or 1, steps, c: combo, hard, plain, best, n: file, at: [streets in that file]}], or [] where there is none
//   readyIds()                  the drills that have some, as far as the list is here
//   readyTold()                 is it known yet which there are?
//   readyFor(list, id)          those of one drill
//   readyStreets(x)             -> the streets a hand needs, the turn first. Fails with `missing: true` when the file cannot be had
//   give(tree, streets, perm)   puts them into a tree of the flop, in other suits (perm of flop-pool.js between())
//   turned(perm, x)             {steps, c} in those suits
//   nameOf(line, cards, path, hand)   one name for the same hand in any suits: cards of the board in order, path: actions
//   packStreet() / openStreet() a street as text and back. listText() / openList() the same for the list
import { COMBOS, combo, name, parse } from "./cards.js";
import { json } from "./files.js";
import { Rows, flat, runs } from "./rows.js";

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
  const near = (l) => l.map((c, i) => c - (i ? l[i - 1] : 0));
  return { e: exploit, v: value, w: sum, h: h.map(near), n: nodes.map((n) => [n.s.join("."), n.player, n.acts.map(({ t, to }) => (to === undefined ? t : t + to)).join(" ")]), d: text64(out), ...(why && { y: why }) };
}

/* ---------- the same as rows of plain numbers, for the hosted copy ---------- */

// Everything there has to be readable by anybody, so nothing may stand in it as encoded bytes. pack.mjs writes this form, and only where packedStreet() makes the very same record of it again.
// `r` in place of `d`: for each decision its rows, each about the player's hands in the order of `h`: how often in 250ths for every play but the last, then what each play is worth in hundredths
// of a big blind (-32768: the hand is not there). A row is written as rows.js says, looking back among those of the same player and kind. `y` in place of its text: [play, how much was not worked
// out in 500ths, [[answer, lowest worth, how far the highest is from it, a row of 0 to 254, 255 for none], ...]].
export const ABOUT = "Turns and rivers solved ahead by Pokey for two players, one street a line. Two cards are one number: with cards numbered 0 = 2c, 1 = 2d, 2 = 2h, 3 = 2s, 4 = 3c up to 51 = As, it is high * (high - 1) / 2 + low. "
  + "k: the way there from the flop. e: how far from perfect the solution is. v: what each player gets, w: how much of each range is there. h: the hands of each player, each as its difference from the one before. "
  + "n: the decisions: the way there in the street, the player, what they can do (x check, b bet, f fold, c call, r raise, with the size in big blinds). r: for each decision its rows, in the order of the player's hands: "
  + "how often each play but the last is made, 250 meaning always, then what each play is worth in hundredths of a big blind, -32768 where the hand is not there. In a row [n] stands for n zeros and [n, x] for n times x. "
  + "The first number of a row says how to read the others: 0 as they are, 1 each as its difference from the one before, 2 + 2k and 3 + 2k the same for the difference from row k of this player and kind, counted from the first decision. "
  + "y, for some hands of a turn (way:hand): for each play its number, how much was not worked out in 500ths, and for each answer to it: the answer, the lowest worth in hundredths of a big blind, how far the highest is from it, "
  + "and where between the two each hand of the other player lies that shares no card with this one, 254 being the highest, 255 not known.";
const handsOf = (x) => x.h.map((l) => ((t) => l.map((d) => (t += d)))(0));
const rowsFor = (h) => h.map((l) => [new Rows(l.length, 8), new Rows(l.length, 8)]);
const places = (l) => l.map((_, i) => i);
const count = (acts) => acts.split(" ").length;
export function plainStreet({ d, y, ...x }) {
  const h = handsOf(x);
  const b = bytes64(d);
  const by = rowsFor(h);
  let o = 0;
  const r = x.n.map(([, p, acts]) => {
    const [m, a, at] = [h[p].length, count(acts), places(h[p])];
    const freq = Array.from({ length: a - 1 }, () => by[p][0].write(at, [...b.subarray(o, (o += m))]));
    const ev = Array.from({ length: a }, (_, k) => by[p][1].write(at, at.map((i) => ((b[o + k * m + i] << 24) >> 16) | b[o + (a + k) * m + i])));
    o += 2 * a * m;
    return [...freq, ...ev];
  });
  return { ...x, r, ...(y && { y: Object.fromEntries(Object.entries(y).map(([k, t]) => [k, plainWhy(bytes64(t), rivals(x, h, k))])) }) };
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
/** The bytes behind `d`, from either form. */
function bytesOf(x, h) {
  if (!x.r) return bytes64(x.d);
  const by = rowsFor(h);
  const b = new Uint8Array(x.n.reduce((t, [, p, acts]) => t + (3 * count(acts) - 1) * h[p].length, 0));
  let o = 0;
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
  const { r, y, ...rest } = x;
  const h = handsOf(x);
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
export function openStreet(x) {
  const h = handsOf(x);
  const b = bytesOf(x, h);
  let o = 0;
  const nodes = x.n.map(([s, player, acts]) => {
    const as = acts.split(" ").map((t) => (t.length > 1 ? { t: t[0], to: +t.slice(1) } : { t }));
    const l = h[player];
    const [a, m] = [as.length, l.length];
    const [f, hi] = [o, o + (a - 1) * m];
    const lo = hi + a * m;
    o = lo + a * m;
    const hands = new Map();
    l.forEach((c, i) => {
      const ev = as.map((_, k) => ((b[hi + k * m + i] << 24) >> 16) | b[lo + k * m + i]);
      if (ev[0] === NONE) return;
      const freq = as.map((_, k) => (k < a - 1 ? b[f + k * m + i] / 250 : 0));
      freq[a - 1] = Math.max(0, 1 - freq.reduce((y, z) => y + z, 0));
      const t = freq.reduce((y, z) => y + z, 0) || 1;
      hands.set(c, { freq: freq.map((y) => y / t), ev: ev.map((y) => y / 100) });
    });
    const why = Object.entries(x.y || {}).filter(([k]) => k.split(":")[0] === s).map(([k, t]) => ((c) => [c, openWhy(t, c, h[1 - player])])(+k.split(":")[1]));
    return { s: s ? s.split(".").map(Number) : [], player, acts: as, hands, ...(why.length && { why: new Map(why) }) };
  });
  return { exploit: x.e, value: x.v, sum: x.w, nodes };
}

/** A street of a file as give() takes it. */
export const readStreet = (x) => ({ steps: steps_(x.k), ...openStreet(x) });
const steps_ = (s) => s.split(".").map((x) => (/^\d+$/.test(x) ? +x : x));
const KIND = ["fold", "check", "call", "raise"];
/** {flops: [id], drills: [id], hands: [[drills, flop, seat, steps, combo, 1 hard + 2 plain + 4 * kind of play + 16 easy (every simple player is right: there so that its kind of hand has more than one right answer) + 32 rare (most of its kind play otherwise at this decision, and that is wrong with it), file, streets, name, for the drill "How much?" which size is right: 0 smallest, 1, 2 biggest]]} */
export function listText(l) {
  const [flops, drills] = [[...new Set(l.map((x) => x.f))], [...new Set(l.flatMap((x) => x.ids))]];
  return `{"flops":${JSON.stringify(flops)},"drills":${JSON.stringify(drills)},"hands":[\n${l.map((x) => JSON.stringify([x.ids.map((d) => drills.indexOf(d)), flops.indexOf(x.f), x.p, x.steps.join("."), x.c, (x.hard ? 1 : 0) + (x.plain ? 2 : 0) + 4 * KIND.indexOf(x.best) + (x.easy ? 16 : 0) + (x.rare ? 32 : 0), x.n, x.at, x.name, ...(x.slot === undefined ? [] : [x.slot])])).join(",\n")}\n]}\n`;
}
export const openList = (j) => j.hands.map(([d, f, p, s, c, k, n, at, nm, slot]) => ({ ids: d.map((i) => j.drills[i]), f: j.flops[f], p, steps: steps_(s), c, hard: !!(k & 1), plain: !!(k & 2), best: KIND[(k >> 2) & 3], ...(k & 16 && { easy: true }), ...(k & 32 && { rare: true }), n, at, name: nm, ...(slot !== undefined && { slot }) }));

/* ---------- fetching ---------- */

// On the hosted copy the files have names made from their content, and the list says which is which (pack.mjs).
const kit = () => globalThis.window?.pokeyData?.late;
const get = (f) => json(new URL(`../${f}`, import.meta.url), "This hand");
let list;
let files;
const ids = new Set();
export const readyIds = () => ids;
let told = false;
/** Has it been said which hands there are? Not before the list has come, or has failed. */
export const readyTold = () => told;
export const readyList = () => (list ??= get(kit() || "data/late/index.json").then((j) => {
  files = j.files;
  const l = openList(j);
  for (const x of l) x.ids.forEach((d) => ids.add(d));
  told = true;
  return l;
}).catch((e) => {
  if (e.message !== "missing") list = undefined; // no connection: asked again with the next hand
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
export function give(tree, streets, p) {
  tree.given ??= new Map();
  for (const { steps, ...g } of streets) {
    const key = steps.map((s) => card(p, s)).join(".");
    // One that is there already stays: two hands of one street may each bring other parts of it.
    const old = tree.given.get(key);
    const mine = g.nodes.map((n) => ({ ...n, hands: new Map([...n.hands].map(([c, h]) => [hold(p, c), h])), ...(n.why && { why: new Map([...n.why].map(([c, l]) => [hold(p, c), l.map((a) => ({ ...a, by: Object.fromEntries(Object.entries(a.by).map(([r, m]) => [r, new Map([...m].map(([x, v]) => [hold(p, x), v]))])) }))])) }) }));
    // What another hand of the same street brings along is kept, also where the street itself is there already and has been read.
    for (const n of mine) if (n.why) for (const o of [old?.nodes.find((q) => q.s.join() === n.s.join()), tree.cache.get([key, ...n.s].join("."))]) if (o) o.why = new Map([...(o.why || []), ...n.why]);
    const more = old ? mine.filter((n) => !old.nodes.some((o) => o.s.join() === n.s.join())) : mine;
    if (old && !more.length) continue;
    tree.given.set(key, { ...g, nodes: [...(old?.nodes || []), ...more].sort((a, b) => a.s.length - b.s.length) });
    if (tree.cache.has(key) && tree.cache.get(key).source === "live") for (const n of more) if (!tree.cache.has([key, ...n.s].join("."))) { tree.cache.delete(key); break; } // read again, with what is new
  }
}
