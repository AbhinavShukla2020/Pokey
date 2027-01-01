// Is the reason in plain words true in a pot with three or more players (web/js/plain-multi.js)? Each sentence must fit one kind here, and each
// kind is worked out again: hands are dealt to everybody at once from the ranges of the solution, bets are followed through it player by
// player. A sentence that fits no kind is "unknown" and counts as false, and so does a percent sign or a word the player may not know.
// Called by multi-claims.mjs for every choice of every decision.
import { cards as C, load, model as M } from "./app.mjs";
import { oftenSaid, BANNED, SIZE, WRONG, cardsSaid, flushSaid, lured, sizeWrong, calledWrong, fineFault, sentences, unbeaten, verdictFault, voiceFault } from "./plain-claims.mjs";

const { strength } = await load("dealer.js");
const sum = (l) => l.reduce((a, b) => a + b, 0);
const W = (l) => sum(l.map((x) => x[1]));
const kind = (a) => (M.isAggro(a) ? "r" : a.t);
const own = (d) => C.read(d.hero.cards, d.board);
const drawOf = (d) => own(d).draws.find((x) => x.k !== "backdoor")?.k;
const TIMES = { "one time in twenty": 0.05, "one time in ten": 0.1, "one time in eight": 0.125, "one time in six": 1 / 6, "one time in five": 0.2, "one time in four": 0.25, "three times in ten": 0.3, "one time in three": 1 / 3, "two times in five": 0.4, "half the time": 0.5 };
const NUM = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
/** "a little more than one time in five": is it x? */
const timesOk = (text, x) => {
  const m = /^(about|a little more than|a little less than) (.*)$/.exec(text);
  const y = m && TIMES[m[2]];
  return !!y && Math.abs(x - y) < 0.045 && (m[1] === "about" ? Math.abs(x / y - 1) < 0.07 : m[1] === "a little more than" ? x > y : x < y);
};

/** What stands on the table now, by dealing a hand to every opponent at once: how often the player's is best, and somebody holds top pair or better. */
function now(d, rnd, n = 6000) {
  const v = d.multi.node;
  const seen = new Set([...d.hero.cards, ...d.board]);
  const me = strength([...d.hero.cards, ...d.board]);
  const foes = v.live.filter((q) => q !== v.p).map((q) => {
    const l = [];
    let [t, less, more] = [0, 0, 0];
    v.reach[q].forEach((w, c) => {
      if (w <= 0 || C.COMBOS[c].some((x) => seen.has(x))) return;
      const s = strength([...C.COMBOS[c], ...d.board]);
      l.push([c, (t += w), s, C.read(C.COMBOS[c], d.board).group >= 4, C.read(C.COMBOS[c], d.board).group >= 2]);
      s < me ? (less += w) : s > me && (more += w);
    });
    return { l, t, less: less / t, more: more / t };
  });
  let [best, top, all, paired] = [0, 0, 0, 0];
  for (let k = 0; k < 20 * n && all < n; k++) {
    const used = new Set();
    let [ok, beaten, good, pair] = [true, false, false, false];
    for (const { l, t } of foes) {
      const x = rnd() * t;
      let [a, b] = [0, l.length - 1];
      while (a < b) { const m = (a + b) >> 1; l[m][1] < x ? (a = m + 1) : (b = m); }
      const [c, , s, g, two] = l[a];
      if (C.COMBOS[c].some((y) => used.has(y))) { ok = false; break; }
      C.COMBOS[c].forEach((y) => used.add(y));
      beaten ||= s > me;
      good ||= g;
      pair ||= two;
    }
    if (ok) all++, (best += +!beaten), (top += +good), (paired += +pair);
  }
  return { best: best / all, top: top / all, pair: paired / all, foes };
}
/** A bet or raise followed through the stored line, everybody folding in turn: how often all do, and what the first to go on holds. */
export function met(d, i) {
  const v = d.multi.node;
  const seen = [...d.hero.cards, ...d.board];
  const me = strength(seen);
  let [left, less, more, on, n, over, gone] = [1, 0, 0, 0, 0, 0, 0];
  for (let p = [...v.path, i]; ; n++) {
    const x = v.from.node(v.k, p);
    if (!x || x.p === v.p) break;
    const f = x.acts.findIndex((a) => a.t === "f");
    if (f < 0) return null;
    let [all, stay, a, b] = [0, 0, 0, 0];
    for (const [c, h] of x.hands) {
      if (C.COMBOS[c].some((y) => seen.includes(y))) continue;
      const w = x.reach[x.p][c];
      const s = strength([...C.COMBOS[c], ...d.board]);
      all += w, (stay += w * (1 - h.freq[f]));
      if (s < me) a += w * (1 - h.freq[f]);
      if (s > me) b += w * (1 - h.freq[f]);
    }
    for (const [c, h] of x.hands) if (!C.COMBOS[c].some((y) => seen.includes(y)) && strength([...C.COMBOS[c], ...d.board]) > me) (over += (left * x.reach[x.p][c]) / all), (gone += (left * x.reach[x.p][c] * h.freq[f]) / all);
    on += left * (stay / all), (less += left * (a / all)), (more += left * (b / all));
    left *= 1 - stay / all;
    p = [...p, f];
  }
  const foes = v.live.filter((q) => q !== v.p);
  return { all: n === foes.length ? left : null, less: less / on, more: more / on, gone: gone / over };
}
/** How often somebody goes on after a bet when only these cards of the player's are known. */
export function goOn(d, i, known) {
  const v = d.multi.node;
  let left = 1;
  for (let p = [...v.path, i]; ;) {
    const x = v.from.node(v.k, p);
    if (!x || x.p === v.p) return 1 - left;
    const f = x.acts.findIndex((a) => a.t === "f");
    let [all, out] = [0, 0];
    for (const [c, h] of x.hands) if (!C.COMBOS[c].some((y) => known.includes(y) || d.board.includes(y))) (all += x.reach[x.p][c]), (out += x.reach[x.p][c] * h.freq[f]);
    left *= out / all;
    p = [...p, f];
  }
}
/** The hands of whoever bet or raised last on this street. */
function lastUp(d) {
  const v = d.multi.node;
  let last = null;
  v.path.forEach((a, j) => { const u = v.from.node(v.k, v.path.slice(0, j)); if (M.isAggro(u.acts[a])) last = { name: v.from.names[u.p], q: u.p, t: u.acts[a].t }; });
  const l = [...v.reach[last.q]].map((w, c) => [c, w]).filter(([c, w]) => w > 0 && !C.COMBOS[c].some((y) => [...d.hero.cards, ...d.board].includes(y)));
  return { ...last, l };
}
/** Who called the last bet on this street, and how much of a list beats the player. */
function callers(d) {
  const v = d.multi.node;
  let out = [];
  v.path.forEach((a, j) => { const u = v.from.node(v.k, v.path.slice(0, j)); if (M.isAggro(u.acts[a])) out = []; else if (u.acts[a].t === "c") out.push(u.p); });
  return out;
}
function beats(d, list) {
  const seen = [...d.hero.cards, ...d.board];
  const me = strength(seen);
  const l = list.filter(([c, w]) => w > 0 && !C.COMBOS[c].some((y) => seen.includes(y)));
  return W(l.filter(([c]) => strength([...C.COMBOS[c], ...d.board]) > me)) / W(l);
}
const ups = (d) => d.multi.node.path.filter((a, j) => M.isAggro(d.multi.node.from.node(d.multi.node.k, d.multi.node.path.slice(0, j)).acts[a])).length;
/** Too close to the price for a dealt figure to say which side of it the hand is on; a river against one or two is counted. */
const near = (d) => Math.abs(d.multi.hand.eq - M.price(d).need) <= (d.board.length === 5 && d.multi.node.live.length < 4 ? 0.01 : 0.02);
const RANKS = ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
/** A fold because the hand wins much less often than the price asks. */
const farOff = (t, d) => t.pay > 0 && does(d) === "f" && t.eq[0] < 0.65 * t.need + 3 * t.eq[1];
/** How often somebody bets after a check, everybody else checking in turn. */
function later(d) {
  const v = d.multi.node;
  let [none, p] = [1, [...v.path, v.acts.findIndex((a) => a.t === "x")]];
  for (const _ of v.behind) {
    const x = v.from.node(v.k, p);
    const c = x.acts.findIndex((a) => a.t === "x");
    let [all, still] = [0, 0];
    for (const [y, h] of x.hands) if (!C.COMBOS[y].some((z) => [...d.hero.cards, ...d.board].includes(z))) (all += x.reach[x.p][y]), (still += x.reach[x.p][y] * h.freq[c]);
    none *= still / all;
    p = [...p, c];
  }
  return 1 - none;
}

