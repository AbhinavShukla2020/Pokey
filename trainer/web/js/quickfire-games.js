// The questions behind Quickfire. Pure: no page, no storage. Every answer is worked out from the
// cards, the engine or a solved flop, and `test/quickfire` checks them against other methods.
//
// make(id, level, env) -> Promise<Question>
//   level  1 (easy) .. 5 (hard)
//   env    {rng, equity(req), preflop(line), flops() -> index, openFlop(id), sub?}
// Question:
//   {game, level, key, kind, ask, note?, board?, hands?: [{who, cards}], range?: {who, text, weights}}
//   kind "choice": options [{text?, cards?}], answer: index, either?: true when any answer is fine
//   kind "pad":    answer: whole number 0..20
//   kind "slider": answer: exact percentage, within: how far off still counts
//   kind "paint":  freq: [169] how often each hand is played, need: score that counts
//   why   one line with the numbers behind the answer; tip a shortcut and how close it gets here
//   outs, dirty   cards to show with the answer (outs game)
//   money {pot, bet?, mine?}  chips to draw: the pot before the bets, theirs and yours (odds game)
// score(question, given) -> {ok, off, ...}
import { COMBOS, CLASS, RANKS, className, classOf, classSize, pretty, prettyAll, rank, read, suit } from "./cards.js";
import { RARE, SEATS, isAggro, order, outOfOrder, seatsOf } from "./model.js";
import { bb } from "./util.js";
import { tsolverPre } from "./trust.js";

export const GAMES = [
  { id: "equity", name: "Equity", blurb: "Guess how often a hand wins against a hand or a range." },
  { id: "odds", name: "Pot odds", blurb: "Equity needed, defence frequency and break-even bluffs." },
  { id: "outs", name: "Outs", blurb: "Count the cards that really put you ahead." },
  { id: "board", name: "Read the board", blurb: "The nuts, who is ahead, and what is possible." },
  { id: "combos", name: "Combos", blurb: "Count what is left once you see some cards." },
  { id: "ranges", name: "Range recall", blurb: "Raise or fold, one hand at a time." },
  { id: "paint", name: "Paint a range", blurb: "Fill in a seat's opening range from memory.", slow: true },
  { id: "bets", name: "Which hand bets more", blurb: "Two hands on a solved flop. One bets far more often.", flops: true },
];

/* ---------- small tools ---------- */

const NC = 1326;
const p1 = (x) => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, "") + "%";
const p0 = (x) => Math.round(x * 100) + "%";
const total = (a) => a.reduce((x, y) => x + y, 0);
const int = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const one = (rng, a) => a[Math.floor(rng() * a.length)];
const s1 = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
function shuffle(rng, a) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}
const deal = (rng, n, dead = []) => {
  const out = [];
  while (out.length < n) {
    const c = Math.floor(rng() * 52);
    if (!dead.includes(c) && !out.includes(c)) out.push(c);
  }
  return out;
};
const highFirst = (cs) => [...cs].sort((a, b) => b - a);
/** Hands people actually play, so questions look like poker. */
function playable(a, b) {
  const hi = Math.max(rank(a), rank(b));
  const lo = Math.min(rank(a), rank(b));
  if (hi === lo || hi === 12 && lo >= 7 || lo >= 8) return true;
  return suit(a) === suit(b) && (hi === 12 || hi - lo <= 2 || hi >= 9 && lo >= 5);
}
function dealHand(rng, dead) {
  for (;;) {
    const h = deal(rng, 2, dead);
    if (playable(...h)) return highFirst(h);
  }
}
/** Try until a question fits. The last resort keeps the game going with a looser fit. */
function hunt(tries, f) {
  for (let i = 0; i < tries; i++) {
    const x = f(i / tries);
    if (x) return x;
  }
  throw new Error("No question could be made. Try again.");
}

/* ---------- hand strength ---------- */

