// Which river helps whom, over the solved flops of a pot and after each way the turn went. No page (rivers-report.js).
//   record(list)          one flop and one way: what trainer/rivers.mjs keeps of it, every kind of river next to all others of the same turns; list: [{w, d}], d from cardFigures() of card-groups.js for the raiser
//   digest(pots)          the file data/rivers.json: for each pot the ways to the river, each with a row a flop
//   load(), linesOf(f, match, list)   the file, and [{key, flop, way, bet, flops, all, kinds: {id: average}, lessons}] ready for the page
//   sentences(l, names)   the lessons in words
//   playOf(lines)         what the solved rivers say: [{key, flop, way, bet, lead, folds, gaps, ...}] with a figure only where the draw of cards leaves it exact enough; playSays(...) in words
// Counted, not solved: the ranges are those the solved turn ends with, and what a river makes of them is exact. It says who gains, never who bets.
// The turn is within 0.2% of the pot of perfect play. Equity moves little with that, so points are shown whole; nothing is graded. test/study/rivers.test.mjs counts all of it again.
import { sum } from "./util.js";
import { FEW } from "./facing.js";
import { CARDS, markOf, nearly } from "./turns.js";
import { PLAN } from "./card-groups.js";

const mil = (x) => Math.round(x * 1000);
const mean = (l, f, w) => { const all = sum(l.map(w)); return all ? sum(l.map((x) => w(x) * f(x))) / all : null; };
/** What a row holds, in this order, in thousandths: how much of all rivers, equity, two pair or better (raiser, big blind), good top pair or better (the same two), and the last five again for all other rivers of the same turns. */
const PARTS = [(x) => x.eq, (x) => x.very[0], (x) => x.very[1], (x) => x.strong[0], (x) => x.strong[1]];
/** {n: turns looked at, eq: equity before the river, kinds: {id: row}}, or null */
export function record(list) {
  if (!list.length) return null;
  const whole = sum(list.map((y) => y.w));
  const each = list.flatMap(({ w, d }) => { const all = sum(d.cards.map((c) => c.w)); return d.cards.map((c) => ({ ...c, d, q: ((w / whole) * c.w) / all })); });
  const kinds = {};
  for (const [id] of CARDS) {
    // A kind stands beside the other rivers of the same turns: a turn without such a river says nothing about it.
    const l = each.filter((c) => c.kind === id);
    const on = new Map(list.map(({ d }) => [d, sum(l.filter((c) => c.d === d).map((c) => c.q))]));
    const o = each.filter((c) => c.kind !== id && on.get(c.d) > 0);
    const past = new Map(list.map(({ d }) => [d, sum(o.filter((c) => c.d === d).map((c) => c.q))]));
    if (!l.length || !o.length) continue;
    const beside = (c) => (c.q / past.get(c.d)) * on.get(c.d);
    kinds[id] = [mil(sum(l.map((c) => c.q))), ...PARTS.map((f) => mil(mean(l, f, (c) => c.q))), ...PARTS.map((f) => mil(mean(o, f, beside)))];
  }
  return { n: list.length, eq: mil(sum(list.map(({ w, d }) => (w / whole) * d.eq))), kinds };
}
/** The app's file. A flop: [its cards, its weight, what tells its solution from another, {way: [turns, equity, a row or 0 for each of CARDS]}]. */
export const digest = (pots) => Object.fromEntries(Object.entries(pots).map(([m, l]) => [m, l.map((x) => [x.board, x.w, x.is, Object.fromEntries(Object.entries(x.lines).map(([k, r]) => [k, [r.n, r.eq, ...CARDS.map(([id]) => r.kinds[id] || 0), ...(x.solved?.[k] ? [packed(x.solved[k])] : [])]]))])]));
/** The solved rivers of a flop and a way, in thousandths: [how often it comes to this (in ten-thousandths), the big blind checks, the raiser bets then, the big blind bets first, for each size [folds, how often the size is used] or 0, for each of CARDS [bets more there than on the other rivers, its weight] or 0]. */
const SIZES = [33, 75, 130];
const packed = (o) => [Math.round(o.w * 1e4), mil(o.checks), mil(o.bet), mil(o.lead), SIZES.map((s) => (o.folds[s] ? o.folds[s].map(mil) : 0)), CARDS.map(([id]) => (o.gaps[id] ? o.gaps[id].map(mil) : 0))];

