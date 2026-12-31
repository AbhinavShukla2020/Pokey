// The turn over the solved flops of a pot: on which cards the raiser bets again, how often, with which sizes and hands, and what the big blind answers. No page.
//
//   cardKind(c, board)         "flush", "pair", "straight", "over" or "blank": what the turn card does to the flop, see CARDS
//   record(tree, line, card)   what trainer/turns.mjs writes for one card into data/turns/; unpack() turns it back
//   digest(file, match)        what the page shows of a pot, worked out ahead: averages, lessons, a row for each flop. cardFiles(): the turn cards of its flops in files of PART flops
//   listed()                   data/turns/index.json: {lines, pots: {match: how many flops}}
//   load(match)                the digest of a pot, ready for the page; cardsFor(d, board) the turn cards of one flop, its file fetched when it is wanted
//   linesOf(file, match)       [{key, bet, flops: [{id, board, cards, w, eq, list: [one record a card]}]}]: the ways to the turn there are figures for
//   average(flops, fits)       every card as often as it is dealt; null where too few flops have such cards
//   lessons(flops)             what the cards clearly show, always one card against the others of the SAME flop; sentences() says it
//
// Every figure comes from a turn solved from the ranges a stored flop ends with, the way the app solves a turn that is opened in Study (TURN and LATE in tree.js), so
// both show the same play. A way through the flop that is taken in under 5% of the cases at any step (RARE) is not in it, and neither is a bet on the turn made that seldom.
// How exact the figures are (bot/eval/turn-report-plan.md): how often the raiser bets moves by about 1 point when the turn gets a third river size, and by 2 to 3, 10 at worst, when the flop
// was solved with two bet sizes and not three. Which size it takes is less certain. So shares are shown to the nearest 5%, and one card alone is not much to go by.
import { COMBOS, parse, rank, suit } from "./cards.js";
import { RARE } from "./model.js";
import { FEW } from "./facing.js";
import { KINDS, dealt, kindOn } from "./range-score.js";
import { sum } from "./util.js";

/** [id, name in a list, inside a sentence]. The first that fits counts. */
export const CARDS = [
  ["flush", "Completes a flush", "a card that completes a flush"], ["pair", "Pairs the board", "a card that pairs the board"], ["straight", "Completes a straight", "a card that completes a straight"],
  ["over", "Overcard", "an overcard"], ["blank", "Blank", "a blank"],
];
/**
 * Does the card open at least two ways to a straight that has it, as a seven or a six does on K 8 5? One way alone, as the nine there for 7 6, is on nearly every card and changes little.
 * A way: the ranks that are missing from the board, two at most, which made no straight before the card came. Where one is enough, many hands have it.
 */
export const straightCard = (c, board) => {
  const on = new Set([...board, c].map(rank));
  const before = new Set(board.map(rank));
  const lows = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8].map((low) => [0, 1, 2, 3, 4].map((i) => (low + i < 0 ? 12 : low + i)));
  const had = (two) => lows.some((five) => five.every((r) => before.has(r) || two.includes(r)));
  const ways = new Set();
  for (const five of lows.filter((l) => l.includes(rank(c)))) {
    const missing = five.filter((r) => !on.has(r));
    if (missing.length < 2) return true;
    if (missing.length === 2 && !had(missing)) ways.add(missing.join());
  }
  return ways.size > 1;
};
export function cardKind(c, board) {
  if (board.filter((x) => suit(x) === suit(c)).length > 1) return "flush";
  if (board.some((x) => rank(x) === rank(c))) return "pair";
  if (straightCard(c, board)) return "straight";
  return board.every((x) => rank(x) < rank(c)) ? "over" : "blank";
}

/* ---------- the file ---------- */

