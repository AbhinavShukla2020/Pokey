// Which question on a flop comes next: chosen by what habits get wrong (bot/eval/CHOOSING-FLOPS.md). Pure: no page, no solve, no grade. It is given the marks of hands that have some.
//
//   typeOf(look, cards, board)   -> what a question is, for who goes by habit: the kind of hand and which plays are right and wrong ("mid+draw:c1r0"), or null where nothing is graded wrong
//   rightBy(type)                -> for each habit of HABITS whether it is right there: true, false, or null without a grade
//   weigh(supply, opt)           -> how often each type should come, so that no habit gets through: {type: share}
//   nextType(list, opt)          -> one of [{t, w}] to look for next: by its share, seldom a lesson that came just now
import { sight } from "./habits.js";

/** Ways to play a flop that go by the hand alone. `s`: {made, draw}, see kindOfHand(). */
const top = (s) => s.made >= 3;
const pair = (s) => s.made >= 2;
export const HABITS = {
  own: [
    { id: "always bets", play: () => "raise" },
    { id: "always checks", play: () => "check" },
    { id: "bets any pair", play: (s) => (pair(s) ? "raise" : "check") },
    { id: "bets top pair", play: (s) => (top(s) ? "raise" : "check") },
    { id: "bets top pair and draws", play: (s) => (top(s) || s.draw ? "raise" : "check") },
    { id: "checks only the middle", play: (s) => (top(s) || !pair(s) ? "raise" : "check") },
  ],
  facing: [
    { id: "calls with a pair", play: (s) => (pair(s) ? "call" : "fold") },
    { id: "calls with a pair or a draw", play: (s) => (pair(s) || s.draw ? "call" : "fold") },
    { id: "the same, and raises only the best", play: (s) => (s.made >= 5 ? "raise" : pair(s) || s.draw ? "call" : "fold") },
    { id: "plays only top pair", play: (s) => (s.made >= 4 ? "raise" : top(s) ? "call" : "fold") },
    { id: "always folds", play: () => "fold" },
    { id: "always calls", play: () => "call" },
    { id: "always raises", play: () => "raise" },
  ],
};
const MADE = ["air", "ace", "pair", "top", "two", "best"];
const SHORT = { fold: "f", check: "x", call: "c", raise: "r" };
const LONG = { f: "fold", x: "check", c: "call", r: "raise" };
export function typeOf(look, cards, board) {
  const marks = Object.entries(look.marks);
  if (!look.clear || !marks.some(([, m]) => m === false)) return null;
  const s = sight(cards, board);
  const made = s.sure ? 5 : s.two ? 4 : s.top ? 3 : s.pair ? 2 : s.ace ? 1 : 0;
  return `${MADE[made]}${s.draw ? "+draw" : s.thin ? "+gut" : ""}:${marks.map(([k, m]) => SHORT[k] + (m === null ? "?" : +m)).sort().join("")}`;
}
/** The type again in parts: {made, draw, marks, facing, best: kinds that are right}. */
export function readType(t) {
  const [hand, code] = t.split(":");
  const [made, draw] = hand.split("+");
  const marks = Object.fromEntries(code.match(/../g).map(([k, m]) => [LONG[k], m === "?" ? null : m === "1"]));
  return { made: MADE.indexOf(made), draw: !!draw, marks, facing: "fold" in marks, best: Object.keys(marks).filter((k) => marks[k]) };
}
export function rightBy(t) {
  const x = readType(t);
  return HABITS[x.facing ? "facing" : "own"].map((h) => x.marks[h.play(x)] ?? null);
}
/** How often a habit may be right at the most, by level, and how the questions are weighed for it (weigh). Level 2, 3 and Hard. */
export const AIMS = [{ most: 0.52, easy: 0.2, few: 10 }, { most: 0.49, lure: 1.1, easy: 0.2, few: 10 }, { most: 0.45, lure: 1.25, easy: 0.12 }];
/** What one learns from it: this kind of hand, and what is right with it. */
export const lessonOf = (t) => `${t.split(":")[0]} ${readType(t).best[0]}`;