const memo = new WeakMap();
const seenNow = (d, t, rnd) => { if (!memo.has(d.multi.hand)) memo.set(d.multi.hand, now(d, rnd)); return memo.get(d.multi.hand); };
/** Is "your top pair" and the like what the player holds, and "both opponents" how many there are? */
const mine = (text, d) => {
  const r = own(d);
  const m = /[Yy]our (.*?)(?= (?:is|are|would|more often)\b)/.exec(text);
  if (!m) return false;
  const [head, , tail] = m[1].split(/( with a )/);
  if (tail === "weak kicker" ? !/weak kicker/.test(r.text) : tail && drawOf(d) !== tail) return false;
  if (head === "flush and straight draw") return r.group < 2 && ["flush draw", "straight draw"].every((k) => r.draws.some((x) => x.k === k));
  if (["flush draw", "straight draw", "gutshot"].includes(head)) return r.group < 2 && drawOf(d) === head;
  if (head === "hand") return true;
  if (/^pocket /.test(head)) return r.text.startsWith(head);
  if (/^\S+ high$/.test(head)) return r.group < 2 && Math.max(...d.hero.cards.map(C.rank)) === ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"].indexOf(head.split(" ")[0]);
  return { "two overcards": "two overcards", "bottom pair": "low pair", "low pair": "low pair" }[head] ? r.cat === { "two overcards": "two overcards", "bottom pair": "low pair", "low pair": "low pair" }[head] : r.cat === head;
};
const list = (text) => text.split(/, | and /).sort().join();
const who = (text, t) => (text === "both opponents" || /^both of them$/i.test(text) ? t.foes.length === 2 : /^all \w+ (?:opponents|of them)$/i.test(text) ? NUM[text.split(" ")[1]] === t.foes.length && t.foes.length > 2 : t.foes.length === 1 && t.names(t.foes) === text);
const bestOf = (d) => d.ev.indexOf(Math.max(...d.ev));
const does = (d) => kind(d.acts[bestOf(d)]);
/** The bet spoken of: the best choice, else the player's own, else the best one passed up. */
// Beside a check, a bet the solution hardly makes says nothing: then the best of those it does make, if there is one.
const betOf = (d, i) => {
  if (does(d) === "r") return bestOf(d);
  if (M.isAggro(d.acts[i])) return i;
  const l = d.acts.map((_, j) => j).filter((j) => M.isAggro(d.acts[j])).sort((a, b) => d.ev[b] - d.ev[a]);
  return (does(d) === "x" && d.multi.node.mix[l[0]] < 0.02 && l.find((j) => d.multi.node.mix[j] >= 0.02)) || l[0];
};
/** Of the strongest half of what each of the others holds, how much beats the player's hand: counted hand by hand from the top, a tie at the line in proportion. */
function upper(d) {
  const v = d.multi.node;
  const me = strength([...d.hero.cards, ...d.board]);
  const each = v.live.filter((q) => q !== v.p).map((q) => {
    const by = new Map();
    let all = 0;
    v.reach[q].forEach((w, c) => {
      if (w <= 0 || C.COMBOS[c].some((y) => d.hero.cards.includes(y) || d.board.includes(y))) return;
      const s = strength([...C.COMBOS[c], ...d.board]);
      by.set(s, (by.get(s) || 0) + w), (all += w);
    });
    // The part of the range that beats the hand all lies above it: it fills the half, or as much of it as there is.
    return Math.min(1, W([...by].filter(([s]) => s > me)) / all / 0.5);
  });
  return sum(each) / each.length;
}
const NAMED = { Betting: "b", Raising: "r", Checking: "x", Calling: "c", Folding: "f", betting: "b", raising: "r", checking: "x", calling: "c", folding: "f" };
const E = 0.03; // the words come from each range on its own, these figures from hands dealt out together
const sureWorse = (t, d, i) => !t.rough && d.ev[bestOf(d)] - d.ev[i] > t.limits[i] + 1e-6 && !t.x.wide?.includes(i); // the very line of the grade: a gap as large as the limit is not graded, and values are rounded
const slip = (t, d, i, chose, best) => sureWorse(t, d, i) && kind(d.acts[i]) === chose && (!best || does(d) === best) && does(d) !== chose;

