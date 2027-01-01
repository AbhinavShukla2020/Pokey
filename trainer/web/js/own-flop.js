// A hand the player really played, on a flop that is not stored: what may be graded once this device has solved that flop, and by which rule. No page.
//
// Only for own hands (hand-solve.js). Practice, Play and Study never ask here. The rule is the one that was measured (bot/eval/LATER-STREETS.md, way D): the device's
// own solve of the flop with three sizes to its own 0.14%, then turn and river solved from the ranges it ends with. A mark stands only when
//   1. a seldom play loses at least LINE of what is at stake, or it has no mark, and
//   2. the same mark comes out when strong hands were held back on the flop (shifted()).
// Counted that way 0.05% of the marks were wrong on turns and 0.31% on rivers. The flop itself never passed (DEVICE in menu.js), so it has no grade here either.
// Measured were the five pots of POTS, about 100 bb deep, with the bet sizes of MENU. Everything else has no grade, and planOf() says why.
//
//   planOf(hand, index)      what could be graded: {ok, why, id, can: [action numbers], not: [{at, why}], ...}
//   requestOf(plan, ask)     the question for the solver, the same one that was measured
//   treeOf(plan, record)     {plain, shifted}: two trees that begin with the solved flop, one with strong hands held back
//   ruled(d, i, d2, i2)      the grade by the rule, or none with the reason in `own`
import { COMBOS, combo, name } from "./cards.js";
import { counts, grade, isAggro, isLate, offLine } from "./model.js";
import { alive, inBB, strength } from "./dealer.js";
import { follow, money } from "./hand.js";
import { chartPreflop } from "./engine.js";
import { matchFlop } from "./playbot.js";
import { MENU } from "./menu.js";
import { spread } from "./hhparse.js";
import { LATE, TURN, Tree } from "./tree.js";
import { ask } from "./files.js";

export const POTS = ["btn-bb", "co-bb", "hj-bb", "utg-bb", "sb-bb"];
/**
 * More pots than the charts have: raises of another size, with ranges of their own (data/open-ranges.json, bot/eval/RANGES-3BB.md). OFF: they come in only when their ranges and the rule
 * above have both passed their tests at that size, each pot by itself (`passed` in the file). Until then such a hand has no verdict, as before.
 */
