// The next card on ONE stored flop: how the raiser plays each of the 49 turn cards, with the whole range and with one hand, and what goes with it. No page.
//
//   groupsOf(k, board)              the suits of a hand that matter on a board of four: [{key, combos}], the order the files go by
//   pack(cards) / unpack(text)      the turns of one way through the flop, as trainer/next-card.mjs writes them into data/next/
//   listed()                        data/next/index.json: {pots: {match: [board, ...]}}, in the hosted copy with files: {name: [[the first flop in it, its place], ...]}
//   load(x)                         {lines: [{key, steps, bet, eq, cards: [a turn card]}]} of a flop of the library, or null where no turns are stored for this solution of it
//   bySort(l), rangeSays(l, o)      the cards by what they do to the board, and what they show about both ranges
//   handOn(l, combo, ...)           what one hand does on every card, and where that changes
//
// A turn card: {c, kind (turns.js), like (cards that differ only by a suit), eq, bet, lead, strong: [raiser, big blind], pairs: [raiser, big blind], at(combo) -> how often it bets, or null}.
// Everything is a turn solved with three bet sizes from the ranges the stored flop ends with (turns.mjs says how exact that is). How often one hand bets on one card is kept in sevenths only,
// for hands whose suits do the same: it is no closer than that, and nothing here says that a play is wrong.
import { CLASS, COMBOS, RANKS, classFrom, className, deckWithout, parse, pretty, rank, suit } from "./cards.js";
import { RARE } from "./model.js";
import { KINDS, kindOn } from "./range-score.js";
import { CARDS, cardKind, markOf } from "./turns.js";
import { about, some } from "./flop-notes.js";
import { sum } from "./util.js";

/* ---------- the file ---------- */

const MEMBERS = Array.from({ length: 169 }, () => []);
CLASS.forEach((k, c) => MEMBERS[k].push(c));
/** Two cards of a suit on the board, and only then, make the suit of a card in the hand matter. A suit is called by its ranks on the board, so that suits which are alike have one name. */
export function groupsOf(k, board) {
  const suits = [0, 1, 2, 3].map((s) => { const on = board.filter((c) => suit(c) === s).map(rank).sort((a, b) => b - a); return on.length > 1 ? on.join(".") : ""; });
  const out = new Map();
  for (const c of MEMBERS[k]) {
    const [a, b] = COMBOS[c];
    if (board.includes(a) || board.includes(b)) continue;
    const l = [b, a].sort((x, y) => rank(y) - rank(x)).map((x) => suits[suit(x)]);
    const key = (rank(a) === rank(b) ? l.sort() : l).join("|");
    if (!out.has(key)) out.set(key, []);
    out.get(key).push(c);
  }
  return [...out].map(([key, combos]) => ({ key, combos })).sort((x, y) => (x.key < y.key ? -1 : 1));
}
/** Cards of a deck that differ only by a suit that is empty, or the same, on this flop: the lowest one stands for them. */
export const suitsLike = (flop) => { const on = [0, 1, 2, 3].map((s) => flop.filter((c) => suit(c) === s).map(rank).sort().join()); return on.map((x) => on.indexOf(x)); };
export const cardsToStore = (flop) => { const s = suitsLike(flop); return deckWithout(flop).filter((c) => s[suit(c)] === suit(c)).sort((a, b) => a - b); };

export const STEPS = 7;
const NONE = 8;
const FIGURES = ["eq", "bet", "lead", "s0", "s1", "p0", "p1"];
/** What stands in every file, for anybody who opens one. */
export const ABOUT = "How the raiser plays every turn card behind a stored flop, after the big blind checks. For each flop: is (which solution of it), and for each way through the flop (the actions by number) a list: the raiser's equity before the turn in thousandths, the raiser's hands, then for every turn card, from the deuces up and without those that differ only by a suit, seven numbers in thousandths and a row of digits. "
  + "The numbers: the raiser's equity, how often the raiser bets, how often the big blind bets first, two pair or better of raiser and big blind, any top pair or better of both. The digits: one for each hand in the order of the list, how often it bets in sevenths, 8 where it cannot be held; a hand has one digit for each way its suits meet a suit that is on the board twice or more.";
