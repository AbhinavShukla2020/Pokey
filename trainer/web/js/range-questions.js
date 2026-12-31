// Questions about whole ranges, answered from a solved decision. Pure: no page, no storage.
//
//   questionOf(d, {type, random}) -> {kind: "question", type, d, ask, options: [{text} | {cards}], right, ok: [indices that
//   count], after: [lines], picks?: [hand classes]} or null when this decision has no good question of that type.
import { pct, sum } from "./util.js";
import { CLASS, COMBOS, className, read } from "./cards.js";
import { isAggro, preflopMix } from "./model.js";

export const TYPES = ["often", "bluff", "strong"];
/** Bands of a share, wide enough that solutions of equal quality agree on them. */
const BANDS = [[0, 0.15, "Hardly ever, under 15%"], [0.15, 0.4, "Less than half, 15 to 40%"], [0.4, 0.65, "About half, 40 to 65%"], [0.65, 1.01, "Mostly, over 65%"]];
const NEAR = 0.05;
const post = (d) => typeof d.view?.at === "function";
const nameOf = (d, me) => (me ? d.seats[d.hero.seat].name : d.seats.find((s, i) => !s.folded && i !== d.hero.seat)?.name);

function often(d) {
  const mix = post(d) ? d.view.mix : preflopMix(d.view).mix;
  const me = nameOf(d, true);
  const facing = d.toCall > 0 && (post(d) || d.history.some((x) => /raises/.test(x)));
  const of = (f) => sum(d.acts.map((a, i) => (f(a) ? mix[i] : 0)));
  const x = facing ? of((a) => a.t === "f") : of(isAggro);
  const verb = facing ? "fold" : post(d) ? "bet" : "raise";
  const right = BANDS.findIndex(([a, b]) => x >= a && x < b);
  const ok = BANDS.map((_, i) => i).filter((i) => x >= BANDS[i][0] - NEAR && x < BANDS[i][1] + NEAR);
  const sizes = facing || !post(d) ? [] : d.acts.map((a, i) => [a, mix[i]]).filter(([a, m]) => isAggro(a) && m > 0.02).sort((a, b) => b[1] - a[1]);
  return {
    ask: `How often does ${me}'s whole range ${verb} here?`, options: BANDS.map(([, , text]) => ({ text })), right, ok,
    after: [`${me} ${verb}s ${pct(x)} of the time with everything that gets here.`, sizes.length > 1 && `The size used most is ${Math.round((sizes[0][0].to / d.pot) * 100)}% of the pot.`,
      ok.length > 1 && "That is close to the line between two answers, so both count."].filter(Boolean),
  };
}

const EDGE = [0.65, 0.2]; // bets at least this often, at most this often
function bluff(d, random) {
  if (!post(d) || d.toCall > 0) return null;
  const v = d.view;
  const reach = v.reach[v.player];
  const top = Math.max(...reach);
  // Hands without a pair, one per class so that the choices look different.
  const by = new Map();
  for (const [c, x] of v.hands) {
    if (reach[c] < top * 0.3) continue;
    const r = read(COMBOS[c], d.board);
    if (r.group > 1) continue;
    const bets = sum(v.acts.map((a, i) => (isAggro(a) ? x.freq[i] : 0)));
    if (!by.has(CLASS[c]) || random() < 0.4) by.set(CLASS[c], { c, bets, what: r.label });
  }
  const mix = (l) => l.map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const yes = mix([...by.values()].filter((x) => x.bets >= EDGE[0]));
  const no = mix([...by.values()].filter((x) => x.bets <= EDGE[1]));
  if (!yes.length || no.length < 3) return null;
  const list = mix([yes[0], ...no.slice(0, 3)]);
  const right = list.indexOf(yes[0]);
  const say = (x) => `${className(CLASS[x.c])} (${x.what}) bets ${pct(x.bets)}`;
  return {
    ask: `None of these hands has a pair. Which one does ${nameOf(d, true)} bet as a bluff?`, options: list.map((x) => ({ cards: [...COMBOS[x.c]].reverse() })), right, ok: [right],
    after: [`${say(yes[0])} of the time.`, `The others mostly check: ${no.slice(0, 3).map(say).join(", ")}.`], picks: [CLASS[yes[0].c]],
  };
}

/** Share of a range that holds two pair or better. */
function strength(reach, board) {
  let [s, t] = [0, 0];
  reach.forEach((w, c) => {
    if (w < 0.002) return;
    t += w;
    if (read(COMBOS[c], board).group >= 5) s += w;
  });
  return t ? s / t : 0;
}
function strong(d) {
  if (!post(d)) return null;
  const v = d.view;
  const [a, b] = [strength(v.reach[v.player], d.board), strength(v.reach[1 - v.player], d.board)];
  if (Math.max(a, b) < 0.02) return null;
  const [me, he] = [nameOf(d, true), nameOf(d, false)];
  const ratio = Math.max(a, b) / Math.max(1e-6, Math.min(a, b));
  const right = ratio < 1.25 ? 2 : a > b ? 0 : 1;
  // Between a clear lead and none there is a stretch where either answer is fair.
  const ok = ratio >= 1.15 && ratio < 1.35 ? [a > b ? 0 : 1, 2] : [right];
  return {
    ask: "Whose range has the larger share of strong hands, two pair or better?", options: [{ text: me }, { text: he }, { text: "About the same" }], right, ok,
    after: [`Two pair or better is ${pct(a, 1)} of ${me}'s range and ${pct(b, 1)} of ${he}'s.`, ratio >= 1.25 ? `The side with more of them can bet bigger and more often.` : "Neither side can claim the strong hands here."],
  };
}

const MAKE = { often, bluff, strong };
export function questionOf(d, { type, random = Math.random } = {}) {
  const order = type ? [type] : [...TYPES].map((t) => [random(), t]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  for (const t of order) {
    const q = MAKE[t](d, random);
    if (q) return { kind: "question", type: t, d, title: d.title, sig: d.sig, flop: d.flop, ...q };
  }
  return null;
}
/** What is stored about an answer, under `asks` of a session: the choice, the right one, and the spot it was about. */
export const record = (q, i, ms) => ({ t: Date.now(), y: q.type, k: q.d.key, p: q.d.seats[q.d.hero.seat].name, n: q.title, a: i, r: q.right, ok: q.ok.includes(i) ? 1 : 0, ms, ...(q.hands && { h: q.hands.join(" ") }) });