export const MORE = { on: false, pots: [] };
let asked;
export const loadMore = () => (asked ??= !MORE.on ? Promise.resolve() : ask(new URL("../data/open-ranges.json", import.meta.url)).then((r) => (r.ok ? r.json() : { pots: [] })).then((d) => takeMore(d.pots)).catch(() => {}));
/** `pots`: [{match: "btn-bb@3", to, line, seats: [big blind, opener], pot, stack, ranges: [169 shares, 169 shares], passed: {ranges, rule}}] */
export function takeMore(pots) {
  MORE.pots = (pots || []).filter((e) => e.passed?.ranges === true && e.passed.rule === true && e.ranges?.length === 2 && e.ranges.every((r) => r.length === 169));
}
/** The solve of the measurement. `maxMb` is how fine it may be, not what it takes: 210 to 420 MB with these pots, and less would be a rougher solve. It stops by its own distance, never by a clock, but for one hour. */
export const GOAL = { target: 0.0014, maxMs: 3600000, maxMb: 3000 };
export const LINE = 0.04; // rivers have 8% from grade() (lateLine in model.js)
const NEAR = 0.12; // a bet this close to one of the tree, by ratio, was that bet: the same as for stored flops
const SIZES = { 1: { b: MENU.flopBet, r: MENU.flopRaise }, 2: { b: TURN.turnBet, r: MENU.turnRaise }, 3: { b: MENU.riverBet, r: MENU.riverRaise } };
const WORD = { 1: "flop", 2: "turn", 3: "river" };
const pc = (x) => `${Math.round(x * 100)}%`;
const list = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} or ${l.at(-1)}` : l[0]);
const sum = (l) => l.reduce((a, b) => a + b, 0);

/** The same flop in other suits is the same flop: its name, and which suit became which. */
export function plainFlop(board) {
  let best = null;
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) {
    if (new Set([a, b, c]).size < 3) continue;
    const map = [a, b, c, 6 - a - b - c];
    const cards = board.slice(0, 3).map((x) => (x & ~3) | map[x & 3]).sort((x, y) => y - x);
    if (!best || cards.join() > best.cards.join()) best = { cards, map };
  }
  return best;
}

/** What a bet or raise was as a share of the pot, and the size of the measured tree it stands for, if there is one. */
function sizeOf(step) {
  const a = step.act;
  const top = Math.max(...step.seats.map((s) => s.bet));
  const to = inBB(a.to);
  const share = a.t === "b" || !top ? to / step.pot : (to - top) / (step.pot + step.toCall);
  const all = SIZES[step.street][top ? "r" : "b"];
  const size = all.find((x) => Math.abs(Math.log(x / share)) <= NEAR);
  return { share, size, all, kind: top ? "raise" : "bet" };
}

/** `hand` as hand-solve.js has it once early folds are taken off; `index` the list of stored flops, which says how each pot was solved. */
export function planOf(hand, index) {
  const no = (why, more) => ({ ok: false, why, can: [], not: [], ...more });
  const f = follow(hand);
  const { steps, h } = f;
  const late = steps.filter((s) => s.act && s.act.p === hand.hero && s.street > 1);
  if (hand.board.length < 3 || !steps.some((s) => s.act?.p === hand.hero && s.street === 1) && !late.length) return no("");
  const first = steps.find((s) => s.street === 1);
  if (!first || first.seats.filter((s) => !s.folded).length !== 2) return no("This works for two players only.");
  const pots = POTS.map((k) => index.find((e) => e.match === k)).filter(Boolean).concat(MORE.on ? MORE.pots : []).map((e) => ({ ...e, board: hand.board.slice(0, 3).map(name).join("") }));
  const m = matchFlop({ ...h, board: hand.board }, pots);
  const pre = h.log.filter((e) => e.street === 0);
  const ups = pre.filter((e) => e.t === "r" || e.t === "b");
  if (!m || m.near) {
    const live = alive({ ...h, folded: first.seats.map((s) => s.folded) });
    const deep = Math.min(...live.map((p) => hand.stacks[p]));
    if (hand.n < 6) return no("This was checked for tables of six to eight players.");
    if (ups.length !== 1 || pre.some((e) => e.t === "c" && e.p !== 1)) return no(`This was checked only for pots where one player raises and the big blind alone calls. Yours was ${ups.length > 1 ? "raised again before the flop" : ups.length ? "another one" : "a limped one"}.`);
    if (!live.includes(1)) return no("This was checked only for pots where the big blind calls the raise. Here somebody else did.");
    if (hand.n > 6 && !pots.some((e) => e.seats.includes(live.find((p) => p !== 1) - hand.n + 6)) && live[0] !== 0) return no("This was checked only for raises from the last five seats, and yours came from an earlier one.");
    const to = inBB(ups[0].to);
    const from = live.find((p) => p !== 1);
    const sizes = live[0] === 0 ? [3] : [2.5, ...(MORE.on ? MORE.pots.filter((e) => e.seats[1] === from - hand.n + 6).map((e) => e.to) : [])].sort((x, y) => x - y);
    if (sizes.every((x) => Math.abs(Math.log(to / x)) >= 0.13)) return no(`This was checked only for a raise to about ${list(sizes.map((x) => money(hand, x)))}. Here it was ${money(hand, to)}, and that changes what both players hold.`);
    return no(`This was checked only with about ${money(hand, 100)}${hand.cur ? " in front of both, 100 big blinds" : ""}. Here the smaller stack was ${money(hand, deep)}.`);
  }
  const { entry } = m;
  // From the first bet on that the measured tree does not have, the hand is another one.
  let odd = "";
  const [can, not] = [[], []];
  const real = { 2: { b: [], r: [] }, 3: { b: [], r: [] } };
  const line = [];
  for (const s of steps.filter((x) => x.act && x.street > 0)) {
    let own = "";
    let z = null;
    if (isAggro(s.act)) {
      z = sizeOf(s);
      if (s.act.allin && s.street > 1) z = null; // whether the tree has it shows when it is solved
      else if (!z.size) own = `A ${z.kind} of ${pc(z.share)} of the pot on the ${WORD[s.street]} was not among those checked (${list(z.all.map(pc))})`;
      else if (s.street > 1 && Math.abs(z.share / z.size - 1) > 0.02) real[s.street][z.kind[0]].push([z.size, Math.round(z.share * 100) / 100]);
    }
    const why = odd || own;
    if (s.act.p === hand.hero && s.street > 1) why ? not.push({ at: s.at, why: `${why}${odd && !own ? ", and this came after it" : ""}.` }) : can.push(s.at);
    if (own && !odd) odd = own;
    if (s.street === 1) line.push(own ? null : { p: m.seats.indexOf(s.act.p), t: s.act.t, size: z?.size });
  }
  const flat = plainFlop(hand.board);
  const id = `${entry.match}|${flat.cards.map(name).join("")}`;
  const base = { id, entry, map: flat.map, seats: m.seats, me: m.seats.indexOf(hand.hero), can, not, line, real, stack: Math.min(...first.seats.filter((x) => !x.folded).map((x) => x.stack)), scale: inBB(sum(h.total.map((_, p) => pre.filter((e) => e.p === p).at(-1)?.to ?? (p === 0 ? 50 : p === 1 ? 100 : 0)))) / entry.pot };
  if (!late.length) return no("Your hand ended on the flop. A solve on this device is good enough to judge turns and rivers, but not the flop itself, so it would tell you nothing.", base);
  if (!can.length) return no(not[0].why, base);
  return { ok: true, why: "", ...base };
}

/** Hands the charts have there less often than this are left out, as for the stored flops (SLIVER in engine/src/bin/library.rs). */
const SLIVER = 0.06;
/** Both ranges at the start of the flop, from the charts, as the stored flops have them: [out of position, in position], each 1326 weights. In the hand's own suits. */
export async function rangesOf(plan, board, ask = chartPreflop) {
  if (plan.entry.ranges) return plan.entry.ranges.map((r) => spread(r.map((x) => (x < SLIVER ? 0 : x)), board));
  const pf = await ask(plan.entry.line);
  const at = plan.entry.seats;
  return at.map((p) => spread(pf.seats[p].reach.map((x) => (x < SLIVER ? 0 : x)), board));
}
const swapped = (c, map) => combo(...COMBOS[c].map((x) => (x & ~3) | map[x & 3]));
export const turn = (r, map) => { const out = new Float32Array(1326); r.forEach((w, c) => w && (out[swapped(c, map)] = w)); return out; };

/** The question for the worker, about the flop in its plain suits. Weights are rounded as Tree does it. */
export async function requestOf(plan, board, ask) {
  const flat = plainFlop(board);
  const ranges = (await rangesOf(plan, board, ask)).map((r) => turn(r, flat.map));
  const rounded = (r) => { const top = Math.max(...r); return [...r].flatMap((x, c) => (x > top * 0.01 ? [[c, Math.round((x / top) * 1e4) / 1e4]] : [])); };
  return { board: flat.cards.map(name).join(""), pot: plan.entry.pot, stack: [plan.entry.stack, plan.entry.stack], ranges: ranges.map(rounded), sizes: { ...MENU }, ...GOAL };
}

/**
 * A solved flop as it is kept: {id, board, pot, stack, ranges, nodes: [{steps, p, acts, hands: Uint16Array, freq: Float32Array, ev: Float32Array}], exploit, ms, iters, mb, made}.
 * `node(steps)` asks the worker for one decision. A record holds the flop only, about half a megabyte.
 */
export async function recordOf(req, info, node) {
  const nodes = [];
  const walk = async (steps) => {
    const r = await node(steps);
    const na = r.acts.length;
    const n = r.hands.length;
    const x = { steps, p: r.player, acts: r.acts, hands: new Uint16Array(n), freq: new Float32Array(n * na), ev: new Float32Array(n * na) };
    r.hands.forEach(([c, , f, e], i) => { x.hands[i] = c; for (let a = 0; a < na; a++) (x.freq[i * na + a] = f[a]), (x.ev[i * na + a] = e[a]); });
    nodes.push(x);
    for (const [i, a] of r.acts.entries()) {
      if (a.t === "f" || a.t === "c" || (a.t === "x" && r.player === 1)) continue;
      await walk([...steps, i]);
    }
  };
  await walk([]);
  return { board: req.board, pot: req.pot, stack: req.stack[0], ranges: req.ranges, nodes, exploit: info.exploit, iters: info.iters, mb: info.mb };
}

/** Bets of the tree on a later street, with a real one a little beside a size in its place. */
const menu = (usual, real) => usual.map((x) => real.find(([s]) => s === x)?.[1] ?? x);
const lateSizes = ({ real }) => ({
  2: real[2].b.length || real[2].r.length || real[3].b.length ? { ...TURN, turnBet: menu(TURN.turnBet, real[2].b), turnRaise: menu(MENU.turnRaise, real[2].r) } : TURN,
  3: { riverBet: menu(MENU.riverBet, real[3].b), riverRaise: menu(MENU.riverRaise, real[3].r) },
});

/** The solved flop as the hand has it: its suits and its money. */
export function treeOf(plan, rec, board) {
  const back = [0, 1, 2, 3].map((s) => plainFlop(board).map.indexOf(s));
  const k = plan.scale; // the pot of 5.5 bb may have been one of 5.8: bets and values are told in the real money
  const ranges = rec.ranges.map((l) => { const r = new Float32Array(1326); l.forEach(([c, w]) => (r[c] = w)); return turn(r, back); });
  const by = new Map(rec.nodes.map((x) => [x.steps.join("."), x]));
  const tree = () => { const t = new Tree({ id: `own-${plan.id}`, board: board.slice(0, 3), ranges, pot: rec.pot * k, stacks: [plan.stack, plan.stack], late: lateSizes(plan) }); t.patience = 90000; return t; };
  /** Fills a tree with the plays of the record, or with `hands(view of the plain tree)`. */
  const fill = (t, hands) => {
    const walk = (steps, from) => {
      const x = by.get(steps.join("."));
      if (!x) return;
      const na = x.acts.length;
      const acts = x.acts.map((a) => (a.to === undefined ? a : { ...a, to: Math.min(plan.stack, a.to * k) }));
      const own = hands?.(steps.join(".")) || new Map([...x.hands].map((c, i) => [swapped(c, back), { freq: [...x.freq.subarray(i * na, (i + 1) * na)], ev: [...x.ev.subarray(i * na, (i + 1) * na)].map((e) => e * k) }]));
      const v = t.keep(steps.join("."), from, { player: x.p, acts, hands: own }, { source: "own", exploit: rec.exploit });
      v.acts.forEach((_, i) => v.next(i) === "node" && walk([...steps, i], { ...v.after(i), reach: v.reachAfter(i), board: v.board }));
    };
    walk([], { ...t.start, bets: [0, 0], board: t.board });
    return t;
  };
  const plain = fill(tree());
  return { plain, shifted: fill(tree(), (key) => heldBack(plain.cache.get(key))) };
}

const COST = 0.0025;
/** Strong hands held back: the strongest 15% check or call half of the times they would have bet or raised, where that costs a hand at most 0.25% of the pot. As in bot/eval/later-streets.mjs. */
function heldBack(v) {
  const calm = v.acts.findIndex((a) => a.t === "x" || a.t === "c");
  if (calm < 0) return v.hands;
  const foe = v.reach[1 - v.player];
  const all = COMBOS.flatMap((c, k) => (foe[k] > 0 ? [[strength([...c, ...v.board]), foe[k]]] : [])).sort((x, y) => x[0] - y[0]);
  const tot = sum(all.map((x) => x[1]));
  const under = new Map();
  let run = 0;
  for (let i = 0; i < all.length; ) { const s = all[i][0]; under.set(s, run); while (i < all.length && all[i][0] === s) run += all[i++][1]; }
  const keys = [...under.keys()];
  const below = (s) => { let [lo, hi] = [0, keys.length]; while (lo < hi) { const m = (lo + hi) >> 1; if (keys[m] < s) lo = m + 1; else hi = m; } return lo < keys.length ? under.get(keys[lo]) : tot; };
  return new Map([...v.hands].map(([c, x]) => (below(strength([...COMBOS[c], ...v.board])) / tot < 0.85 || (Math.max(...x.ev) - x.ev[calm]) / v.pot > COST ? [c, x]
    : [c, { ...x, freq: x.freq.map((q, i) => (i === calm ? q + (1 - q) / 2 : q / 2)) }])));
}

/** The steps on the flop as the hand went, or null where the tree has no such line. */
export function flopSteps(plan, t) {
  const steps = [];
  for (const a of plan.line) {
    const v = t.cache.get(steps.join("."));
    if (!a || !v) return null;
    const bets = SIZES[1].b;
    const ups = v.acts.map((x, i) => [x, i]).filter(([x]) => isAggro(x) && !x.allin).sort((x, y) => x[0].to - y[0].to);
    const i = a.size === undefined ? v.acts.findIndex((x) => x.t === a.t) : (ups[v.toCall > 0 ? 0 : bets.indexOf(a.size)]?.[1] ?? -1);
    if (i < 0) return null;
    steps.push(i);
  }
  return steps;
}
/** The action of a tree on a later street that a real one stands for; -1 where the tree has none within NEAR. */
export function sameAct(v, a) {
  if (!isAggro(a)) return v.acts.findIndex((x) => x.t === a.t);
  let best = -1;
  v.acts.forEach((x, i) => { if (isAggro(x) && Math.abs(Math.log(x.to / a.to)) <= NEAR && (best < 0 || Math.abs(Math.log(x.to / a.to)) < Math.abs(Math.log(v.acts[best].to / a.to)))) best = i; });
  return best;
}
/** Did a turn or river come as near to its end as in the measurement? */
export const settled = (v) => v.exploit <= (v.board.length === 4 ? LATE.turn : LATE.river).target * 1.01;

/** 1 right, 0 wrong, null no mark: grade() with the wider line. What the price alone would settle after a seldom line (byPrice) was not measured, so it has no mark here. */
function mark(d, i) {
  if (offLine(d)) return { m: null, why: "rare" };
  const g = grade(d, i);
  if (!counts(g)) return { m: null, why: g.deep ? "deep" : "small", g };
  if (g.score === 100) return { m: 1, g };
  return d.freq[i] < 0.15 && g.share < LINE ? { m: null, why: "small", g } : { m: 0, g };
}
const WHY = {
  rare: "The solver seldom takes the line that led here, so it has hardly worked out what follows. There is no verdict.",
  deep: "An all-in for more than two and a half pots is not settled.",
  small: `The solver seldom does this with your hand, but it loses too little. On a flop solved on this device that is too close to call right or wrong.`,
  shift: "If they check and call with some strong hands on the flop instead of betting them, the answer changes. So we cannot say.",
};
/** The grade of play `i`, with `d2` and `i2` the same decision behind the shifted flop. A grade without a verdict has `own`, the reason in words. */
export function ruled(d, i, d2, i2) {
  if (isLate(d)) return grade(d, i); // no grades on this street for now, and that is the reason to give
  const [a, b] = [mark(d, i), d2 && i2 >= 0 ? mark(d2, i2) : { m: null, why: "shift" }];
  if (a.m !== null && a.m === b.m) return a.g;
  return { grade: "unsure", loss: null, share: null, score: 100, own: WHY[a.m === null ? a.why : b.why === "rare" ? "rare" : "shift"] };
}