let file;
export const load = () => (file ??= fetch(new URL("../data/rivers.json", import.meta.url)).then((r) => (r.ok ? r.json() : Promise.reject(new Error("missing")))).catch((e) => ((file = undefined), Promise.reject(e))));

const open = (r) => { const t = r.map((x) => x / 1000); const side = (i) => ({ eq: t[i], very: [t[i + 1], t[i + 2]], strong: [t[i + 3], t[i + 4]] }); return { share: t[0], ...side(1), rest: side(6) }; };
export const WAYS = [["0.0", "x"], ["0.0", "b"], ["0.1.1", "x"], ["0.1.1", "b"], ["0.2.1", "x"], ["0.2.1", "b"], ["0.3.1", "x"], ["0.3.1", "b"]];
/** `list`: the flops of the app. One that was solved again since is left out: its rivers belong to another solution. */
export function linesOf(f, match, list) {
  const now = new Map(list.filter((x) => x.root && x.reply).map((x) => [x.id, markOf(x)]));
  const mine = (f[match] || []).filter(([board, , is]) => now.get(`${match}-${board}`) === is);
  return WAYS.map(([flop, way]) => {
    const flops = mine.filter((x) => x[3][`${flop} ${way}`]).map(([board, w, , l]) => { const r = l[`${flop} ${way}`]; return { id: `${match}-${board}`, board, w, turns: r[0], eq: r[1] / 1000, play: r[2 + CARDS.length] || null, kinds: Object.fromEntries(CARDS.map(([id], i) => [id, r[2 + i] ? open(r[2 + i]) : null])) }; });
    return { key: `${flop} ${way}`, flop, way, flops, of: mine.length, enough: flops.length >= FEW.all, eq: mean(flops, (x) => x.eq, (x) => x.w), kinds: Object.fromEntries(CARDS.map(([id]) => [id, average(flops, id)])) };
  }).filter((l) => l.flops.length).map((l) => ({ ...l, lessons: l.enough ? lessons(l) : [] }));
}
/** One kind of river over the flops that have it: {flops, share, up (points of equity against the other rivers), eq, very, strong, rest, same}; null where they are too few. */
export function average(flops, id) {
  const l = flops.map((x) => ({ x, o: x.kinds[id] })).filter((y) => y.o);
  if (l.length < FEW.all) return null;
  const w = (y) => y.x.w * y.o.share;
  const m = (f) => mean(l, (y) => f(y.o), w);
  const both = (k) => (o) => [0, 1].map((i) => m((y) => o(y)[k][i]));
  const up = m((o) => o.eq - o.rest.eq);
  return { id, flops: l.length, share: mean(flops, (x) => x.kinds[id]?.share || 0, (x) => x.w), eq: m((o) => o.eq), up, same: l.filter(({ o }) => (o.eq - o.rest.eq) * up > 0).length,
    very: both("very")((o) => o), strong: both("strong")((o) => o), rest: { eq: m((o) => o.rest.eq), very: both("very")((o) => o.rest), strong: both("strong")((o) => o.rest) }, list: l };
}
/** Kinds of river that clearly help one side: at least PLAN.up on average, and so on nearly all flops. `why`: "very" or "strong" where that side's edge in such hands grows as clearly. The clearest first. */
export function lessons(line) {
  return CARDS.map(([id]) => line.kinds[id]).filter((g) => g && Math.abs(g.up) >= PLAN.up && g.same >= nearly(g.flops)).sort((a, b) => Math.abs(b.up) - Math.abs(a.up)).map((g) => {
    const s = Math.sign(g.up);
    const edge = (o, k) => (o[k][0] - o[k][1]) * s;
    const why = ["very", "strong"].find((k) => edge(g, k) - edge(g.rest, k) >= PLAN[k] && g.list.filter(({ o }) => edge(o, k) > edge(o.rest, k)).length >= nearly(g.flops)) || null;
    return { id: g.id, side: s, why, g };
  });
}
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const pc = (x) => `${Math.round(x * 100)}%`;
const inside = (id) => CARDS.find(([k]) => k === id)[2];
/** [{id, head, text, figures}]. A reason stands there only where the same rivers show it. */
export function sentences(l, { who, foe }) {
  return l.map(({ id, side, why, g }) => {
    const [me, him] = side > 0 ? [who, foe] : [foe, who];
    const [a, b] = side > 0 ? [0, 1] : [1, 0];
    const on = g.same === g.flops ? `on all ${g.flops} flops` : `on ${g.same} of ${g.flops} flops`;
    const thing = why === "very" ? "two pair or better" : "a good top pair or better";
    const both = why && [[me, g[why][a], g.rest[why][a]], [him, g[why][b], g.rest[why][b]]];
    // Told of the one whose share changes more: the winner gains such hands, or the other one loses them.
    const [x] = both ? (both[0][1] - both[0][2] >= both[1][2] - both[1][1] ? both : both.reverse()) : [];
    return { id, side, head: `${cap(inside(id))} is good for ${me}`,
      text: `${why ? `${x[0]} has ${thing} ${x[1] > x[2] ? "more" : "less"} often there than on other rivers. ` : `No single kind of strong hand explains it. `}It is so ${on}.`,
      figures: `${me} wins ${pc(side > 0 ? g.eq : 1 - g.eq)} of the time there, ${pc(side > 0 ? g.rest.eq : 1 - g.rest.eq)} on other rivers.${why ? ` ${cap(thing)}: ${both.map(([n, p, q]) => `${n} ${pc(p)} against ${pc(q)}`).join(", ")}.` : ""}` };
  });
}