const mil = (x) => Math.round(x * 1000);
const HANDS = 14; // where the kinds of hands begin
/** `eq`: the raiser's equity on this board. `times`: how many cards that differ only by a suit it stands for. In thousandths, the last ones in percent. */
export async function record(tree, line, card, { times, eq }) {
  const first = await tree.node([...line, card]);
  const v = await tree.node([...line, card, 0]);
  if (first.player !== 0 || first.acts[0].t !== "x" || v.player !== 1 || v.acts.length !== 4) throw new Error("not a turn this knows");
  const answers = [];
  for (const i of [1, 2, 3]) {
    const n = v.mix[i] >= RARE ? await tree.node([...line, card, 0, i]) : null;
    answers.push(...(n ? n.mix.slice(0, 2).map(mil) : [0, 0]));
  }
  const w = dealt(v);
  const by = Object.fromEntries(KINDS.map(([k]) => [k, [0, 0]]));
  for (const [c, q] of v.hands) {
    const o = by[kindOn(COMBOS[c], v.board)];
    o[0] += w[c];
    o[1] += w[c] * (1 - q.freq[0]);
  }
  const all = sum(w);
  // How often the card comes: hands of both players that do not hold it.
  const often = sum(dealt(first));
  return [times, Math.round(often), mil(eq), mil(1 - first.mix[0]), ...v.mix.map(mil), ...answers, ...KINDS.flatMap(([k]) => [mil(by[k][0] / all), by[k][0] ? Math.round((by[k][1] / by[k][0]) * 100) : 0])];
}
/** {c, kind, times, w, eq, lead, known, mix: [check, 50%, 100%, 150%], ans: [{f, c, r} or null], hands: {kind: {w, a}}}. `known`: the big blind checks often enough for the raiser's play to mean something. */
export function unpack(card, l, board) {
  const [c] = parse(card);
  const t = (x) => x / 1000;
  const mix = l.slice(4, 8).map(t);
  return { c, name: card, kind: cardKind(c, board), times: l[0], w: l[0] * l[1], eq: t(l[2]), lead: t(l[3]), known: 1 - t(l[3]) >= RARE, mix,
    ans: [0, 1, 2].map((i) => (mix[i + 1] >= RARE ? { f: t(l[8 + 2 * i]), c: t(l[9 + 2 * i]), r: Math.max(0, 1 - t(l[8 + 2 * i]) - t(l[9 + 2 * i])) } : null)),
    hands: Object.fromEntries(KINDS.map(([k], i) => [k, { w: t(l[HANDS + 2 * i]), a: l[HANDS + 1 + 2 * i] / 100 }]).filter(([, o]) => o.w >= 0.002)) };
}

/** Where a file of data/`kind`/ is: in the hosted copy names change with the content (pack.mjs), the page knows that of the list and the list all others. */
export const placeIn = (kind, listed) => async (f) => { const kit = globalThis.window?.pokeyData; return new URL(`../${kit?.[kind] ? (f === "index" ? kit[kind] : (await listed()).files[f]) : `data/${kind}/${f}.json`}`, import.meta.url); };
const placeOf = placeIn("turns", () => get("index"));
const had = new Map();
/** A file of data/turns/, fetched once. One that did not arrive is asked for again the next time. */
function get(name) {
  if (!had.has(name)) had.set(name, placeOf(name).then((u) => fetch(u)).then((r) => (r.ok ? r.json() : Promise.reject(new Error("missing")))).catch((e) => (had.delete(name), Promise.reject(e))));
  return had.get(name);
}
export const listed = () => get("index");

/** What tells one solution of a flop from another in the list of flops: with new charts or bets a flop keeps its name, and turns solved from the old one are of no use any more. */
export const markOf = (x) => [x.root.ev, x.reply.ev, ...x.root.mix, ...x.reply.mix].join();
/** One word for the solutions of these flops: `is` gives markOf() of each. */
function seal(boards, is) {
  let x = 2166136261;
  for (const c of boards.map((f) => `${f}:${is(f)};`).join("")) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0;
  return x.toString(36);
}

/** Bets on the turn, as shares of the pot. */
export const SIZES = [0.5, 1, 1.5];
export const linesOf = (f, match) => {
  const pot = f.pots[match];
  if (!pot) return [];
  return f.lines.map(({ key, bet }) => ({ key, bet, steps: key.split(".").map(Number), of: Object.keys(pot).length, flops: Object.entries(pot).filter(([, x]) => x.lines[key]).map(([flop, x]) => {
    const cards = parse(flop);
    return { id: `${match}-${flop}`, board: flop, cards, w: x.w, eq: x.lines[key].eq / 1000, list: Object.entries(x.lines[key].cards).map(([c, l]) => unpack(c, l, cards)) };
  }) })).filter((l) => l.flops.length);
};