/** What a type counts for each play of it without a grade: who chooses that one hears nothing. */
const OPEN = 0.3;
/** The most that one lesson may take, and how many times the hands of a type may come in 600 questions, if there are so few. */
const LESSON = 0.12;
const TURNS = 1.5;
/**
 * supply: {type: how many different hands}. Types that are common come more often than rare ones (by the square root), until some habit is right more often than `most`: then what it gets right comes less.
 * `lure`: how much more a type counts for each habit that gets it wrong. Decisions with and without a bet to call are weighed apart; `own` is the share of those without. `easy`: what a type counts that everybody gets right who looks at the cards at all; some have to come, or the opposite of the looks would win.
 * `asked`: over how many questions. `least`: a side with fewer hands than this is left out, or, from `few` hands on, comes as often as each of them once in so many questions.
 */
export function weigh(supply, { most = 0.56, own = 0.16, lure = 1, easy = 0.35, asked = 600, least = 60, few = Infinity } = {}) {
  const all = Object.keys(supply).map((t) => ({ t, n: supply[t], right: rightBy(t), facing: readType(t).facing, lesson: lessonOf(t) }));
  const out = {};
  const sides = [false, true].map((f) => all.filter((x) => x.facing === f));
  const count = sides.map((l) => l.reduce((a, x) => a + x.n, 0));
  const enough = count.map((n) => n >= Math.min(least, few));
  const mine = count[0] < least ? Math.min(own, count[0] / asked) : own;
  for (const [i, l] of sides.entries()) {
    if (!enough[i]) continue;
    const part = enough[1 - i] ? (i ? 1 - mine : mine) : 1;
    const base = l.map((x) => Math.sqrt(Math.min(x.n, 900)) * lure ** x.right.filter((r) => r === false).length * (x.right.some((r, h) => r === false && !HABITS[i ? "facing" : "own"][h].id.startsWith("always")) ? 1 : easy) * OPEN ** (x.t.split("?").length - 1));
    const push = HABITS[i ? "facing" : "own"].map(() => 0);
    let q = [];
    for (let go = 0; go < 1500; go++) {
      q = norm(l.map((x, k) => base[k] * Math.exp(-x.right.reduce((a, r, h) => a + (r ? push[h] : 0), 0))));
      // Neither the same lesson again and again nor the same few hands.
      for (let k = 0; k < 6; k++) {
        const by = {};
        l.forEach((x, j) => (by[x.lesson] = (by[x.lesson] || 0) + q[j]));
        q = norm(l.map((x, j) => Math.min(q[j] * Math.min(1, LESSON / by[x.lesson]), (TURNS * x.n) / (asked * part))));
      }
      let over = 0;
      push.forEach((_, h) => {
        const [yes, no] = [true, false].map((r) => l.reduce((a, x, j) => a + (x.right[h] === r ? q[j] : 0), 0));
        const much = yes / (yes + no || 1) - most;
        push[h] = Math.max(0, push[h] + 0.3 * much);
        over = Math.max(over, much);
      });
      if (over < 0.002 && go > 50) break;
    }
    l.forEach((x, j) => (out[x.t] = part * q[j]));
  }
  return out;
}
const norm = (w) => ((s) => w.map((x) => x / s))(w.reduce((a, b) => a + b, 0) || 1);

/** How many of the last questions count for what a habit got right lately, and how hard a habit that is right too often is pushed back. */
const LATELY = 40;
const PUSH = 9;
/** What each habit got right of the last questions with (`facing`) or without a bet to answer, or null where there were fewer than `least`. Four more at `most` count with them, so that the first few do not say too much. */
function gotRight(past, facing, least, most) {
  const l = past.slice(-LATELY).filter((t) => readType(t).facing === facing).map(rightBy);
  return l.length < least ? null : HABITS[facing ? "facing" : "own"].map((_, h) => ((m) => (m.filter((r) => r[h]).length + 4 * most) / (m.length + 4))(l.filter((r) => r[h] !== null))); // a play without a grade is neither
}
/** Does a habit get through on Hard by now? `tries`: of the last kinds of hands that were looked for, was there one left (1) or not (0)? Only where many were not: a habit has a lucky run now and then. */
export const getsThrough = (past, tries, most) => tries.length >= 20 && tries.filter((x) => !x).length >= 0.3 * tries.length && [false, true].some((f) => gotRight(past, f, 30, most)?.some((x) => x > most + 0.1));
/**
 * `past`: types that came, the latest last. `tend`: the play this player makes too often. `most`: how often a habit may be right at the most; the weights are set for that, but what cannot be dealt just now bends them, so what really came is
 * held against it: a habit that got through more often than that lately meets the hands it gets wrong.
 */