const straightTop = (m) => {
  const x = (m << 1) | ((m >> 12) & 1);
  for (let t = 13; t >= 4; t--) if (((x >> (t - 4)) & 31) === 31) return t - 1;
  return -1;
};
/** Strength of the best five of 5 to 7 cards: category * 13^5 and then the ranks that matter. */
export function strength(cards) {
  const n = new Uint8Array(13);
  const sm = [0, 0, 0, 0];
  const sn = [0, 0, 0, 0];
  let mask = 0;
  for (const c of cards) {
    const r = c >> 2;
    n[r]++;
    mask |= 1 << r;
    sm[c & 3] |= 1 << r;
    sn[c & 3]++;
  }
  const f = sn.findIndex((x) => x >= 5);
  const pack = (cat, rs) => {
    let v = cat;
    for (let i = 0; i < 5; i++) v = v * 13 + (rs[i] ?? 0);
    return v;
  };
  const tops = (m, k) => {
    const out = [];
    for (let r = 12; r >= 0 && out.length < k; r--) if (m >> r & 1) out.push(r);
    return out;
  };
  if (f >= 0) {
    const t = straightTop(sm[f]);
    if (t >= 0) return pack(8, [t]);
  }
  const by = [[], [], [], [], []];
  for (let r = 12; r >= 0; r--) by[n[r]].push(r);
  if (by[4].length) return pack(7, [by[4][0], ...tops(mask & ~(1 << by[4][0]), 1)]);
  if (by[3].length > 1 || by[3].length && by[2].length) return pack(6, [by[3][0], Math.max(by[3][1] ?? -1, by[2][0] ?? -1)]);
  if (f >= 0) return pack(5, tops(sm[f], 5));
  const st = straightTop(mask);
  if (st >= 0) return pack(4, [st]);
  if (by[3].length) return pack(3, [by[3][0], ...tops(mask & ~(1 << by[3][0]), 2)]);
  if (by[2].length > 1) return pack(2, [by[2][0], by[2][1], ...tops(mask & ~(1 << by[2][0]) & ~(1 << by[2][1]), 1)]);
  if (by[2].length) return pack(1, [by[2][0], ...tops(mask & ~(1 << by[2][0]), 3)]);
  return pack(0, tops(mask, 5));
}
const P5 = 13 ** 5;
export const category = (v) => Math.floor(v / P5);
const CAT = ["high card", "a pair", "two pair", "three of a kind", "a straight", "a flush", "a full house", "four of a kind", "a straight flush"];
const WORD = ["deuce", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
const many = (r) => (r === 4 ? "sixes" : WORD[r] + "s");
const digit = (v, i) => Math.floor(v / 13 ** (4 - i)) % 13;
/** "a flush, ace high". */
export function describe(v) {
  const [a, b] = [digit(v, 0), digit(v, 1)];
  return [
    `${WORD[a]} high`, `a pair of ${many(a)}`, `two pair, ${many(a)} and ${many(b)}`, `three ${many(a)}`, `a straight, ${WORD[a]} high`,
    `a flush, ${WORD[a]} high`, `a full house, ${many(a)} over ${many(b)}`, `four ${many(a)}`, a === 12 ? "a royal flush" : `a straight flush, ${WORD[a]} high`,
  ][category(v)];
}

/* ---------- 1. equity ---------- */

/** Next cards that put `me` in front of `foe`, those that tie, and those that help but not enough. */
export function countOuts(me, foe, board) {
  const seen = [...me, ...foe, ...board];
  const now = category(strength([...me, ...board]));
  const outs = [];
  const ties = [];
  const dirty = [];
  const makes = new Map();
  for (let c = 0; c < 52; c++) {
    if (seen.includes(c)) continue;
    const a = strength([...me, ...board, c]);
    const b = strength([...foe, ...board, c]);
    if (a > b) {
      outs.push(c);
      makes.set(category(a), (makes.get(category(a)) || 0) + 1);
    } else if (a === b) ties.push(c);
    else if (category(a) > now && (category(a) >= 4 || me.some((x) => rank(x) === rank(c)))) dirty.push(c);
  }
  return { outs, ties, dirty, makes, left: 52 - seen.length };
}
/** Exact equity of one hand against another by dealing every runout. */
export function runouts(me, foe, board) {
  const seen = [...me, ...foe, ...board];
  const deck = Array.from({ length: 52 }, (_, c) => c).filter((c) => !seen.includes(c));
  let win = 0;
  let tie = 0;
  let n = 0;
  const go = (b, from) => {
    if (b.length === 5) {
      const d = strength([...me, ...b]) - strength([...foe, ...b]);
      n++;
      if (d > 0) win++;
      else if (d === 0) tie++;
      return;
    }
    for (let i = from; i < deck.length; i++) go([...b, deck[i]], i + 1);
  };
  go(board, 0);
  return { win, tie, n, equity: (win + tie / 2) / n };
}
/** The 2 and 4 rule in words, with how far it lands from the exact figure. */
function ruleOf(n, flop, exact, whose = "") {
  const x = n * (flop ? 4 : 2);
  const say = `Rule of ${flop ? 4 : 2}: ${s1(n, "out")} × ${flop ? 4 : 2} = ${x}%`;
  const far = (v) => {
    const d = v - exact * 100;
    const n = p1(Math.abs(d)).slice(0, -1);
    return `${n === "0" ? "the same as" : `${n} ${n === "1" ? "point" : "points"} ${d > 0 ? "above" : "below"}`} the exact ${p1(exact * 100)}${whose}`;
  };
  if (flop && n > 8) return `${say}, ${far(x)}. With more than 8 outs take one off for each extra: ${x - (n - 8)}%, ${far(x - (n - 8))}.`;
  return `${say}, ${far(x)}.`;
}

const RFI = [2, 3, 4, 5]; // not the small blind: its chart is too rough to call an answer right (aloneIn in trust.js)
const openLine = (seat) => Array(order(6).indexOf(seat)).fill("f");
export const playFreq = (pf, k) => {
  const f = pf.acts.findIndex((a) => a.t === "f");
  const q = (pf.chart || pf.grid)[k]; // first in, the untouched chart: a corrected row is a play and no share (close-opens.js)
  return q ? 1 - (f < 0 ? 0 : q[f]) : 0;
};
const token = (a) => (a.t === "r" ? (a.allin ? "a" : "r" + a.to) : a.t);

async function someRange(level, env) {
  const { rng } = env;
  if (level <= 3) {
    // A tight range that can be said in a few words.
    const p = int(rng, 5, 11);
    const k = int(rng, 8, 11);
    const suitedOnly = rng() < 0.4;
    const weights = Array(169).fill(0);
    for (let r = p; r < 13; r++) weights[r * 14] = 1;
    for (let r = k; r < 12; r++) {
      weights[12 * 13 + r] = 1;
      if (!suitedOnly) weights[r * 13 + 12] = 1;
    }
    const plus = (s, top) => s + (top ? "" : "+");
    return { who: "Their range", weights, text: `${plus(RANKS[p] + RANKS[p], p === 12)}, ${plus(`A${RANKS[k]}${suitedOnly ? "s" : ""}`, k === 11)}` };
  }
  const seat = one(rng, [2, 3, 4, 5]);
  const pf = await env.preflop(openLine(seat));
  const name = SEATS[6][seat];
  if (rng() < 0.55) return { who: `${name}'s opening range`, weights: pf.grid.map((_, k) => playFreq(pf, k)) };
  const open = pf.acts.find((a) => a.t === "r" && !a.allin);
  if (open) {
    const line = [...openLine(seat), token(open), ...Array(order(6).length - order(6).indexOf(seat) - 2).fill("f")];
    const v = await env.preflop(line);
    const call = v.acts.findIndex((a) => a.t === "c");
    const weights = v.grid.map((q) => (q && call >= 0 ? q[call] : 0));
    if (total(weights) > 8) return { who: `BB's calls against a ${name} open`, weights };
  }
  return { who: `${name}'s opening range`, weights: pf.grid.map((_, k) => playFreq(pf, k)) };
}

const WITHIN = [0, 10, 10, 8, 7, 6];
async function equityGame(level, env) {
  const { rng } = env;
  const within = WITHIN[level];
  const flop = level === 1 ? false : level === 3 ? rng() < 0.5 : rng() < 0.8;
  if (level <= 2 || rng() < 0.2) {
    const q = hunt(400, (late) => {
      const board = deal(rng, flop ? 3 : 4);
      const me = dealHand(rng, board);
      const foe = dealHand(rng, [...board, ...me]);
      const [a, b] = [strength([...me, ...board]), strength([...foe, ...board])];
      if (a === b) return null;
      const l = a < b ? countOuts(me, foe, board) : countOuts(foe, me, board);
      // Hopeless spots teach little, so keep only a few.
      if (l.outs.length < 4 && rng() > 0.12 + late) return null;
      return { board, me, foe, l, behind: a < b, a, b };
    });
    const { equity } = await env.equity({ a: [[comboOf(q.me), 1]], b: [[comboOf(q.foe), 1]], board: cardText(q.board) });
    const r = runouts(q.me, q.foe, q.board);
    const { l, behind } = q;
    const wins = `${r.win} of ${r.n} ${flop ? "runouts" : "rivers"}${r.tie ? `, and ${r.tie} more split the pot` : ""}`;
    return {
      kind: "slider", key: cardText([...q.me, ...q.foe, ...q.board]), ask: `What is your equity on this ${flop ? "flop" : "turn"}?`,
      board: q.board, hands: [{ who: "You", cards: q.me }, { who: "Them", cards: q.foe }], answer: equity * 100, within,
      why: `You win ${wins}. Right now you have ${describe(q.a)}. They have ${describe(q.b)}.`,
      tip: ruleOf(l.outs.length, flop, behind ? equity : 1 - equity, behind ? "" : " for them, and you have the rest"),
    };
  }
  for (;;) {
    const range = await someRange(level, env);
    const board = deal(rng, flop ? 3 : 4);
    const me = dealHand(rng, board);
    const now = standing(me, board, range.weights);
    if (now.n < 6) continue;
    const { equity } = await env.equity({ a: [[comboOf(me), 1]], b: range.weights, board: cardText(board) });
    if ((equity < 0.12 || equity > 0.93) && rng() < 0.85) continue;
    const move = equity * 100 - now.ahead * 100;
    return {
      kind: "slider", key: cardText([...me, ...board]) + range.who + (range.text || ""), ask: `What is your equity on this ${flop ? "flop" : "turn"}?`,
      board, hands: [{ who: "You", cards: me }], range, answer: equity * 100, within,
      why: `You have ${describe(strength([...me, ...board]))}, ahead of ${p1(now.ahead * 100)} of the range right now${now.tie > 0.005 ? ` and tied with ${p1(now.tie * 100)}` : ""}.`,
      tip: `Start from how much of the range you beat, then allow for the cards to come. Here they ${Math.abs(move) < 1 ? "change almost nothing" : `${move > 0 ? "add" : "take away"} ${p1(Math.abs(move))}`}.`,
    };
  }
}
const cardText = (cs) => cs.map((c) => RANKS[c >> 2] + "cdhs"[c & 3]).join("");
const comboOf = ([a, b]) => (a < b ? (b * (b - 1)) / 2 + a : (a * (a - 1)) / 2 + b);
/** Share of a range (169 weights) that a hand beats and ties before more cards come. */
export function standing(me, board, weights) {
  const dead = [...me, ...board];
  const mine = strength(dead);
  let n = 0;
  let w = 0;
  let t = 0;
  for (let c = 0; c < NC; c++) {
    const x = weights[CLASS[c]];
    if (x <= 1e-3 || dead.includes(COMBOS[c][0]) || dead.includes(COMBOS[c][1])) continue;
    const v = strength([...COMBOS[c], ...board]);
    n += x;
    if (v < mine) w += x;
    else if (v === mine) t += x;
  }
  return { n, ahead: n ? w / n : 0, tie: n ? t / n : 0 };
}

/* ---------- 2. pot odds ---------- */

export const needed = (pot, bet) => bet / (pot + 2 * bet);
export const mdf = (pot, bet) => pot / (pot + bet);
export const breakEven = (pot, bet) => bet / (pot + bet);

/** Four percentages at least `gap` apart, the right one among them, smallest first. */
function percentChoices(rng, right, traps, gap) {
  const r = Math.round(right * 100);
  const out = [r];
  const fits = (x) => x >= 3 && x <= 97 && out.every((y) => Math.abs(x - y) >= gap);
  for (const t of shuffle(rng, traps.map((x) => Math.round(x * 100)))) if (out.length < 4 && fits(t)) out.push(t);
  for (let i = 0; out.length < 4; i++) {
    const x = r + (rng() < 0.5 ? -1 : 1) * int(rng, gap, gap * 3 + Math.floor(i / 10));
    if (fits(x)) out.push(x);
  }
  out.sort((a, b) => a - b);
  return { options: out.map((x) => ({ text: x + "%", value: x })), answer: out.indexOf(r) };
}
const PLAIN = [[1, 3, "a third of the pot"], [1, 2, "half the pot"], [2, 3, "two thirds of the pot"], [3, 4, "three quarters of the pot"], [1, 1, "the pot"]];
async function oddsGame(level, env) {
  const { rng } = env;
  const gap = [0, 7, 6, 5, 4, 3][level];
  let pot;
  let bet;
  let size;
  if (level <= 2) {
    const [n, d, text] = one(rng, PLAIN);
    bet = n * int(rng, 1, 8);
    pot = (bet / n) * d;
    size = text;
  } else {
    pot = int(rng, 8, 90) / 2;
    bet = Math.max(1, Math.round(pot * (0.2 + rng() * (level >= 4 ? 1.6 : 1)) * 2) / 2);
    size = `${p0(bet / pot)} of the pot`;
  }
  const kind = one(rng, level === 1 ? ["need", "need", "mdf", "bluff"] : level < 4 ? ["need", "mdf", "bluff", "call"] : ["need", "mdf", "bluff", "call", "raise"]);
  const [n, m, b] = [needed(pot, bet), mdf(pot, bet), breakEven(pot, bet)];
  const base = { kind: "choice", key: `${kind} ${pot} ${bet}`, money: kind === "bluff" ? { pot, mine: bet } : { pot, bet } };
  if (kind === "need") {
    return {
      ...base, ...percentChoices(rng, n, [b, m, bet / pot, n / 2], gap), ask: "How much equity do you need to call?", note: `The pot is ${bb(pot)} bb. They bet ${bb(bet)} bb.`,
      why: `You put in ${bb(bet)} for a final pot of ${bb(pot)} + ${bb(bet)} + ${bb(bet)} = ${bb(pot + 2 * bet)}. ${bb(bet)} / ${bb(pot + 2 * bet)} = ${p1(n * 100)}.`,
      tip: `The bet is ${size}. Worth knowing by heart: half pot needs 25%, a pot-size bet 33%.`, exact: n,
    };
  }
  if (kind === "mdf") {
    return {
      ...base, ...percentChoices(rng, m, [n, b, 1 - n, m / 2], gap), ask: "How much of your range must continue?", note: `The pot is ${bb(pot)} bb. They bet ${bb(bet)} bb. Defend just enough that bluffing any two cards does not profit (MDF).`,
      why: `Minimum defence = pot / (pot + bet) = ${bb(pot)} / ${bb(pot + bet)} = ${p1(m * 100)}.`,
      tip: `It is what is left after the break-even bluff frequency: 100% − ${p1(b * 100)}. The bet is ${size}. A guide for rivers: flop bluffs have equity, so folding more there can be right.`, exact: m,
    };
  }
  if (kind === "bluff") {
    return {
      ...base, ...percentChoices(rng, b, [n, m, bet / pot, b / 2], gap), ask: "How often must they fold for the bluff to break even?", note: `The pot is ${bb(pot)} bb. You bluff ${bb(bet)} bb and never win when called.`,
      why: `You risk ${bb(bet)} to win ${bb(pot)}. ${bb(bet)} / (${bb(pot)} + ${bb(bet)}) = ${p1(b * 100)}.`,
      tip: `The bet is ${size}. Half pot has to work 33% of the time, a pot-size bet 50%.`, exact: b,
    };
  }
  if (kind === "raise") {
    const first = Math.max(1, Math.round(pot * (0.3 + rng() * 0.6) * 2) / 2);
    const to = Math.round(first * (2.5 + rng() * 1.5) * 2) / 2;
    const now = pot + first + to;
    const call = to - first;
    const x = call / (now + call);
    return {
      ...base, key: `raise ${pot} ${first} ${to}`, money: { pot, bet: to, mine: first }, ...percentChoices(rng, x, [call / now, to / (now + to), needed(pot, to), call / (pot + call)], gap),
      ask: "How much equity do you need to call the raise?", note: `The pot was ${bb(pot)} bb. You bet ${bb(first)} and they raise to ${bb(to)}.`,
      why: `You add ${bb(to)} − ${bb(first)} = ${bb(call)} for a final pot of ${bb(now + call)}. ${bb(call)} / ${bb(now + call)} = ${p1(x * 100)}.`,
      tip: "Your first bet is already in the pot, so only the extra chips count as the price.", exact: x,
    };
  }
  const away = (gap + 1 + rng() * (level <= 2 ? 14 : 7)) / 100;
  const eq = Math.round((rng() < 0.5 ? Math.max(0.04, n - away) : n + away) * 100);
  const yes = eq > n * 100;
  const gain = (eq / 100) * (pot + 2 * bet) - bet;
  return {
    ...base, key: `call ${pot} ${bet} ${eq}`, options: [{ text: "Fold", key: "f" }, { text: "Call", key: "c" }], answer: yes ? 1 : 0,
    ask: `You have ${eq}% equity and there is no more betting. Call or fold?`, note: `The pot is ${bb(pot)} bb. They bet ${bb(bet)} bb.`,
    why: `You need ${bb(bet)} / ${bb(pot + 2 * bet)} = ${p1(n * 100)} and have ${eq}%. Calling ${gain >= 0 ? "makes" : "loses"} ${Math.abs(gain).toFixed(2)} bb on average.`,
    tip: `The bet is ${size}. Compare the price with your equity; how strong the hand looks does not matter.`, exact: n, gap: Math.abs(eq - n * 100),
  };
}

/* ---------- 3. outs ---------- */

async function outsGame(level, env) {
  const { rng } = env;
  const flop = level === 1 ? false : rng() < 0.6;
  const wantDirty = level >= 3 && rng() < 0.3 + level * 0.1;
  const aim = int(rng, 1, level === 1 ? 10 : 16); // spreads the answers out
  const q = hunt(3000, (late) => {
    const board = deal(rng, flop ? 3 : 4);
    const me = dealHand(rng, board);
    const foe = dealHand(rng, [...board, ...me]);
    if (strength([...me, ...board]) >= strength([...foe, ...board])) return null;
    const x = countOuts(me, foe, board);
    // A card that splits the pot is half an out, so those spots have no single right count.
    if (x.ties.length || !x.outs.length || x.outs.length > 20) return null;
    if (wantDirty && !x.dirty.length && late < 0.7) return null;
    if (Math.abs(x.outs.length - aim) > 1 + late * 12) return null;
    return { board, me, foe, ...x };
  });
  const n = q.outs.length;
  const exact = flop ? runouts(q.me, q.foe, q.board).equity : n / q.left;
  const kinds = [...q.makes].sort((a, b) => b[1] - a[1]);
  const made = kinds.length === 1 ? `${n > 1 ? "all " : ""}for ${CAT[kinds[0][0]]}` : kinds.map(([c, k]) => `${k} for ${CAT[c]}`).join(", ");
  const spoiled = q.dirty.length > 4 ? ` ${q.dirty.length} more cards help you but leave them ahead.` : q.dirty.length ? ` ${prettyAll(highFirst(q.dirty))} ${q.dirty.length === 1 ? "helps you too, but leaves" : "help you too, but leave"} them ahead.` : "";
  return {
    kind: "pad", key: cardText([...q.me, ...q.foe, ...q.board]), ask: `How many ${flop ? "turn" : "river"} cards put you ahead?`, board: q.board,
    hands: [{ who: "You", cards: q.me }, { who: "Them", cards: q.foe }], answer: n, outs: highFirst(q.outs), dirty: highFirst(q.dirty),
    why: `${s1(n, "clean out")}${kinds.length === 1 ? "," : ":"} ${made}.${spoiled}`,
    tip: ruleOf(n, flop, exact) + (flop ? " Exact means both cards to come." : ""),
  };
}

/* ---------- 4. read the board ---------- */

const NUTS = [["Straight flush", 8], ["Four of a kind", 7], ["Full house", 6], ["Flush", 5], ["Straight", 4], ["Three of a kind", 3]];
/** Every two-card hand on a board with its strength, best first. */
export function allHands(board) {
  const out = [];
  for (const [a, b] of COMBOS) if (!board.includes(a) && !board.includes(b)) out.push({ cards: [b, a], v: strength([a, b, ...board]) });
  return out.sort((x, y) => y.v - x.v);
}
/** Pairs of ranks that make a straight with an unpaired flop: [[hi, lo]...]. */
export function straightsOn(board) {
  const b = new Set(board.map(rank));
  const out = [];
  for (let top = 12; top >= 3; top--) {
    const five = [0, 1, 2, 3, 4].map((i) => (top - i + 13) % 13);
    const miss = five.filter((r) => !b.has(r));
    if (miss.length === 2 && [...b].every((r) => five.includes(r))) out.push(miss.sort((x, y) => y - x));
  }
  return out;
}
const pairName = ([a, b]) => RANKS[a] + RANKS[b];
/** What a player could hold here: {straight, flush}, counting hands that use the board. */
export function possible(board) {
  const m = board.reduce((x, c) => x | (1 << rank(c)), 0);
  const w = (m << 1) | ((m >> 12) & 1);
  let straight = false;
  for (let t = 4; t <= 13; t++) {
    let n = 0;
    for (let i = 0; i < 5; i++) n += (w >> (t - i)) & 1;
    if (n >= 3) straight = true;
  }
  return { straight, flush: [0, 1, 2, 3].some((s) => board.filter((c) => suit(c) === s).length >= 3) };
}

async function boardGame(level, env) {
  const { rng } = env;
  const kind = one(rng, [["possible", "best", "ahead"], ["possible", "best", "ahead", "nuts"], ["best", "ahead", "nuts", "count"], ["ahead", "nuts", "nuts", "count"], ["ahead", "nuts", "nuts", "count"]][level - 1]);
  const size = () => (level <= 1 ? 3 : int(rng, 3, 5));
  if (kind === "possible") {
    const want = int(rng, 0, 3);
    const board = hunt(4000, () => {
      const b = highFirst(deal(rng, level === 1 ? 3 : int(rng, 3, 4)));
      const p = possible(b);
      return (p.straight ? 1 : 0) + (p.flush ? 2 : 0) === want && b;
    });
    const m = [0, 1, 2, 3].map((s) => board.filter((c) => suit(c) === s).length);
    const s = m.indexOf(Math.max(...m));
    const st = want & 1 ? allHands(board).find((x) => straightTop([...x.cards, ...board].reduce((y, c) => y | (1 << rank(c)), 0)) >= 0) : null;
    return {
      kind: "choice", key: "p" + cardText(board), board, ask: "Could someone have a straight or a flush here?", options: [{ text: "Neither" }, { text: "A straight" }, { text: "A flush" }, { text: "Both" }], answer: want,
      why: `${want & 1 ? `Straight: yes, for example ${prettyAll(st.cards)}.` : "Straight: no three cards here fit inside five ranks in a row."} ${want & 2 ? `Flush: yes, ${m[s]} cards share a suit.` : `Flush: no, at most ${s1(m[s], "card")} of one suit.`}`,
      tip: "A flush needs three of a suit on the board. A straight needs three ranks within a run of five, and the ace counts at both ends.",
    };
  }
  if (kind === "best") {
    const want = one(rng, [8, 7, 5, 4, 3]);
    const q = hunt(6000, () => {
      const board = highFirst(deal(rng, size()));
      const quick = possible(board);
      const paired = new Set(board.map(rank)).size < board.length;
      if ((want === 7) !== paired && want !== 8 || want === 3 && (quick.straight || quick.flush) || want === 4 && !quick.straight || (want === 5 || want === 8) && !quick.flush) return null;
      const all = allHands(board);
      return category(all[0].v) === want && category(strength5(board)) < 4 && { board, all };
    });
    const best = q.all[0];
    return {
      kind: "choice", key: "b" + cardText(q.board), board: q.board, ask: "What kind of hand is the nuts here?", options: NUTS.map(([text]) => ({ text })), answer: NUTS.findIndex((x) => x[1] === want),
      why: `The best hand possible is ${describe(best.v)}, made by ${prettyAll(best.cards)}.`,
      tip: want === 7 ? "Any paired board allows four of a kind, unless a straight flush is possible." : want === 3 ? "Unpaired, no three to a flush, no three to a straight: the top set is the nuts." : want === 8 ? "Three of a suit close together: check for the straight flush first." : "Work down from the top: straight flush, a paired board, flush, straight, set.",
    };
  }
  if (kind === "nuts") {
    const q = hunt(500, () => {
      const board = highFirst(deal(rng, size()));
      const all = allHands(board);
      const top = all.filter((x) => x.v === all[0].v);
      if (top.length > 60) return null; // the board nearly plays by itself
      const tiers = [...new Set(all.map((x) => x.v))].slice(1);
      const near = tiers.slice(0, [0, 40, 25, 14, 9, 6][level]);
      if (near.length < 3) return null;
      const picks = shuffle(rng, near).slice(0, 3).map((v) => one(rng, all.filter((x) => x.v === v)));
      return { board, all, next: tiers[0], right: one(rng, top), picks };
    });
    const list = shuffle(rng, [q.right, ...q.picks]);
    return {
      kind: "choice", key: "n" + cardText(q.board) + cardText(list.flatMap((x) => x.cards)), board: q.board, ask: "Which of these is the nuts?", options: list.map((x) => ({ cards: highFirst(x.cards), after: describe(x.v) })), answer: list.indexOf(q.right),
      why: `${prettyAll(highFirst(q.right.cards))} makes ${describe(q.right.v)}. Nothing beats it here.`,
      tip: `The next best hand possible is ${prettyAll(highFirst(q.all.find((x) => x.v === q.next).cards))}, ${describe(q.next)}.`,
    };
  }
  if (kind === "count") {
    const want = int(rng, 0, 3);
    const q = hunt(8000, () => {
      const board = highFirst(deal(rng, 3));
      if (new Set(board.map(rank)).size < 3) return null;
      const s = straightsOn(board);
      return s.length === want && { board, s };
    });
    return {
      kind: "choice", key: "c" + cardText(q.board), board: q.board, ask: "How many different holdings make a straight on this flop?", note: "Count ranks only: 87 is one holding, whatever the suits.",
      options: [0, 1, 2, 3].map((n) => ({ text: String(n), value: n })), answer: want,
      why: want ? `${q.s.map(pairName).join(", ")} ${want === 1 ? "makes" : "make"} a straight.` : "These three ranks do not fit inside any run of five.",
      tip: "Three in a row away from the ends: 3. One gap: 2. Two gaps: 1. Boards near the ace or deuce have fewer.",
    };
  }
  const q = hunt(6000, (late) => {
    const board = highFirst(deal(rng, size()));
    const seen = [...board];
    const hands = [0, 1, 2].map(() => {
      const h = dealHand(rng, seen);
      seen.push(...h);
      return h;
    });
    const v = hands.map((x) => strength([...x, ...board]));
    const s = [...v].sort((a, b) => b - a);
    if (s[0] === s[1]) return null;
    if (level >= 2 && category(s[0]) === 0) return null;
    if (late < 0.8 && level >= 3 && category(s[0]) !== category(s[1])) return null;
    if (late < 0.6 && level >= 5 && digit(s[0], 0) !== digit(s[1], 0)) return null;
    return { board, hands, v, s };
  });
  const at = q.v.indexOf(q.s[0]);
  const second = q.v.indexOf(q.s[1]);
  const same = category(q.s[0]) === category(q.s[1]);
  let k = 0;
  while (k < 5 && digit(q.s[0], k) === digit(q.s[1], k)) k++;
  return {
    kind: "choice", key: "a" + cardText([...q.board, ...q.hands.flat()]), board: q.board, ask: "Which hand is ahead right now?", options: q.hands.map((cards, i) => ({ cards, after: describe(q.v[i]) })), answer: at,
    why: `${prettyAll(q.hands[at])} has ${describe(q.s[0])}. Next is ${prettyAll(q.hands[second])} with ${describe(q.s[1])}.`,
    tip: same ? `Same kind of hand, so compare ranks in order: ${WORD[digit(q.s[0], k)]} beats ${WORD[digit(q.s[1], k)]}.` : `${cap(CAT[category(q.s[0])])} beats ${CAT[category(q.s[1])]}, whatever the ranks.`,
  };
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
/** Strength of the board alone; short boards are read as they are. */
const strength5 = (b) => strength(b);

/* ---------- 5. combos ---------- */

/** Combos of a kind of hand left once `dead` cards are seen. want: {hi, lo, how: "pair"|"any"|"s"|"o"} */
export function combosLeft({ hi, lo, how }, dead) {
  const free = (r) => [0, 1, 2, 3].filter((s) => !dead.includes(r * 4 + s));
  const [a, b] = [free(hi), free(lo)];
  if (hi === lo) return (a.length * (a.length - 1)) / 2;
  const suited = a.filter((s) => b.includes(s)).length;
  return how === "s" ? suited : how === "o" ? a.length * b.length - suited : a.length * b.length;
}
const wantName = (w) => RANKS[w.hi] + RANKS[w.lo] + (w.how === "s" ? "s" : w.how === "o" ? "o" : "");
function wantWhy(w, dead) {
  const left = (r) => 4 - dead.filter((c) => rank(c) === r).length;
  const [a, b, n] = [left(w.hi), left(w.lo), combosLeft(w, dead)];
  if (w.hi === w.lo) return `${s1(a, WORD[w.hi]).replace("sixs", "sixes")} left: ${a} × ${Math.max(0, a - 1)} / 2 = ${n}`;
  const all = `${a} × ${b} = ${a * b}`;
  if (!w.how || w.how === "any") return `${a} ${a === 1 ? WORD[w.hi] : many(w.hi)} and ${b} ${b === 1 ? WORD[w.lo] : many(w.lo)} left: ${all}`;
  const st = combosLeft({ ...w, how: "s" }, dead);
  return w.how === "s" ? `${s1(st, "suit")} still ${st === 1 ? "has" : "have"} both cards, so ${st}` : `${all}, less ${st} suited = ${n}`;
}
/** Whole-number answer: the pad when it fits, otherwise four numbers to pick from. */
function countAnswer(rng, n, traps) {
  if (n <= 20) return { kind: "pad", answer: n };
  const out = [n];
  for (const t of shuffle(rng, traps)) if (out.length < 4 && t > 0 && !out.includes(t)) out.push(t);
  while (out.length < 4) {
    const x = n + int(rng, -12, 12);
    if (x > 0 && !out.includes(x)) out.push(x);
  }
  out.sort((a, b) => a - b);
  return { kind: "choice", options: out.map((x) => ({ text: String(x), value: x })), answer: out.indexOf(n) };
}
async function combosGame(level, env) {
  const { rng } = env;
  const board = highFirst(deal(rng, level <= 2 ? 3 : int(rng, 3, 5)));
  const me = dealHand(rng, board);
  const dead = [...board, ...me];
  const base = { board, hands: [{ who: "You", cards: me }], key: cardText(dead) };
  const kind = one(rng, [["one"], ["one"], ["one", "one", "sets", "flush"], ["one", "sets", "flush", "two"], ["sets", "flush", "two", "two"]][level - 1]);
  const pickWant = () => {
    // Mostly hands that the visible cards take something away from.
    const seen = [...new Set(dead.map(rank))];
    const hi = rng() < (level === 1 ? 0.5 : 0.85) ? one(rng, seen) : int(rng, 6, 12);
    if (rng() < 0.35) return { hi, lo: hi, how: "pair" };
    let lo = rng() < 0.4 ? one(rng, seen) : int(rng, 5, 12);
    while (lo === hi) lo = int(rng, 5, 12);
    return { hi: Math.max(hi, lo), lo: Math.min(hi, lo), how: level === 1 ? "any" : one(rng, ["any", "any", "s", "o"]) };
  };
  if (kind === "one") {
    const w = pickWant();
    const n = combosLeft(w, dead);
    return {
      ...base, key: base.key + wantName(w), wants: [w], ask: `How many combos of ${wantName(w)} can they have?`, note: w.how === "any" ? "Suited and offsuit together." : undefined, ...countAnswer(rng, n, []),
      why: `${wantWhy(w, dead)}.`,
      tip: w.how === "pair" ? "Unseen pair: 6. One card gone: 3. Two gone: 1." : w.how === "s" ? "Suited starts at 4 and loses one for each suit you can see." : w.how === "o" ? "Offsuit starts at 12: multiply what is left, then take off the suited ones." : "Unpaired hands start at 4 × 4 = 16. Multiply what is left of each rank.",
    };
  }
  if (kind === "two") {
    const a = pickWant();
    let b = pickWant();
    while (b.hi === a.hi && b.lo === a.lo) b = pickWant();
    const n = combosLeft(a, dead) + combosLeft(b, dead);
    return {
      ...base, key: base.key + wantName(a) + wantName(b), wants: [a, b], ask: `How many combos of ${wantName(a)} and ${wantName(b)} together?`, note: a.how === "any" || b.how === "any" ? "No letter means suited and offsuit together." : undefined, ...countAnswer(rng, n, [16 + 6, 32, 28, 24]),
      why: `${wantName(a)}: ${wantWhy(a, dead)}. ${wantName(b)}: ${wantWhy(b, dead)}.`, tip: "Do each hand on its own, then add.",
    };
  }
  if (kind === "sets") {
    const rs = [...new Set(board.map(rank))];
    if (rs.length < board.length) return combosGame(level, env); // paired boards make full houses instead
    const parts = rs.map((r) => ({ hi: r, lo: r, how: "pair" }));
    const n = total(parts.map((w) => combosLeft(w, dead)));
    return {
      ...base, key: base.key + "sets", wants: parts, ask: "How many combos of pocket pairs have made a set?", ...countAnswer(rng, n, []),
      why: `${parts.map((w) => `${wantName(w)} ${combosLeft(w, dead)}`).join(", ")}: ${n} in all.`, tip: "Each board card allows 3 set combos. Holding one of that rank yourself cuts it to 1.",
    };
  }
  const suits = shuffle(rng, [0, 1, 2, 3]);
  const s = suits.find((x) => board.filter((c) => suit(c) === x).length >= 3);
  if (s === undefined) {
    // Deal a board with three of a suit and ask again about that.
    const u = suits[0];
    const three = shuffle(rng, Array.from({ length: 13 }, (_, r) => r * 4 + u)).slice(0, 3);
    const b = highFirst([...three, ...deal(rng, board.length - 3, three).filter((c) => suit(c) !== u)]);
    return flushCombos(rng, b, dealHand(rng, b), u);
  }
  return flushCombos(rng, board, me, s);
}
function flushCombos(rng, board, me, s) {
  const dead = [...board, ...me];
  const left = 13 - dead.filter((c) => suit(c) === s).length;
  const n = (left * (left - 1)) / 2;
  const word = ["clubs", "diamonds", "hearts", "spades"][s];
  const alt = (k) => (k * (k - 1)) / 2;
  return {
    board, hands: [{ who: "You", cards: me }], key: cardText(dead) + "fl", suited: s, ask: `How many combos hold two ${word}?`, ...countAnswer(rng, n, [alt(left + 1), alt(left - 1), alt(13), alt(left + 2)]),
    why: `${left} ${word} unseen: ${left} × ${left - 1} / 2 = ${n}.`, tip: "Count the unseen cards of the suit, then n × (n − 1) / 2. Ten unseen make 45, nine make 36, eight make 28.",
  };
}

/* ---------- 6. ranges ---------- */

const CLEAR = 0.15;
const seatWord = (seat) => (seat === 0 ? "call or raise" : "raise");
/** What the red button does, read from the actions there are: "Raise", or "Call or raise" where a call is part of the range too. */
export const upWord = (pf) => (pf.acts.some((a) => a.t === "c") ? "Call or raise" : "Raise");
const near = (k) => {
  const [r, c] = [Math.floor(k / 13), k % 13];
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, y]) => [r + x, c + y]).filter(([x, y]) => x >= 0 && y >= 0 && x < 13 && y < 13 && Math.sign(x - y) === Math.sign(r - c)).map(([x, y]) => x * 13 + y);
};
const shareOf = (freq) => total(freq.map((f, k) => f * classSize(k))) / NC;

