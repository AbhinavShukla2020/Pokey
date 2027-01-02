// Flops, turns and rivers solved ahead for the lessons (data/lesson-spots.json, made by trainer/lesson-data.mjs),
// and the graded questions that show a lesson has been mastered. No page here, so it can be tested on its own.
import { bb, pct, sum } from "./util.js";
import { CLASS, COMBOS, className, deckWithout, parse, prettyAll, read } from "./cards.js";
import { ROUGH, SEATS, counts, disorder, doubtful, grade, isAggro, outOfOrder, preflopMix, readAct } from "./model.js";
import { preflop } from "./engine.js";
import { weigh } from "./preflop-why.js";
import { ask } from "./files.js";

let book;
/** {made, preflop, spots: [{id, board, line, stack, who, seats, pot, left, nodes: {name: node}}]}; node as packed by lesson-data.mjs. */
export const lessonBook = () => (book ??= ask(new URL("../data/lesson-spots.json", import.meta.url)).then((r) => {
  if (!r.ok) throw new Error("The solved examples could not be loaded.");
  return r.json();
}).catch((e) => ((book = null), Promise.reject(e))));

/** One solved decision, unpacked: acts as actions, mix 0..1, hands [{c, freq, ev}]. */
export async function lessonNode(spot, board, node) {
  const s = (await lessonBook()).spots.find((x) => x.id === spot && x.board === board);
  if (!s?.nodes[node]) throw new Error(`no solved example ${spot} ${board} ${node}`);
  return unpack(s, node);
}
export const boardsOf = async (spot, node) => (await lessonBook()).spots.filter((x) => x.id === spot && x.nodes[node]).map((x) => x.board);
export function unpack(s, node) {
  const n = s.nodes[node];
  const na = n.acts.length;
  return { ...n, spot: s, id: `${s.id}|${s.board}|${node}`, acts: n.acts.map(readAct), hands: n.hands.map((x) => ({ c: x[0], freq: x.slice(1, 1 + na).map((f) => f / 100), ev: x.slice(1 + na) })) };
}

/** What a hand without a pair may have going for it, best first: a draw, or on the river the draw it missed. */
export const HOPES = ["flush draw", "straight draw", "gutshot", "backdoor flush draw", "nothing", "missed flush draw", "missed straight draw", "missed gutshot"];
/** One of HOPES, or null for a hand that has something already. */
export function hopeOf(cards, board) {
  if (read(cards, board).group > 1) return null;
  const late = board.length === 5;
  const has = read(cards, late ? board.slice(0, 4) : board).draws.map((x) => (x.k === "backdoor" ? "backdoor flush draw" : x.k));
  const k = HOPES.find((x) => has.includes(x)) || "nothing";
  return late && k !== "nothing" ? "missed " + k : k;
}

/* ---------- words ---------- */

export const KIND = (a) => (a.t === "b" || a.t === "r" ? "up" : a.t);
/** "check", "call", "fold", "bet 33% of the pot", "raise to 8.65 bb", "go all-in" */
export const doSay = (a, pot) => (a.t === "f" ? "fold" : a.t === "x" ? "check" : a.t === "c" ? "call" : a.allin ? "go all-in" : a.t === "b" ? `bet ${Math.round((a.to / pot) * 100)}% of the pot` : `raise to ${bb(a.to)} bb`);
const DOING = { f: "Folding", x: "Checking", c: "Calling", b: "Betting", r: "Raising" };
/** "check 51%, bet 33% of the pot 34%" biggest first, leaving out slivers. */
export const mixSay = (acts, freq, pot) => acts.map((a, i) => [doSay(a, pot), freq[i]]).filter((x) => x[1] >= 0.03).sort((a, b) => b[1] - a[1]).map(([t, f]) => (f > 0.97 ? `${t} nearly always` : `${t} ${pct(f)} of the time`)).join(", ");
/** Share of the range that bets, raises or calls, as one number. */
export const share = (n, kind) => sum(n.mix.filter((_, i) => KIND(n.acts[i]) === kind));
/** Average size of the bets made, as a share of the pot, or null. */
export function betSize(n) {
  const w = share(n, "up");
  return w < 0.02 ? null : sum(n.acts.map((a, i) => (KIND(a) === "up" ? n.mix[i] * (a.to / n.pot) : 0))) / w;
}
const ends = { c: "calls", x: "checks" };
/** What happened on the way to a node: "BB checks, BTN bets 1.81 bb, BB calls, turn 2♠". */
export function trailSay(n) {
  const out = [];
  let p = 0;
  let cards = 3;
  for (const t of n.trail) {
    if (/^[2-9TJQKA][cdhs]$/.test(t)) {
      out.push(`${cards++ === 3 ? "turn" : "river"} ${prettyAll(parse(t))}`);
      p = 0;
      continue;
    }
    const a = readAct(t);
    out.push(`${n.spot.who[p]} ${ends[a.t] || (a.t === "b" ? `bets ${bb(a.to)} bb` : `raises to ${bb(a.to)} bb`)}`);
    p = 1 - p;
  }
  return out.join(", ");
}

