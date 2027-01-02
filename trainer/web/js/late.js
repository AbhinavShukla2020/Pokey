// Turns and rivers for the lessons, solved the moment they are asked for. data/late-spots.json (made by trainer/late-data.mjs)
// holds pots that have played the flop, or the flop and the turn: who is in, how the money went in, and what both still hold.
// A card is dealt to one of them and the street is solved here, so there are far more questions than anybody can use up.
import { COMBOS, GROUPS, deckWithout, name, parse, prettyAll, read } from "./cards.js";
import { LATE_LINE, grade } from "./model.js";
import { bb, pct, sum } from "./util.js";
import { Tree } from "./tree.js";
import { flat } from "./rows.js";
import { CLEAR, KIND, askPost, clearHands, hopeOf } from "./lesson-spots.js";
import { ask } from "./files.js";

let book;
/** {made, preflop, spots: [{who, seats, line, flop, exploit, starts: [{id, board, pot, stacks, trail, reach}]}]} */
export const lateBook = () => (book ??= ask(new URL(`../${globalThis.window?.pokeyData?.spots || "data/late-spots.json"}`, import.meta.url)).then((r) => {
  if (!r.ok) throw new Error("The solved pots could not be loaded.");
  return r.json();
}).catch((e) => ((book = null), Promise.reject(e))));

/** How much of each of the 1,326 hands is there: bytes as text, or in the hosted copy plain numbers with equal ones counted (pack.mjs). */
const weights = (t) => (typeof t === "string" ? Float32Array.from(atob(t), (c) => c.charCodeAt(0) / 255) : Float32Array.from(flat(t, COMBOS.length), (x) => x / 255));
/**
 * Where a street can begin. `from` says how the pot got there: "bet" (flop bet and call), "quiet" (flop checked by both),
 * "bet bet" and "bet quiet" (the same on the turn after a flop bet and call).
 */
export const startsOf = async (from) => (await lateBook()).spots.flatMap((s) => s.starts.filter((x) => x.id === from).map((x) => ({ ...x, spot: s })));

/** The street after this start when `card` comes: a Tree (tree.js) that begins with nothing bet. */
export function streetOf(start, card) {
  const board = [...parse(start.board), card];
  const ranges = start.reach.map((t) => weights(t).map((w, c) => (COMBOS[c].includes(card) ? 0 : w)));
  return new Tree({ ranges, board, pot: start.pot, stacks: start.stacks });
}
export const cardsFor = (start) => deckWithout(parse(start.board));

/** A decision on this street in the form of a packed one (lesson-spots.js), with one real hand per square of the chart or, with `every`, all of them. */
export function packed(start, v, more, every = false) {
  const { spot } = start;
  const all = [...v.hands].map(([c, x]) => ({ c, w: v.reach[v.player][c], freq: x.freq, ev: x.ev })).filter((h) => h.w > 0);
  const top = Math.max(...all.map((h) => h.w));
  const tot = sum(all.map((h) => h.w));
  const groups = GROUPS.map(() => [0, ...v.acts.map(() => 0)]);
  const hopes = {};
  for (const h of all) {
    const k = hopeOf(COMBOS[h.c], v.board);
    for (const g of [groups[read(COMBOS[h.c], v.board).group], ...(k ? [(hopes[k] ??= [0, ...v.acts.map(() => 0)])] : [])]) {
      g[0] += h.w;
      h.freq.forEach((f, i) => (g[i + 1] += h.w * f));
    }
  }
  const shares = ([w, ...f]) => [w / tot, ...f.map((x) => (x / (w || 1)) * 100)];
  const hands = all.filter((h) => h.w > top * (every ? 0.02 : 0.25));
  return {
    p: v.player, who: spot.who[v.player], board: v.board, pot: v.pot, toCall: v.toCall, stacks: v.stacks, bets: v.bets, exploit: v.exploit, acts: v.acts, mix: v.mix,
    groups: groups.map(shares), hopes: Object.fromEntries(Object.entries(hopes).map(([k, g]) => [k, shares(g)])), hands,
    trail: [...start.trail, name(v.board.at(-1)), ...more], id: `late|${spot.who[1]}|${names(v.board)}|${start.trail.join(" ")}|${more.join(" ")}`,
    spot: { who: spot.who, seats: spot.seats, pot: 5.5, stack: 100 },
  };
}
const names = (b) => b.map(name).join("");
const said = (a) => a.t + (a.to ?? "");
const any = (l, rnd) => l[Math.floor(rnd() * l.length)];
/** Bets made less often than this leave the answer to them too little to go by. */
const RARE = 0.05;

/* ---------- streets, one ahead ---------- */

