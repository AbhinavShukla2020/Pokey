// Finding hands again: what a hand can be found by, which hands fit, in which order, and all of that in words. Pure functions, no
// page and no storage. hand-list.js draws it, own-hands.js knows the grades.
//
//   entryOf(x, tags)      a hand of My hands (hhparse.js, also the oldest ones) as an entry; `list` with its grades is added later
//   practisedOf(m, tags)  an answer from practice (leaks.flatten) as an entry: one decision of a hand
//   find(entries, f, sort)  [{e, hit}], hit: the decision the hand was found for, or its worst one, or null
//   said(f)               [{k, v, text}] for every part of a filter
//
// A filter is {seat: ["BB"], did: ["call"], ...}: lists, of which one has to fit, and all that are set have to. Missing means any.
import { SEATS, STREETS, counts, readPreKey } from "./model.js";
import { classOf, rank, texture } from "./cards.js";
import { handKind } from "./leaks.js";
import { gradeStored, wrongSize } from "./size-mark.js";
import { situation } from "./skills.js";
import { playersOf } from "./crowd.js";

const DAY = 864e5;
/** Grades that say something went wrong, mildest first. Uncertain, close and ungraded decisions are none of them. */
export const WRONG = ["slip", "inaccuracy", "mistake", "blunder"];
const isWrong = (d) => WRONG.includes(d.grade);
const RANK = { best: 0, good: 0, slip: 0.5, inaccuracy: 1, mistake: 2, blunder: 3 };
const rankOf = (d) => (d.anySize ? 0 : RANK[d.grade] ?? -1); // `anySize`: the bet was right, only its size cannot be judged

/** Everything that can be asked for: {k, name, options: [[value, words, words in the summary]]}. */
export const PARTS = [
  { k: "seat", name: "Your seat", options: ["UTG", "UTG1", "LJ", "HJ", "CO", "BTN", "SB", "BB"].map((s) => [s, s, { BB: "Big blind", SB: "Small blind", BTN: "Button" }[s] || s]) },
  { k: "did", name: "What you did before the flop", options: [["open", "Raised first"], ["call", "Called a raise"], ["3bet", "3-bet"], ["limp", "Limped"], ["check", "Checked"], ["fold", "Folded"]].map(([k, t]) => [k, t, { open: "You raised first", call: "You called a raise", "3bet": "You 3-bet", limp: "You limped", check: "You checked preflop", fold: "You folded preflop" }[k]]) },
  { k: "pot", name: "Pot", options: [["raised", "Single raised"], ["3bet", "3-bet"], ["4bet", "4-bet or more"], ["limped", "Limped"]].map(([k, t]) => [k, t, t + " pot"]) },
  { k: "saw", name: "Players on the flop", options: [[2, "Two"], [3, "Three"], [4, "Four or more"], [0, "No flop"]].map(([k, t]) => [k, t, k ? `${t} on the flop` : t]) },
  { k: "table", name: "Players at the table", options: [["2", "Two"], ["3-5", "3 to 5"], ["6", "Six"], ["7-8", "7 or 8"]].map(([k, t]) => [k, t, `${t} at the table`]) },
  { k: "reached", name: "How far you went", options: STREETS.map((t, s) => [s, t, s ? `To the ${t.toLowerCase()}` : "Over before the flop"]) },
  { k: "grade", name: "How you played it", options: [["right", "Like the solver"], ["slip", "Small slip"], ["inaccuracy", "Inaccuracy"], ["mistake", "Mistake"], ["blunder", "Blunder"], ["close", "Close or uncertain"], ["none", "Not graded"]].map((x) => [...x, x[1]]) },
  { k: "wrong", name: "Where it went wrong", options: STREETS.map((t, s) => [s, t, `Wrong ${s ? `on the ${t.toLowerCase()}` : "before the flop"}`]) },
  { k: "flop", name: "Flop", options: [["rainbow", "Three suits"], ["two", "Two suits"], ["one", "One suit"], ["paired", "Paired"], ["unpaired", "Not paired"], ["linked", "Connected"], ["A", "Ace high"], ["K", "King high"], ["QJ", "Queen or jack high"], ["low", "Ten high or lower"]].map(([k, t]) => [k, t, k === "linked" || k === "paired" ? t + " flop" : k === "unpaired" ? "Unpaired flop" : k.length > 2 && k !== "low" ? `${t} on the flop` : t]) },
  { k: "kind", name: "Kind of starting hand", options: [["pair", "Pairs"], ["ace", "Suited aces"], ["acex", "Offsuit aces"], ["broad", "Broadways"], ["conn", "Suited connectors"], ["other", "Others"]].map(([k, t]) => [k, t, k === "other" ? "Other starting hands" : t]) },
  { k: "from", name: "Where the hand is from", options: [["entered", "Entered by you"], ["uploaded", "From a poker site"], ["bots", "Against bots"], ["practised", "Practice and Play"]].map(([k, t]) => [k, t, t]) },
];
const PART = Object.fromEntries(PARTS.map((p) => [p.k, p]));
/** Kinds of flops that ask different things: suits, pairs, cards close together, the highest card. */
const FLOP_ASKS = [["rainbow", "two", "one"], ["paired", "unpaired"], ["linked"], ["A", "K", "QJ", "low"]];