const plain = (x) => Math.round(Math.min(1, Math.max(0, x)) * 1000);
/** `cards`: [{c, eq, bet, lead, s0, s1, p0, p1, at(combo) -> [weight, how often it bets] or null}] in the order of cardsToStore(). Returns [hands, then the figures and the digits of each card]. */
export function pack(flop, cards) {
  const has = Array.from({ length: 169 }, (_, k) => k).filter((k) => MEMBERS[k].some((c) => cards.some((x) => x.at(c))));
  return [has.map(className).join(" "), ...cards.flatMap((x) => [...FIGURES.map((f) => plain(x[f])), has.flatMap((k) => groupsOf(k, [...flop, x.c]).map((g) => {
    const q = g.combos.map(x.at).filter(Boolean);
    const w = sum(q.map((y) => y[0]));
    return w > 0 ? Math.round((sum(q.map((y) => y[0] * y[1])) / w) * STEPS) : NONE;
  })).join("")])];
}
/** What the big blind does with a hand against a bet, in one digit: see ABOUT_BB. How often it folds goes first: a hand that raises a quarter of the time and folds the rest does not stay in. */
export const answerOf = (f, c, r) => (r >= 0.65 ? 6 : r >= 0.25 && f <= 0.35 ? 5 : r >= 0.25 && f < 0.65 ? 7 : f >= 0.9 ? 0 : f >= 0.65 ? 1 : f > 0.35 ? 2 : f > 0.1 ? 3 : 4);
export const ABOUT_BB = "What the big blind does on every turn card behind a stored flop. For each flop: is (which solution of it), and for each way through the flop a list: which bet of the raiser it answers (1 half the pot, 2 the pot, 3 one and a half pots: the one taken most), the big blind's hands, then for every turn card in the order of the other files four things. "
  + "First, how each hand bets before the raiser acts: one digit a hand, in sevenths, 8 where it cannot be held, or 0 alone where the big blind bets first in under 5% of the cases. Second and third, how often it folds and raises against that bet, in thousandths. Fourth, one digit a hand: 0 folds, 1 mostly folds, 2 both, 3 mostly stays in, 4 stays in, 5 raises a quarter of the time or more and seldom folds, 6 mostly raises, 7 raises a quarter of the time or more and folds about half of it, 8 cannot be held; or 0 alone where the raiser bets so in under 5% of the cases.";