/* ---------- averages ---------- */

const mean = (l, f, w) => { const all = sum(l.map(w)); return all ? sum(l.map((x) => w(x) * f(x))) / all : null; };
/** The cards of one flop together, or null: {n, w, wk (their share of all turns, and that of those where the big blind checks at all), bet, mix, lead, up (equity won or lost by the card), size}. */
export function cardsOf(r, fits = () => true) {
  const all = r.list.filter(fits);
  const l = all.filter((x) => x.known);
  if (!l.length) return null;
  const w = (x) => x.w;
  // The big blind often bets first on a card: then the raiser's play after a check counts for less.
  const after = (x) => x.w * (1 - x.lead);
  const mix = [0, 1, 2, 3].map((i) => mean(l, (x) => x.mix[i], after));
  const bet = 1 - mix[0];
  return { r, n: sum(all.map((x) => x.times)), w: sum(all.map(w)) / sum(r.list.map(w)), wk: sum(l.map(w)) / sum(r.list.map(w)), bet, mix, lead: mean(all, (x) => x.lead, w), up: mean(all, (x) => x.eq, w) - r.eq, size: bet >= RARE ? sum(SIZES.map((s, i) => s * mix[i + 1])) / bet : null, list: l };
}
/** Over several flops: {flops, cards, bet, mix, lead, up, ans: [{f, c, r, n} or null], hands: [{id, name, w, a, n}]}; each flop, and each card on it, as often as it is dealt. */
export function average(flops, fits = () => true, least = FEW.kind) {
  const l = flops.map((r) => cardsOf(r, fits)).filter(Boolean);
  if (l.length < least) return null;
  const w = (o) => o.r.w * o.w;
  const m = (f) => mean(l, f, w);
  const after = (f) => mean(l, f, (o) => o.r.w * o.wk);
  const share = (o, x) => o.r.w * (x.w / sum(o.r.list.map((y) => y.w))) * (1 - x.lead);
  const every = l.flatMap((o) => o.list.map((x) => ({ x, o, w: share(o, x) })));
  const ans = SIZES.map((_, i) => {
    const k = every.filter(({ x }) => x.ans[i]);
    const n = new Set(k.map(({ o }) => o)).size;
    return n < FEW.kind ? null : { n, ...Object.fromEntries(["f", "c", "r"].map((a) => [a, mean(k, ({ x }) => x.ans[i][a], (y) => y.w * y.x.mix[i + 1])])) };
  });
  const hands = KINDS.map(([id, name]) => {
    const k = every.filter(({ x }) => x.hands[id]);
    const n = new Set(k.map(({ o }) => o)).size;
    return n < FEW.kind ? { id, name, n: 0, few: n } : { id, name, n, w: sum(k.map((y) => y.w * y.x.hands[id].w)) / sum(every.map((y) => y.w)), a: mean(k, ({ x }) => x.hands[id].a, (y) => y.w * y.x.hands[id].w) };
  }).filter((k) => k.n || k.few);
  return { flops: l.length, cards: sum(l.map((o) => o.n)), bet: after((o) => o.bet), mix: [0, 1, 2, 3].map((i) => after((o) => o.mix[i])), lead: m((o) => o.lead), up: m((o) => o.up), ans, hands };
}
export const isKind = (id) => (x) => x.kind === id;

/* ---------- ready for the page ---------- */