let chain = Promise.resolve();
let lost = 0; // how often another screen took the solver away
/**
 * Solves one after another: the solver has room for one spot, and a second one would stop the first. When another screen has
 * taken the solver, what was still waiting here gives up too, or it would stop that screen's spot in turn.
 */
function inTurn(make) {
  const then = lost;
  const run = chain.then(async () => {
    if (lost !== then) throw new Error("stopped");
    const got = await make();
    await got.tree.node([]).catch((e) => (lost++, Promise.reject(e)));
    return got;
  });
  chain = run.catch(() => {});
  return run;
}
const dealt = []; // the latest boards: the same one does not come again by chance
const solveOne = (from, rnd) => inTurn(async () => {
  const starts = await startsOf(from);
  if (!starts.length) throw new Error("no such pot");
  const start = any(starts, rnd);
  const id = start.board + start.trail.join();
  const card = any(cardsFor(start).filter((c) => !dealt.includes(id + c)), rnd);
  dealt.push(id + card);
  if (dealt.length > 60) dealt.shift();
  return { start, tree: streetOf(start, card), asked: 0 };
});
const kept = new Map(); // from: {last: the street asked about last, next: another one on its way, done: whether it is there}
/**
 * A solved street that begins so. While one is played the next is worked out; a turn takes some seconds, so if that one is not
 * there yet, the last street is asked about once more.
 */
async function street(from, rnd) {
  const s = kept.get(from) || { last: null, next: null, done: false };
  kept.set(from, s);
  if (s.next && !s.done && s.last?.asked === 1) return s.last.asked++, s.last;
  const ahead = s.next;
  s.next = null;
  // Somebody else may have needed the solver while this was worked out ahead; then it is done now.
  s.last = (ahead && (await ahead)) || (await solveOne(from, rnd));
  s.last.asked = 1;
  s.done = false;
  s.next = solveOne(from, rnd).then((x) => ((s.done = true), x), () => ((s.done = true), null));
  return s.last;
}

/* ---------- questions ---------- */

/** Hands a lesson asks about, by strength group (cards.js) and draw. */
const drawing = (r) => r.draws.some((d) => d.k !== "backdoor");
export const HANDS = {
  all: () => true,
  value: (r) => r.group >= 2 && r.group <= 5,
  strong: (r) => r.group >= 5,
  middling: (r) => (r.group >= 2 && r.group <= 4) || drawing(r),
  catchers: (r) => r.group >= 1 && r.group <= 4,
};
/** Every other kind of play is graded as an error (model.js), and the hand itself is not a mix. */
export function plain(q) {
  // An all-in for many pots is neither right nor wrong (deepOnes in model.js), so it does not stand among the wrong ones.
  return q.acts.every((a, i) => KIND(a) === q.kind || ((g) => g.score < 100 && !g.deep)(grade(q.d, i, { raw: true })));
}

/**
 * The decision a source asks about: the raiser after a check ("bet"), the big blind against one of the bets then ("face"), the big
 * blind who acts first ("first"), or the raiser against one of its bets ("probe").
 */
export async function decision({ from, at }, rnd) {
  const got = await street(from, rnd);
  if (at === "two") return raiserOn(got);
  const { start, tree } = got;
  const v = await tree.node([]);
  /** Against one of the bets that are made often enough on `on`. */
  const against = async (on, steps, more) => {
    const sizes = on.acts.map((a, i) => i).filter((i) => on.acts[i].t === "b" && on.mix[i] >= RARE);
    if (!sizes.length) return null;
    const i = any(sizes, rnd);
    const face = await tree.node([...steps, i]);
    return { start, tree, v: face, steps: [...steps, i], n: packed(start, face, [...more, said(on.acts[i])]) };
  };
  if (at === "first") return { start, tree, v, steps: [], n: packed(start, v, []) };
  if (at === "probe") return against(v, [], []);
  const x = v.acts.findIndex((a) => a.t === "x");
  if (v.mix[x] < RARE) return null;
  const bet = await tree.node([x]);
  if (at === "face") return against(bet, [x], ["x"]);
  return { start, tree, v: bet, steps: [x], n: packed(start, bet, ["x"]) };
}

