// What more opponents change, measured: the same flop solved once with one opponent and once with two, side by side for one seat.
// Nothing is taken from a rule of thumb. When the pot on screen has no such partner, the nearest pair that has one is used and named.
// No page elements.
//
//   Marker: [[against]] (tutor-ahead-card.js).
//   versus(d)     -> {title, own, seat, names, n: [1, 2], rows: [{id, label, one, many}], draws, lines: [{id, text}], exact} or null
//   versusFacts(d) -> the same in lines for Claude
import { pct, sum } from "./util.js";
import { COMBOS, prettyAll, rank, read, suit } from "./cards.js";
import { between } from "./flop-pool.js";
import { STREETS, isAggro } from "./model.js";
import { and, betShare, byKind, checkedTo, exactness, foldShare, follow, kindOf, multiIndex, openPot } from "./multiway-lib.js";

const WORD = ["", "one opponent", "two opponents", "three opponents", "four opponents"];
const share = (x) => (x > 0 && x < 0.01 ? "under 1%" : pct(x));
const LEAST = 2; // combos, before a kind of draw is spoken of
const DRAWS = [["nut", "the best flush draw"], ["flush", "a lower flush draw"], ["open", "a straight draw"], ["gut", "a gutshot"]];

/** Which draw a hand without a pair mostly is, or null. */
function drawOf(c, board) {
  const cs = COMBOS[c];
  const r = read(cs, board);
  if (r.group >= 2) return null;
  if (r.draws.some((x) => x.k === "flush draw")) {
    const s = [0, 1, 2, 3].find((s) => board.filter((x) => suit(x) === s).length + cs.filter((x) => suit(x) === s).length === 4);
    let top = 12;
    while (board.includes(top * 4 + s)) top--;
    return cs.some((x) => suit(x) === s && rank(x) === top) ? "nut" : "flush";
  }
  return r.draws.some((x) => x.k === "straight draw") ? "open" : r.draws.some((x) => x.k === "gutshot") ? "gut" : null;
}
/** How often each kind of draw wins when all the cards come, against everybody at once. */
export function drawsAt(v) {
  const out = {};
  for (const [c, h] of v.hands) {
    const w = v.reach[v.p][c];
    const k = w > 0.002 && h.eq !== null && drawOf(c, v.board);
    if (!k) continue;
    const e = (out[k] ??= { w: 0, eq: 0 });
    e.w += w;
    e.eq += w * h.eq;
  }
  for (const e of Object.values(out)) e.eq /= e.w;
  return out;
}
/** How much of what is bet is two pair or better, or a good top pair. */
export function strongBets(v) {
  let [all, good] = [0, 0];
  for (const [c, h] of v.hands) {
    const w = v.reach[v.p][c] * sum(h.freq.filter((_, i) => isAggro(v.acts[i])));
    all += w;
    if (["strong", "top"].includes(kindOf(c, v.board))) good += w;
  }
  return all ? good / all : null;
}

/** The two places to compare: {many, one, own, facing}. */
async function pair(d) {
  const ix = await multiIndex().catch(() => []);
  const has = (x) => x?.solo && ix.some((y) => y.id === x.solo);
  const v = d?.multi?.node;
  const line = v ? v.path.map((i, k) => v.from.node(v.k, v.path.slice(0, k)).acts[i]) : [];
  const ups = line.filter(isAggro).length;
  if (v && v.k === 0 && has(v.from) && ups < 2) {
    const solo = await openPot(v.from.solo);
    if (!ups) {
      const one = checkedTo(solo, v.name);
      if (one) return { many: v, one, own: true, facing: false };
    } else if (!line.slice(line.findIndex(isAggro)).some((a) => a.t === "c")) {
      const by = v.from.node(0, v.path.slice(0, line.findIndex(isAggro))).name;
      const bet = checkedTo(solo, by);
      const one = bet && follow(bet, ["b"]);
      if (one?.name === v.name) return { many: v, one, own: true, facing: true };
    }
  }
  // The raiser, checked to: on the same flop if there is such a pair, otherwise on the first there is.
  const board = d?.multi ? d.multi.node.from.board : (d?.board || []).slice(0, 3);
  const same = (x) => !!x.board && between(cardsOf(x.board), Array.isArray(board) ? board : cardsOf(board)) !== null;
  const l = ix.filter(has);
  const x = l.find(same) || l[0];
  if (!x) return null;
  const [many, solo] = await Promise.all([openPot(x.id), openPot(x.solo)]);
  const last = solo.names.at(-1) === "BB" ? solo.names[0] : solo.names.at(-1);
  const name = solo.names.find((n) => !["SB", "BB"].includes(n)) || last;
  const [a, b] = [checkedTo(many, name), checkedTo(solo, name)];
  return a && b ? { many: a, one: b, own: false, facing: false } : null;
}
const cardsOf = (t) => String(t).match(/../g).map((x) => "23456789TJQKA".indexOf(x[0]) * 4 + "cdhs".indexOf(x[1]));