/* ---------- questions the solver grades ---------- */

/** The decision (model.js) behind a packed hand, enough for the table, the grader and the tutor. */
export function decisionOf(n, h) {
  const s = n.spot;
  const cards = [...COMBOS[h.c]].reverse();
  const seats = SEATS[6].map((name, i) => {
    const q = s.seats.indexOf(i);
    return { name, stack: q < 0 ? s.stack : n.stacks[q], bet: q < 0 ? 0 : n.bets[q], folded: q < 0, button: i === 5, hero: q === n.p };
  });
  return { kind: "lesson", key: n.id, title: `${s.who[n.p]} vs ${s.who[1 - n.p]}`, street: n.board.length - 2, board: n.board, pot: n.pot, toCall: n.toCall, seats, hero: { seat: s.seats[n.p], cards }, history: [trailSay(n)], acts: n.acts, freq: h.freq, ev: h.ev, view: null };
}
/** How clear a hand is: what the second-best kind of play gives up, as a share of the pot, and the best kind. */
function clear(acts, ev, pot) {
  const best = {};
  acts.forEach((a, i) => (best[KIND(a)] = Math.max(best[KIND(a)] ?? -1e9, ev[i])));
  const l = Object.entries(best).sort((a, b) => b[1] - a[1]);
  return { kind: l[0][0], gap: l.length > 1 ? (l[0][1] - l[1][1]) / pot : 1 };
}
/** Close decisions make bad questions: whoever misses one has not made a mistake. */
export const CLEAR = 0.02;
const sorted = (n) => n.hands.map((h) => ({ ...h, ...clear(n.acts, h.ev, n.pot) })).filter((h) => sum(h.freq.filter((_, i) => KIND(n.acts[i]) === h.kind)) > 0.85);
export const clearHands = (n) => sorted(n).filter((h) => h.gap >= CLEAR);
export const nearHands = (n) => sorted(n).filter((h) => h.gap < CLEAR && h.gap >= 0.003);

const any = (l, rnd) => l[Math.floor(rnd() * l.length)];

/** The strength groups of cards.js in words that are true of every hand in them, as part of an answer about one of those hands. */
const LIKE = [, , "Low pairs", "Weaker top pairs and second pairs", "Strong top pairs and overpairs", "Two pair and trips", "Sets, straights and flushes", "Full houses", "The very best hands"];
const HOPELIKE = { "flush draw": "Flush draws without a pair", "straight draw": "Open-ended straight draws without a pair", gutshot: "Gutshots without a pair", "backdoor flush draw": "Hands without a pair, with a backdoor flush draw", nothing: "Hands without a pair or a draw", "missed flush draw": "Missed flush draws", "missed straight draw": "Missed straight draws", "missed gutshot": "Missed gutshots" };
/**
 * What the solver does with hands of the same kind here, or "" when no kind says it well: a pair with a flush or straight draw is
 * played for its draw, so it is not held against bare pairs, and what lies on the board for everybody is nobody's own hand.
 */