/** A question about one hand on a fresh turn or river: src {from, at: "bet" | "face" | "first" | "probe", hands: a name in HANDS}, or about two bluffs with at: "two", or about the size of a bet with at: "size". */
export async function askLate(src, { used, rnd, want, kinds = {}, even = false }) {
  const got = await decision(src, rnd);
  if (!got) return null;
  if (src.at === "two") return askTwo(got, used, rnd);
  if (src.at === "size") return askSize(got, HANDS[src.hands || "all"], used, rnd, (kinds[0] || 0) > (kinds[1] || 0) ? 1 : 0);
  const { n } = got;
  const ok = clearHands(n).filter((h) => HANDS[src.hands || "all"](read(COMBOS[h.c], n.board)));
  // `even`: nothing whose answer is two questions ahead of another answer of this decision (a raise does not hold up calls and folds). A river may have no clear hand of the other kind: then another river is looked at.
  const least = Math.min(...n.acts.map((a) => kinds[KIND(a)] || 0).filter((_, i) => KIND(n.acts[i]) !== "up" || src.at !== "face"));
  for (const k of want) for (const h of ok.filter((h) => h.kind === k && !(even && (kinds[k] || 0) >= least + 2)).sort(() => rnd() - 0.5)) {
    const q = askPost(n, h);
    if (q && !used.has(q.id) && plain(q) && q.acts.some((a, i) => KIND(a) === q.kind && grade(q.d, i, { raw: true }).score === 100)) return q; // nor is it the only right one
  }
  return null;
}

/** How often the big blind goes on against this bet when these two cards cannot be in its hand. */
export function goesOn(face, hole) {
  let [on, all] = [0, 0];
  const f = face.acts.findIndex((a) => a.t === "f");
  for (const [c, x] of face.hands) {
    if (COMBOS[c].some((q) => hole.includes(q))) continue;
    const w = face.reach[face.player][c];
    all += w;
    on += w * (1 - x.freq[f]);
  }
  return all ? on / all : 0;
}
/**
 * The hands with nothing on a river, those that take most calling hands away first: [{c, up: how often it bets, gain: what betting is
 * worth more than checking, as a share of the pot, on: how often the big blind goes on against it}]. n from decision() with at: "two".
 */
export async function airOn({ tree, v, steps, n }) {
  const sizes = v.acts.map((a, i) => i).filter((i) => v.acts[i].t === "b");
  const i = sizes.reduce((a, b) => (v.mix[b] > v.mix[a] ? b : a));
  if (v.mix[i] < RARE) return [];
  const face = await tree.node([...steps, i]);
  const x = n.acts.findIndex((a) => a.t === "x");
  return n.hands.filter((h) => read(COMBOS[h.c], n.board).group === 0).map((h) => {
    const bets = n.acts.map((a, k) => k).filter((k) => KIND(n.acts[k]) === "up");
    return { ...h, up: sum(bets.map((k) => h.freq[k])), gain: (Math.max(...bets.map((k) => h.ev[k])) - h.ev[x]) / n.pot, on: goesOn(face, COMBOS[h.c]) };
  }).sort((a, b) => a.on - b.on || a.c - b.c);
}
/** Is one of the plays an all-in for many pots, which nobody can judge (deepOnes in model.js)? */
const unsettled = (q) => q.acts.some((a, i) => KIND(a) !== q.kind && grade(q.d, i, { raw: true }).deep);
/** Two hands with nothing on the same river: one the solver bets, one it gives up. */
async function askTwo(got, used, rnd) {
  const { n } = got;
  const air = await airOn(got);
  const good = air.filter((h) => h.up > 0.85 && h.gain >= LATE_LINE); // not what a grade needs (lateLine): what is asked is which of the two is better
  const bad = air.filter((h) => h.up < 0.15 && h.gain <= -LATE_LINE);
  const pairs = good.flatMap((a) => bad.filter((b) => a.gain - b.gain >= CLEAR && b.on - a.on >= 0.01).map((b) => [a, b]));
  if (!pairs.length) return null;
  const [a, b] = any(pairs, rnd);
  const [qa, qb] = [a, b].map((h) => askPost(n, { ...h, kind: h === a ? "up" : "x" }));
  const id = `${n.id}|two|${a.c}|${b.c}`;
  if (!qa || !qb || unsettled(qa) || unsettled(qb) || used.has(id)) return null;
  const two = rnd() < 0.5 ? [a, b] : [b, a];
  const hole = (h) => [...COMBOS[h.c]].reverse();
  return {
    id, kind: two.indexOf(a), boards: two.map(hole), options: two.map((h) => prettyAll(hole(h))), cards: { board: n.board },
    say: qa.say.replace(/ \S+ to act\.$/, ` You are ${n.who} and missed.`), ask: "Which hand is the better bluff?", air: [a, b], n,
    answer: (k) => ({ right: two[k] === a, ok: two.indexOf(a), why: `Against ${prettyAll(hole(a))} the big blind can go on with ${pct(a.on, 1)} of its hands, against ${prettyAll(hole(b))} with ${pct(b.on, 1)}. The solver bets the first ${pct(a.up)} of the time and the second ${pct(b.up)}.` }),
  };
}
const PARTS = [[0.33, "A third of the pot"], [0.5, "Half the pot"], [0.75, "Three quarters of the pot"], [1, "The full pot"], [1.3, "1.3 times the pot"], [1.5, "One and a half times the pot"]];
/** A bet in words, or null for one that has no plain name (all-in). */
const sizeSay = (a, pot) => (a.allin ? null : PARTS.find(([x]) => Math.abs(a.to / pot / x - 1) < 0.06)?.[1] ?? null);
/**
 * A hand that bets here nearly always, the size most of the raiser's bets have, which is also the best one for this hand, and another size
 * that is wrong by the rule for the size of a turn bet (SIZE). `want`: 0 when the smaller one should be right, 1 for the bigger one.
 * Never about a river: the rule failed its test there, 1.7% of its marks were false against 0.64% on turns.
 */