/** No answer to go by: the chart contradicts itself there, or the hand was measured and neither play is wrong, or not the chart's (close-opens.js). */
const open = (pf, k) => outOfOrder(pf, k) !== null || (!!pf.measured?.[k] && (pf.measured[k].how !== "clear" || pf.measured[k].turned));
async function rangesGame(level, env) {
  const { rng } = env;
  const all = await Promise.all(RFI.map((s) => env.preflop(openLine(s))));
  const at = int(rng, 0, RFI.length - 1);
  const seat = RFI[at];
  const freq = all.map((pf) => pf.grid.map((_, k) => playFreq(pf, k)));
  const f = freq[at];
  const odd = all[at].grid.map((_, k) => open(all[at], k)); // nothing to ask
  const mixed = f.map((x, k) => k).filter((k) => !odd[k] && f[k] > CLEAR && f[k] < 1 - CLEAR);
  let k;
  if (mixed.length && rng() < 0.08) k = one(rng, mixed);
  else {
    const play = rng() < 0.5;
    const list = f.map((_, i) => i).filter((i) => !odd[i] && (play ? f[i] >= 1 - CLEAR : f[i] <= CLEAR));
    const from = list.length ? list : f.map((_, i) => i).filter((i) => !mixed.includes(i) && !odd[i]);
    // Hands next to the edge of the range are the hard ones. Clearer answers count for more.
    const weight = from.map((i) => {
      const edge = near(i).some((j) => play ? f[j] < 1 - CLEAR : f[j] > CLEAR);
      return Math.abs(2 * f[i] - 1) * (edge ? 0.3 + level * 0.6 : Math.max(0.05, 1.1 - level * 0.22));
    });
    let t = rng() * total(weight);
    k = from[weight.findIndex((w) => (t -= w) < 0)] ?? from[0];
  }
  const either = f[k] > CLEAR && f[k] < 1 - CLEAR;
  const who = tsolverPre() ? "The chart" : "The solver";
  const turned = (i) => !!all[i].grid[k]?.words; // a seat where the play to learn is not the chart's own: its share is left out
  const name = SEATS[6][seat];
  const [r, c] = [Math.floor(k / 13), k % 13];
  const u = shuffle(rng, [0, 1, 2, 3]);
  const cards = r > c ? [r * 4 + u[0], c * 4 + u[0]] : [c * 4 + u[0], r * 4 + u[1]];
  return {
    kind: "choice", key: `${seat} ${k}`, seat, cls: k, freq: f[k], either, ask: `${name}: ${upWord(all[at]).toLowerCase()} ${className(k)}, or fold?`,
    note: seat === 2 ? "6-max, 100 bb. You are first to act." : "6-max, 100 bb. Everyone before you folded.", hands: [{ who: name, cards }],
    options: [{ text: "Fold", key: "f" }, { text: upWord(all[at]), key: "r" }], answer: f[k] >= 0.5 ? 1 : 0,
    why: `${either ? "A mixed hand, so either is fine. " : ""}${freq.every((x) => x[k] >= 0.995) ? `${who} plays it from every one of these seats.` : freq.every((x) => x[k] < 0.005) && !RFI.some((_, i) => turned(i)) ? `${who} folds it from every one of these seats.` : `${who} plays it: ${RFI.map((s, i) => [s, i]).filter(([, i]) => !turned(i)).map(([s, i]) => `${SEATS[6][s]} ${p0(freq[i][k])}`).join(", ")}.`}`,
    tip: `${name} plays ${p1(shareOf(f) * 100)} of all hands here.`,
  };
}
async function paintGame(level, env) {
  const seat = one(env.rng, RFI);
  const pf = await env.preflop(openLine(seat));
  // A hand nobody can be sure of counts as a mixed one: it is neither missed nor too many.
  const freq = pf.grid.map((_, k) => (open(pf, k) ? 0.5 : playFreq(pf, k)));
  const all = pf.grid.map((_, k) => playFreq(pf, k));
  const name = SEATS[6][seat];
  return {
    kind: "paint", key: "paint " + seat, seat, freq, skip: new Set(pf.grid.map((_, k) => k).filter((k) => open(pf, k))), need: [0, 60, 68, 75, 81, 86][level], ask: `Paint the hands ${name} should ${seatWord(seat)}`, note: `6-max, 100 bb, ${seat === 2 ? "first to act" : "everyone before folded"}. Hands the solver mixes count little or nothing.`,
    why: `${name} plays ${p1(shareOf(all) * 100)} of all hands, ${Math.round(shareOf(all) * NC)} combos.`,
  };
}
/** Overlap of a painted range with the solver's, each hand weighted by combos and by how clear it is. */
export function paintScore(freq, painted) {
  let hit = 0;
  let missed = 0;
  let extra = 0;
  const miss = [];
  const add = [];
  freq.forEach((f, k) => {
    const w = classSize(k) * Math.abs(2 * f - 1);
    const mix = f > CLEAR && f < 1 - CLEAR;
    if (f >= 0.5 && painted.has(k)) hit += w;
    else if (f >= 0.5) (missed += w), !mix && miss.push(k);
    else if (painted.has(k)) (extra += w), !mix && add.push(k);
  });
  const all = hit + missed + extra;
  const big = (l) => l.sort((a, b) => classSize(b) * Math.abs(2 * freq[b] - 1) - classSize(a) * Math.abs(2 * freq[a] - 1));
  return { score: all ? (hit / all) * 100 : 100, miss: big(miss), extra: big(add), off: missed + extra };
}