/** `cards`: [{c, lead: at(combo) -> [weight, share] or null, or null; fold, raise, answer: at(combo) -> [weight, fold, raise] or null, or null}]. */
export function packBB(flop, size, hands, cards) {
  const has = Array.from({ length: 169 }, (_, k) => k).filter((k) => MEMBERS[k].some(hands));
  const digits = (c, at, of) => has.flatMap((k) => groupsOf(k, [...flop, c]).map((g) => {
    const q = g.combos.map(at).filter(Boolean);
    const w = sum(q.map((y) => y[0]));
    return w > 0 ? of((i) => sum(q.map((y) => y[0] * y[i])) / w) : NONE;
  })).join("");
  return [size, has.map(className).join(" "), ...cards.flatMap((x) => [x.lead ? digits(x.c, x.lead, (m) => Math.round(m(1) * STEPS)) : 0, plain(x.fold || 0), plain(x.raise || 0), x.answer ? digits(x.c, x.answer, (m) => answerOf(m(1), 1 - m(1) - m(2), m(2))) : 0])];
}
/** Map card -> {lead(combo) -> how often it bets first, or null; fold, raise: of all hands, or null where the raiser hardly ever bets so; answer(combo) -> a digit, or null}. */
export function unpackBB(flop, [size, hands, ...l]) {
  const has = hands.split(" ").map(classFrom);
  const like = suitsLike(flop);
  const stored = cardsToStore(flop);
  if (stored.length * 4 !== l.length) throw new Error("not all turn cards are there");
  const cards = new Map();
  stored.forEach((c, i) => {
    const [lead, fold, raise, answer] = l.slice(4 * i, 4 * i + 4);
    const reader = (digits, s) => {
      let by = null;
      return (h) => {
        if (!digits) return null;
        if (!by) { by = new Map(); let j = 0; for (const k of has) for (const g of groupsOf(k, [...flop, c])) { const q = +digits[j++]; if (q !== NONE) for (const x of g.combos) by.set(x, q); } }
        const [a, b] = COMBOS[h].map((x) => swap(x, suit(c), s));
        return by.get(a < b ? (b * (b - 1)) / 2 + a : (a * (a - 1)) / 2 + b) ?? null;
      };
    };
    for (const s of [0, 1, 2, 3].filter((q) => like[q] === suit(c))) {
      const [first, then] = [reader(lead, s), reader(answer, s)];
      cards.set(c - suit(c) + s, { hasLead: !!lead, lead: (h) => { const q = first(h); return q === null ? null : q / STEPS; }, fold: answer ? fold / 1000 : null, raise: answer ? raise / 1000 : null, answer: then });
    }
  });
  // Where the big blind hardly ever bets first there are no digits: every hand it holds checks there.
  const all = [...cards.values()];
  const none = all.every((o) => !o.hasLead && o.fold === null);
  const holds = (h) => (none ? has.includes(CLASS[h]) && !COMBOS[h].some((c) => flop.includes(c)) : all.some((o) => (o.hasLead && o.lead(h) !== null) || o.answer(h) !== null));
  for (const [c, o] of cards) if (!o.hasLead) o.lead = (h) => (!COMBOS[h].includes(c) && holds(h) ? 0 : null);
  return { size, bet: [0, 50, 100, 150][size], cards };
}
const swap = (c, s, t) => (suit(c) === s ? c - s + t : suit(c) === t ? c - t + s : c);
/** All 49 cards, the highest first. */
export function unpack(flop, [hands, ...l]) {
  const has = hands.split(" ").map(classFrom);
  const each = FIGURES.length + 1;
  const like = suitsLike(flop);
  const stored = cardsToStore(flop);
  if (stored.length * each !== l.length) throw new Error("not all turn cards are there");
  return stored.flatMap((c, i) => {
    const f = l.slice(i * each, (i + 1) * each - 1).map((x) => x / 1000);
    const digits = l[(i + 1) * each - 1];
    let by = null;
    const all = () => {
      if (by) return by;
      by = new Map();
      let j = 0;
      for (const k of has) for (const g of groupsOf(k, [...flop, c])) {
        const q = +digits[j++];
        if (q !== NONE) for (const x of g.combos) by.set(x, q / STEPS);
      }
      return by;
    };
    const suits = [0, 1, 2, 3].filter((s) => like[s] === suit(c));
    return suits.map((s) => ({ c: c - suit(c) + s, kind: cardKind(c, flop), like: suits.length, eq: f[0], bet: f[1], lead: f[2], strong: [f[3], f[4]], pairs: [f[5], f[6]], known: 1 - f[2] >= RARE,
      at: (h) => { const [a, b] = COMBOS[h].map((x) => swap(x, suit(c), s)); return all().get(a < b ? (b * (b - 1)) / 2 + a : (a * (a - 1)) / 2 + b) ?? null; } }));
  }).sort((x, y) => rank(y.c) - rank(x.c) || suit(y.c) - suit(x.c));
}

/** One word for a solution of a flop, see markOf() in turns.js. */
export const sealOf = (x) => { let n = 2166136261; for (const c of markOf(x)) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0; return n.toString(36); };
/** So many flops share a file. (The hosted copy cuts them anew, trainer/pack.mjs: its list says under files which flop is where.) */
export const PART = 30;
const had = new Map();
const at = (f) => new URL(`../${f}`, import.meta.url);
/** A file, by its place. One that did not arrive is asked for again the next time. */
function get(f) {
  if (!had.has(f)) had.set(f, fetch(at(f)).then((r) => (r.ok ? r.json() : Promise.reject(new Error("missing")))).catch((e) => (had.delete(f), Promise.reject(e))));
  return had.get(f);
}
/** The file of the `i`th flop of a pot; `name` is the pot, or bb- and the pot. */
async function fileOf(name, i) {
  const { files } = await listed();
  const part = `${name}-${Math.floor(i / PART) + 1}`;
  return get(files?.[name]?.findLast(([first]) => first <= i)[1] || files?.[part] || `data/next/${part}.json`);
}
export const listed = () => get(globalThis.window?.pokeyData?.next || "data/next/index.json");
/** Is there anything to show for this flop? Never fails: without the list there is no link. */
export const hasNext = (x) => (x.live ? Promise.resolve(false) : listed().then((l) => !!l.pots[x.match]?.includes(x.board), () => false));