/** The numbers of lateSize() (LATE_SIZE in model.js, branch size-coach): the hand picks this size less often than `seldom` and it is `wrong` of the pot or more behind its best one. */
const SIZE = { seldom: 0.15, wrong: 0.04 };
function askSize(got, is, used, rnd, want) {
  const { n } = got;
  if (n.board.length !== 4) return null;
  const sizes = n.acts.map((a, i) => i).filter((i) => n.acts[i].t === "b" && sizeSay(n.acts[i], n.pot));
  const x = n.acts.findIndex((a) => a.t === "x");
  if (sizes.length < 2) return null;
  const best = n.acts.map((a, i) => i).filter((i) => KIND(n.acts[i]) === "up").reduce((a, b) => (n.mix[b] > n.mix[a] ? b : a));
  if (n.mix[best] < RARE || !sizes.includes(best)) return null;
  const found = [];
  for (const h of n.hands) {
    if (!is(read(COMBOS[h.c], n.board)) || sum(sizes.map((i) => h.freq[i])) < 0.85) continue;
    if (sizes.some((i) => h.ev[i] > h.ev[best]) || h.ev[best] <= h.ev[x]) continue;
    for (const i of sizes) if (h.freq[i] < SIZE.seldom && (h.ev[best] - h.ev[i]) / n.pot >= SIZE.wrong) found.push({ h, other: i });
  }
  const bigger = (f) => (n.acts[best].to > n.acts[f.other].to ? 1 : 0);
  for (const { h, other } of found.sort(() => rnd() - 0.5).sort((a, b) => (bigger(b) === want) - (bigger(a) === want))) {
    const id = `${n.id}|size|${h.c}`;
    const q = !used.has(id) && askPost(n, { ...h, kind: "up" });
    if (!q || grade(q.d, best, { raw: true }).score < 100 || !(grade(q.d, other, { raw: true }).score < 100) || grade(q.d, other, { raw: true }).grade === "unsure") continue;
    const two = [best, other].sort((a, b) => n.acts[a].to - n.acts[b].to);
    const cards = q.d.hero.cards;
    return {
      id, d: q.d, kind: two.indexOf(best), options: two.map((i) => sizeSay(n.acts[i], n.pot)), cards: { me: cards, board: n.board }, size: { best, other }, n,
      say: `${q.say.replace(/ \S+ to act\.$/, "")} You are ${n.who} and will bet.`, ask: "Which size is better?",
      answer: (k) => ({
        right: two[k] === best, ok: two.indexOf(best),
        why: `With ${prettyAll(cards)}, ${read(cards, n.board).label}, ${sizeSay(n.acts[other], n.pot).toLowerCase()} earns ${bb(h.ev[best] - h.ev[other])} bb less than ${sizeSay(n.acts[best], n.pot).toLowerCase()}, in a pot of ${bb(n.pot)}. The better size is the one ${n.who} bets most often here.`,
      }),
    };
  }
  return null;
}
/** This very river, by the raiser's seat, the flop and turn, how it was played, and the last card: for a picture that always starts the same. */
export async function riverOf(who, board, from, card) {
  const start = (await startsOf(from)).find((s) => s.spot.who[1] === who && s.board === board);
  if (!start) throw new Error("no such pot");
  return raiserOn(await inTurn(() => ({ start, tree: streetOf(start, parse(card)[0]) })));
}
async function raiserOn({ start, tree }) {
  const root = await tree.node([]);
  const x = root.acts.findIndex((a) => a.t === "x");
  if (root.mix[x] < RARE) return null;
  const v = await tree.node([x]);
  return { start, tree, v, steps: [x], n: packed(start, v, ["x"], true) };
}