export function nextType(list, { past = [], tend, most, rnd = Math.random } = {}) {
  const now = past.slice(-8).map(lessonOf);
  const over = [false, true].map((facing) => (most ? gotRight(past, facing, 6, most)?.map((x) => Math.max(0, x - most + 0.03)) : null));
  const back = (t) => ((o) => (o ? Math.exp(-PUSH * rightBy(t).reduce((a, r, h) => a + (r ? o[h] : 0), 0)) : 1))(over[+readType(t).facing]);
  const w = list.map(({ t, w: x }) => x * back(t) * (now.slice(-2).includes(lessonOf(t)) ? 0.15 : now.includes(lessonOf(t)) ? 0.75 : 1) * (tend && readType(t).marks[tend] === false ? 1.5 : 1));
  let x = rnd() * w.reduce((a, b) => a + b, 0);
  return list[w.findIndex((y) => (x -= y) < 0)]?.t ?? null;
}

/** In how many of its questions the best habit may be right in a pot that is dealt; how many graded flops it needs; and up to what share of a pot's questions a kind of them is a small one. */
export const FAIR = 0.65;
export const ENOUGH = 4;
export const SMALL = 0.25;
/**
 * {pot: {flops, own, facing, share, out, without}} for each pot with graded flops ("co-sb3"). `own`, `facing`: the most that one habit gets right there without and with a bet to answer, on the level where that is worst; `share`: how many of the pot's
 * questions have none, at the most. `book`: {types: [[type, a weight per level]], flops: {flop + seat: letters}}, as in data/flop-choice.json. A kind of question comes as often in a pot as the pot has flops for it.
 *   without   "own" or "facing": this small kind of question is not asked there, because one habit gets nearly all of it. The rest of the pot is judged by itself: first to act in 3-bet pots there are only one or two kinds of hand.
 *   out       the pot is not dealt: too few flops, or a habit gets through in the rest
 */
export function fairIn(book) {
  const letter = book.types.map((_, i) => String.fromCharCode(i + (i < 57 ? 35 : 36)));
  const pots = new Map(); // pot -> how many flops have each type
  const boards = new Map();
  const all = book.types.map(() => 0);
  for (const [flop, has] of Object.entries(book.flops)) {
    const pot = flop.replace(/-[^-]*$/, "");
    if (!pots.has(pot)) pots.set(pot, book.types.map(() => 0)), boards.set(pot, new Set());
    boards.get(pot).add(flop.slice(0, -1)); // without the seat
    letter.forEach((l, i) => has.includes(l) && (pots.get(pot)[i]++, all[i]++));
  }
  const out = {};
  for (const [pot, n] of pots) {
    const x = (out[pot] = { flops: boards.get(pot).size, own: 0, facing: 0, share: 0 });
    const most = { own: 0, facing: 0 };
    for (let lv = 1; lv < book.types[0].length; lv++) {
      const l = book.types.map(([t, ...w], i) => ({ facing: readType(t).facing, w: n[i] ? (w[lv - 1] * n[i]) / all[i] : 0, right: rightBy(t) })).filter((y) => y.w > 0);
      const every = l.reduce((a, y) => a + y.w, 0) || 1;
      for (const side of ["own", "facing"]) {
        const mine = l.filter((y) => y.facing === (side === "facing"));
        const share = mine.reduce((a, y) => a + y.w, 0) / every;
        most[side] = Math.max(most[side], share);
        HABITS[side].forEach((_, h) => {
          const of = mine.filter((y) => y.right[h] !== null);
          const sum = of.reduce((a, y) => a + y.w, 0);
          if (sum) x[side] = Math.max(x[side], of.reduce((a, y) => a + (y.right[h] ? y.w : 0), 0) / sum);
        });
      }
    }
    x.share = most.own;
    const bad = ["own", "facing"].filter((side) => x[side] > FAIR);
    const small = bad.find((side) => most[side] <= SMALL);
    x.without = small || null;
    x.out = x.flops < ENOUGH || bad.some((side) => side !== small);
  }
  return out;
}