/* ---------- the solved rivers ---------- */

const WIDE = 0.05, GAP = 0.08;
/** The average of [value, weight] pairs, or null where they are under 8 or where leaving out one flop after the other shows more than 5 points of error either way (two standard errors; bot/eval/river-report-plan.md). */
export function figure(l) {
  const k = l.filter(([, w]) => w > 0), n = k.length;
  if (n < FEW.all) return null;
  const all = sum(k.map(([v, w]) => v * w)), t = sum(k.map(([, w]) => w)), less = k.map(([v, w]) => (all - v * w) / (t - w)), c = sum(less) / n;
  const err = Math.sqrt(((n - 1) / n) * sum(less.map((x) => (x - c) ** 2)));
  return 2 * err > WIDE ? null : { v: all / t, n, same: k.filter(([v]) => v * all > 0).length };
}
/** `lines` from linesOf(). What the raiser holds comes from the same flops, over all rivers. */
export function playOf(lines) {
  return lines.map((l) => {
    const f = l.flops.filter((x) => x.play);
    const at = (get, w) => figure(f.map((x) => { const v = get(x.play); return v === undefined ? [0, 0] : [v / 1000, x.w * x.play[0] * w(x.play)]; }));
    const checks = (p) => p[1];
    const [bet, lead] = [at((p) => p[2], checks), at((p) => p[3], () => 1)];
    if (!bet || !lead) return null;
    const folds = SIZES.map((size, i) => ({ size, f: at((p) => p[4][i]?.[0], (p) => p[1] * (p[4][i]?.[1] || 0)) }));
    const gaps = CARDS.map(([id], i) => ({ id, g: at((p) => p[5][i]?.[0], (p) => p[1] * (p[5][i]?.[1] || 0)) })).filter((x) => x.g);
    const big = gaps.filter(({ g }) => Math.abs(g.v) >= GAP && g.same >= nearly(g.n));
    const held = (i) => mean(f, (x) => sum(Object.values(x.kinds).filter(Boolean).map((k) => k.share * k.very[i])) / sum(Object.values(x.kinds).filter(Boolean).map((k) => k.share)), (x) => x.w);
    return { key: l.key, flop: l.flop, way: l.way, flops: f.length, bet: bet.v, lead: lead.v, folds: folds.map(({ size, f: x }) => ({ size, f: x?.v ?? null })), gaps, big, very: [held(0), held(1)] };
  }).filter(Boolean);
}
const near = (x) => (x < 0.025 ? "less than 5%" : `about ${Math.round(x * 20) * 5}%`);
const span = (l) => Math.max(...l) - Math.min(...l);
/** Does the way to the river move the raiser's bets more than any kind of river does on any way? */
export const earlier = (play) => play.length > 1 && span(play.map((p) => p.bet)) > Math.max(...play.flatMap((p) => p.gaps.map(({ g }) => Math.abs(g.v))));
/**
 * One way to the river in words, the reason first: {raiser, caller, card}, each {head, text, figures}. A reason about strong hands stands there only where these flops show it.
 * `other`: the same flop line with the other way on the turn.
 */