export const SORTS = [["new", "Newest first"], ["old", "Oldest first"], ["cost", "Costliest first"], ["pot", "Biggest pot"], ["lost", "Most lost"]];
export const TIMES = [[7, "Last 7 days"], [30, "Last 30 days"], [90, "Last 90 days"]];

/* ---------- one hand ---------- */

const KINDS = { "big pairs": "pair", "middle pairs": "pair", "small pairs": "pair", "suited aces": "ace", "offsuit aces": "acex", "suited broadways": "broad", "offsuit broadways": "broad", "suited connectors": "conn" };
const flopKinds = (board) => {
  if (!(board?.length >= 3)) return [];
  const flop = board.slice(0, 3);
  const t = texture(flop);
  const top = Math.max(...flop.map(rank));
  return [t.includes("monotone") ? "one" : t.includes("two-tone") ? "two" : "rainbow", t.includes("paired") || t.includes("three of a kind on the board") ? "paired" : "unpaired", ...(t.includes("connected") ? ["linked"] : []), top === 12 ? "A" : top === 11 ? "K" : top >= 9 ? "QJ" : "low"];
};
const cardsOf = (cards) => (Array.isArray(cards) && cards.length === 2 ? { cls: classOf(...cards), kind: KINDS[handKind({ s: 0, c: cards })] || "other" } : { cls: -1, kind: null });
const tableOf = (n) => (!(n >= 2) ? null : n === 2 ? "2" : n < 6 ? "3-5" : n === 6 ? "6" : "7-8");

/** Everything in the middle at the end, in bb. */
function potOf(x) {
  let all = 0;
  const bets = new Map();
  for (const p of x.posts || []) p.dead ? (all += p.x) : bets.set(p.p, (bets.get(p.p) || 0) + p.x);
  let street = 0;
  const take = () => { bets.forEach((v) => (all += v)); bets.clear(); };
  for (const a of x.acts) {
    if (a.s !== street) take(), (street = a.s);
    if (typeof a.to === "number") bets.set(a.p, Math.max(a.to, bets.get(a.p) || 0));
  }
  // What nobody called goes back.
  const last = [...bets.values()].sort((p, q) => q - p);
  take();
  return all - (last.length ? last[0] - (last[1] || 0) : 0);
}