export function groupSay(n, cards) {
  const r = read(cards, n.board);
  const say = (name, w, f) => (w < 0.02 ? "" : `${name} here: ${mixSay(n.acts, f.map((x) => x / 100), n.pot)}.`);
  if (r.group < 2) {
    if (/on the board|counterfeited/.test(r.text)) return "";
    const k = hopeOf(cards, n.board);
    const [w = 0, ...f] = n.hopes?.[k] || [];
    return say(HOPELIKE[k], w, f);
  }
  if (r.draws.some((d) => d.k === "flush draw" || d.k === "straight draw") || /board['\u2019]s|on the board/.test(r.text)) return "";
  const [w, ...f] = n.groups[r.group];
  return say(LIKE[r.group], w, f);
}
/** A question about hand h of a packed decision, or null where the solution contradicts itself. */
export function askPost(n, h) {
  const d = decisionOf(n, h);
  if (d.acts.some((_, i) => doubtful(d, i, true))) return null; // no question where the solution contradicts itself
  const s = n.spot;
  return {
    d, id: `${n.id}|${CLASS[h.c]}`, kind: h.kind, acts: d.acts, freq: d.freq,
    say: `${s.pot > 15 ? "3-bet pot" : "Raised pot"}, ${s.stack} bb stacks. ${cap(trailSay(n) || `${s.who[0]} acts first`)}. ${s.who[n.p]} to act.`,
    answer(i) {
      const g = grade(d, i, { raw: true });
      const top = d.freq.indexOf(Math.max(...d.freq));
      // The size of a bet is not what is asked: whatever costs next to nothing is right. A play without a grade is right only if it is the kind the solver
      // makes and earns no less than not betting (`under`), or costs next to nothing too; an all-in for many pots stays neither.
      const right = g.share < 0.01 && !g.under && (typeof g.share === "number" || !!g.deep || KIND(d.acts[i]) === h.kind || (Math.max(...d.ev) - d.ev[i]) / n.pot < 0.01);
      return { right, why: `With ${prettyAll(d.hero.cards)}, ${read(d.hero.cards, d.board).label}, the solver ${/^go/.test(doSay(d.acts[top], n.pot)) ? "goes all-in" : third(doSay(d.acts[top], n.pot))} ${pct(d.freq[top])} of the time.${right ? "" : typeof g.loss !== "number" || !g.share ? " It seldom plays it your way." : ` ${DOING[d.acts[i].t]} gives up ${bb(g.loss)} bb in a pot of ${bb(n.pot)}.`} ${groupSay(n, d.hero.cards)}` };
    },
  };
}
/**
 * A question of a lesson about one kind of hand in a solved spot: {cards, board, acts, freq, good, why}. `kind` is one of
 * HOPES or a made hand as cards.js calls it ("second pair", "top pair, good kicker"); the clearest such hand is taken, whatever the ranges are today.
 */
export function askKind(n, kind) {
  const of = (h) => { const r = read(COMBOS[h.c], n.board); return [hopeOf(COMBOS[h.c], n.board), r.cat, r.text].includes(kind); };
  const l = n.hands.filter(of).map((h) => ({ ...h, ...clear(n.acts, h.ev, n.pot), sure: Math.max(...["f", "x", "c", "up"].map((k) => sum(h.freq.filter((_, i) => KIND(n.acts[i]) === k)))) }));
  const h = l.sort((a, b) => (b.sure > 0.85) - (a.sure > 0.85) || b.gap - a.gap || a.c - b.c).find((x) => askPost(n, x));
  if (!h) throw new Error("rare hand");
  const q = askPost(n, h);
  const all = n.acts.map((_, i) => q.answer(i));
  return { cards: q.d.hero.cards, board: n.board, acts: n.acts, pot: n.pot, freq: h.freq, good: all.map((r) => r.right), why: all.find((r) => r.right).why, kind: h.kind, gap: h.gap };
}
const third = (t) => t.replace(/^(\w+)/, "$1s");
const cap = (t) => t[0].toUpperCase() + t.slice(1);

/** "f f R" to a real line, each R the size the solver uses there, L its larger one. */
export async function realLine(pattern, opt = {}) {
  const line = [];
  for (const t of pattern.split(" ").filter(Boolean)) {
    if (t !== "R" && t !== "L") line.push(t);
    else {
      const pf = await preflop([...line], { ...opt, ...(t === "L" && { big: true }) });
      const a = !pf.over && (pf.acts.find((x) => x.t === "r" && !x.allin) || pf.acts.find((x) => x.t === "r"));
      if (!a) throw new Error("The solver has no raise here.");
      line.push(a.allin ? "a" : "r" + a.to);
    }
  }
  return line;
}
async function askPre(src, used, rnd, want) {
  const opt = src.stack ? { stack: src.stack } : {};
  const line = await realLine(src.line, opt);
  const pf = await preflop(line, opt);
  if (!pf.known || pf.over || disorder(pf) > ROUGH) return null;
  const reach = pf.seats[pf.seat].reach;
  const main = pf.grid.map((q) => (q ? q.indexOf(Math.max(...q)) : -1));
  // Hands beside the edge of a range teach something; 7-2 offsuit does not.
  const edge = (k) => [-1, 1, -13, 13, -14, 14].some((x) => main[k + x] >= 0 && KIND(pf.acts[main[k + x]]) !== KIND(pf.acts[main[k]]));
  // The trained strategy has a few loose threads: it may raise a hand and fold the same one with a better kicker.
  const plays = (k) => (main[k] < 0 ? null : KIND(pf.acts[main[k]]) !== "f");
  const odd = (k) => {
    const [r, c] = [Math.floor(k / 13), k % 13];
    if (r === c) return false;
    const step = r > c ? 1 : 13; // suited hands sit in rows of their high card, offsuit in columns
    for (let x = 1; x < 13; x++) for (const y of [k + x * step, k - x * step]) {
      if (y < 0 || y > 168 || (step === 1 ? Math.floor(y / 13) !== r : y % 13 !== c)) continue;
      const other = step === 1 ? y % 13 : Math.floor(y / 13);
      const high = step === 1 ? r : c;
      if (other >= high || plays(y) === null) continue;
      if (plays(k) ? y > k && !plays(y) : y < k && plays(y)) return true;
    }
    return false;
  };
  const ok = pf.grid.map((q, k) => k).filter((k) => !odd(k) && outOfOrder(pf, k) === null).filter((k) => pf.grid[k] && !pf.grid[k].words && reach[k] > 0.4 && Math.max(...pf.grid[k]) > 0.88 && edge(k) && !used.has(`${src.line}|${k}`));
  const kinds = [...new Set(ok.map((k) => KIND(pf.acts[main[k]])))];
  const kind = kinds.includes(want) ? want : any(kinds, rnd);
  const from = ok.filter((k) => KIND(pf.acts[main[k]]) === kind);
  if (!from.length) return null;
  const k = any(from, rnd);
  const list = COMBOS.map((_, c) => c).filter((c) => CLASS[c] === k);
  const cards = [...COMBOS[any(list, rnd)]].reverse();
  const names = SEATS[pf.seats.length];
  const freq = pf.grid[k];
  const d = { kind: "lesson", key: "pf|" + line.join(" "), title: names[pf.seat], street: 0, board: [], pot: pf.pot, toCall: pf.toCall, seats: pf.seats.map((s, i) => ({ name: names[i], stack: s.stack, bet: s.bet, folded: s.folded, button: i === names.length - 1, hero: i === pf.seat })), hero: { seat: pf.seat, cards }, history: [], acts: pf.acts, freq, ev: null, view: pf };
  await weigh(Object.assign(d, { line }), opt);
  if (doubtful(d)) return null; // nor where nobody can say which is better
  // A 3-bet by the big blind often has no grade. Then it is not among the answers, and the question is whether to call or fold.
  const open = d.acts.map((_, i) => i).filter((i) => i !== main[k] && !counts(grade(d, i)));
  if (open.some((i) => !isAggro(d.acts[i]))) return null;
  const on = d.acts.map((_, i) => i).filter((i) => !open.includes(i));
  if (on.length < 2 || on.some((i) => grade(d, i).tied)) return null;
  // Played out by itself another answer may be worth as much (defend.js): no question then.
  if (d.worth && on.some((i) => KIND(d.acts[i]) !== kind && grade(d, i).score === 100)) return null;
  const done = pf.log.filter((l) => l.a.t !== "f").map((l) => `${names[l.seat]} ${l.a.t === "c" ? "calls" : `raises to ${bb(l.a.to)} bb`}`);
  const shown = { acts: on.map((i) => pf.acts[i]), freq: on.map((i) => freq[i]) };
  return {
    d: open.length ? { ...d, ...shown } : d, id: `${src.line}|${k}`, kind, ...shown,
    say: `Before the flop, ${src.stack || 100} bb stacks. ${done.length ? done.join(", ") : (line.length ? "Everyone before you has folded" : "You are first to act")}. ${open.length ? "A 3-bet has no grade here, so choose between the others. " : ""}${names[pf.seat]} to act.`,
    answer(i) {
      const right = grade(d, on[i]).score === 100;
      const mix = preflopMix(pf).mix;
      return { right, why: `With ${className(k)} the solver ${third(doSay(pf.acts[main[k]], pf.pot))} ${pct(freq[main[k]])} of the time. Its whole range here: ${mixSay(pf.acts, mix, pf.pot)}.` };
    },
  };
}
const pick3 = (at, wrong, rnd) => [at, ...[...new Set(wrong)].filter((x) => x !== at).sort(() => rnd() - 0.5).slice(0, 2)];
const choice = (id, ask, list, at, why, more = {}) => ({ id, kind: list.indexOf(at), options: list, ask, answer: (i) => ({ right: list[i] === at, ok: list.indexOf(at), why }), ...more });
const SIZES = [[1, 4, "a quarter of the pot"], [1, 3, "a third of the pot"], [1, 2, "half the pot"], [2, 3, "two thirds of the pot"], [3, 4, "three quarters of the pot"], [1, 1, "the full pot"], [3, 2, "one and a half times the pot"], [2, 1, "twice the pot"]];
/** Sums about a bet, with the bet and the pot in chips. */
function askPrice(rnd) {
  const [n, d, words] = any(SIZES, rnd);
  const u = 2 + Math.floor(rnd() * 9);
  const [bet, pot] = [n * u, d * u];
  const all = { need: bet / (pot + 2 * bet), work: bet / (pot + bet), hold: pot / (pot + bet) };
  const kind = any(Object.keys(all), rnd);
  const at = Math.round(all[kind] * 100);
  const wrong = [...Object.values(all).map((x) => Math.round(x * 100)), at + 12, at - 9, at + 21].filter((x) => x > 4 && x < 96 && Math.abs(x - at) >= 5);
  const list = pick3(at, wrong, rnd).sort((a, b) => a - b).map((x) => x + "%");
  const ask = { need: `You face a bet of ${bet} into a pot of ${pot}. How much equity does a call need?`, work: `You bluff ${bet} into a pot of ${pot} with no equity when called. How often must they fold for you to break even?`, hold: `They bet ${bet} into ${pot} on the river. What share of your range keeps a pure bluff from making money?` }[kind];
  const why = { need: `Call / (pot + bet + call) = ${bet} / ${pot + 2 * bet} = ${at}%.`, work: `Bet / (pot + bet) = ${bet} / ${pot + bet} = ${at}%.`, hold: `Pot / (pot + bet) = ${pot} / ${pot + bet} = ${at}%.` }[kind];
  return choice(`price|${kind}|${n}/${d}|${u}`, ask, list, at + "%", `${why} The bet is ${words}.`);
}
/** How many ways are left for a hand, given the cards in sight. */
function askCombos(rnd) {
  const k = any(COMBOS.map((_, c) => CLASS[c]), rnd);
  const pair = k % 14 === 0;
  const names = className(k);
  const ways = COMBOS.filter((_, c) => CLASS[c] === k);
  const own = [...new Set(ways.flat())].sort(() => rnd() - 0.5);
  const seen = own.slice(0, rnd() < 0.3 ? 0 : rnd() < 0.7 ? 1 : 2);
  const deck = deckWithout(own);
  while (seen.length < 5) seen.push(deck.splice(Math.floor(rnd() * deck.length), 1)[0]);
  const at = ways.filter((c) => !c.some((x) => seen.includes(x))).length;
  const full = pair ? 6 : names.endsWith("s") ? 4 : 12;
  const list = pick3(at, [full, at + 1, at + 3, at - 1, at + 2, 16].filter((x) => x >= 0), rnd).sort((a, b) => a - b);
  seen.sort(() => rnd() - 0.5);
  const [me, board] = [seen.slice(0, 2).sort((a, b) => b - a), seen.slice(2).sort((a, b) => b - a)];
  return choice(`ways|${k}|${seen}`, `How many ways are left for someone to hold ${pair ? "pocket " + names : names.endsWith("s") ? names.slice(0, 2) + " suited" : names.slice(0, 2) + " offsuit"}?`, list, at, `${full} ways before any card is seen. ${at === full ? "None of the five cards you see is one of theirs, so all are left." : `The cards you see take away ${full - at}, which leaves ${at}.`}`, { cards: { me, board } });
}
/** Two solved flops: where does the solver bet more often, or bigger? Only pairs that differ clearly. */
async function askPair({ spot, node, by = "often" }, rnd) {
  const list = await Promise.all((await boardsOf(spot, node)).map((b) => lessonNode(spot, b, node)));
  const v = (n) => (by === "often" ? share(n, "up") : betSize(n));
  const pairs = list.flatMap((a) => list.filter((b) => v(a) !== null && v(b) !== null && v(a) - v(b) > 0.2 && (by === "often" || Math.min(share(a, "up"), share(b, "up")) > 0.2)).map((b) => [a, b]));
  if (!pairs.length) return null;
  const [more, less] = any(pairs, rnd);
  const two = rnd() < 0.5 ? [more, less] : [less, more];
  const say = (n) => `On ${prettyAll(n.board)} it bets ${pct(share(n, "up"))} of its hands${betSize(n) ? `, ${pct(betSize(n))} of the pot on average` : ""}.`;
  return { id: `pair|${by}|${spot}|${more.board}|${less.board}`, kind: two.indexOf(more), boards: two.map((n) => n.board), options: two.map((n) => prettyAll(n.board)), say: `${more.spot.who.join(" and ")} saw this flop. ${cap(trailSay(more) || `${more.who} acts first`)}.`, ask: by === "often" ? `On which flop does ${more.who} bet more of its hands?` : `On which flop does ${more.who} choose the bigger bets?`,
    answer: (i) => ({ right: two[i] === more, ok: two.indexOf(more), why: `${say(more)} ${say(less)}` }) };
}
/** Two hands and a flop: what is yours worth? Counted over every turn and river, not estimated. */
async function askShare(rnd) {
  const { runouts } = await import("./quickfire-games.js");
  for (let go = 0; go < 60; go++) {
    const deck = deckWithout([]);
    const take = () => deck.splice(Math.floor(rnd() * deck.length), 1)[0];
    const flop = [take(), take(), take()].sort((a, b) => b - a);
    const [me, foe] = [[take(), take()].sort((a, b) => b - a), [take(), take()].sort((a, b) => b - a)];
    const [a, b] = [read(me, flop), read(foe, flop)];
    if (Math.max(a.group, b.group) < 3 || (a.group < 2 && !a.draws.some((x) => x.k !== "backdoor"))) continue;
    const e = runouts(me, foe, flop).equity;
    if (e < 0.08 || e > 0.92) continue;
    const at = Math.round(e * 20) * 5;
    const wrong = [at - 45, at - 25, at + 25, at + 45].filter((x) => x >= 5 && x <= 95).sort(() => rnd() - 0.5).slice(0, 2);
    const list = [at, ...wrong].sort((x, y) => x - y);
    return {
      cards: { me, foe, board: flop }, id: `eq|${me}|${flop}`, kind: list.indexOf(at), options: list.map((x) => `About ${x}%`), ask: "Both hands are face up and all the money is in. How often do you win?",
      answer: (i) => ({ right: list[i] === at, ok: list.indexOf(at), why: `Counted over every turn and river it is ${pct(e, 1)}. You have ${a.label}, they have ${b.label}.` }),
    };
  }
  return null;
}

/**
 * The next question for a lesson: `prove` is its list of sources, {spot, node, boards?, draws?: only hands with a draw} a solved decision,
 * {multi: {facing, street?, kinds?}} one in a stored multiway pot (multiway.js), {late: {from, at, hands}} one on a turn or river solved for the purpose (late.js), {line, stack?} a preflop one, {spot, node, by: "often" | "big"} two flops to compare, {share}, {price} or {ways} a sum.
 * `kinds` counts the right answers asked so far by kind, so that always betting or always folding cannot pass.
 */
export async function nextQuestion(prove, { used = new Set(), kinds = {}, rnd = Math.random, at = 0 } = {}) {
  const solved = prove.filter((x) => x.node && !x.by);
  const rest = prove.filter((x) => !solved.includes(x));
  // Decisions with real hands take every other turn when there are other questions too.
  const turns = solved.length ? (rest.length ? rest.flatMap((x) => [null, x]) : [null]) : rest;
  // Where the lesson has nothing but pots with several players, and none of its spots is graded, there is nothing to ask.
  if (prove.every((x) => x.multi)) {
    const { gradedStreets } = await import("./multiway-lib.js");
    if (!prove.some((x) => gradedStreets(x.multi).length)) throw Object.assign(new Error("Nothing here is graded."), { shut: true });
  }
  for (let go = 0; go < 90; go++) { // two bluffs to compare are on about one river in ten, and a river is asked about twice
    const src = turns[(at + go) % turns.length];
    let q = null;
    if (!src) q = await askSolved(solved, used, kinds, rnd);
    else if (src.share) q = await askShare(rnd);
    else if (src.price) q = askPrice(rnd);
    else if (src.ways) q = askCombos(rnd);
    else if (src.by) q = await askPair(src, rnd);
    else if (src.multi) q = await (await import("./multiway.js")).askMulti(src.multi, { used, rnd, want: ["f", "up", "c", "x"].sort((a, b) => (kinds[a] || 0) - (kinds[b] || 0) || rnd() - 0.5) });
    else if (src.late) q = await (await import("./late.js")).askLate(src.late, { used, rnd, kinds, even: go < 8, want: ["f", "up", "c", "x"].sort((a, b) => (kinds[a] || 0) - (kinds[b] || 0) || rnd() - 0.5) });
    else if (src.line !== undefined) {
      // The answer asked least so far, unless its hands keep being doubtful (many calls from the big blind are): then any.
      const want = ["f", "up", "c", "x"].sort((a, b) => (go < 10 ? (kinds[a] || 0) - (kinds[b] || 0) : 0) || rnd() - 0.5)[0];
      q = await askPre(src, used, rnd, want);
    }
    if (q && !used.has(q.id)) return q;
  }
  throw new Error("No question came up.");
}
/** A clear hand from any of these spots, of the kind asked least so far. */
async function askSolved(list, used, kinds, rnd) {
  const nodes = (await Promise.all(list.map(async (x) => Promise.all((await boardsOf(x.spot, x.node)).filter((b) => !x.boards || x.boards.includes(b)).map(async (b) => ({ ...(await lessonNode(x.spot, b, x.node)), draws: x.draws })))))).flat();
  const all = nodes.map((n) => [n, clearHands(n).filter((h) => (!n.draws || /draw|gutshot/.test((hopeOf(COMBOS[h.c], n.board) || "").replace(/^backdoor.*/, ""))) && !used.has(`${n.id}|${CLASS[h.c]}`))]);
  const has = [...new Set(all.flatMap(([, l]) => l.map((h) => h.kind)))].sort((a, b) => (kinds[a] || 0) - (kinds[b] || 0) || rnd() - 0.5);
  if (!has.length) return null;
  const [n, l] = any(all.map(([m, x]) => [m, x.filter((h) => h.kind === has[0])]).filter(([, x]) => x.length), rnd);
  return askPost(n, any(l, rnd));
}
/** Eight graded decisions, seven right. Someone who always picks the same action, or guesses, will not get there. */
export const PROOF = { of: 8, pass: 7 };