export function playSays(p, other, { who, foe, line }) {
  const checked = p.way === "x", bets = near(p.bet), leads = near(p.lead), often = `${who} bets ${bets} of the rivers ${foe} checks.`;
  const quiet = checked && p.flop === "0.0" && p.very[0] < 0.2 && p.very[1] < 0.2; // nobody bet, and nobody holds much
  const weak = checked && !quiet && other && p.very[0] < other.very[0] - 0.03 && p.very[0] < p.very[1]; // the turn check took the strong hands out
  const raiser = checked
    ? { head: weak ? `${who}: check more often than you bet` : `${who}: when ${foe} checks again, bet often`, figures: often,
      text: weak ? `Most strong hands would have bet the turn, so ${who} has few of them left. Few strong hands can carry only few bluffs, so ${who} mostly checks.` : `Nobody has bet yet, and neither player has many strong hands. ${foe} would have bet many of its good ones by now, so its check on the river says it is weak. That lets ${who} bet more often here than after a flop bet and a turn check.` }
    : { head: `${who}: keep betting, but not with everything`, figures: often,
      text: `${who} bet the turn with its strong hands and still has them, so it can go on betting. But ${foe} called, and the weak hands are gone from that side too. So a hand that was good enough for one more bet on the turn is not always good enough now.` };
  const caller = checked
    ? { head: `${foe}: bet your good hands yourself`, figures: `${foe} bets first ${leads} of the time.`, text: `${who} checked the turn and may well check again. If ${foe} waits with a good hand, it often gets no money in. So ${foe} bets its good hands itself, with some bluffs.` }
    : { head: `${foe}: check nearly always`, figures: `${foe} bets first ${leads} of the time.`, text: `${who} did the betting on the turn and holds many of the strong hands. ${foe} checks good hands too and lets ${who} bet.` };
  const [big] = p.big, l = big && line?.kinds[big.id], less = l && l.very[1] < l.rest.very[1] - 0.03;
  const card = big ? { id: big.id, head: `${cap(inside(big.id))}: ${who} bets ${big.g.v > 0 ? "more" : "less"}`, text: less && big.g.v > 0 ? `${foe} has two pair or better less often there, so ${who} can bet more hands.` : "Which hands gain there is not clear.", figures: `${who} bets ${near(Math.abs(big.g.v)).replace("%", " points")} ${big.g.v > 0 ? "more" : "less"} often than on other rivers, on ${big.g.same} of ${big.g.n} flops.` } : null;
  return { raiser, caller, card };
}