/* ---------- 7. which hand bets more ---------- */

const EPS = 0.02;
const pools = new WeakMap();
/** Clear bettors and clear checkers at a node: the hand must also earn more that way. */
export function betPool(node) {
  if (pools.has(node)) return pools.get(node);
  const agg = node.acts.map(isAggro);
  const reach = node.reach[node.player];
  const top = reach.reduce((a, b) => Math.max(a, b), 0);
  const list = [];
  if (agg.some(Boolean) && !agg.every(Boolean)) for (const [c, h] of node.hands) {
    if (reach[c] < top * 0.15) continue;
    const f = total(h.freq.filter((_, i) => agg[i]));
    const on = Math.max(...h.ev.filter((_, i) => agg[i]));
    const off = Math.max(...h.ev.filter((_, i) => !agg[i]));
    if (f >= 0.5 ? on < off - EPS : off < on - EPS) continue;
    list.push({ c, f, on, off });
  }
  pools.set(node, list);
  return list;
}
const GAP = [0, 0.75, 0.65, 0.55, 0.5, 0.45];
/** A pair of hands with a clear gap from one node, or null when the node has none. */
export function betPair(node, level, rng) {
  const list = betPool(node);
  if (list.length < 2) return null;
  for (let i = 0; i < 300; i++) {
    const [x, y] = [one(rng, list), one(rng, list)];
    if (Math.abs(x.f - y.f) < GAP[level]) continue;
    if (x.c === y.c || CLASS[x.c] === CLASS[y.c]) continue;
    // Harder: hands of about the same strength that are still played differently.
    const [a, b] = [x, y].map((z) => read(COMBOS[z.c], node.board));
    if (level >= 3 && i < 200 && Math.abs(a.group - b.group) > (level >= 5 ? 0 : 1)) continue;
    return [x, y];
  }
  return null;
}
async function betNodes(env, id) {
  const t = await env.openFlop(id);
  const out = [];
  for (const [key, s] of t.stored) {
    if (!s.acts.some(isAggro)) continue;
    const steps = key === "" ? [] : key.split(".");
    if (steps.length > 1 || steps.some((x) => !/^\d+$/.test(x))) continue; // the first decisions only
    // A line the solver hardly ever takes is not solved closely enough to ask about.
    if (steps.length && (await t.node([])).mix[+steps[0]] < RARE) continue;
    out.push({ steps: steps.map(Number), node: await t.node(steps.map(Number)) });
  }
  return out;
}
async function betsGame(level, env) {
  const { rng } = env;
  for (const f of shuffle(rng, await env.flops()).slice(0, 6)) {
    let nodes;
    try {
      nodes = shuffle(rng, await betNodes(env, f.id));
    } catch {
      continue; // one unreadable flop must not end the game
    }
    // The widest gaps may not exist here, so settle for the next clear step down.
    for (let l = level; l <= 5; l++) for (const { steps, node } of nodes) {
      const pair = betPair(node, l, rng);
      if (!pair) continue;
      const names = f.seats.map((s) => seatsOf(f)[s] || "They");
      const me = names[node.player];
      const foe = names[1 - node.player];
      const facing = node.toCall > 0;
      const verb = facing ? "raise" : "bet";
      const at = pair[0].f > pair[1].f ? 0 : 1;
      const [hi, lo] = [pair[at], pair[1 - at]];
      const cards = (z) => highFirst(COMBOS[z.c]);
      const label = (z) => read(COMBOS[z.c], node.board).label;
      const cost = (z) => Math.abs(z.on - z.off);
      const word = (z) => `${prettyAll(cards(z))} ${verb}s ${p0(z.f)}`;
      const evs = node.at(lo.c).ev;
      const quiet = node.acts.map((_, i) => i).filter((i) => !isAggro(node.acts[i])).sort((x, y) => evs[y] - evs[x])[0];
      const other = { f: "folding", c: "calling", x: "checking" }[node.acts[quiet].t];
      return {
        kind: "choice", key: `${f.id} ${steps} ${pair.map((z) => z.c).sort()}`, spot: { id: f.id, steps, combos: pair.map((z) => z.c) }, board: node.board, ask: `Which hand should ${me} ${verb} more often?`,
        note: `${f.who}, ${f.pot_type}. ${facing ? `${foe} bets ${bb(node.toCall)} into ${bb(node.pot - node.toCall)}` : steps.length ? `${foe} checks` : `${me} acts first`}. ${facing ? "" : `Pot ${bb(node.pot)} bb.`}`.trim(),
        options: pair.map((z) => ({ cards: cards(z), after: `${verb}s ${p0(z.f)}` })), answer: at,
        why: `${word(hi)} (${label(hi)}), ${word(lo)} (${label(lo)}).`,
        tip: `With ${prettyAll(cards(lo))}, ${cost(lo) < 0.015 ? `${verb === "bet" ? "betting" : "raising"} and ${other} are worth about the same` : `${other} is worth ${cost(lo).toFixed(2)} bb more than ${verb === "bet" ? "betting" : "raising"}`}. Across the whole range ${me} ${verb}s ${p0(total(node.mix.filter((_, i) => isAggro(node.acts[i]))))}.`,
      };
    }
  }
  return null;
}
/** Is there at least one solved flop with a clear pair? */
export async function betsReady(env) {
  try {
    const list = await env.flops();
    return !!(list?.length && (await betsGame(1, { rng: Math.random, ...env })));
  } catch {
    return false;
  }
}