/** The hand's share against one seat's range alone, by dealing. */
const single = new WeakMap();
function against(d, name) {
  const of = single.get(d.multi.hand) || {};
  single.set(d.multi.hand, of);
  if (of[name] !== undefined) return of[name];
  const v = d.multi.node;
  const q = v.live.find((y) => v.from.names[y] === name);
  const seen = [...d.hero.cards, ...d.board];
  const l = [...v.reach[q]].map((w, c) => [c, w]).filter(([c, w]) => w > 5e-4 && !C.COMBOS[c].some((y) => seen.includes(y)));
  const all = W(l);
  let a = 99;
  const rnd = () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0), a / 2 ** 32);
  let won = 0;
  for (let n = 0; n < 6000; n++) {
    let x = rnd() * all;
    const h = C.COMBOS[(l.find((y) => (x -= y[1]) <= 0) || l.at(-1))[0]];
    const board = [...d.board];
    while (board.length < 5) { const c = Math.floor(rnd() * 52); if (![...seen, ...h, ...board].includes(c)) board.push(c); }
    const [me, foe] = [strength([...d.hero.cards, ...board]), strength([...h, ...board])];
    won += me > foe ? 1 : me === foe ? 0.5 : 0;
  }
  return (of[name] = won / 6000);
}
const bettor = (d) => lastUp(d).name;
const third = (names, d) => names === "the others" ? d.multi.node.live.length > 3 : d.multi.node.live.length === 3 && d.multi.node.live.some((q) => q !== d.multi.node.p && d.multi.node.from.names[q] === names) && names !== bettor(d);