/** So many flops share a file of turn cards. A pot with no more has them in its own file (`cards`), since the page needs some at once: the hosted copy may have 512 files. */
export const PART = 200;
const short = (x) => JSON.parse(JSON.stringify(x), (_, y) => (typeof y === "number" ? Math.round(y * 1e4) / 1e4 : y));
/** {seal, boards, lines: [{key, bet, of, all, kinds: {id: average}, lessons, flops: [[number in `boards`, a row for all cards and one for each of CARDS]]}]}; a row: [cards, bets of 50, 100, 150% in thousandths] or 0. */
export function digest(f, match) {
  const boards = Object.keys(f.pots[match]);
  return short({ seal: seal(boards, (b) => f.pots[match][b].is), boards, lines: linesOf(f, match).map(({ key, bet, flops }) => {
    const enough = flops.length >= FEW.all;
    const row = (r, fits) => { const o = cardsOf(r, fits); return o ? [o.n, ...o.mix.slice(1).map(mil)] : 0; };
    return { key, bet, of: boards.length, all: enough ? average(flops) : null, kinds: enough ? Object.fromEntries(CARDS.map(([id]) => [id, average(flops, isKind(id))])) : {}, lessons: lessons(flops),
      flops: flops.map((r) => [boards.indexOf(r.board), row(r), ...CARDS.map(([id]) => row(r, isKind(id)))]) };
  }) });
}
/** [{board: {key: {card: [bets of 50, 100, 150%, the big blind first]}}}], in thousandths, in the order of `boards`. */
export function cardFiles(f, match) {
  const l = Object.entries(f.pots[match]).map(([b, x]) => [b, Object.fromEntries(Object.entries(x.lines).map(([k, { cards }]) => [k, Object.fromEntries(Object.entries(cards).map(([c, r]) => [c, [r[5], r[6], r[7], r[3]]]))]))]);
  return Array.from({ length: Math.ceil(l.length / PART) }, (_, i) => Object.fromEntries(l.slice(i * PART, (i + 1) * PART)));
}
/** The digest with names instead of places. `list`: the flops of the pot in the app. null: they have been solved again since, so its figures are no longer true. */
export async function load(match, list) {
  const d = await get(match);
  const now = new Map(list.filter((x) => x.root && x.reply).map((x) => [x.id, markOf(x)]));
  if (seal(d.boards, (b) => now.get(`${match}-${b}`)) !== d.seal) return null;
  const row = (r) => (r ? { n: r[0], bet: (r[1] + r[2] + r[3]) / 1000, mix: [1000 - r[1] - r[2] - r[3], r[1], r[2], r[3]].map((x) => x / 1000) } : null);
  return { match, boards: d.boards, cards: d.cards, lines: d.lines.map((l) => ({ ...l, steps: l.key.split(".").map(Number), flops: l.flops.map(([i, all, ...rest]) => ({ board: d.boards[i], id: `${match}-${d.boards[i]}`, cards: parse(d.boards[i]), rows: { "": row(all), ...Object.fromEntries(CARDS.map(([id], k) => [id, row(rest[k])])) } })) })) };
}
/** {key: [{c, kind, known, mix}]} */
export async function cardsFor(d, board) {
  const f = d.cards || await get(`${d.match}-cards-${Math.floor(d.boards.indexOf(board) / PART) + 1}`);
  const on = parse(board);
  return Object.fromEntries(Object.entries(f[board]).map(([k, l]) => [k, Object.entries(l).map(([name, [x, y, z, lead]]) => { const [c] = parse(name); return { c, kind: cardKind(c, on), known: 1 - lead / 1000 >= RARE, mix: [1000 - x - y - z, x, y, z].map((v) => v / 1000) }; })]));
}

/* ---------- what the cards clearly show ---------- */

/**
 * A kind of card is compared with the other cards of the same flop, so that a difference between flops can never look like one between cards. It is told only when it is this large on average
 * and goes the same way on nearly all flops: with eight flops on all of them, with twelve on eleven, from twenty flops on in more than four of five. The sentence says on how many.
 */