/* ---------- making and marking ---------- */

const MAKE = { equity: equityGame, odds: oddsGame, outs: outsGame, board: boardGame, combos: combosGame, ranges: rangesGame, paint: paintGame, bets: betsGame };
/** `recent` is a list of keys to avoid; it is kept short here. */
export async function make(id, level, env, recent = []) {
  const e = { rng: Math.random, ...env };
  const l = Math.min(5, Math.max(1, Math.round(level)));
  let q;
  for (let i = 0; i < 6; i++) {
    const x = await MAKE[id](l, e);
    if (!x) throw new Error("There is no question for this game yet.");
    // A game with few questions, as the five seats to paint, has none left that is new: then the one that is longest ago, not the last one again.
    if (!q || recent.lastIndexOf(x.key) < recent.lastIndexOf(q.key)) q = x;
    if (!recent.includes(q.key)) break;
  }
  recent.push(q.key);
  if (recent.length > 40) recent.shift();
  // Flops read best from the highest card down; the turn and river stay where they fell.
  if (q.board) q.board = [...highFirst(q.board.slice(0, 3)), ...q.board.slice(3)];
  return { game: id, level: l, ...q };
}

/** Mark an answer. off: distance in points, outs or combos; 0 or 1 where there is no distance. */
export function score(q, given) {
  if (q.kind === "slider") {
    const off = Math.abs(given - q.answer);
    return { ok: off <= q.within, off: Math.round(off * 10) / 10 };
  }
  if (q.kind === "pad") return { ok: given === q.answer, off: Math.abs(given - q.answer) };
  if (q.kind === "paint") {
    const s = paintScore(q.freq, given);
    return { ...s, ok: s.score >= q.need, off: Math.round(s.off) };
  }
  const ok = given === q.answer || !!q.either;
  const [a, b] = [q.options[given]?.value, q.options[q.answer].value];
  return { ok, off: ok ? 0 : a === undefined || b === undefined ? 1 : Math.abs(a - b) };
}
/** Difficulty follows the player: about two right answers in three keeps it level. */
export const nextLevel = (level, ok) => Math.min(5, Math.max(1, level + (ok ? 0.25 : -0.5)));