export async function load(x) {
  const i = ((await listed()).pots[x.match] || []).indexOf(x.board);
  if (i < 0 || x.live || !x.root || !x.reply) return null;
  const o = (await fileOf(x.match, i))[x.board];
  if (!o || o.is !== sealOf(x)) return null; // solved again since: these turns no longer belong to it
  const flop = parse(x.board);
  return { lines: Object.entries(o.lines).map(([key, [eq, ...l]]) => {
    const steps = key.split(".").map(Number);
    return { key, steps, bet: steps[1] ? Math.round((x.reply.acts[steps[1]].to / x.pot) * 100) : 0, eq: eq / 1000, cards: unpack(flop, l) };
  }) };
}

/** The big blind's side of the same flop: Map key -> unpackBB(), or null where it is not stored. */
export async function loadBB(x) {
  const i = ((await listed()).pots[x.match] || []).indexOf(x.board);
  const o = i < 0 ? null : (await fileOf(`bb-${x.match}`, i))[x.board];
  return o && o.is === sealOf(x) ? new Map(Object.entries(o.lines).map(([key, l]) => [key, unpackBB(parse(x.board), l)])) : null;
}
/** The three questions on a turn card. `does`: the play that is counted, `not`: the other one, `verb` for more or less of it. */
export const JOBS = {
  bet: { does: "bets", not: "checks", do: "bet", dont: "check" },
  lead: { does: "bets", not: "checks", do: "bet", dont: "check" },
  answer: { does: "stays in", not: "folds", do: "stay", dont: "fold" },
};
const STAYS = [0, 0.2, 0.5, 0.8, 1, 0.9, 0.9, 0.5];
/** One of those questions as a line of its own, so that bySort(), rangeSays() and handOn() serve them all: `bet` and at() are how often the player who is asked bets first, or stays in. */
export function askedOf(line, bb, job) {
  if (job === "bet") return { ...line, job };
  const turned = (y) => [y[1], y[0]];
  return { ...line, job, eq: 1 - line.eq, size: bb.bet, cards: line.cards.map((x) => {
    const o = bb.cards.get(x.c);
    const base = { ...x, eq: 1 - x.eq, strong: turned(x.strong), pairs: turned(x.pairs), lead: 0, bets: x.at };
    return job === "lead" ? { ...base, bet: x.lead, known: true, at: o.lead }
      : { ...base, bet: o.fold === null ? 0 : 1 - o.fold, raise: o.raise, known: o.fold !== null, code: o.answer, at: (h) => { const q = o.answer(h); return q === null ? null : STAYS[q]; } };
  }) };
}

/* ---------- both ranges ---------- */

const mean = (l, f, w = () => 1) => { const all = sum(l.map(w)); return all ? sum(l.map((x) => w(x) * f(x))) / all : null; };
/** From where on something is said: equity won or lost, how often a player bets, strong hands and pairs, the big blind betting first, one hand's share of the pot. */
export const LINE = { up: 0.015, bet: 0.08, strong: 0.01, pairs: 0.02, lead: 0.2, share: 0.04, mostly: 0.65 };
/** How often the raiser bets over these cards; where the big blind often bets first, it counts for less. null where the big blind hardly ever checks. */
export const betOn = (l) => mean(l.filter((x) => x.known), (x) => x.bet, (x) => 1 - x.lead);
/** The cards by what they do to the board, without kinds this flop has not: [{id, name, inside, cards, up, bet, rest: {bet, strong, pairs}, strong, pairs, lead}]; `rest`: the other cards of the flop. */
export function bySort(line) {
  return CARDS.map(([id, name, inside]) => {
    const l = line.cards.filter((x) => x.kind === id);
    const o = line.cards.filter((x) => x.kind !== id);
    const of = (m) => ({ bet: betOn(m), strong: [0, 1].map((p) => mean(m, (x) => x.strong[p])), pairs: [0, 1].map((p) => mean(m, (x) => x.pairs[p])) });
    return { id, name, inside, cards: l, up: l.length ? mean(l, (x) => x.eq) - line.eq : 0, lead: mean(l, (x) => x.lead), ...of(l), rest: of(o) };
  }).filter((g) => g.cards.length);
}
const SUIT = ["clubs", "diamonds", "hearts", "spades"];
/** "hearts", "A, K or Q": the cards of a kind in a few words. */
export function cardsSay(g) {
  const suits = [...new Set(g.cards.map((x) => suit(x.c)))];
  if (g.id === "flush") return suits.map((s) => SUIT[s]).join(" or ");
  const r = [...new Set(g.cards.map((x) => rank(x.c)))].sort((a, b) => b - a).map((x) => (RANKS[x] === "T" ? "10" : RANKS[x]));
  return r.length === 1 ? r[0] : `${r.slice(0, -1).join(", ")} or ${r.at(-1)}`;
}
/** Does a kind of card clearly help one of them? 1 the raiser, -1 the big blind, 0 neither: so much on average, and on three of four of its cards the same way. */
export const helps = (g, eq) => (Math.abs(g.up) >= LINE.up && g.cards.filter((x) => (x.eq - eq) * g.up > 0).length >= 0.75 * g.cards.length ? Math.sign(g.up) : 0);
/**
 * What the cards show: {head: one sentence on which cards are good for whom, list: [{id, side, head, text, figures}]}. A reason stands there only where the figures of the same cards show it.
 */