export function entryOf(x, tags = []) {
  const acts = Array.isArray(x.acts) ? x.acts : [];
  const board = Array.isArray(x.board) ? x.board : [];
  const pre = acts.filter((a) => a.s === 0);
  const did = new Set();
  let raises = 0;
  let limps = 0;
  for (const a of pre) {
    if (a.p === x.hero) did.add(a.t === "r" || a.t === "b" ? (raises ? (raises === 1 ? "3bet" : "4bet") : "open") : a.t === "c" ? (raises ? "call" : "limp") : a.t === "x" ? "check" : "fold");
    if (a.t === "r" || a.t === "b") raises++;
    else if (a.t === "c" && !raises) limps++;
  }
  const left = acts.find((a) => a.p === x.hero && a.t === "f");
  return {
    key: x.site + x.id, x, from: x.site === "Entered by you" ? "entered" : x.site === "Against bots" ? "bots" : "uploaded", when: x.when || 0, seat: SEATS[x.n]?.[x.hero] || null, table: tableOf(x.n),
    did: [...did], pot: raises ? ["raised", "3bet"][raises - 1] || "4bet" : limps ? "limped" : null, saw: board.length < 3 ? 0 : x.n - pre.filter((a) => a.t === "f").length,
    reached: Math.min(left ? left.s : 3, Math.max(0, board.length - 2)), ...cardsOf(x.cards), flop: flopKinds(board), size: potOf({ ...x, acts }), net: typeof x.net === "number" ? x.net : null, tags, list: null,
  };
}

const TITLE = [[/[45]-?bet/i, "4bet"], [/3-?bet/i, "3bet"], [/limp/i, "limped"], [/raise|single/i, "raised"]];
/** The key of a practice answer among the hands here. */
export const practiceKey = (m) => `practice-${m.t}-${(m.c || []).join("-")}`;
export function practisedOf(m, tags = []) {
  const s = m.s || 0;
  const at = situation(m);
  const act = m.x[m.a];
  const line = s ? null : readPreKey(m.k);
  const raises = line ? line.line.filter((t) => t[0] === "r" || t[0] === "a").length : 0;
  const up = act.t === "r" || act.t === "b";
  const did = s || !line ? [] : [up ? (raises ? (raises === 1 ? "3bet" : "4bet") : "open") : act.t === "c" ? (raises ? "call" : "limp") : act.t === "x" ? "check" : "fold"];
  const all = raises + (up ? 1 : 0);
  const saw = s ? playersOf(m).n : null;
  return {
    key: practiceKey(m), m, from: "practised", when: m.t || 0, seat: m.p || null, table: line ? tableOf(line.players) : null, did,
    pot: s ? (["raised", "3bet", "4bet", "limped"].includes(at.pot) ? at.pot : TITLE.find(([re]) => re.test(String(m.n || "").replace(/^[^,]*,/, "")))?.[1] || null)
      : line ? (all ? ["raised", "3bet"][all - 1] || "4bet" : line.line.includes("c") || act.t === "c" ? "limped" : null) : null,
    saw: s ? Math.min(saw, 8) : null, reached: s, ...cardsOf(m.c), flop: flopKinds(m.b), size: typeof m.pot === "number" ? m.pot : 0, net: null, tags,
    list: m.guess ? [] : [{ at: 0, street: s, grade: m.g, loss: typeof m.l === "number" ? m.l : null, ...(wrongSize(gradeStored(m)) && { wrongSize: true }) }],
  };
}

/* ---------- which hands fit ---------- */

/** Does a decision say anything about the player? */
export const judged = (d) => counts(d.grade) || !!d.anySize;
/** One word for a whole hand: "right", a grade of WRONG, "close" (nothing but uncertain or close decisions) or "none". */
export function verdictOf(list) {
  if (!list?.length) return "none";
  const w = worstOf(list);
  return !judged(w) ? "close" : isWrong(w) ? w.grade : "right";
}
/** As worst() in own-hands.js: the worst grade, then the dearest, then the earliest. */
const worstOf = (list) => [...list].sort((a, b) => rankOf(b) - rankOf(a) || (b.loss || 0) - (a.loss || 0) || a.at - b.at)[0] || null;
const dearest = (list) => [...list].sort((a, b) => (b.loss || 0) - (a.loss || 0) || rankOf(b) - rankOf(a) || a.at - b.at)[0] || null;