export const GAP = { bet: 0.08, up: 0.02, lead: 0.08 };
export const nearly = (n) => (n < 20 ? 0.9 * n : Math.floor(0.8 * n) + 1);
export function against(flops, id, key) {
  const l = flops.map((r) => [cardsOf(r, (x) => x.kind === id), cardsOf(r, (x) => x.kind !== id)]).filter(([a, b]) => a && b);
  if (l.length < FEW.all) return null;
  const gap = mean(l, ([a, b]) => a[key] - b[key], ([a]) => a.r.w);
  const same = l.filter(([a, b]) => (a[key] - b[key]) * gap > 0).length;
  return Math.abs(gap) >= GAP[key] && same >= nearly(l.length) ? { more: gap > 0, gap, same, n: l.length, at: mean(l, ([a]) => a[key], ([a]) => a.r.w) } : null;
}
const MADE = ["big", "set", "two"], MIDDLE = ["mid", "low"], DRAWS = ["flush", "straight", "gut"], EMPTY = ["high", "air"];
/** Do hands of the kinds `a` bet more than those of `b` on nearly every flop, and by so much on average? */
function ahead(flops, a, b, gap = 0.1) {
  const of = (o, ids) => { const k = o.list.flatMap((x) => ids.filter((i) => x.hands[i]).map((i) => ({ w: x.w * (1 - x.lead) * x.hands[i].w, a: x.hands[i].a }))); return k.length ? mean(k, (y) => y.a, (y) => y.w) : null; };
  const l = flops.map((r) => cardsOf(r)).filter(Boolean).map((o) => [of(o, a), of(o, b), o.r.w]).filter(([x, y]) => x !== null && y !== null);
  const same = l.filter(([x, y]) => x > y).length;
  return l.length >= FEW.all && mean(l, ([x, y]) => x - y, ([, , w]) => w) >= gap && same >= nearly(l.length) ? { same, n: l.length } : null;
}
/** [{kind: "bet" | "lead", id, more, up}] and [{kind: "made" | "draws" | "middle", same, n}], the clearest first. `up`: true, false or null: does the card clearly help the raiser, hurt it, or neither? */
export function lessons(flops) {
  if (flops.length < FEW.all) return [];
  const out = ["bet", "lead"].flatMap((kind) => CARDS.map(([id]) => ({ id, g: against(flops, id, kind) })).filter((x) => x.g).sort((a, b) => Math.abs(b.g.gap) - Math.abs(a.g.gap))
    .map(({ id, g }) => ({ kind, id, ...g, up: against(flops, id, "up")?.more ?? null })));
  const [made, empty, draws] = [ahead(flops, MADE, MIDDLE), ahead(flops, EMPTY, MIDDLE), ahead(flops, DRAWS, EMPTY)];
  if (made) out.push({ kind: "made", ...made });
  if (made && empty) out.push({ kind: "middle", ...empty });
  if (draws) out.push({ kind: "draws", ...draws });
  return out;
}
/** [{kind, head, text}]. A reason stands there only where the figures of the same cards show it. `again`: the raiser has bet the flop. */
export function sentences(l, { who, foe, again }) {
  const bets = again ? "bets again" : "bets";
  const named = (id) => CARDS.find(([k]) => k === id)[2];
  const on = (x) => (x.same === x.n ? `on all ${x.n} flops` : `on ${x.same} of ${x.n} flops`);
  return l.map((x) => {
    const [head, text] = {
      bet: () => [x.more ? `Bet more on ${named(x.id)}` : `Slow down on ${named(x.id)}`, `${who} ${bets} ${x.more ? "more" : "less"} often there than on the other cards of the same flop, ${on(x)}.${x.up === x.more ? ` The card ${x.more ? "helps" : "hurts"} ${who}: its equity goes ${x.more ? "up" : "down"} against the other cards.` : ""}`],
      lead: () => [x.more ? `${foe} may bet first on ${named(x.id)}` : x.at < RARE ? `${foe} hardly bets first on ${named(x.id)}` : `${foe} bets first less on ${named(x.id)}`, `${foe} bets into ${who} ${x.more ? "more" : "less"} often there than on the other cards of the same flop, ${on(x)}.${x.up === !x.more ? ` The card ${x.more ? "helps" : "hurts"} ${foe}.` : ""}`],
      made: () => [again ? "Keep betting your best hands" : "Bet your best hands", `Two pair or better bets much more often than middle and low pairs, ${on(x)}. Worse hands can still pay now, and only one more card comes.`],
      middle: () => ["Let the middle of your range check", `Middle and low pairs bet less than better hands, and also less than hands with nothing, ${on(x)}. They can win without a bet, and a bet mostly gets better hands to call.`],
      draws: () => ["Prefer a draw when you bluff", `Without a pair, hands with a draw bet more often than hands without one, ${on(x)}. When ${foe} calls, they can still get there on the river.`],
    }[x.kind]();
    return { ...x, head, text };
  });
}