export function rangeSays(line, { who, foe }) {
  const all = bySort(line).map((g) => ({ ...g, side: helps(g, line.eq) }));
  const J = JOBS[line.job || "bet"];
  const best = all.filter((g) => g.side > 0).sort((a, b) => b.up - a.up);
  const worst = all.filter((g) => g.side < 0).sort((a, b) => a.up - b.up);
  const named = (l) => l.slice(0, 2).map((g) => `${g.inside} (${cardsSay(g)})`).join(", then ");
  const head = !best.length && !worst.length ? `No kind of card clearly helps ${who} or ${foe} on this flop: play your hand, not the card.`
    : [best.length && `Best for ${who}: ${named(best)}.`, worst.length && `Best for ${foe}: ${named(worst)}.`].filter(Boolean).join(" ");
  const list = [...best.slice(0, 2), ...worst.slice(0, 2)].map((g) => {
    const up = g.side > 0;
    const [me, him] = up ? [who, foe] : [foe, who];
    const p = up ? 0 : 1;
    const gap = (f) => (g[f][p] - g[f][1 - p]) - (g.rest[f][p] - g.rest[f][1 - p]);
    // Somebody has to gain or lose such hands on these cards, and by more than the other one does.
    const how = (f, q) => (gap(f) < LINE[f] ? 0 : g[f][q] - g.rest[f][q]);
    const [f, more] = ["strong", "pairs"].flatMap((k) => [[k, how(k, p) >= LINE[k] ? 1 : 0], [k, how(k, 1 - p) <= -LINE[k] ? -1 : 0]]).find(([, m]) => m) || [null, 0];
    const thing = { strong: "two pair or better", pairs: "top pair or better" }[f];
    const why = f ? `${more > 0 ? me : him} has ${thing} ${more > 0 ? "more" : "less"} often than on the other cards${more > 0 ? `, and ${him} ${how(f, 1 - p) < 0 ? "less" : "gains less"}` : `, and ${me} ${how(f, p) < 0 ? "does not lose as much" : "does not"}`}.`
      : g.id === "blank" && (up ? line.eq > 0.5 : line.eq < 0.5) ? `It changes little, so ${me}, who was ahead before it, stays ahead.`
        : `${me}'s hands do better against ${him}'s as a whole; no single kind of strong hand explains it.`;
    const d = g.bet === null || g.rest.bet === null ? null : g.bet - g.rest.bet;
    const does = d === null ? (line.job === "answer" ? `${foe} hardly ever makes this bet there.` : `${foe} hardly ever checks there.`) : Math.abs(d) < LINE.bet ? `${who} still ${J.does} about as often as on the other cards.` : `${who} ${J.does} ${d > 0 ? "more" : "less"} often there.`;
    const figures = [f && `${thing[0].toUpperCase()}${thing.slice(1)}: ${who} ${pc(g[f][0])}, ${foe} ${pc(g[f][1])}; on the other cards ${pc(g.rest[f][0])} and ${pc(g.rest[f][1])}`, d !== null && `${who} ${J.does} ${about(g.bet)}, on the others ${about(g.rest.bet)}`].filter(Boolean).join(". ");
    return { id: g.id, side: g.side, f, head: `${g.name}: good for ${me}`, text: `${why} ${does}`, figures: `${figures}.` };
  });
  if (line.job === "lead") {
    const l = line.cards.filter((x) => x.bet >= LINE.lead).sort((a, b) => b.bet - a.bet);
    list.unshift(l.length ? { id: "first", head: l.length > line.cards.length / 2 ? `${who} bets first on many cards` : `Where ${who} bets first`, text: `Most of all on ${few(l.slice(0, 6), line.cards)}.${l.length > 6 ? "" : " On all other cards it mostly checks."}`, figures: `Up to ${about(l[0].bet)} of its hands there, ${about(betOn(line.cards))} over all cards.` }
      : { id: "first", head: `${who} checks nearly always`, text: `On no turn card does ${who} bet first with a good part of its hands. Checking everything is a fine plan here.`, figures: `At most ${about(Math.max(...line.cards.map((x) => x.bet)))} of its hands on any card.` });
  }
  if (line.job === "answer") {
    const l = line.cards.filter((x) => x.known);
    if (l.length) list.unshift({ id: "price", head: `How much to go on with`, text: `A call has to win ${pc(priceOf(line.size))} of the time to break even, before any bet on the river. ${who} goes on with ${some(betOn(line.cards))} of its hands over all cards.`, figures: `Raises ${about(mean(l, (x) => x.raise))}. Against a bet of ${line.size}% of the pot.` });
  }
  const lead = line.cards.filter((x) => x.lead >= LINE.lead);
  if (lead.length) list.push({ id: "lead", head: `${foe} may bet first`, text: `${foe} often bets instead of checking on ${lead.length > line.cards.length / 2 ? `most cards, above all on ${few([...lead].sort((x, y) => y.lead - x.lead).slice(0, 4), line.cards)}` : few(lead, line.cards)}. What ${who} does here is after a check.`, figures: `${foe} bets first up to ${about(Math.max(...lead.map((x) => x.lead)))} of the time.` });
  return { head, list };
}
/** Cards in a few words: "any Q", or one by one. */
export function few(l, all) {
  const r = [...new Set(l.map((x) => rank(x.c)))].sort((a, b) => b - a);
  const whole = r.filter((q) => l.filter((x) => rank(x.c) === q).length === all.filter((x) => rank(x.c) === q).length);
  const rest = l.filter((x) => !whole.includes(rank(x.c))).map((x) => pretty(x.c));
  const words = [...whole.map((q) => `any ${RANKS[q] === "T" ? "10" : RANKS[q]}`), ...rest];
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}
const pc = (x) => `${Math.round(x * 100)}%`;