const has = (l) => Array.isArray(l) && l.length > 0;
/** Does it take the grades to answer this? They come later than the hands. */
export const needsGrades = (f, sort) => has(f.grade) || has(f.wrong) || sort === "cost";
export const isEmpty = (f) => !said(f).length;
const midnight = (t, add = 0) => {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(t || "");
  return m ? new Date(+m[1], m[2] - 1, +m[3] + add).getTime() : null;
};

/** Everything but the grades. */
export function fits(e, f, now = Date.now()) {
  if (!(has(f.from) ? f.from.includes(e.from) : e.from !== "practised")) return false; // answers from practice only when asked for
  for (const k of ["seat", "pot", "table", "reached", "kind"]) if (has(f[k]) && !f[k].includes(e[k])) return false;
  if (has(f.did) && !f.did.some((d) => e.did.includes(d) || (d === "3bet" && e.did.includes("4bet")))) return false;
  if (has(f.saw) && !f.saw.some((n) => e.saw !== null && (n === 4 ? e.saw >= 4 : e.saw === n))) return false;
  if (has(f.flop) && !FLOP_ASKS.every((ask) => ((want) => !want.length || want.some((k) => e.flop.includes(k)))(ask.filter((k) => f.flop.includes(k))))) return false;
  if (has(f.tags) && !f.tags.some((t) => e.tags.some((y) => sameTag(t, y)))) return false;
  if (f.hands && !handsIn(f.hands)?.has(e.cls)) return false;
  if (f.days && !(e.when > now - f.days * DAY)) return false;
  const [after, before] = [midnight(f.after), midnight(f.before, 1)];
  return !((after !== null && !(e.when >= after)) || (before !== null && !(e.when > 0 && e.when < before)));
}
/** The decision a hand is shown with, or undefined when its grades do not fit. A street and a grade have to meet in one decision. */
export function hitOf(e, f, dear = false) {
  const list = e.list || [];
  const pick = dear ? dearest : worstOf;
  const wrong = list.filter(isWrong);
  if (!has(f.grade) && !has(f.wrong)) return wrong.length ? pick(wrong) : worstOf(list);
  const bad = has(f.grade) ? f.grade.filter((g) => WRONG.includes(g)) : WRONG;
  const hits = wrong.filter((d) => bad.includes(d.grade) && (!has(f.wrong) || f.wrong.includes(d.street)));
  if (hits.length) return pick(hits);
  if (has(f.wrong) || !e.list) return undefined;
  const v = verdictOf(list);
  return !WRONG.includes(v) && f.grade.includes(v) ? worstOf(list) : undefined;
}
const cost = (h) => (h && isWrong(h) ? (h.loss > 0 ? 10 + h.loss : rankOf(h)) : 0); // one without a price comes after all that have one
const ORDER = {
  new: (a, b) => b.e.when - a.e.when,
  old: (a, b) => (a.e.when || Infinity) - (b.e.when || Infinity) || 0,
  cost: (a, b) => cost(b.hit) - cost(a.hit) || b.e.when - a.e.when,
  pot: (a, b) => b.e.size - a.e.size || b.e.when - a.e.when,
  lost: (a, b) => (a.e.net ?? Infinity) - (b.e.net ?? Infinity) || b.e.when - a.e.when,
};
export function find(entries, f = {}, sort = "new", now = Date.now()) {
  const out = [];
  for (const e of entries) {
    if (!fits(e, f, now)) continue;
    const hit = hitOf(e, f, sort === "cost");
    if (hit !== undefined) out.push({ e, hit });
  }
  const by = ORDER[sort] || ORDER.new;
  return out.sort((a, b) => by(a, b) || 0);
}

/* ---------- starting hands ---------- */