/** [kind, pattern, (match, truth, decision, choice, what is on the table) -> is it so?] */
const RULES = [
  ["the third player: enough against one", /^Against (\S+) alone you would win often enough for this price\.$/, (m, t, d) => m[1] === bettor(d) && d.street < 3 && against(d, m[1]) > M.price(d).need + 0.01],
  ["the third player: not against all", /^With (.+) in as well you do not\.$/, (m, t, d) => third(m[1], d) && t.eq[0] < M.price(d).need + 3 * t.eq[1] - 0.01],
  ["the third player: less often", /^With (.+) in as well you win less often than against (\S+) alone, but still often enough for this price\.$/, (m, t, d) => third(m[1], d) && m[2] === bettor(d) && t.eq[0] > M.price(d).need && against(d, m[2]) - t.eq[0] > 0.08],
  ["ahead of all of them", /^(?:Right now y|Y)our .* (?:is|are) ahead of (.*) more often than not\.$/, (m, t, d, i, x) => mine(m.input, d) && who(m[1], t) && x.best > 0.56 - E],
  ["nothing beats it", /^No hand beats (your .*) (?:here|right now)\.$/, (m, t, d) => unbeaten(m[0], d) && mine(`${m[1][0].toUpperCase()}${m[1].slice(1)} is`, d)],
  ["almost always best", /^(?:Right now y|Y)our .* (?:is|are) almost always the best hand\.$/, (m, t, d, i, x) => mine(m.input, d) && x.best > 0.88 - E && !(x.best > 0.985 && unbeaten(d.street < 3 ? "right now" : "", d))],
  ["about half the time", /^(?:Right now y|Y)our .* (?:is|are) ahead of (.*) about half the time\.$/, (m, t, d, i, x) => mine(m.input, d) && who(m[1], t) && Math.abs(x.best - 0.5) < 0.06 + E],
  ["seldom ahead", /^(?:Right now y|Y)our .* (?:is|are) seldom ahead of (.*)\.$/, (m, t, d, i, x) => mine(m.input, d) && who(m[1], t) && x.best < 0.18 + E],
  ["seldom ahead", /^(?:Right now y|Y)our .* (?:is|are) seldom the best hand(?: with (\w+) opponents still in)?\.$/, (m, t, d, i, x) => mine(m.input, d) && (m[1] ? NUM[m[1]] : 1) === t.foes.length && x.best < 0.18 + E],
  ["what the bettor has", /^(\S+) (bets|raises) (mostly with top pair or better here|here with many hands that have no pair( yet)?|(?:with )?good hands here, but weaker ones too)\.$/, (m, t, d) => {
    const { v } = t;
    let last = null;
    v.path.forEach((a, j) => { const u = v.from.node(v.k, v.path.slice(0, j)); if (M.isAggro(u.acts[a])) last = [u.p, u.acts[a].t]; });
    const l = [...v.reach[last[0]]].map((w, c) => [c, w]).filter(([c, w]) => w > 0 && !C.COMBOS[c].some((y) => [...d.hero.cards, ...d.board].includes(y)));
    const share = (f) => W(l.filter(([c]) => f(C.read(C.COMBOS[c], d.board).group))) / W(l);
    const good = share((g) => g >= 4);
    return v.from.names[last[0]] === m[1] && (last[1] === "b") === (m[2] === "bets") && (/^mostly/.test(m[3]) ? good > 0.59 : /no pair/.test(m[3]) ? share((g) => g < 2) > 0.49 && !!m[4] === d.street < 3 : good > 0.29 && good < 0.61);
  }],
  ["far from the price", /^You win far too seldom to pay for it\.$|^Even if nobody bet again, this call would lose money\.$|^You would win too few of these pots to get your chips back\.$/, (m, t, d) => farOff(t, d)],
  ["far: nothing to pay for", /^You have no pair and no real draw to pay for\.$/, (m, t, d) => farOff(t, d) && d.street < 3 && own(d).group < 2 && !drawOf(d)],
  ["far: no card to come", /^No card is left to come that could still save it\.$/, (m, t, d) => farOff(t, d) && d.board.length === 5 && own(d).group < 2],
  ["far: only a set", /^Only two cards in the deck can still turn your (\w+)s into a set\.$/, (m, t, d) => {
    const left = [...Array(52).keys()].filter((c) => ![...d.hero.cards, ...d.board].includes(c));
    return farOff(t, d) && d.street < 3 && !drawOf(d) && own(d).group < 5 && d.hero.cards.every((c) => RANKS[C.rank(c)].replace("six", "sixe") === m[1]) && left.filter((c) => C.read(d.hero.cards, [...d.board, c]).cat === "set").length === 2;
  }],
  ["far: a bet and a raise", /^There has been a bet and a raise already, so you pay for both at once\.$/, (m, t, d) => farOff(t, d) && ups(d) > 1 && t.v.bets[t.v.p] < 0.01],
  ["far: worse than what they bet", /^Hardly any of the hands (\S+) (bets|raises) here are worse than yours\.$/, (m, t, d) => {
    const u = lastUp(d);
    const me = strength([...d.hero.cards, ...d.board]);
    return farOff(t, d) && u.name === m[1] && (u.t === "b") === (m[2] === "bets") && W(u.l.filter(([c]) => strength([...C.COMBOS[c], ...d.board]) < me)) < 0.21 * W(u.l);
  }],
  ["a call loses", /^Just calling would lose money, so it is a raise or a fold\.$/, (m, t, d) => { const c = d.acts.findIndex((a) => a.t === "c"); return t.pay > 0 && does(d) === "r" && d.ev[c] < -t.limits[c]; }],
  ["a call earns nothing", /^Just calling earns next to nothing here, and the raise earns more\.$/, (m, t, d) => { const c = d.acts.findIndex((a) => a.t === "c"); return t.pay > 0 && does(d) === "r" && Math.abs(d.ev[c]) <= t.limits[c] && d.ev[bestOf(d)] - d.ev[c] > t.limits[c]; }],
  ["better hands fold", /^Many of the hands that beat you fold to this (bet|raise)\.$/, (m, t, d, i) => (m[1] === "raise") === d.toCall > 0 && does(d) === "r" && met(d, betOf(d, i)).gone > 0.39],
  ["the folds pay for most", /^(They all fold|(\S+) folds) often enough to pay for most of this (bet|raise)\.$/, (m, t, d, i) => {
    const j = betOf(d, i);
    const { all } = met(d, j);
    return (m[2] ? who(m[2], t) : t.foes.length > 1) && (m[3] === "raise") === d.toCall > 0 && does(d) === "r" && all * d.pot > 0.58 * (1 - all) * (d.acts[j].to - t.v.bets[t.v.p]);
  }],
  ["a card of theirs", /^You hold an? (\w+), which takes away some of the hands they would go on with\.$/, (m, t, d, i) => {
    const c = d.hero.cards.filter((y) => RANKS[C.rank(y)] === m[1]);
    const j = betOf(d, i);
    return does(d) === "r" && c.some((y) => goOn(d, j, d.hero.cards) < 0.91 * goOn(d, j, d.hero.cards.filter((z) => z !== y)));
  }],
  ["worse hands pay", /^Worse hands that want to stay have to pay for it\.$/, (m, t, d, i, x) => does(d) === "r" && x.best > 0.56 - E],
  ["behind the only one", /^(?:Right now y|Y)our .* (?:is|are) behind (.*) more often than not\.$/, (m, t, d, i, x) => mine(m.input, d) && t.foes.length === 1 && who(m[1], t) && x.best < 0.44 + E],
  ["good against one, not against all", /^Your .* would usually be ahead of any one of them, but with (.*) still in, somebody has better more often than not\.$/, (m, t, d, i, x) => mine(m.input, d) && t.foes.length > 1 && who(m[1], t) && x.best < 0.44 + E && x.foes.every((f) => f.more < 0.45)],
  ["somebody has better", /^With (\w+) opponents, somebody has a better hand than your .* more often than not\.$/, (m, t, d, i, x) => mine(m.input, d) && NUM[m[1]] === t.foes.length && x.best < 0.44 + E],
  ["somebody has top pair", /^With (\w+) opponents, somebody has top pair or better more often than not\.$/, (m, t, d, i, x) => NUM[m[1]] === t.foes.length && x.top > 0.56 - E],
  ["behind, with a draw", /^Your .* (?:is|are) usually behind for now, but (the right card makes a straight|the next card can make a straight|another (\w+) makes (?:a|the best) flush(?:, and .* a straight)?)\.$/, (m, t, d, i, x) => {
    if (m[2] && !flushSaid(m[0], d)) return false;
    const got = [...Array(52).keys()].filter((c) => ![...d.hero.cards, ...d.board].includes(c)).filter((c) => /straight|flush/.test(C.read(d.hero.cards, [...d.board, c]).cat));
    return mine(m.input, d) && d.street < 3 && x.best < 0.44 + E && (m[2] ? got.filter((c) => ["club", "diamond", "heart", "spade"][C.suit(c)] === m[2]).length >= 7 : got.some((c) => /straight/.test(C.read(d.hero.cards, [...d.board, c]).cat)));
  }],
  ["who goes on", /^When somebody goes on after a (bet|raise), it is mostly with a (worse|better) hand\.$/, (m, t, d, i) => { const b = met(d, betOf(d, i)); return (m[1] === "raise") === d.toCall > 0 && (m[2] === "worse" ? b.less : b.more) > 0.55; }],
  ["the folds pay", /^(.*?) folds? often enough that the (bet|raise) makes money right there\.$/, (m, t, d, i) => { const j = betOf(d, i); const r = d.acts[j].to - t.v.bets[t.v.p]; return who(m[1], t) && met(d, j).all > r / (r + d.pot); }],
  ["a bluff has to get past them", /^A bluff has to get past (.*?), and (?:that works only (.*)|they hardly ever all fold)\.$/, (m, t, d, i, x) => { const j = betOf(d, i); const r = d.acts[j].to - t.v.bets[t.v.p]; const { all } = met(d, j); return who(m[1], t) && x.best < 0.44 + E && all < r / (r + d.pot) && (m[2] ? timesOk(m[2], all) : all < 0.065); }],
  ["two ways to win", /^If (they all fold|(\S+) folds), you win right away, and if somebody goes on, you can still improve\.$/, (m, t, d, i, x) => (m[2] ? who(m[2], t) : t.foes.length > 1) && d.street < 3 && !!drawOf(d) && does(d) === "r" && !d.acts[betOf(d, i)].allin && x.best < 0.56 + E && t.foes.every((q) => t.v.stacks[q] > 0.005)
    && !((met(d, betOf(d, i))?.all ?? 1) < 0.14)], // known to be seldom, it is no reason; not known, the sentence only says what can happen,
  ["somebody bets behind", /^(.+) can still bet after your check, and often (does|one of them does)\.$/, (m, t, d) => list(m[1]) === list(t.names(t.behind)) && (m[2] === "does") === (t.behind.length === 1) && does(d) === "x" && later(d) > 0.44],
  ["the better half beats it", /^If only the better half of their hands pay a bet, most of those beat you\.$/, (m, t, d) => does(d) === "x" && d.street === 3 && upper(d) > 0.6],
  ["as many better as worse", /^When somebody goes on after a bet, it is with a better hand about as often as with a worse one, so a bet would gain you little\.$/, (m, t, d, i) => { const b = met(d, betOf(d, i)); return does(d) === "x" && d.street === 3 && b.more > b.less - 0.03 && b.more - b.less < 0.13; }],
  ["the one behind folds", /^(\S+) mostly folds after your call, so most of the time you only have to beat (\S+), and against (\S+) alone you win often enough for the price\.$/, (m, t, d) => {
    const c = d.acts.findIndex((a) => a.t === "c");
    const x = t.v.from.node(t.v.k, [...t.v.path, c]);
    let [all, out] = [0, 0];
    for (const [y, h] of x.hands) if (!C.COMBOS[y].some((z) => [...d.hero.cards, ...d.board].includes(z))) (all += x.reach[x.p][y]), (out += x.reach[x.p][y] * h.freq[x.acts.findIndex((a) => a.t === "f")]);
    return does(d) === "c" && t.foes.length === 2 && list(m[1]) === list(t.names(t.behind)) && m[2] === bettor(d) && m[3] === m[2] && out > 0.59 * all && against(d, m[2]) > t.need;
  }],
  ["a bluff against a pair", /^A bluff has to get past (.*), and somebody almost always has at least a pair\.$/, (m, t, d, i, x) => does(d) === "x" && t.foes.length > 1 && who(m[1], t) && x.best < 0.18 + E && x.pair > 0.88 - E],
  ["a free showdown", /^Nobody can bet after your check, so you see the showdown for free\.$/, (m, t, d) => does(d) === "x" && d.street === 3 && !t.behind.length],
  ["they seldom bet behind", /^(.+) can still bet after your check, but seldom (does|do), so you often see the showdown for free\.$/, (m, t, d) => does(d) === "x" && d.street === 3 && list(m[1]) === list(t.names(t.behind)) && (m[2] === "does") === (t.behind.length === 1) && later(d) < 0.21],
  ["nearly all check", /^Nearly all your hands check here(, the good ones too)?\.$/, (m, t, d) => does(d) === "x" && t.does.all.check > 0.89 && (!m[1] || (["strong", "top"].some((k) => t.does[k]) && ["strong", "top"].every((k) => !t.does[k] || t.does[k].w < 0.03 * t.does.all.w || t.does[k].check > 0.89)))],
  ["can still raise behind", /^(.+) can still raise behind you, so a call may cost more than it looks\.$/, (m, t, d, i) => !M.isAggro(d.acts[i]) && t.pay > 0 && t.able.length > 0 && list(m[1]) === list(t.names(t.able))],
  ["the price", /^(?:Y|But y)ou put in ([\d.]+) bb to win ([\d.]+) bb, so you need to win (.*?), and (even )?against (.*) (you do not get there|you do)\.$/, (m, t, d, i, x) =>
    Math.abs(m[1] - t.pay) < 0.06 && Math.abs(m[2] - t.win) < 0.06 && timesOk(m[3], t.need) && !near(d) && who(m[5], t) && (m[6] === "you do" ? does(d) !== "f" && (!/^But/.test(m[0]) || x.best < 0.44 + E) && t.eq[0] > t.need - 4 * t.eq[1] - 0.01 : does(d) === "f" && t.eq[0] < t.need + 4 * t.eq[1] + 0.01)],
  ["price good, call loses", /^The price looks good enough, but more bets are still to come, and with them a call loses money\.$/, (m, t, d) => t.pay > 0 && !t.over && t.eq[0] > t.need && d.ev[d.acts.findIndex((a) => a.t === "c")] < 0],
  ["price about right, called", /^The price is about right\.$/, (m, t, d) => t.pay > 0 && does(d) !== "f" && near(d) && Math.abs(t.eq[0] - t.need) < 0.045 + 4 * t.eq[1]],
  ["price about right", /^The price is only just about right, and more bets can still follow\.$/, (m, t, d) => t.pay > 0 && !t.over && does(d) === "f" && Math.abs(t.eq[0] - t.need) < 0.045 + 3 * t.eq[1]],
  ["price short, call earns", /^The price alone is a little short, but the betting still to come makes up for it\.$/, (m, t, d) => t.pay > 0 && !t.over && t.eq[0] < t.need && d.ev[d.acts.findIndex((a) => a.t === "c")] > 0],
  ["who called already", /^(\S+) has already called, and mostly holds a hand that beats yours\.$/, (m, t, d) => {
    const l = callers(d);
    return does(d) === "f" && l.length === 1 && t.v.from.names[l[0]] === m[1] && beats(d, [...t.v.reach[l[0]]].map((w, c) => [c, w])) > 0.59;
  }],
  ["draws that can still pass", /^Many of the hands (\S+) (bets|raises) here are draws, which can still pass yours\.$/, (m, t, d) => {
    const u = lastUp(d);
    const is = ([c]) => { const r = C.read(C.COMBOS[c], d.board); return r.group < 2 && r.draws.some((x) => x.k !== "backdoor"); };
    return d.street < 3 && u.name === m[1] && (u.t === "r") === (m[2] === "raises") && W(u.l.filter(is)) / W(u.l) > 0.39;
  }],
  ["who acts after a call", /^(\S+) still acts after you, but (mostly folds|seldom raises)\.$/, (m, t, d) => {
    const v = t.v;
    const c = d.acts.findIndex((a) => a.t === "c");
    const x = v.from.node(v.k, [...v.path, c]);
    if (does(d) !== "c" || !x || t.names(t.behind) + "" !== m[1] || t.able.length !== 1 || x.p !== v.behind[0]) return false;
    let [all, out, up] = [0, 0, 0];
    for (const [y, h] of x.hands) if (!C.COMBOS[y].some((z) => [...d.hero.cards, ...d.board].includes(z))) { const w = x.reach[x.p][y]; all += w; h.freq.forEach((f, j) => { if (x.acts[j].t === "f") out += w * f; if (M.isAggro(x.acts[j])) up += w * f; }); }
    return up / all < 0.11 && (m[2] === "seldom raises" || out / all > 0.59);
  }],
  ["slip, thought: nearly enough folds", /^If you (bet|raised) to make (?:them all|(\S+)) fold: that works not quite often enough to pay by itself\.$/, (m, t, d, i) => { const r = d.acts[i].to - t.v.bets[t.v.p]; const { all } = met(d, i); const need = r / (r + d.pot); return slip(t, d, i, "r") && (m[1] === "raised") === d.toCall > 0 && (m[2] ? who(m[2], t) : t.foes.length > 1) && all < need && need - all < 0.12; }],
  ["calls before", /^Somebody has called already, so there is more in the pot for the same price\.$/, (m, t) => t.called > 0],
  // What may have been behind the player's choice, as an "if" (thought() in plain-multi.js). "slip" in the name: a wrong choice is answered.
  ["slip, thought: a bet on a hand that is ahead", /^If you (bet|raised) because (your .*) (?:is|are) often ahead: when somebody goes on, it is mostly with a better hand\.$/, (m, t, d, i, x) => slip(t, d, i, "r") && (m[1] === "raised") === d.toCall > 0 && mine(`Your${m[2].slice(4)} is`, d) && x.best > 0.44 - E && met(d, i).more > 0.55],
  ["slip, thought: ahead, and half of those who go on are not", /^If you (bet|raised) because (your .*) (?:is|are) often ahead: when somebody goes on, that is with a better hand about half the time\.$/, (m, t, d, i, x) => slip(t, d, i, "r") && (m[1] === "raised") === d.toCall > 0 && mine(`Your${m[2].slice(4)} is`, d) && x.best > 0.44 - E && met(d, i).more > 0.44 && met(d, i).more < 0.56],
  ["slip, thought: a bet on a hand that looked good", /^If you (bet|raised) because (your .*) looked good enough: when somebody goes on, it is mostly with a better hand\.$/, (m, t, d, i, x) => slip(t, d, i, "r") && (m[1] === "raised") === d.toCall > 0 && mine(`Your${m[2].slice(4)} is`, d) && x.best < 0.44 + E && met(d, i).more > 0.55],
  ["slip, thought: ahead only half the time", /^If you (bet|raised) because (your .*) looked good enough: (?:it is|they are) ahead of (.*) only about half the time\.$/, (m, t, d, i, x) => slip(t, d, i, "r") && (m[1] === "raised") === d.toCall > 0 && mine(`Your${m[2].slice(4)} is`, d) && who(m[3], t) && Math.abs(x.best - 0.5) < 0.06 + E],
  ["slip, thought: too few folds", /^If you (bet|raised) to make (?:them all|(\S+)) fold: that works (.*), and to pay by itself it has to work (.*)\.$/, (m, t, d, i) => { const r = d.acts[i].to - t.v.bets[t.v.p]; const { all } = met(d, i); return slip(t, d, i, "r") && (m[1] === "raised") === d.toCall > 0 && (m[2] ? who(m[2], t) : t.foes.length > 1) && all < r / (r + d.pot) && oftenSaid(m[3], all) && oftenSaid(m[4], r / (r + d.pot)); }],
  ["slip, thought: somebody has a pair", /^If you (bet|raised) to make (?:them all|(\S+)) fold: (\S+) almost always has at least a pair\.$/, (m, t, d, i, x) => slip(t, d, i, "r") && (m[1] === "raised") === d.toCall > 0 && (m[3] === "somebody" ? t.foes.length > 1 : who(m[3], t)) && x.pair > 0.88 - E],
  ["slip, thought: a pair that is beaten", /^If you (bet|raised|called) because (your .*) looked good enough: (?:with (\w+) opponents, somebody|(\S+)) has a better hand (almost always|more often than not)\.$/, (m, t, d, i, x) => slip(t, d, i, m[1] === "called" ? "c" : "r") && (m[1] === "called" || (m[1] === "raised") === d.toCall > 0) && mine(`Your${m[2].slice(4)} is`, d) && (m[3] ? NUM[m[3]] === t.foes.length : who(m[4], t)) && x.best < (/always/.test(m[5]) ? 0.12 : 0.44) + E],
  ["slip, thought: no bluffs to catch", /^If you called because (\S+) may be bluffing: hardly any of the hands it (bets|raises) here are worse than yours\.$/, (m, t, d, i) => { const u = lastUp(d); const me = strength([...d.hero.cards, ...d.board]); return slip(t, d, i, "c", "f") && u.name === m[1] && (u.t === "b") === (m[2] === "bets") && W(u.l.filter(([c]) => strength([...C.COMBOS[c], ...d.board]) < me)) < 0.21 * W(u.l); }],
  ["slip, thought: everybody to beat", /^If you called because (\S+) may be bluffing: you have to beat everybody still in, and with (\w+) opponents, somebody has a better hand (almost always|more often than not)\.$/, (m, t, d, i, x) => slip(t, d, i, "c", "f") && lastUp(d).name === m[1] && NUM[m[2]] === t.foes.length && t.foes.length > 1 && x.best < (/always/.test(m[3]) ? 0.12 : 0.44) + E],
  ["slip, thought: a price that is not there", /^If you called because the price looked good: you win (.*), and this price needs (.*)\.$/, (m, t, d, i) => slip(t, d, i, "c", "f") && !near(d) && oftenSaid(m[1], d.multi.hand.eq) && oftenSaid(m[2], t.need) && t.eq[0] < t.need + 4 * t.eq[1]],
  ["slip, thought: they stay in after a raise", /^If you called to keep them in: when somebody goes on after a raise, it is mostly with a worse hand, and it pays more\.$/, (m, t, d, i) => slip(t, d, i, "c", "r") && met(d, betOf(d, i)).less > 0.55],
  ["slip, thought: in fear", /^If you (folded|called) for fear of a better hand: (your .*) (?:is|are) ahead of (.*) (almost always|more often than not)\.$/, (m, t, d, i, x) => slip(t, d, i, m[1] === "folded" ? "f" : "c") && mine(`Your${m[2].slice(4)} is`, d) && who(m[3], t) && x.best > (/always/.test(m[4]) ? 0.88 : 0.56) - E],
  ["slip, thought: behind, and still the price", /^If you folded because (?:somebody probably has better: that is true, but|the (bet|raise) looked strong:) you win (.*), and this price needs only (.*)\.$/, (m, t, d, i, x) => slip(t, d, i, "f") && !near(d) && (m[1] ? (m[1] === "raise") === (lastUp(d).t === "r") : x.best < 0.44 + E) && oftenSaid(m[2], d.multi.hand.eq) && Math.abs(t.eq[0] - d.multi.hand.eq) < 0.03 + 4 * t.eq[1] && oftenSaid(m[3], t.need) && d.multi.hand.eq > t.need],
  ["slip, thought: checked in fear", /^If you checked for fear of a better hand: when somebody goes on after a bet, it is mostly with a worse one\.$/, (m, t, d, i) => slip(t, d, i, "x", "r") && met(d, betOf(d, i)).less > 0.55],
  ["slip, thought: the folds pay", /^If you checked because you are usually behind: (?:they all fold|(\S+) folds) often enough that the bet makes money right there\.$/, (m, t, d, i, x) => { const j = betOf(d, i); const r = d.acts[j].to - t.v.bets[t.v.p]; return slip(t, d, i, "x", "r") && (m[1] ? who(m[1], t) : t.foes.length > 1) && x.best < 0.44 + E && met(d, j).all > r / (r + d.pot); }],
  ["slip: a size too small", /^(Betting|Raising) is right, but this (bet|raise) is too small: when somebody goes on after the bigger one, it is still mostly with a worse hand\.$/, (m, t, d, i) => sureWorse(t, d, i) && NAMED[m[1]] === d.acts[i].t && (m[2] === "raise") === d.toCall > 0 && does(d) === "r" && d.acts[bestOf(d)].to > d.acts[i].to && met(d, bestOf(d)).less > 0.55],
  ["slip: a size too big", /^(Betting|Raising) is right, but this (bet|raise) is too big: against the smaller one, more of the hands that go on are worse than yours\.$/, (m, t, d, i) => sureWorse(t, d, i) && NAMED[m[1]] === d.acts[i].t && (m[2] === "raise") === d.toCall > 0 && does(d) === "r" && d.acts[bestOf(d)].to < d.acts[i].to && met(d, i).more - met(d, bestOf(d)).more > 0.08],
  ["slip: another size", /^(Betting|Raising) is right, but another size does better here\.$/, (m, t, d, i) => sureWorse(t, d, i) && NAMED[m[1]] === d.acts[i].t && does(d) === "r"],
  ["slip: the best hand folded", /^Folding throws away what is usually the best hand\.$/, (m, t, d, i, x) => slip(t, d, i, "f") && x.best > 0.56 - E],
  ["slip: a good price passed up", /^A fold feels safe, but it passes up a good price\.$/, (m, t, d, i) => slip(t, d, i, "f") && !near(d) && t.eq[0] > t.need - 4 * t.eq[1]],
  ["slip: folded", /^A fold feels safe, but this hand is good enough to go on\.$/, (m, t, d, i) => slip(t, d, i, "f")],
  ["slip: checked", /^Checking misses the bet that worse hands would pay\.$|^Checking passes up a bet that earns more\.$/, (m, t, d, i, x) => slip(t, d, i, "x", "r") && (!/worse/.test(m[0]) || (x.best > 0.56 - E && met(d, betOf(d, i)).less > 0.3))],
  ["slip: called", /^A call looks cheap, but (?:you have to beat every one of them, not only the one who bet|this hand does not earn it back)\.$/, (m, t, d, i) => slip(t, d, i, "c", "f") && t.need < 0.265 && (!/every one/.test(m[0]) || t.foes.length > 1)],
  ["slip: called", /^To call you have to beat every one of them, not only the one who bet\.$/, (m, t, d, i) => slip(t, d, i, "c", "f") && t.foes.length > 1],
  ["slip: called", /^A call feels safer than it is: it loses money here\.$|^A call to see one more card costs more than that card is worth here\.$/, (m, t, d, i) => slip(t, d, i, "c", "f") && d.ev[i] < 0 && (!/card/.test(m[0]) || d.street < 3)],
  ["slip: called, with others behind", /^A call does not even buy you the next card for sure: (.*) can still raise\.$/, (m, t, d, i) => slip(t, d, i, "c", "f") && d.street < 3 && t.able.length > 0 && list(m[1]) === list(t.names(t.able))],
  ["slip: called, after a call", /^The call before yours makes the price look better, but it is one more hand to beat\.$/, (m, t, d, i) => slip(t, d, i, "c", "f") && t.called > 0],
  ["slip: called, as hands like it fold", /^A pair like yours looks like enough, but with (\w+) others still in it is mostly a fold\.$|^You cannot call just to see what happens: with (\w+) others still in, hands without a pair( or a draw)? mostly fold here\.$/, (m, t, d, i) =>
    slip(t, d, i, "c", "f") && NUM[m[1] || m[2]] === t.foes.length && t.kind === (m[1] ? "pair" : "air") && (!m[2] || !!m[3] === d.street < 3) && t.does[t.kind].fold > 0.59],
  ["slip: raised", /^If somebody does not fold, a raise leaves you in a bigger pot with a hand that is usually beaten\.$/, (m, t, d, i, x) => t.pay > 0 && slip(t, d, i, "r", "f") && x.best < 0.44 + E],
  ["slip: raised", /^A raise only wins at once if (.*) fold, and here that does not happen often enough\.$/, (m, t, d, i) => t.pay > 0 && slip(t, d, i, "r", "f") && who(m[1], t) && t.foes.every((q) => t.v.stacks[q] > 0.005) && d.ev[i] < 0],
  ["slip: only called", /^Just calling lets (.*) in behind you for the same price\.$|^Just calling is too careful with this hand\.$/, (m, t, d, i) => slip(t, d, i, "c", "r") && (!m[1] || t.behind.every((q) => Math.abs(t.v.bets[q] - t.v.bets[t.v.p]) < 0.005) && list(m[1]) === list(t.names(t.behind)))],
  ["slip: raised", /^A raise puts even more money in with a hand that is better let go\.$|^A raise feels strong, but this hand does better with a call\.$/, (m, t, d, i) => t.pay > 0 && slip(t, d, i, "r", /let go/.test(m[0]) ? "f" : "c")],
  ["slip: bet", /^A bet has to get past (.*), and one good hand among them is enough to spoil it\.$|^A bet feels strong, but this hand does better with a check\.$/, (m, t, d, i) => !t.pay && slip(t, d, i, "r", "x") && (!m[1] || (t.foes.length > 1 && who(m[1], t)))],
  ["uncertain", /^Take this answer as uncertain\.$|^(?:In a spot like this|With this many players) our solution is too rough to say which choice is right\.$/, (m, t) => t.rough],
  ["solved again", /^Solved again for longer, this hand came out differently, so neither (\w+) nor (\w+) counts as a mistake\.$/, (m, t, d) => NAMED[m[1]] === d.acts[bestOf(d)].t && d.acts.some((a, j) => a.t === NAMED[m[2]] && t.x.wide?.includes(j)) && [m[1], m[2]].every((w) => d.acts.some((a, j) => a.t === NAMED[w] && !(M.counts(M.grade(d, j)) && M.grade(d, j).score < 100)))],
  ["too close", /^(\w+) and (\w+) are too close here for our solution to tell apart, so neither counts as a mistake\.$/, (m, t, d) => !t.rough && [m[1], m[2]].every((w) => d.acts.some((a, j) => a.t === NAMED[w] && d.ev[bestOf(d)] - d.ev[j] <= t.limits[j] + 1e-6)) && NAMED[m[1]] === d.acts[bestOf(d)].t],
  ["hardly looked at", /^Our solver hardly looked at (\w+) here, so we cannot say how good it is\.$/, (m, t, d) => !t.rough && d.acts.some((a, j) => a.t === NAMED[m[1]] && !Number.isFinite(t.limits[j]))],
  ["roughly solved", /^Flops with this many players are solved roughly, so this is very likely, not certain\.$/, (m, t, d, i) => d.street === 1 && sureWorse(t, d, i)],
  ["no single reason", /^Beyond that, no single reason for (\w+) stands out\.$/, (m, t, d) => !t.rough && NAMED[m[1]] === d.acts[bestOf(d)].t],
];
const TIPS = [
  ["rule: the third player and the price", /^A price that is good against one player can be too high against two\. Count everybody who is still in\.$/, (t, d) => d.street < 3 && t.foes.length > 1 && against(d, bettor(d)) > M.price(d).need + 0.01 && t.eq[0] < M.price(d).need],
  ["rule: only the least", /^While others can still bet, the price is only the least/, (t, d) => t.pay > 0 && !t.over && t.eq[0] > t.need && d.ev[d.acts.findIndex((a) => a.t === "c")] < 0],
  ["rule: raise strong hands", /^With several players in, raise your strong hands\./, (t, d) => does(d) === "r" && t.pay > 0 && t.kind === "strong" && t.foes.length > 1 && t.does.strong.raise > t.does.all.raise + 0.09],
  ["rule: a strong hand may call", /^A strong hand does not have to raise every time\.$/, (t, d) => does(d) === "c" && t.kind === "strong" && t.does.strong.call > 0.49],
  ["rule: weak hands fold", /^A bet into several players is a warning\. Let your weak hands go\.$/, (t, d) => does(d) === "f" && t.foes.length > 1 && ["pair", "air"].includes(t.kind) && t.does[t.kind].fold > 0.59],
  ["rule: draws before small pairs", /^Against several players, hold on to a draw/, (t) => t.pay > 0 && t.v.board.length < 5 && t.does.pair.fold > t.does.draw.fold + 0.09],
  ["rule: only the price", /^When your call ends the betting, only the price counts\.$/, (t, d) => (t.rough || does(d) !== "r") && t.pay > 0 && t.over],
  ["rule: look behind", /^Before you call, look who can still raise behind you\.$/, (t) => t.pay > 0 && t.able.length > 0],
  ["rule: beat them all", /^You have to beat every hand still in, not only the one that bet\.$/, (t) => t.pay > 0 && t.foes.length > 1],
  ["rule: calls before yours", /^Each call before yours makes your price better, but/, (t) => t.called > 0],
  ["rule: bet strong hands", /^Into several players, bet your strong hands first\.$/, (t, d) => does(d) === "r" && !t.pay && t.foes.length > 1 && ["strong", "top"].includes(t.kind) && t.does[t.kind].raise > t.does.all.raise + 0.09],
  ["rule: good hands check", /^Even good hands often check into several players\.$/, (t, d) => does(d) === "x" && ["strong", "top"].includes(t.kind) && t.does[t.kind].check > 0.49],
  ["rule: bluff with a draw", /^When you bet without a made hand, prefer one that can still improve\.$/, (t) => !t.pay && t.v.board.length < 5 && t.does.draw.raise > t.does.air.raise + 0.07],
  ["rule: weak hands check", /^Into several players, most weak hands just check\.$/, (t, d) => does(d) === "x" && ["pair", "air"].includes(t.kind) && t.does[t.kind].check > 0.69],
  ["rule: a bluff has to get past all", /^A bluff has to get past everybody\./, (t) => !t.pay && t.foes.length > 1 && ["draw", "air"].includes(t.kind)],
  ["rule: one pair is worth less", /^The more players are in, the less one pair is worth/, (t) => t.foes.length > 1 && ["pair", "top"].includes(t.kind)],
  ["rule: count or name them", /^Before you bet, count the players who|^Before you bet into several players, name the worse hands/, (t) => !t.pay && t.foes.length > 1],
];
const judged = (list, text, ...how) => {
  const d = how.find((x) => x?.hero);
  const plain = d?.street ? cardsSaid(text, d) : text;
  if (plain !== text) return plain === null ? { kind: "the cards that make a straight", ok: false, text } : { ...judged(list, plain, ...how), text };
  if (BANNED.test(text)) return { kind: "plain: a word or figure that does not belong", ok: false, text };
  let hit = null;
  const wrong = list === RULES && WRONG.exec(text);
  if (wrong) return { kind: "plain: the verdict", ok: calledWrong(wrong, how[1], how[2]), text };
  if (list === RULES && SIZE.test(text)) return { kind: "plain: the verdict", ok: sizeWrong(text, how[1], how[2]), text };
  for (const [k, re, f] of list) {
    const m = re.exec(text);
    if (!m) continue;
    let ok = false;
    try { ok = !!(list === RULES ? f(m, ...how) : f(...how)); } catch (e) { if (!(e instanceof TypeError)) throw e; }
    if (!hit || ok) hit = { kind: `plain: ${k}`, ok, text };
    if (ok) break;
  }
  return hit || { kind: "unknown", ok: false, text };
};
/** What a solution that can say nothing must not be used for: a reason or a slip. */
const ONLY_SEEN = /: (uncertain|ahead of all of them|almost always best|nothing beats it|about half the time|seldom ahead|behind the only one|good against one, not against all|somebody has better|the third player: [\w ]+|behind, with a draw|can still raise behind)$/;
/** One sentence that rests on the cards and the ranges alone, or one rule, held against hands dealt here. For flops with marks, where there are no values. */
export const seenSay = (s, d, i, t) => judged(RULES, s, t, d, i, seenNow(d, t, t.rnd));
export const tipSay = (s, d, t) => judged(TIPS, s, t, d);
export function plainMultiVerdicts(p, d, i, t, rnd) {
  const x = seenNow(d, t, rnd);
  const lure = lured(p.text, d, i, (s, j) => judged(RULES, s, t, d, j, x));
  const out = [...lure.verdicts, ...sentences(lure.text).filter(Boolean).map((s) => judged(RULES, s, t, d, i, x))];
  if (verdictFault(p, d, i)) out.push({ kind: verdictFault(p, d, i), ok: false, text: p.text });
  if (voiceFault(p, d, i)) out.push({ kind: voiceFault(p, d, i), ok: false, text: p.text });
  if (fineFault(p, d, i)) out.push({ kind: fineFault(p, d, i), ok: false, text: p.text });
  if (t.rough) for (const y of out) if (y.ok && !ONLY_SEEN.test(y.kind)) y.ok = false;
  // An uncertain or close answer says so in its first words, and a choice that is surely worse is answered.
  if (t.rough && !/^Take this answer as uncertain/.test(p.text)) out.push({ kind: "plain: uncertain, and not said", ok: false, text: p.text });
  if (sureWorse(t, d, i) && !out.some((y) => /slip/.test(y.kind))) out.push({ kind: "plain: a wrong choice not answered", ok: false, text: p.text });
  return [...out, judged(TIPS, p.tip, t, d)];
}