/** What a call of a bet of so many percent of the pot has to win. */
export const priceOf = (size) => size / (100 + 2 * size);

/* ---------- one hand ---------- */

/** "bet" or "check" where a hand clearly does the one, else "both". */
export const playOf = (x) => (x >= LINE.mostly ? "bet" : x <= 1 - LINE.mostly ? "check" : "both");
const ORDER = KINDS.map(([k]) => k);
const isMade = (k) => ORDER.indexOf(k) < 8;
/** What a card does to a hand, the first that fits: [id, words]. Only facts of the cards. */
export function changeOf(combo, flop, c) {
  const h = COMBOS[combo];
  const board = [...flop, c];
  const [a, b] = [kindOn(h, flop), kindOn(h, board)];
  const kind = cardKind(c, flop);
  const better = ORDER.indexOf(b) < ORDER.indexOf(a);
  if (b === "big" && a !== "big") return ["big", "It makes a straight, a flush or a full house."];
  if (b === "set" && better) return ["set", "It makes a set."];
  if (b === "two" && better) return ["two", "It makes two pair or trips."];
  if (isMade(b) && !isMade(a)) return b === "top" || b === "topweak" ? ["top", "It makes top pair."] : ["pair", "It makes a pair, but not the best one."];
  if (["over", "top", "topweak"].includes(a) && (b === "mid" || b === "low")) return ["passed", "A higher card comes, so its pair is no longer the best one on the board."];
  if (a === "two" && ORDER.indexOf(b) > ORDER.indexOf(a)) return ["counted", "The board pairs, so the lower pair of this hand no longer counts."];
  if (!isMade(b) && ["flush", "straight"].includes(b) && !["flush", "straight"].includes(a)) return ["draw", "It picks up a strong draw."];
  if (kind === "flush" && b !== "big") return ["flush", "A flush is possible now, and this hand has none."];
  if (kind === "straight" && b !== "big") return ["straight", "More straights are possible now, and this hand has none."];
  if (kind === "pair") return ["paired", "The board pairs, and this hand gets no better."];
  if (kind === "over") return ["over", "A higher card comes and does not pair this hand."];
  return ["none", "The card does nothing for this hand itself."];
}
/** Why a hand goes on or not, by its share against the hands that bet and the price. */
function answered(g, s, price, id) {
  const raises = g.cards.filter((o) => o.raises).length > g.cards.length / 2;
  if (g.play === "bet") return raises ? (s >= 0.6 ? "It raises there, for value." : s < 0.45 ? "It raises there with little to show: a bluff." : "It often raises there.") : s >= price ? "It has the price to call." : "It wins a little less than the price asks, and hopes for the river.";
  if (Math.abs(s - price) < 0.02) return "It has just about the price now, and another bet can come on the river.";
  return s < price ? "It wins too seldom for the price." : "It has the price on paper, but another bet can come on the river, so the call is worth less than it looks.";
}
/**
 * One hand on every card. `share`: Map card -> its share of the pot against the big blind's hands if all the money were in; `before`: the same on the flop.
 * {cards: [{x, play, bets, share}] , usual: "bet" | "check" | "both", n: {bet, check, both}, changes: [{play, id, cards, text, figures}]}; null for a hand that does not get here.
 */