const R = "23456789TJQKA";
const read = new Map(); // text to its set, since every hand asks for it
/** "AK, 77+, A5s-A2s" to the numbers of those starting hands (classOf), or null when a part is no hand. "10" is a ten. */
export function handsIn(text) {
  const t = String(text || "").trim();
  if (!read.has(t)) {
    if (read.size > 50) read.clear();
    read.set(t, parse(t));
  }
  return read.get(t);
}
function parse(text) {
  const out = new Set();
  const all = text.replace(/10/g, "T").replace(/\s*off-?\s?suit(ed)?/gi, "o").replace(/\s*suited/gi, "s").replace(/\s*-\s*/g, "-").split(/[\s,;]+/).filter(Boolean);
  const one = (s) => {
    const m = /^([2-9TJQKA])([2-9TJQKA])([so]?)$/i.exec(s);
    if (!m) return null;
    const [a, b] = [R.indexOf(m[1].toUpperCase()), R.indexOf(m[2].toUpperCase())];
    return a === b ? (m[3] ? null : [a, a, ""]) : [Math.max(a, b), Math.min(a, b), m[3].toLowerCase()];
  };
  const put = (hi, lo, k) => {
    if (hi === lo || k !== "o") out.add(hi * 13 + lo);
    if (hi !== lo && k !== "s") out.add(lo * 13 + hi);
  };
  for (const s of all) {
    const [from, to, more] = s.replace(/\+$/, "").split("-").map(one);
    if (!from || to === null || more !== undefined || (to && (s.endsWith("+") || to[2] !== from[2]))) return null;
    const pair = from[0] === from[1];
    if (s.endsWith("+")) for (let r = from[1]; r < (pair ? 13 : from[0]); r++) put(pair ? r : from[0], r, from[2]);
    else if (!to) put(...from);
    else {
      const gap = from[0] - from[1];
      if ((to[0] !== from[0] || pair || to[0] === to[1]) && to[0] - to[1] !== gap) return null;
      for (let r = Math.min(from[1], to[1]); r <= Math.max(from[1], to[1]); r++) put(to[0] === from[0] ? from[0] : r + gap, r, from[2]);
    }
  }
  return out.size ? out : null;
}

/* ---------- tags ---------- */

export const TAG_MOST = 24; // letters in a tag
export const TAGS_MOST = 8; // tags on a hand
export const SUGGESTED = ["Look again", "Tough spot", "Big pot", "Bluff", "Tilted"];
export const tidyTag = (t) => [...String(t ?? "").replace(/[\s\u0000-\u001f\u007f]+/g, " ").trim()].slice(0, TAG_MOST).join("").trim();
export const sameTag = (a, b) => a.toLowerCase() === b.toLowerCase();
/** Without doubles, empty ones and what no tag can be. */
export function tidyTags(list) {
  const out = [];
  for (const t of Array.isArray(list) ? list : []) {
    const y = typeof t === "string" ? tidyTag(t) : "";
    if (y && !out.some((z) => sameTag(y, z))) out.push(y);
  }
  return out.slice(0, TAGS_MOST);
}

/* ---------- in words ---------- */