const got = new Map();
export function versus(d) {
  const key = `${d?.street}|${d?.multi ? `${d.multi.node.from.id}|${d.multi.node.key}` : (d?.board || []).slice(0, 3)}`; // the note names the street
  if (!got.has(key)) {
    const p = work(d);
    got.set(key, p);
    p.catch(() => got.delete(key));
    if (got.size > 20) got.delete(got.keys().next().value);
  }
  return got.get(key);
}
async function work(d) {
  const p = await pair(d);
  if (!p) return null;
  const { many, one, own, facing } = p;
  const n = [1, many.live.length - 1];
  const [ka, kb] = [byKind(one), byKind(many)];
  const seat = many.name;
  const rows = [];
  const put = (id, label, a, b) => a !== null && b !== null && a !== undefined && b !== undefined && rows.push({ id, label, one: a, many: b });
  const lines = [];
  const both = (a, b) => `${share(b)} against ${WORD[n[1]]} and ${share(a)} against one`;
  const turn = (a, b, up, down) => (b > a + 0.03 ? up : b < a - 0.03 ? down : "");
  if (facing) {
    const f = (v, k) => (k ? foldShare(v, k.mix) : null);
    put("all", "Folds in all", foldShare(one), foldShare(many));
    for (const [k, t] of [["pair", "Folds smaller pairs"], ["draw", "Folds draws"], ["air", "Folds hands with nothing"]]) if (ka[k]?.w > LEAST && kb[k]?.w > LEAST) put(k, t, f(one, ka[k]), f(many, kb[k]));
    const [a, b] = [foldShare(one), foldShare(many)];
    lines.push({ id: "fold", text: `Facing a bet, ${seat} folds ${both(a, b)}.${turn(a, b, " With more players in, a bet is given more credit.", " Here it folds less with more players in.")}` });
    const x = rows.find((r) => r.id === "pair");
    if (x) lines.push({ id: "pairs", text: `Smaller pairs and weaker top pairs fold ${both(x.one, x.many)}.` });
  } else {
    const [a, b] = [betShare(one), betShare(many)];
    put("all", "Bets in all", a, b);
    for (const [k, t] of [["strong", "Bets two pair or better"], ["top", "Bets a good top pair"], ["pair", "Bets smaller pairs"], ["draw", "Bets draws"], ["air", "Bets with nothing"]]) if (ka[k]?.w > LEAST && kb[k]?.w > LEAST) put(k, t, betShare(one, ka[k].mix), betShare(many, kb[k].mix));
    lines.push({ id: "bet", text: `${seat} bets ${both(a, b)}.${turn(a, b, " Here it bets more with more players in.", " More players in means fewer bets.")}` });
    const air = rows.find((r) => r.id === "air");
    if (air) lines.push({ id: "bluff", text: `With no pair and no draw it bets ${both(air.one, air.many)}${turn(air.one, air.many, ": more bluffs here", ": fewer bluffs")}.` });
    const [s, t] = [strongBets(one), strongBets(many)];
    if (s !== null && t !== null && a > 0.03 && b > 0.03) {
      put("strongbets", "Strong hands among its bets", s, t);
      lines.push({ id: "strong", text: `Good top pairs and better are ${share(t)} of its bets against ${WORD[n[1]]} and ${share(s)} against one${turn(s, t, ": it takes a stronger hand to bet", ": no stronger hands are needed here")}.` });
    }
  }
  const [da, db] = [drawsAt(one), drawsAt(many)];
  const draws = DRAWS.filter(([k]) => da[k]?.w >= LEAST && db[k]?.w >= LEAST).map(([k, label]) => ({ id: k, label, one: da[k].eq, many: db[k].eq, kept: db[k].eq / da[k].eq }));
  if (draws.length) {
    const low = [...draws].sort((x, y) => x.kept - y.kept)[0];
    lines.push({ id: "draws", text: `Draws win less often: ${and(draws.map((x) => `${x.label} ${pct(x.many)} instead of ${pct(x.one)}`))}.` });
    if (draws.length > 1 && low.kept < Math.max(...draws.map((x) => x.kept)) - 0.05) lines.push({ id: "worst", text: `The one that loses most is ${low.label}: it wins only ${pct(low.kept)} as often as against one.` });
    if (draws.some((x) => x.many >= x.one)) lines.splice(lines.findIndex((x) => x.id === "draws"), 1, { id: "draws", text: `How often draws win: ${and(draws.map((x) => `${x.label} ${pct(x.many)} instead of ${pct(x.one)}`))}.` });
  }
  // The stored pairs are compared on the flop: a player on a later street must not read them as figures for that street.
  const later = !own && d?.street > 1 ? ` These are flop figures, and you are on the ${STREETS[d.street].toLowerCase()}.` : "";
  const title = many.from.title;
  const near = !!d?.multi && d.multi.node.from.id === many.from.id;
  return {
    own, seat, facing, near, title, n, rows, draws, lines, board: many.from.cards, places: { one, many },
    note: own ? "" : near ? `This exact decision has no twin with one opponent. The figures are for ${seat} in the same pot, when it is checked to them on the flop.${later}` : `This pot has not been solved with another number of players. The figures are from the nearest pair of pots that has: ${title}, on ${prettyAll(many.from.cards)}.${later}`,
    exact: `Both flops are rough. ${exactness(many)} Trust which way a figure moves more than its size. The ranges differ a little too: with another player in, others call before the flop.`,
  };
}
/** For the first message to Claude. */
export async function versusFacts(d) {
  const v = await versus(d).catch(() => null);
  if (!v) return [];
  return [`Measured on ${prettyAll(v.board)} (${v.title}), the same flop solved with ${WORD[v.n[1]]} and with one${v.own ? ", at this very decision" : v.near ? ", in the same pot but at another decision" : ", not this pot, so say that it is another one"}: ${v.lines.map((x) => x.text).join(" ")} Both solutions are rough: use the direction, not the exact figures.`];
}