export function handOn(line, combo, flop, { who, foe, share, before }) {
  const cards = line.cards.map((x) => ({ x, bets: x.known ? x.at(combo) : null })).filter((o) => o.bets !== null).map((o) => ({ ...o, play: playOf(o.bets), share: share.get(o.x.c), ...(line.job === "answer" && { raises: [5, 6].includes(o.x.code(combo)) }) }));
  if (!cards.length) return null;
  const n = { bet: 0, check: 0, both: 0 };
  cards.forEach((o) => n[o.play]++);
  const top = ["bet", "check", "both"].sort((a, b) => n[b] - n[a])[0];
  const usual = n[top] >= cards.length / 2 ? top : "both";
  const groups = new Map();
  for (const o of cards) if (o.play !== usual && o.play !== "both") {
    const [id, words] = changeOf(combo, flop, o.x.c);
    const key = `${o.play} ${id}`;
    if (!groups.has(key)) groups.set(key, { play: o.play, id, words, cards: [] });
    groups.get(key).cards.push(o);
  }
  const every = betOn(line.cards);
  const changes = [...groups.values()].sort((a, b) => b.cards.length - a.cards.length).map((g) => {
    const s = mean(g.cards, (o) => o.share);
    const d = s - before;
    const range = betOn(g.cards.map((o) => o.x)) - every;
    const moved = Math.abs(d) >= LINE.share ? `It now wins ${d > 0 ? "more" : "less"} often against ${foe}'s hands.` : "";
    const with_ = (g.play === "bet" ? range >= LINE.bet : range <= -LINE.bet) ? `${who} bets ${range > 0 ? "more" : "less"} with the whole range there, and this hand goes along.` : "";
    const sense = g.play === "bet" ? (s >= 0.6 ? "It is ahead often enough to bet for value." : s <= 0.4 ? "It seldom wins without a bet, so this is a bluff." : "")
      : s <= 0.35 ? "It gives up for now." : s < 0.65 ? "It can still win without a bet." : "It is still ahead of most hands, but it slows down.";
    if (line.job === "answer") return { ...g, moved: d, range, text: [g.words, Math.abs(d) >= LINE.share ? `Against the hands ${foe} bets it wins ${d > 0 ? "more" : "less"} often than on most cards.` : "", answered(g, s, priceOf(line.size), g.id)].filter(Boolean).join(" "), figures: `Wins ${pc(s)} against the hands ${foe} bets, a call needs ${pc(priceOf(line.size))}.` };
    const none = g.id === "none" && !moved && !with_ ? "Nothing here explains the change, so do not learn it as a rule." : "";
    return { ...g, moved: d, range, text: [g.words, moved, with_, none || sense].filter(Boolean).join(" "), figures: `Wins ${pc(s)} against ${foe}'s hands, ${pc(before)} on the flop. ${who} bets ${about(every + range)} of all hands there, ${about(every)} over all cards.` };
  });
  return { cards, usual, n, changes };
}