const date = (t) => new Date(midnight(t)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
/** Every part of a filter that is set, in words. All three kinds of mistakes together are "Any mistake". */
export function said(f) {
  const out = [];
  for (const p of PARTS) {
    const on = has(f[p.k]) ? f[p.k] : [];
    const any = p.k === "grade" && WRONG.every((g) => on.includes(g));
    if (any) out.push({ k: p.k, v: WRONG, text: "Any mistake" });
    for (const o of p.options) if (on.includes(o[0]) && !(any && WRONG.includes(o[0]))) out.push({ k: p.k, v: [o[0]], text: o[2] });
  }
  if (f.hands && handsIn(f.hands)) out.push({ k: "hands", text: String(f.hands).trim() });
  for (const t of f.tags || []) out.push({ k: "tags", v: [t], text: `Tag: ${t}` });
  if (f.days) out.push({ k: "days", text: TIMES.find(([d]) => d === f.days)?.[1] || `Last ${f.days} days` });
  if (midnight(f.after) !== null) out.push({ k: "after", text: `From ${date(f.after)}` });
  if (midnight(f.before) !== null) out.push({ k: "before", text: `Until ${date(f.before)}` });
  return out;
}
/** The filter without one part of said(). */
export function without(f, x) {
  const { [x.k]: old, ...rest } = f;
  const left = x.v ? old.filter((v) => !x.v.includes(v)) : [];
  return left.length ? { ...rest, [x.k]: left } : rest;
}
/** One value of a part on or off. */
export function flip(f, k, v) {
  const old = f[k] || [];
  return old.includes(v) ? without(f, { k, v: [v] }) : { ...f, [k]: [...old, v] };
}

/* ---------- like spots ---------- */

/** Drills with spots like this decision of an entry, the best one first. `at` as in its list; without one the first decision counts. */
export function drillsOf(e, hit) {
  if (e.m) return [e.m.d, DRILL(e.m)].filter(Boolean);
  const x = e.x;
  const i = hit ? hit.at : x.acts.findIndex((a) => a.p === x.hero);
  const a = x.acts[i];
  if (!a) return [];
  const before = x.acts.slice(0, i);
  const street = before.filter((b) => b.s === a.s);
  const up = (b) => b.t === "r" || b.t === "b";
  const raises = before.filter((b) => b.s === 0 && up(b)).length;
  if (a.s === 0) {
    const blind = x.hero === (x.n === 2 ? 0 : 1);
    return !raises ? [before.some((b) => b.t === "c") ? "limpers" : "open"] : [raises === 1 ? (blind ? "bb-defend" : "vs-open") : raises === 2 ? "vs-3bet" : "vs-4bet"];
  }
  const face = street.some(up);
  if (x.n - before.filter((b) => b.t === "f").length > 2) return [a.s > 1 ? "mw-late" : face ? "mw-face" : "mw-bet"];
  const bet = (k) => before.some((b) => b.s === k && up(b));
  const raiser = before.filter((b) => b.s === 0 && up(b)).pop()?.p === x.hero;
  // Without a bet the drills ask the one who raised before the flop, and on the turn the one who bet the flop.
  const base = face ? ["", "vs-cbet", "turn-defence", "river-call"][a.s] : a.s === 1 ? raiser && (street.length ? "cbet-ip" : "cbet-oop") : a.s === 3 ? "river-bet" : before.some((b) => b.s === 1 && b.p === x.hero && up(b)) && "turn-barrel";
  const quiet = a.s === 2 && !face && !bet(1);
  return [...(raises > 1 && a.s < 3 ? [raises === 2 ? "3bet-pots" : "4bet-pots"] : []), ...(face && a.s === 1 && street.filter(up).length > 1 ? ["vs-raise"] : []), ...(quiet ? ["turn-probe"] : []), ...(base ? [base] : [])];
}
const DRILL = (m) => {
  const s = situation(m);
  if (!s.street) return { open: "open", bb: "bb-defend", vsopen: "vs-open", squeeze: "squeeze", limpers: "limpers", vs3bet: "vs-3bet", vs4bet: "vs-4bet" }[s.spot];
  if (s.pot === "multi") return s.street > 1 ? "mw-late" : s.act === "face" ? "mw-face" : "mw-bet";
  return { bet: ["", "cbet-ip", "turn-barrel", "river-bet"], face: ["", "vs-cbet", "turn-defence", "river-call"] }[s.act][s.street];
};
/** The kind of drill most of these hands point to, best first. */
export function drillsFor(found) {
  const n = new Map();
  for (const { e, hit } of found) for (const [i, id] of drillsOf(e, hit).entries()) n.set(id, (n.get(id) || 0) + 1 / (i + 1));
  return [...n].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
