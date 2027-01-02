// What the tutor knows: exact facts about a decision, and tools that ask the real solver.
// No page elements here, so it can be tested on its own.
import { seen } from "./because.js";
import { CHART_FACT, byChart, chartSay, CHART_ONLY, onChart, tsolverAt } from "./tsolver.js";
import { mixSaid, nearly, openOf, openSay, turnedSay } from "./close-opens.js";
import { PLAYERS } from "./low-players.js";
import { HONEST, never } from "./honest.js";
import { worthWords } from "./defend.js";
import { gapWhy } from "./plain.js";
import { levelOf, needsPlay, recordsFor, sayUp, threeBetOf } from "./bb-exact.js";
import { bb, pct, signed, sum } from "./util.js";
import { CLASS, COMBOS, RANKS, classFrom, className, classOf, classSize, combo, listed, name, parse, prettyAll, read, texture } from "./cards.js";
import { sizeMark } from "./size-mark.js";
import { SEVERAL_SAY, aloneSay, severalIn, tsolverPre } from "./trust.js";
import { aloneOf, standardAlone, kindOff, deepOnes, isHint, isSeveral, ROUGH, byPrice, kindOf, disorder, outOfOrder, STREETS, SEATS, actLabel, actSay, counts, doubtful, labelOf, offLine, grade, mainOf, GRADES, isAggro, order, preflopMix, price, preKey, readPreKey, margin, wrongLine, rangesSay, lateOpen, roughSizes, SIZES_SAY, turnDoubt, unagreed, isLate } from "./model.js";
import { crowdFacts, crowdView, markLine, openLine, replies, roughOf } from "./tutor-crowd.js";
import { unit } from "./setup.js";
import { moneyLine, seatLine } from "./tutor-units.js";
import { neighbour } from "./tutor-contrast.js";
import { NINE_TALK, NO_CHART, inPlace, nineSay } from "./nine.js";

const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const share = (x) => (x > 0 && x < 0.01 ? "<1%" : pct(x));

/* ---------- ranges as text ---------- */

/** "QQ+, AJs+, KQo": the starting hands whose weight reaches `min`, written the way players do. */
export function rangeText(weights, min = 0.5) {
  const has = (k) => (weights[k] || 0) >= min;
  const out = [];
  // Ranks n-1 .. 0; a run from the top reads "TT+", any other "99-66".
  const runs = (n, key, nameOf) => {
    for (let i = n - 1; i >= 0; i--) {
      if (!has(key(i))) continue;
      const hi = i;
      while (i > 0 && has(key(i - 1))) i--;
      out.push(hi === i ? nameOf(hi) : hi === n - 1 ? nameOf(i) + "+" : `${nameOf(hi)}-${nameOf(i)}`);
    }
  };
  runs(13, (i) => i * 14, (i) => RANKS[i] + RANKS[i]);
  for (const s of [true, false]) for (let hi = 12; hi > 0; hi--) runs(hi, (lo) => (s ? hi * 13 + lo : lo * 13 + hi), (lo) => RANKS[hi] + RANKS[lo] + (s ? "s" : "o"));
  return out.join(", ");
}

/** The reverse: "QQ+, A5s-A2s, KQ" to a set of class numbers. Throws on anything it cannot read. */
export function readRange(text) {
  const out = new Set();
  const one = (t) => {
    const m = /^([2-9TJQKA])([2-9TJQKA])([so]?)$/i.exec(t);
    if (!m || (m[1].toUpperCase() === m[2].toUpperCase() && m[3])) throw new Error(`Cannot read "${t}". Write hands like AKs, 77, T9o, QQ+ or A5s-A2s.`);
    const [a, b] = [m[1], m[2]].map((c) => RANKS.indexOf(c.toUpperCase()));
    return { hi: Math.max(a, b), lo: Math.min(a, b), kinds: a === b ? [""] : m[3] ? [m[3].toLowerCase()] : ["s", "o"] };
  };
  for (const tok of String(text).replace(/10/g, "T").split(/[,\s]+/).filter(Boolean)) {
    const plus = tok.endsWith("+");
    const [from, to] = tok.replace("+", "").split("-");
    const a = one(from);
    const b = to ? one(to) : null;
    const pair = a.hi === a.lo;
    if (b && (pair !== (b.hi === b.lo) || (!pair && a.hi !== b.hi))) throw new Error(`Cannot read "${tok}". A run needs the same first card, like A5s-A2s.`);
    const top = plus ? (pair ? 12 : a.hi - 1) : b ? Math.max(a.lo, b.lo) : a.lo;
    for (let x = b ? Math.min(a.lo, b.lo) : a.lo; x <= top; x++) for (const k of a.kinds) out.add(classFrom(RANKS[pair ? x : a.hi] + RANKS[x] + k));
  }
  return out;
}

/** Class of "AKs" or "AhKd", or an error Claude can act on. */
function readClass(t) {
  const cs = t.length === 4 ? parse(t) : null;
  const set = cs ? null : readRange(t);
  if (set && set.size !== 1) throw new Error(`"${t}" is more than one hand. Write AKs, AKo, 77 or AhKd.`);
  return cs ? classOf(...cs) : [...set][0];
}

/* ---------- the spot ---------- */

export const isNode = (v) => !!v && typeof v.at === "function" && Array.isArray(v.reach);
export const isPre = (v) => !!v && Array.isArray(v.grid) && Array.isArray(v.seats);
export const holeCards = (d) => (d.hero?.cards?.length === 2 ? d.hero.cards : null);
const heroName = (d) => d.seats[d.hero.seat]?.name || "the player";
export const optionNames = (d) => d.acts.map((a) => actLabel(a, { pot: d.street ? d.pot : undefined }) + (d.street && a.t === "b" && !a.allin ? ` (${bb(a.to)} bb)` : ""));

/** The opponent to reason about: the only one left, or before the flop whoever raised last. */
export function opponent(d) {
  const live = d.seats.map((s, i) => ({ name: s.name, folded: s.folded, i })).filter((s) => !s.folded && s.i !== d.hero.seat);
  if (isNode(d.view)) return { name: live[0]?.name || "the opponent", reach: d.view.reach[1 - d.view.player] };
  if (!isPre(d.view)) return live.length === 1 ? { name: live[0].name } : null;
  const log = d.view.log || [];
  const last = [...log].reverse().find((l) => isAggro(l.a) && l.seat !== d.hero.seat) || log.find((l) => l.a.t === "c" && l.seat !== d.hero.seat);
  return last ? { name: d.seats[last.seat].name, classes: d.view.seats[last.seat].reach } : null;
}

/** Did this seat limp where the solver never does? Only the small blind limps by itself, or anyone heads-up. */
export function modelLimper(d, name) {
  const log = isPre(d.view) ? d.view.log || [] : [];
  const i = log.findIndex((l) => l.a.t !== "f");
  return i >= 0 && log[i].a.t === "c" && log[i].seat > 1 && d.seats.length > 2 && d.seats[log[i].seat].name === name && !log.slice(i + 1).some((l) => l.seat === log[i].seat && l.a.t !== "f");
}

/**
 * What the chart does with the hands of one family (pocket pairs, suited kings), best kicker first:
 * {family, list: [{k, play, act}]}. `play` is how often the hand does not fold, or how often it raises when folding is not an option.
 */
export function chartFamily(d) {
  const v = d.view;
  if (!isPre(v) || !holeCards(d)) return null;
  const cls = classOf(...d.hero.cards);
  const [r, c] = [Math.floor(cls / 13), cls % 13];
  const hi = Math.max(r, c);
  const family = r === c ? Array.from({ length: 13 }, (_, i) => 14 * (12 - i)) : Array.from({ length: hi }, (_, i) => (r > c ? hi * 13 + (hi - 1 - i) : (hi - 1 - i) * 13 + hi));
  const f = d.acts.findIndex((a) => a.t === "f");
  const list = family.filter((k) => v.grid[k] && (v.seats[v.seat].reach[k] || 0) >= 0.1).map((k) => {
    const q = v.grid[k];
    return { k, q, act: q.indexOf(Math.max(...q)), play: f >= 0 ? 1 - q[f] : sum(q.filter((_, i) => isAggro(d.acts[i]))) };
  });
  return { cls, family: r === c ? "pocket pairs" : `${r > c ? "suited" : "offsuit"} ${RANKS[hi]}x hands`, high: hi, kind: r === c ? "pair" : r > c ? "suited" : "offsuit", fold: f >= 0, list };
}

export { ROUGH, disorder, outOfOrder };
/** Said over a chart that answers one raise from outside the big blind: some of its calls lose (trust.js). */
export const ROUGH_CALLS = "Rough: this chart calls too often with some hands. Learn the raises and clear folds from it, not the calls.";
/** Is it one? After limpers and callers, and from a 3-bet on, the page has other words of caution (roughness). */
export const roughCalls = (pf, line) => !pf.over && line.filter((t) => /^[Rra]/.test(t)).length === 1 && !line.includes("c") && SEATS[pf.seats.length][pf.seat] !== "BB" && pf.acts.some((a) => a.t === "c");

/** Postflop reach as [combo, weight] pairs for the equity engine. */
export const pairs = (reach) => listed(reach);

export function classRange(w) {
  const all = sum(Array.from(w, (x, k) => x * classSize(k)));
  return `${share(all / 1326)} of hands: ${rangeText(w) || "no hand more than half the time"}`;
}

/** Shares of a postflop range by what it has made, strongest kinds first. */
export function rangeMakeup(reach, board) {
  const by = new Map();
  let tot = 0;
  let draws = 0;
  const most = Math.max(...reach);
  reach.forEach((w, c) => {
    if (w < most * 0.002) return;
    const r = read(COMBOS[c], board);
    const x = by.get(r.cat) || { w: 0, group: r.group, hands: new Map() };
    x.w += w;
    x.group = Math.max(x.group, r.group);
    x.hands.set(CLASS[c], (x.hands.get(CLASS[c]) || 0) + w);
    by.set(r.cat, x);
    tot += w;
    if (r.group < 5 && r.draws.some((q) => q.k !== "backdoor")) draws += w;
  });
  const list = [...by].map(([cat, x]) => ({
    cat, share: x.w / (tot || 1), group: x.group,
    eg: [...x.hands].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => className(k)).join(" "),
  })).sort((a, b) => b.group - a.group || b.share - a.share);
  return { combos: tot, draws: draws / (tot || 1), list };
}

/** How the part of the acting range that passes `test` plays at a postflop decision. */
export function play(view, test) {
  const mix = view.acts.map(() => 0);
  const ev = view.acts.map(() => 0);
  const by = new Map();
  let tot = 0;
  const most = Math.max(...view.reach[view.player]);
  for (const [c, x] of view.hands) {
    const w = view.reach[view.player][c];
    if (w < most * 0.002) continue;
    const r = read(COMBOS[c], view.board);
    if (!test(c, r)) continue;
    tot += w;
    const b = by.get(r.cat) || { w: 0, mix: view.acts.map(() => 0) };
    b.w += w;
    x.freq.forEach((f, i) => ((mix[i] += w * f), (ev[i] += w * x.ev[i]), (b.mix[i] += w * f)));
    by.set(r.cat, b);
  }
  return { tot, mix: mix.map((x) => x / (tot || 1)), ev: ev.map((x) => x / (tot || 1)), by };
}
const typeTable = (r) => Object.fromEntries([...r.by].sort((a, b) => b[1].w - a[1].w).slice(0, 10).map(([c, b]) => [c, { share: share(b.w / r.tot), plays: b.mix.map((x) => share(x / b.w)).join(" / ") }]));

/** How far the numbers of a decision can be trusted, in one line: what is solved, how closely, and what is an estimate. */
/** Did somebody just call the big blind before the first raise? */
const limpedFirst = (line) => !!line && line.slice(0, Math.max(0, line.findIndex((t) => /^[Rra]/.test(String(t))))).includes("c");
const RAISES = (line) => line.filter((t) => /^[Rra]/.test(String(t))).length;
/**
 * Why an answer is rougher than one after a plain raise and call, in words, or "". The reasons are those trust.js lists with
 * what was measured. Works on a decision and on a packed one (tutor-spotcard.js).
 */
export function roughness(d) {
  const key = String(d.key || d.k || "");
  const pre = readPreKey(key);
  const line = pre?.line || d.entry?.line || (key.startsWith("f:") ? key.split(":")[1].split("-") : null);
  const title = String(d.title || d.n || "");
  const street = d.street ?? d.s ?? 0;
  const ups = line ? RAISES(line) : /4-bet pot/.test(title) ? 3 : /3-bet pot/.test(title) ? 2 : /limped pot/.test(title) ? 0 : 1;
  if (street) {
    if (ups >= 2) return "Rougher than usual: in 3-bet and 4-bet pots the ranges are less sure, and it is not settled whether callers go on with too many hands in the charts.";
    if (ups && limpedFirst(line)) return "Rougher than usual: somebody limped before the raise, and the charts hardly know such hands.";
    if (!ups) return "Rougher than usual: in limped pots the ranges are less sure, because the small blind limps far more in the charts than in other solvers.";
    return "";
  }
  if (!line) return "";
  if (severalIn(line, pre?.players || d.entry?.players)) return SEVERAL_SAY;
  const stacks = [d.entry?.stack ?? 100].flat();
  const std = tsolverPre() && !pre && d.entry && stacks.every((x) => Math.abs(x - 100) <= 0.5) ? tsolverAt(line, d.entry.players, 100) : null; // a hand of the player's own, or a line in Study: no key that says it
  if (std) return std.graded ? "" : aloneSay(standardAlone(std));
  const alone = aloneOf({ ...d, line, ...(!d.seats && d.entry?.players && { seats: { length: d.entry.players }, stackSize: d.entry.stack }) });
  if (alone === "three" && !d.hero?.cards && !d.c && recordsFor(line, pre?.players || d.entry?.players || 6, [pre?.stack ?? d.entry?.stack ?? 100].flat())) return "Only the hands that we measured one by one are graded here. For the others the chart is a rough guide.";
  if (alone) return aloneSay(alone);
  if (tsolverPre()) return ""; // graded by its own chart: the doubts below are about ours
  if (ups >= 2) return "Rougher than usual: it is not settled whether the charts go on with too many hands after a 3-bet.";
  if (line.includes("c")) return "Rougher than usual: the small blind limps far more in the charts than in other solvers, so how to answer it is less sure.";
  return "";
}

export function exactness(d) {
  const v = d.view;
  const rough = d.multi ? "" : roughness(d);
  const tell = rough && !kindOff(d) ? ` ${rough} Say that the answer is rougher when it matters.` : "";
  const many = d.seats.filter((s) => !s.folded).length > 2;
  if (d.multi) return `How exact: ${d.multi.node.solvedHere ? "solved on this device" : "a stored solution"} for all the players in the pot and a few bet sizes. ${d.multi.exact()} With three or more players no solution is proven best. The preflop ranges come from the app's own charts.`;
  if (isNode(v)) {
    const x = typeof v.exploit === "number" && !d.behind ? v.exploit : null;
    return `How exact: ${v.source === "library" ? "a stored solution" : v.source === "live" ? "solved on this device" : "a solution"} for these two players and a few bet sizes${d.behind ? ". It lies behind a flop that this device solved, which is rougher than a stored one, and nobody has measured by how much on this flop: give no figure for how exact it is, and treat only clear differences as real" : ""}${x === null ? "" : `, within ${pct(x, 1)} of the pot (${(x * d.pot).toFixed(2)} bb) of perfect play on average. One action can be off by more: treat EV gaps under ${pct(margin(d), 1)} of the pot (${(margin(d) * d.pot).toFixed(2)} bb) as open${wrongLine(d) > margin(d) ? `, and do not call a play that the solver seldom makes wrong while it loses under ${pct(wrongLine(d), 0)} of the pot, because ${rangesSay(d)} that` : ""}`}. ${isHint(d) ? "That is only how well it was solved from its ranges, and the ranges themselves are an estimate, which can be far off." : "Both ranges come from the preflop charts, so real opponents differ."}${kindOff(d) ? " That is how well it was solved from these starting hands, and says nothing about other ones: no gap here is a verdict." : ""} Equities count only this board and no later betting.${tell}`;
  }
  if (onChart(d)) return `How exact: ${byChart(d) ? CHART_FACT : `${CHART_ONLY}${many ? " More than two players are still in, and with three or more there is no proven best play after the flop: treat what happens later as judgement." : ""}${tell}`}`;
  if (isPre(v)) return `How exact: preflop frequencies come from self-play. They are noisy for single hands, so read 60% as "mostly".${d.ev ? " The preflop EVs are estimates from played-out hands." : ""}${many ? " More than two players are still in, and with three or more there is no proven best play after the flop: treat what happens later as judgement." : ""}${tell}`;
  return many ? "How exact: three or more players are in and nothing here is solved. Any advice is an estimate: say so once." : "How exact: nothing here is solved. Any advice is an estimate: say so once.";
}

/** What the tutor has to know about a turn or river after a flop that is not stored (`hint`, HINT_SAY in model.js). */
export const HINT_FACT = "ONLY AN ESTIMATE: this flop is not in the app's library, so who holds what on this street is worked out roughly from the betting. The app gives no grade here. Say once that it is an estimate. Do not call the player's choice right or wrong, good or bad, and do not say what it costs. Say which way the figures lean and what there is to think about.";

/** A kind of decision without grades (kindOff in model.js): what may be said there and what not. `why`: the app's own words for it. */
export const OFF_RULE = "Do not call any play here right, wrong, correct, good, bad, clear or a mistake, name no cost and no gap between plays, and make no rule out of it. Say what our solution does, and that this can change with the starting hands one assumes. Then give the reasons that hold either way: the price, who can have the strongest hands, what the player's own cards block, who acts last. They have not been checked against other starting hands, so say that too, once.";
export const offFact = (why) => `NO GRADE FOR THIS KIND OF DECISION${/this hand/.test(why) ? "" : ", whatever the hand"}: ${why} Say so once, early. ${OFF_RULE} If the player asks whether they were right, the answer is that the app cannot tell, not that it was close or that both are fine.`;
/** The same beside a lookup. */
export const offNote = (why) => `Not graded: ${why} ${OFF_RULE}`;

/** The same where an all-in for more than DEEP pots is among the choices (model.js). */
export const DEEP_FACT = "The all-in here is for more than two and a half pots. Whether so big an all-in is right is not settled, even where the solver likes it: never call it the right play, and do not call another play wrong because of it. Compare the other plays with each other.";

/**
 * The exact situation in short lines. `extra` holds lines that needed a lookup (see gather()).
 * This is everything the tutor is allowed to treat as known.
 */
export function decisionFacts(d, chosen, extra = [], { simple } = {}) {
  const cs = holeCards(d);
  const opts = optionNames(d);
  const others = d.seats.filter((s, i) => !s.folded && i !== d.hero.seat);
  const left = Math.min(d.seats[d.hero.seat].stack, Math.max(0, ...others.map((s) => s.stack)));
  const out = [
    `Spot: ${d.title || "No-limit hold'em"}. ${d.seats.length}-handed, ${STREETS[d.street].toLowerCase()} decision. All amounts are in big blinds (bb).`,
    `The player sits in ${heroName(d)}${cs ? ` with ${prettyAll(cs)} (${className(classOf(...cs))})` : ""}. Still in the hand: ${others.map((s) => `${s.name} (${bb(s.stack)} behind)`).join(", ")}.`,
  ];
  if (d.board.length) out.push(`Board: ${prettyAll(d.board)} (${texture(d.board).join(", ")}).`);
  if (d.history?.length) out.push(`Action so far: ${d.history.join("; ")}.`);
  if (roughSizes(d)) {
    out.push(SIZES_SAY);
    const m = !simple && d.acts?.[chosen] && sizeMark(d, chosen);
    if (m?.mark === "wrong") out.push(`One thing about the size is reliable here: the player's bet is clearly too big for this hand, about ${m.loss.toFixed(2)} bb behind ${opts[m.best]}. That betting is right and this size is too big may both be said. Do not call the smaller size the best one.`);
  }
  if (!d.multi && (d.street === 3 || (d.street === 2 && d.toCall > 0)) && d.acts?.filter(isAggro).length > 1) out.push(`Which size is best ${d.street === 3 ? "on the river" : "for a raise"} cannot be told reliably from this solution. Judge whether to ${d.toCall > 0 ? "raise" : "bet"} at all, and never call a size wrong, right or better.`);
  let pot = `The pot is ${bb(d.pot)} bb including all bets, and the player has ${bb(d.seats[d.hero.seat].stack)} bb behind.`;
  if (d.toCall > 0 && d.acts?.some((a) => a.t === "c")) pot += ` It costs ${bb(d.toCall)} bb to call, ${price(d).win < d.pot - 0.01 ? `and only ${bb(price(d).win)} bb of the pot can be won, because the bet is larger than the stack, ` : ""}so a call needs ${pct(price(d).need)} equity to break even${d.street === 3 || others.every((s) => s.stack < 0.01) ? "" : " before later streets are counted"}.`;
  if (d.street && left > 0.01) pot += ` Stack-to-pot ratio ${(left / d.pot).toFixed(1)}.`;
  out.push(pot);
  if (cs && d.board.length) {
    const r = read(cs, d.board);
    const back = r.draws.filter((x) => x.k === "backdoor").map((x) => x.text);
    out.push(`The hand is ${r.label}${back.length ? ", with a " + back.join(" and ") : ""}.`);
  }
  if (cs && d.freq?.length) out.push(`${isHint(d) ? "Estimated" : onChart(d) ? "The chart's" : "Solver"} play for ${d.proxy ? `${prettyAll(d.proxy)}, not the player's hand` : "this exact hand"}: ${d.freq.words ? mixSaid(opts, d.freq) : opts.map((n, i) => `${n} ${share(d.freq[i])}${d.ev ? ` (EV ${signed(d.ev[i])} bb)` : ""}`).join(", ")}.${d.freq.words ? "" : d.ev ? " EV is counted from this point on, with folding as 0." : d.marks ? " What each play is worth is not known on this flop." : ` ${onChart(d) ? "The chart" : "The preflop solver"} gives frequencies only, no EV.`}`);
  if (cs && isPre(d.view) && d.view.seats[d.view.seat]?.reach?.[classOf(...cs)] < 0.02) out.push("The solver almost never gets here with this hand, so its frequencies here are a guess. Do not explain them as strategy.");
  const odd = cs && isPre(d.view) ? outOfOrder(d.view, classOf(...cs)) : null;
  if (odd !== null) out.push(`The chart contradicts itself here: ${className(classOf(...cs))} mostly ${d.freq[d.acts.findIndex((a) => a.t === "f")] > 0.5 ? "folds" : "plays"} and ${className(odd)}, ${betterThan(odd, classOf(...cs)) ? "a better" : "a worse"} hand, does the opposite. That is noise from training. Say that the answer for this hand is uncertain and do not call the player's choice a mistake.${around(d)}`);
  if (d.proxy) out.push(`The solver never gets here with the player's hand, so it has no answer for it. The play and EVs above belong to the nearest hand that does get here, ${prettyAll(d.proxy)}. Say so. Advice for the player's own hand is judgement.`);
  const off = kindOff(d);
  if (isHint(d)) out.push(HINT_FACT);
  else if (off) out.push(offFact(off));
  else if (deepOnes(d).length) out.push(DEEP_FACT);
  const gap = byChart(d) && chosen !== undefined && chosen !== null && d.acts[chosen] && grade(d, chosen).gap;
  if (d.marks) out.push(markLine(d, chosen));
  else if (gap) out.push(`No verdict on the player's play, and the reason: "${gapWhy(gap)}." Say that, call the play neither right nor wrong and argue for no side.`);
  else if (!isHint(d) && !off && odd === null && doubtful(d, chosen ?? mainOf(d))) out.push(d.multi ? openLine(d) : `${offLine(d) ? "The solver seldom takes the line that led here, so it has hardly worked out what follows" : d.street > 1 && unagreed(d, chosen ?? mainOf(d)) ? "With other good starting ranges the solver's answer for this hand comes out differently" : unagreed(d, chosen ?? mainOf(d)) ? `This pot was ${/4-bet pot/.test(d.title || "") ? "4-bet" : "3-bet"}, and with other good starting ranges the solver's answer for this hand comes out differently` : turnDoubt(d) ? "After this turn (the first player bet, or somebody raised) it is not sure enough who holds what on the river" : isSeveral(d) ? "Somebody limped or called before this decision. There our chart is only a rough guide: trained again, our solver often answers differently, so nothing is graded" : d.unsure === "3-bet in doubt" ? "Our chart mostly 3-bets this hand, but by our own check that falls behind, and what is best instead is not known" : d.unsure === "other size" ? "The big blind's answers were checked for raises to 2, 2.5 and 3 bb only, and the chart answers this other size in the same way, so it is only a rough guide here" : d.unsure === "odd raiser" ? "Our small blind raises an odd mix of hands, so the chart is only a rough guide here" : "The solution contradicts itself here"}, so its answer for this hand is uncertain. Say so, say which way the facts below lean, and do not call the player's choice a mistake.`);
  const sure = !d.multi && !off && byPrice(d);
  if (sure) out.push(`The solver seldom takes the line that led here, so what the opponent holds is only roughly known, and so are the EVs. One thing is as good as certain all the same: ${kindOf(d.acts[sure.right])} is better than ${kindOf(d.acts[sure.wrong])}. The hand wins ${pct(sure.equity)} and the price asks for ${pct(sure.need)}; were two out of three of the ${d.acts[sure.wrong].t === "f" ? "worse" : "better"} hands missing, it would still win ${pct(sure.edge)}. Say that outright.${d.acts.some(isAggro) ? " Whether a raise is better still is not known." : ""}`);
  if (d.doubt) out.push(d.doubt);
  const o = openOf(d);
  if (o) out.push(openFact(o));
  if (levelOf(d)) out.push(levelOf(d));
  const good = d.acts.map((_, i) => threeBetOf(d, i)).find((t) => t?.good);
  if (good) out.push(sayUp(good));
  if (d.worth && !doubtful(d, chosen ?? mainOf(d))) out.push(worthWords(d, chosen ?? mainOf(d)));
  if (chosen !== undefined && chosen !== null && d.acts[chosen]) {
    const g = grade(d, chosen, { simple });
    out.push(d.marks ? `The player chose: ${opts[chosen]}. ${counts(g) ? "Marked as a mistake." : "Not marked."} It does not count towards their progress either way.` : d.proxy || odd !== null || !counts(g) ? `The player chose: ${opts[chosen]}. ${g.under ? `This is not graded: a ${g.under} is right, but this size earns less than ${g.under === "bet" ? "a check" : "not raising"}, and which size is right cannot be told well enough.` : g.anySize ? `${d.acts[chosen].t === "b" ? "Betting" : "Raising"} is right. The size is not judged, because which one is best cannot be told here.` : "This is not graded."}${g.near !== undefined ? ` It comes out ${g.near.toFixed(2)} bb behind (${pct(g.near / d.pot, 1)} of the pot), ${g.ranges ? `which ${rangesSay(g)}` : "less than this solution can be off"}, so ${lateOpen(g) ? "the solver's play is the better one here, but do not call this one wrong" : "call it neither right nor wrong"}.` : ""}` : `The player chose: ${opts[chosen]}. ${g.wrongSize ? "Betting is right, only this size is wrong. " : ""}Grade: ${GRADES[g.grade].label}${g.loss ? `, giving up ${never(d.freq[chosen]) ? "about " : ""}${g.loss.toFixed(2)} bb (${pct(g.loss / d.pot, 1)} of the pot)${d.freq.words ? ". That price was measured, and the measurement has some error: say \"about\"" : never(d.freq[chosen]) ? ". The solver never does this, so its price is only rough: say \"about\", and make nothing of whether the label is Inaccuracy or Mistake" : ""}` : g.loss === 0 ? ", no EV lost" : ""}.${simple && isAggro(d.acts[chosen]) ? " The player answered without a size, so the size is not theirs and is not graded." : ""}`);
    const near = !d.proxy && odd === null && nearly(g, d, chosen);
    if (near) out[out.length - 1] = `The player chose: ${opts[chosen]}. The app shows "${labelOf(g)}" and gives no grade. ${near.say} It counts neither for nor against the player.`;
    if (d.note) out.push(d.note.replace("You raised", "The player raised"));
    if (d.then) out.push(`When it was played this answer was graded ${GRADES[d.then].label}. ${o ? `Since then ${o.three ? "a call of the 3-bet with this hand" : o.bb ? "the big blind's call with this hand" : "every opening hand of this seat"} was measured by itself` : "The solver's numbers have changed since"}, so the two do not agree. If the player asks about that grade, say so and go by the numbers here.`);
  } else out.push("The player is looking at this spot and has not chosen an action.");
  out.push(...[moneyLine(d, chosen, { simple }), seatLine(d)].filter(Boolean));
  out.push(exactness(d));
  return out.concat(extra);
}

/** What the chart does with the hands next to an odd one: that, and not the price, is what to go by. */
function around(d) {
  const f = chartFamily(d);
  const at = f ? f.list.findIndex((x) => x.k === f.cls) : -1;
  if (at < 1 || at > f.list.length - 2) return ""; // it takes a hand on either side to say what goes in between
  const near = f.list.slice(Math.max(0, at - 2), at + 3).filter((x) => x.k !== f.cls);
  return near.length < 2 ? "" : ` Go by the hands around it: ${near.map((x) => `${className(x.k)} ${f.fold ? "goes on" : "raises"} ${share(x.play)}`).join(", ")}.`;
}

const rankOf = (k) => Math.min(Math.floor(k / 13), k % 13);
/** Of two hands of one kind, or the same ranks suited and offsuit. */
const betterThan = (a, b) => (rankOf(a) !== rankOf(b) ? rankOf(a) > rankOf(b) : className(a).endsWith("s"));
const mixText = (d, mix) => optionNames(d).map((n, i) => `${n} ${share(mix[i])}`).join(", ");

/** Slower facts: both ranges and equity. Each part is optional and never holds up the answer for long. */
export async function gather(d, chosen, { simple, sized } = {}) {
  const out = [];
  const within = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("too slow")), 6000))]);
  const opp = opponent(d);
  let why = []; // the reasons, computed; they replace the plainer range lines of drills.js
  try {
    const m = await import("./tutor-why.js");
    why = (await within(m.reasons(d, chosen))).lines;
  } catch { /* the plain facts below do */ }
  if (d.multi) why = crowdFacts(d, chosen);
  // What the next cards do, what one change would do, what one opponent less would do: worked out by the app, never by Claude.
  const rest = !d.street ? [] : await within(import("./tutor-ahead-facts.js").then((m) => m.aheadFacts(d))).catch(() => []);
  // What the app says under "At low stakes": a judgement, in a line of its own that says so.
  const low = await within(import("./low-stakes.js").then(async (m) => {
    if (m.isOff()) return [];
    await Promise.resolve(d.meet === undefined && import("./drills.js").then((x) => x.rangeEquity(d)));
    await m.meetLow(d);
    return m.lowLines(d, chosen);
  })).catch(() => []);
  // What stands under the answer, and what breaks each wrong play: the talk builds on the same counted facts and never says the opposite.
  const read = d.proxy ? [] : await within((async () => {
    await Promise.resolve(d.meet === undefined && !d.multi && import("./drills.js").then((x) => x.rangeEquity(d)));
    const [{ why: whyOf }, { breaks }, { breaksMulti }] = await Promise.all([import("./why.js"), import("./plain.js"), import("./plain-multi.js")]);
    const text = d.acts[chosen] && whyOf(d, chosen, { simple, sized }).plain?.text;
    const l = (d.multi ? breaksMulti(d, chosen) : d.meet ? breaks(d, chosen) : []).filter((x) => !text?.includes(x.text))
      .map(({ j, text }) => (d.acts.filter((a) => kindOf(a) === kindOf(d.acts[j])).length > 1 ? `(${actLabel(d.acts[j], { pot: d.pot })}) ${text}` : text));
    return [text && `The app told the player this about their answer, counted from the same solution, so do not contradict it: "${text}"`,
      l.length > 0 && `If the player defends a play that is graded wrong, this breaks the usual thought behind it, counted by the app: ${l.join(" ")} Never claim that this was their thought unless they said so.`].filter(Boolean);
  })()).catch(() => []);
  // Before the flop: the hand next to it that goes the other way, where the charts are sure of both. The model may not work that out by itself.
  const line = d.street || d.multi ? [] : await within(import("./plain.js").then(async (m) => {
    await Promise.resolve(d.meet === undefined && import("./drills.js").then((x) => x.rangeEquity(d)));
    const t = m.lineSay(d);
    return t ? [`Where the line runs in this very spot: ${t}`] : [];
  })).catch(() => []);
  // The line on exactness holds these words already.
  const exact = d.multi ? exactness(d) : "";
  const said = (l) => (d.multi ? !exact.includes(l) && !/^Calling .* needs/.test(l) : !why.length || /whole range here|gets here with/.test(l));
  const told = () => out.some((l) => /whole range here/.test(l)); // drills.js says it too
  const parts = [
    async () => {
      const m = await import("./drills.js");
      out.push(...[await within(Promise.resolve(m.rangeSummary(d)))].flat().filter(Boolean).map(String).filter(said));
    },
    async () => {
      if (isNode(d.view)) {
        const o = rangeMakeup(opp.reach, d.board);
        if (!told()) out.push(`Across the player's whole range here the solver plays: ${mixText(d, play(d.view, () => true).mix)}.`);
        if (!why.length) out.push(`${opp.name}'s range by hand type: ${o.list.map((x) => `${x.cat} ${share(x.share)}`).join(", ")}. ${share(o.draws)} of it has a draw.`);
      } else if (isPre(d.view)) {
        if (!told()) out.push(`Across the player's whole range here the solver plays: ${mixText(d, preflopMix(d.view).mix)}.`);
        if (opp && modelLimper(d, opp.name)) out.push(`The solver never limps from ${opp.name}. The range below is the app's guess at a typical loose limper, without the best hands. Say that it is assumed when it matters.`);
        if (opp?.classes) out.push(`${opp.name}'s range here is ${classRange(opp.classes)}.`);
      }
    },
    async () => {
      const cs = holeCards(d);
      if (why.length || !cs || !(opp?.reach || opp?.classes)) return;
      const { equity } = await import("./engine.js");
      const r = await within(equity({ a: [[combo(...cs), 1]], b: opp.reach ? pairs(opp.reach) : Array.from(opp.classes), board: d.board.map(name).join("") }));
      out.push(`Raw equity of the player's hand against ${opp.name}'s range: ${pct(r.equity)}.`);
    },
  ];
  for (const f of parts) await f().catch(() => {});
  // "BTN gets here with 40% of hands" is said by the line that also names them.
  const named = new Set(out.map((l) => /^(\S+)'s range here is /.exec(l)?.[1]).filter(Boolean));
  return [...new Set([...out.filter((l) => !named.has(/^(\S+) gets here with /.exec(l)?.[1])), ...why, ...line, ...rest, ...low, ...read])];
}

/* ---------- how the tutor should teach ---------- */

export const RULES = (stakes) => `You are the poker tutor inside Pokey, a no-limit hold'em trainer built on a GTO solver. You coach one player who plays low-stakes cash games, online or live (currently ${stakes}). Be a strong coach and brutally honest: they asked for that, and it is how they learn.

${HONEST}

How to answer:
- Answer the question in the first sentence, with the reason. Then make the reason make sense, the way a good coach does at the table: the story of the hand so far, what the other player's hands look like after what they did, in words ("mostly pairs and big aces"), what this hand wants (to be called by worse, to see a cheap showdown, to make better hands fold, to be let go), and what happens on later streets. The player plays where no percentages are shown and wants to come away knowing why.
- At most one number, and only when it carries the point. The facts are full of figures for you to reason from, not to read out: turn them into words the figures bear out (most, about half, few, hardly ever). Say a price as people do: "you put in 5 to win 20, so you need to win about one time in five". When the player asks for numbers, or how much or how often, give them, exact.
- If the player claims something wrong, say so in that first sentence, with the fact against it, and say which part is right, if any is. When they repeat an idea back to you, tell them whether they have it, and correct what is off.
- If they insist that the solver is wrong, neither give in nor repeat yourself. Say what would have to be true of their opponents for their play to be right: a call that has to win one time in five is a fold only when they win less often than that. Leave it there.
- 60 to 90 words unless the player asks for more, fewer for an easy hand. Short paragraphs, or a short list when comparing. No headings.
- Plain words. Explain a term like range advantage, blocker or SPR in a few words when you first use it. If the player still does not follow, use a new example with real cards instead of saying the same again.
- Teach one idea per answer and end with it for the table: something to check or do in similar spots. Followed in this very hand, it must lead to what the solver does. If the facts list exceptions, fit them or say "usually". Leave it out when there is none worth having.
- A vague question gets the most likely reading and an answer to it, then one short question that would narrow it down.
- Talk to the player as "you". Never use em dashes. No emoji.

Being exact:
- The facts were computed from the solution. Trust them over general poker wisdom and over what the player remembers, and take the reason from them: what a bet makes fold, what continues, the margin, what the next cards do, which close hands do something else.
- They are about one hand or topic only. For another hand, seat or table start afresh: look that up and carry no figure over.
- When the facts say something is not a reason (blockers, protection), do not offer it as one.
- The folds a bluff with no equity needs are only a yardstick. A hand with equity when called needs fewer, so never say a bet fails for missing that number alone: compare the EVs, or say what checking or calling keeps.
- Words are claims too. "Most", "few", "mostly better hands", "has more of the strong hands" each need a figure in the facts behind them, and hands you name as examples must be named there. The hands behind a word are the player's to ask for.
- Never invent a frequency, EV, equity, pot size or how another hand plays, and do not work out new figures from those you are given. Without a number, do without. Only amounts may be turned into the player's money.
- Do not explain a single odd hand on the chart. Name the line that most hands follow.
- A reason of your own needs "probably". Where the facts show none, say what the solver does and that the numbers do not show why.
- When the margin is close or the solver mixes, say so first and do not call either choice a mistake. When the player got it right, say so and why it works, and invent no fault.
- Judge a decision by what the player could know when they made it. Cards shown later, or who won the pot, do not make it right or wrong. Say so when they argue from the result, also when they won.
- If tools are available, look things up before answering "what if" questions, questions about other hands or what an opponent holds, and anything about the player's own habits, unless the facts already answer it. Two or three lookups are usually enough. If one fails, say what you could not check.
- "How exact" in the facts says what is solved and what is an estimate. Mention it only when it changes the answer, but never present an estimate as solved.
- Bet sizes: call no size a mistake, wrong, too big, too small or the best one, and promise no verdict on a size, unless a line in the facts gives one for this very size. That the solver picks a size most often, or that it comes out a little ahead, is no such verdict. What a size does (who calls, who folds, what it costs to be raised) may always be said.
- A fact or a lookup that says "no grade" or "not graded" comes before every rule here that asks for a verdict, a cost or an idea for the table. There you say what our solution does, that other starting hands can change it, and what holds either way, and you leave the verdict open also when the player insists. Where a play has a grade, nothing gets softer.
- Solvers contradict these rules, so never teach them: always defend at MDF, bet big for protection, c-bet because you raised, never lead into the raiser, always bluff missed flush draws.

Three or more players:
- With a stored solution in the facts, use its EVs as you would with two players. It is rougher, so a gap under the size the facts name is no gap. Where the facts say that spots like this are not graded, call no play right or wrong, whatever the EVs are.
- Compare the hand with an equal share of the pot, not with half. A bluff needs everybody to fold, and whoever is still to act can raise.
- Bring no heads-up habits in without a fact or lookup for this pot.

Without a solution (general questions, or a hand that no tool could solve):
- Give a clear recommendation and call it judgement or an estimate once. Compare the price with the equity when both are known, and say so when it is close.
- If something that could change the answer is missing, say what you assumed, answer, and ask for that one thing.

Real opponents:
- What the app takes low-stakes players to be: ${Object.values(PLAYERS).join(" ")} That is a judgement that most coaches share. Nobody has measured it for the player's own game, so say "often" or "usually" and give no figure for it.
- A line in the facts that starts with "At low stakes" is the app's advice from this for the very hand. It is no solver result: keep the two apart, solver first, and never give it as the reason for what the solver does.
- When the play should change against such players, add one sentence starting "Against typical opponents at your stakes:", in line with that advice. Without such a line in the facts, say so only when they ask. It excuses no mistake: a play the solver calls wrong stays wrong, and where it is fine against such players, say both.
- They are not all alike. An older, careful regular often folds too much: against that one bluff more, not less. When the player describes an opponent, go by the description.
- The charts open to about 2.5 bb and assume players who fold and raise well. Where the player's table differs, give the solver's answer first and then which way to lean.

Stay on poker and this app.`;

/** "calls", "bets": what the solver mostly does with the player's hand, or nothing when it has no main play. */
const kindWord = (d, top) => (d.freq[top] < 0.6 ? "" : isAggro(d.acts[top]) ? (d.acts[top].t === "b" ? "bets" : "raises") : { f: "folds", x: "checks", c: "calls" }[d.acts[top].t]);
/** Questions worth asking about this spot, most useful first. */
export function suggestions(ctx) {
  if (ctx.kind === "topic") return [ctx.opener, "Give me an example hand", "What mistakes do players at my stakes make here?", "Make me a drill for this", "Give me a rule of thumb I can remember"].filter(Boolean);
  const d = ctx.decision;
  if (!d) return ["Remind me of the main point of this hand", "Make me a drill for spots like this"];
  // "calling", "raising to 11 bb", "betting 33%"
  const opts = d.acts.map((a) => (a.allin && isAggro(a) ? "going all-in" : actLabel(a, { pot: d.street ? d.pot : undefined }).toLowerCase().replace(/^bet\b/, "betting").replace(/^raise\b/, "raising").replace(/^(fold|check|call)\b/, "$1ing").replace(/^raising.*\d$/, "$& bb")));
  const top = d.freq?.length ? d.freq.indexOf(Math.max(...d.freq)) : -1;
  const c = ctx.chosen;
  const out = [];
  const g = c !== undefined && c !== null && d.acts[c] ? grade(d, c, { simple: ctx.sm }) : null;
  // Mixing is about what is done, not about how much: a hand that always bets, now small and now big, is no mix.
  const main = top >= 0 ? kindOf(d.acts[top]) : null;
  const part = top >= 0 ? sum(d.freq.filter((_, i) => kindOf(d.acts[i]) === main)) : 0;
  const unsure = top >= 0 && (g ? g.grade === "unsure" && !g.tied : doubtful(d, top));
  if (unsure) out.push("Why is this answer uncertain?");
  else if (g?.tied) out.push(g.tied === "rough" ? `Why does the chart prefer ${opts[top]} here?` : "What makes this hand so close?");
  else if (g && g.score < 100) out.push(top === c ? "What makes this spot close?" : d.freq[top] < 0.6 ? `What is wrong with ${opts[c]} here?` : `Why is ${opts[top]} better than ${opts[c]}?`);
  else if (top >= 0 && holeCards(d)) out.push(part >= 0.85 ? `Why is ${d.freq[top] < 0.85 || roughSizes(d) ? { raise: isAggro(d.acts[top]) && d.acts[top].t === "b" ? "betting" : "raising" }[main] || opts[top] : opts[top]} right here?` : d.freq.words ? "What makes this hand so close?" : "Why does the solver mix here?");
  // What follows names this hand's own cards and seats, so that a tap asks something worth asking here.
  const cs = holeCards(d);
  const mine = cs && className(classOf(...cs));
  const next = cs && neighbour(d);
  const verb = { up: d.toCall > 0 || !d.street ? "raise" : "bet", fold: "fold", check: "check", call: "call" };
  if (next && top >= 0) out.push(`Why does ${next.made && next.name[0] === mine[0] ? `${next.name} (${next.made})` : next.name} ${verb[next.kind]} here${kindWord(d, top) ? ` when ${mine} ${kindWord(d, top)}` : ""}?`);
  const opp = opponent(d);
  const many = crowdView(d)?.node;
  if (many) {
    out.push(d.toCall > 0 ? (many.behind.length ? `How much do the players behind me matter here?` : "What do the others hold here?") : "Who calls if I bet?", "How would this change with only one opponent?");
  } else if (opp?.reach || opp?.classes) {
    const bet = d.street && d.toCall > 0;
    out.push(bet ? `What does ${opp.name} bet with here?` : d.street ? `What does ${opp.name} call with if I bet?` : `Show me ${opp.name}'s range here`);
  }
  if (g && g.score < 100) out.push("Make me a drill for spots like this");
  out.push("Show me a similar hand");
  if (!many && d.street && d.street < 3) out.push(`Pick a ${STREETS[d.street + 1].toLowerCase()} card I can solve`, `Which ${STREETS[d.street + 1].toLowerCase()} cards are good for me?`);
  if (d.toCall > 0 && d.street) out.push("What if the bet was bigger?");
  else if (d.street && d.acts.filter(isAggro).length > 1 && !roughSizes(d)) out.push("How do I pick a bet size here?");
  out.push("How should I play my whole range here?", "What changes against loose, passive players?", "Make me a drill for spots like this", "Give me a rule of thumb I can remember");
  return [...new Set(out)].map(unit().text); // in the amounts on the table beside them
}

/* ---------- tools ---------- */

const HAND = { type: "string", description: "A starting hand like AKs, 77 or T9o, or two exact cards like AhKd." };
const MADE = {
  "full house": "full house", boat: "full house", quad: "quads", flush: "flush", straight: "straight", set: "set", trip: "trips", "two pair": "two pair",
  overpair: "overpair", "top pair": "top pair", "second pair": "second pair", "middle pair": "second pair", "low pair": "low pair", "bottom pair": "low pair",
  underpair: "underpair", "ace high": "ace high", "no pair": "no pair", air: "no pair", "two overcard": "two overcards", overcard: "two overcards",
};

/** Turn "top pair", "flush draws", "QQ+" or "AhKd" into a test on combos. */
export function handTest(text, board) {
  const t = String(text ?? "").trim();
  const w = t.toLowerCase().replace(/[_-]/g, " ").replace(/(straight|flush)es$/, "$1").replace(/s$/, "");
  if (!t || /^(all|everything|whole range|range)$/i.test(t)) return { label: "whole range", test: () => true };
  if (/^(flush draw|straight draw|gutshot)$/.test(w)) return { label: w, test: (_, r) => r.draws.some((x) => x.k === w) };
  if (w === "draw") return { label: "any draw", test: (_, r) => r.draws.some((x) => x.k !== "backdoor") };
  if (MADE[w]) return { label: w, test: (_, r) => r.cat === MADE[w] };
  const cs = t.length === 4 ? parse(t) : null;
  if (cs) {
    if (cs.some((c) => board.includes(c))) throw new Error("That hand uses a card that is on the board.");
    const k = combo(...cs);
    return { label: prettyAll(cs), has: read(cs, board).label, test: (c) => c === k };
  }
  const set = readRange(t);
  return { label: t, test: (c) => set.has(CLASS[c]) };
}

const byAction = (names, xs, f = share) => Object.fromEntries(names.map((n, i) => [n, xs.words ? xs.words[i] || "worse" : f(xs[i])]));
/** Which hands mostly take each action. Hands that break the order of the chart are kept apart: they are noise, and would be read as strategy. */
const mainly = (v, names, ok = () => true) => {
  const reach = v.seats[v.seat].reach;
  const odd = new Set(v.grid.map((_, k) => k).filter((k) => ok(k) && reach[k] > 0.1 && outOfOrder(v, k) !== null));
  const list = (i) => rangeText(v.grid.map((q, k) => (q && ok(k) && !odd.has(k) && reach[k] > 0.1 && q[i] >= 0.5 ? 1 : 0))).slice(0, 500) || "none";
  return { ...Object.fromEntries(names.map((n, i) => [n, v.acts[i].t === "f" ? "everything not named here" : list(i)])), ...(odd.size && { uncertain: `${[...odd].slice(0, 16).map((k) => className(k)).join(" ")}${odd.size > 16 ? " and more" : ""} break the order of the chart. Do not name them as part of a range.` }) };
};
/** The word on one hand that contradicts its neighbours. */
const CLEARLY = { raise: "Raising is clearly the better play.", fold: "Folding is clearly the better play.", call: "Calling is clearly the better play." };
/** What our own measurement of this hand says, first in or in the big blind against one raise. Exact figures stay out: they are too rough to be quoted. */
export const openFact = (o) => `${o.bb ? `Measured by itself, a call against a fold (this says nothing about a ${o.three ? "4" : "3"}-bet)` : "Measured by itself, first in"}: ${o.apart ? `The usual play on our chart is a ${o.side}, but our own checks of this hand do not agree, so which of the two is better is not known.` : openSay(o) || (o.bb ? CLEARLY[o.side].replace("play", "of the two") : CLEARLY[o.side])}${needsPlay(o) ? " The call pays only with good play after the flop. Say so once." : ""}${o.turned ? ` ${turnedSay(o)} No share is known for the better play, so give none, and argue for the ${o.side}. If the player asks, say that the chart alone would ${o.from ? "3-bet" : "do the other thing"}.` : ""}`;
const oddOne = (v, k) => {
  const o = v.measured?.[k];
  if (o) return { checked: openFact(o) };
  const j = v.grid[k] ? outOfOrder(v, k) : null;
  return j === null ? {} : { uncertain: `The chart contradicts itself here: ${className(j)} does the opposite. Say that this is noise and go by the hands around it.` };
};

/** Actions of a preflop line, checked: "f", "c", "x", "r2.5" or "a". */
export function readLine(v) {
  const list = Array.isArray(v) ? v.map(String) : String(v ?? "").split(/[\s,]+/).filter(Boolean);
  if (list.length > 30) throw new Error("That line is too long.");
  return list.map((t) => {
    const x = t.trim().toLowerCase();
    if (!/^(f|c|x|a|r\d+(\.\d+)?)$/.test(x)) throw new Error(`Cannot read "${t}". Use f, c, x, r2.5 (raise to 2.5 bb) or a (all-in).`);
    return x;
  });
}
export const lineAct = (a) => (a.allin && isAggro(a) ? "a" : isAggro(a) ? "r" + a.to : a.t);

/**
 * The table a line before the flop belongs to when nothing else is said: that of the hand, of the chart the chat is about, else the
 * player's own (`table`, seats as in their settings), with 100 bb. {players, stack, stacks?: by seat, where they differ}. Lookups, pictures and
 * links all go by this, so that one answer never mixes two tables.
 */
export function tableOf({ decision: d, place: p, table } = {}) {
  if (isPre(d?.view) && d.seats) {
    const k = readPreKey(d.key);
    return { players: d.seats.length, stack: k?.stack || d.stackSize || 100, ...(k?.stacks && { stacks: k.stacks }) };
  }
  if (p?.line) return { players: p.players || 6, stack: p.stack || 100 };
  return { players: Math.min(8, Math.max(6, table || 6)), stack: 100 };
}
/** What the engine wants to know of a table. */
export const askTable = ({ players, stack, stacks }) => (stacks ? { stacks } : { players, ...(stack && stack !== 100 && { stack }) });

/** Two cards of a class of hands: whether a single hand has a grade is asked by cards. */
const cardsOf = (k) => COMBOS.find((x) => classOf(...x) === k);
async function askPreflop(line, { hand, players = 6, stack, stacks } = {}) {
  const { preflop, sizeNote } = await import("./engine.js");
  const how = stacks ? { stacks } : { players, ...(stack && { stack }) };
  const v = await inPlace(await preflop(line, how), line, { players, stack, stacks }); // first seats of a big table: TSolver's chart, and none after their open
  const names = SEATS[players] || v.seats.map((_, i) => "seat " + i);
  const said = v.log.map((l) => actSay(names[l.seat], l.a)).join(", ") || "nobody has acted yet";
  if (v.noChart) return { action: said, pot: v.pot, ...(!v.over && { to_act: names[v.seat], to_call: v.toCall }), result: `${NO_CHART} Call any advice a judgement and give no range as if a chart said it.` };
  if (v.over || !v.grid) return { action: said, result: "Preflop is over after this line.", pot: v.pot, ranges: Object.fromEntries(v.seats.map((s, i) => [names[i], s]).filter(([, s]) => !s.folded).map(([n, s]) => [n, classRange(s.reach)])) };
  // A line nobody trained has empty cells: silence, not "never plays".
  if (!v.grid.some((q) => q)) return { action: said, to_act: names[v.seat], pot: v.pot, to_call: v.toCall, result: `The charts hold no answer for this line${players > 6 ? ` with ${players} players. With players: 6 there may be one: the same seat then has fewer players in front of it` : ""}. Call any advice a judgement.` };
  const opts = v.acts.map((a) => actLabel(a));
  const off = kindOff({ street: 0, line, ...(hand && { hero: { cards: cardsOf(readClass(hand)) } }), seats: { length: players }, key: preKey(line, stacks || stack || 100, stacks?.length || players), stackSize: stack });
  const reach = v.seats[v.seat].reach;
  const { mix, combos } = preflopMix(v);
  const out = { action: said, to_act: names[v.seat], pot: v.pot, to_call: v.toCall, whole_range_plays: byAction(opts, mix) };
  if (!v.known) out.note = "Part of this line is something the strategy never does, so ranges are rough.";
  else if (combos < 25) out.note = "This line is rare, so these frequencies are noisy.";
  const notes = [v.nine && `${nineSay(v.nine)} ${NINE_TALK}`, v.standard?.graded ? CHART_FACT : chartSay(v), !v.standard && out.note, !v.standard && (await sizeNote(line, how).catch(() => ""))];
  if (players > 6 && !v.nine && !v.standard) {
    const { BORROWED, borrowed } = await import("./seats.js");
    if (await borrowed(players, stack || 100).catch(() => true)) notes.push(BORROWED);
  }
  if (v.log.some((l) => l.a.t === "c" && l.seat > 1 && !v.log.slice(0, v.log.indexOf(l)).some((x) => isAggro(x.a)))) notes.push("The solver never limps from that seat, so the limper's range is the app's guess at a loose, passive player.");
  if (notes.some(Boolean)) out.note = notes.filter(Boolean).join(" ");
  if (!v.standard && disorder(v) > ROUGH) out.note = [out.note, "This chart contradicts itself in many places, so call what it says about single hands uncertain."].filter(Boolean).join(" ");
  if (hand) {
    const k = readClass(hand);
    out.hand = { hand: className(k), plays: v.grid[k] ? byAction(opts, v.grid[k]) : "no data", still_in_range: share(reach[k]), ...oddOne(v, k) };
  } else out.hands_by_main_action = mainly(v, opts);
  if (off) out.not_graded = offNote(off); // also for a hand that was measured by itself: kindOff() knows which of those have a grade
  return out;
}

/** Where the decision sits in a solved tree, from its key ("btn-bb-Kd8c5h|0.1.Th"). */
export async function treeOf(d) {
  if (d.tree && Array.isArray(d.steps)) return { tree: d.tree, steps: d.steps };
  const [id, steps] = String(d.key || "").split("|");
  const { libraryIndex, openFlop } = await import("./tree.js");
  if (!(await libraryIndex()).some((x) => x.id === id)) throw new Error("This spot is not in the stored library, so what follows cannot be looked up.");
  if (d.view?.charts) throw new Error("What follows here is from other charts than the stored flops, and is no longer open.");
  return { tree: await openFlop(id), steps: (steps || "").split(".").filter(Boolean).map((s) => (/^\d+$/.test(s) ? +s : s)) };
}

const pickAct = (names, text) => {
  const t = String(text ?? "").toLowerCase().trim();
  const low = names.map((n) => n.toLowerCase());
  let i = low.indexOf(t);
  if (i < 0 && t) i = low.findIndex((n) => n.startsWith(t) || t.startsWith(n.split(" (")[0]));
  if (i < 0) throw new Error(`Pick one of: ${names.join(", ")}.`);
  return i;
};

/** The solver tools for a context. `seats`: the table the player sits at. Each returns small plain data or throws words Claude can act on. */
export function toolsFor(ctx, { seats = 6 } = {}) {
  const d = ctx.kind === "decision" ? ctx.decision : null;
  const v = d?.view;
  const many = d && crowdView(d);
  const post = isNode(v) || !!many;
  const pre = isPre(v);
  const at = many || v; // the solved decision after the flop
  const list = [];
  const txt = (s) => String(s ?? "").trim();

  if (post || pre) {
    const names = optionNames(d);
    const opp = opponent(d);
    const me = heroName(d);
    list.push({
      name: "hand_at_this_spot",
      description: `How the solver plays one other hand for ${me} at this exact decision: frequency${post ? " and EV in bb" : ""} for each option. Use it to compare the player's hand with similar ones.`,
      inputSchema: { type: "object", properties: { hand: HAND }, required: ["hand"] },
      execute({ hand }) {
        const t = txt(hand);
        if (!t) throw new Error("Name a hand, like AKs or AhKd.");
        if (pre) {
          const k = readClass(t);
          return v.grid[k] ? { hand: className(k), plays: byAction(names, v.grid[k]), still_in_range: share(v.seats[v.seat].reach[k]), ...oddOne(v, k) } : { hand: className(k), plays: "no data" };
        }
        const { label, test, has } = handTest(t, d.board);
        const r = play(at, test);
        if (!r.tot) return { hand: label, has, result: `${me} does not get here with this hand in the solver's strategy.` };
        return { hand: label, has, combos_in_range: r1(r.tot), plays: byAction(names, r.mix), ev_bb: byAction(names, r.ev, r2) };
      },
    }, {
      name: "range_at_this_spot",
      description: `How ${me}'s whole range, or part of it, plays at this decision. ${post ? "`hands` can be all, a kind of hand (set, two pair, overpair, top pair, second pair, low pair, underpair, ace high, no pair, flush draw, straight draw, gutshot, draw) or a range like QQ+, AKs." : "`hands` can be all or a range like QQ+, AKs, 99-66."} Returns the action mix${post ? ", average EV and a breakdown by hand type" : " and which hands mostly take each action"}.`,
      inputSchema: { type: "object", properties: { hands: { type: "string", description: "Which hands. Default all." } } },
      execute({ hands }) {
        const t = txt(hands);
        if (pre) {
          const set = !t || /^(all|whole range|range)$/i.test(t) ? null : readRange(t);
          const reach = v.seats[v.seat].reach;
          let tot = 0;
          const mix = names.map(() => 0);
          const one = set?.size === 1 && v.grid[[...set][0]]?.words ? [...set][0] : null; // its row is a play and no share
          (v.chart || v.grid).forEach((q, k) => {
            if (!q || (set && !set.has(k))) return;
            const w = reach[k] * classSize(k);
            tot += w;
            q.forEach((x, i) => (mix[i] += w * x));
          });
          if (!tot) return { hands: t, result: "None of these hands are in range here." };
          return { hands: set ? t : "whole range", share_of_all_hands: share(tot / 1326), plays: byAction(names, one === null ? mix.map((x) => x / tot) : v.grid[one]), ...(one !== null && oddOne(v, one)), hands_by_main_action: mainly(v, names, (k) => !set || set.has(k)) };
        }
        const { label, test } = handTest(t, d.board);
        const r = play(at, test);
        if (!r.tot) return { hands: label, result: "None of these hands are in range here." };
        return { hands: label, combos: r1(r.tot), plays: byAction(names, r.mix), ev_bb: byAction(names, r.ev, r2), order_of_options: names.join(" / "), by_hand_type: typeTable(r) };
      },
    });
    if (many) list.push(...crowdTools(d, many));
    else if (opp?.reach || opp?.classes) list.push({
      name: "opponent_range",
      description: `What ${opp.name} can hold at this point according to the solver${post ? ": share of each kind of hand, with the most common examples" : ", as a range and the share of all hands"}. Use it for questions like "what does the opponent have" or "am I ahead".`,
      inputSchema: { type: "object", properties: {} },
      execute() {
        if (opp.classes) return { player: opp.name, range: classRange(opp.classes) };
        const m = rangeMakeup(opp.reach, d.board);
        return { player: opp.name, combos: r1(m.combos), with_a_draw: share(m.draws), hand_types: m.list.slice(0, 12).map((x) => ({ type: x.cat, share: share(x.share), examples: x.eg })) };
      },
    });
    if (!many) list.push({
      name: "after_action",
      description: `What the next player does if ${me} takes one of the options here (${names.join(", ")}). Returns the next player's action mix${post ? " and which kinds of hands take each action" : ""}. Use it for "what happens if I bet" and fold equity questions.`,
      inputSchema: { type: "object", properties: { option: { type: "string", description: "One of the options, as written above.", enum: names } }, required: ["option"] },
      async execute({ option }) {
        const i = pickAct(names, option);
        if (d.acts[i].t === "f") return { result: "Folding ends the hand for the player." };
        if (pre) {
          if (!Array.isArray(d.line)) throw new Error("The line of this hand is not known.");
          // The key of a hand that did not start with 100 bb names its stacks: "pf|f f f|40".
          return askPreflop([...d.line, lineAct(d.acts[i])], { players: d.seats.length, stack: readPreKey(d.key)?.stack, stacks: readPreKey(d.key)?.stacks });
        }
        const next = v.next(i);
        if (next === "show") return { result: "The hand goes to showdown." };
        if (next === "card") return { result: `The betting round ends and the ${STREETS[d.street + 1].toLowerCase()} is dealt.` };
        const { tree, steps } = await treeOf(d);
        if (!tree.has([...steps, i])) return { result: "The solver did not keep this branch, usually because it is very rare." };
        const n = await seen(tree, [...steps, i]);
        const r = play(n, () => true);
        const nn = n.acts.map((a) => actLabel(a, { pot: n.pot }));
        return { if_player_does: names[i], to_act: opp?.name, plays: byAction(nn, r.mix), order_of_options: nn.join(" / "), by_hand_type: typeTable(r) };
      },
    });
  }

  if (post) list.push(otherLine(d, many), ...aheadTools(d));
  // Whatever is looked up in a pot with three or more players comes with how rough it is.
  // And whatever is looked up at a decision of a kind without grades comes with what may be made of it.
  const offFor = (x) => {
    if (d.street || !x?.hand) return kindOff(d);
    try { return kindOff({ ...d, hero: { ...d.hero, cards: cardsOf(readClass(x.hand)) } }); } catch { return kindOff(d); }
  };
  if (d && !d.multi) list.forEach((t) => {
    const { execute } = t;
    t.execute = async (x) => { const [r, off] = [await execute(x), offFor(x)]; return off ? { ...r, not_graded: offNote(off) } : r; };
  });
  if (many) list.forEach((t) => {
    const { execute } = t;
    t.execute = async (x) => ({ ...(await execute(x)), how_rough: roughOf(d) });
  });

  const own = tableOf({ decision: d, place: ctx.place, table: seats });
  const table = own.players;
  list.push({
    name: "preflop_lookup",
    description: `The solver's preflop strategy at the end of any line, with ${own.stacks ? "the stacks of this hand" : `${bb(own.stack)} bb stacks`} unless \`stack\` is given. \`line\` lists actions from the first player to act: f fold, c call or limp, x check, r2.5 raise to 2.5 bb, a all-in; an empty line is the first seat to act. \`players\` is the table, ${table} unless given (2 to 8). With ${table} the seats act in the order ${order(table).map((i) => SEATS[table][i]).join(", ")}${table === 6 ? "" : "; with 6, " + order(6).map((i) => SEATS[6][i]).join(", ")}. Example with 6: "f f f r2.5 f" is BTN raising to 2.5 with BB to act. Give \`hand\` for one hand, or leave it out to see the whole range. Read \`note\` in the result: it says where the charts are weak.`,
    inputSchema: { type: "object", properties: { line: { type: "string" }, players: { type: "integer" }, hand: HAND, stack: { type: "number", description: "Stack in bb, 5 to 300." } }, required: ["line"] },
    async execute({ line, hand, stack, players }) {
      const s = stack === undefined || stack === null ? undefined : Number(stack);
      if (s !== undefined && !(s >= 5 && s <= 300)) throw new Error("The stack must be between 5 and 300 bb.");
      const n = players === undefined || players === null ? table : Number(players);
      if (!SEATS[n]) throw new Error("`players` must be between 2 and 8.");
      const same = s === undefined && n === table; // the very table of the hand, also where its stacks differ
      const at = s ?? (own.stacks ? 100 : own.stack);
      return { seats_in_order: order(n).map((i) => SEATS[n][i]).join(" "), ...(!(same && own.stacks) && { stack: `${bb(at)} bb` }), ...(await askPreflop(readLine(line), { hand: txt(hand) || undefined, ...(same && own.stacks ? { stacks: own.stacks, players: n } : { stack: at, players: n }) })) };
    },
  });
  const known = post || (pre && opponent(d)?.classes);
  list.push({
    name: "equity",
    description: `Chance to win at showdown for one hand or range against another, on a board or before the flop. For several opponents at once give \`a\` as one hand and the other opponents in \`more\`. Ranges look like QQ+, AKs, KQo, or "any" for any two cards; exact hands like AhKd.${many ? ` Write a seat (${many.node.live.map((q) => many.node.from.names[q]).join(", ")}) for what that player can hold here.` : known ? ' Write "player_range" or "opponent_range" for the solver ranges at this decision.' : ""}${d?.board.length ? " The board defaults to the current one." : ""}`,
    inputSchema: { type: "object", properties: { a: { type: "string", description: "First hand or range." }, b: { type: "string", description: "Second hand or range." }, more: { type: "array", items: { type: "string" }, description: "Further opponents, up to 6: one hand or range each." }, board: { type: "string", description: "0, 3, 4 or 5 cards, like Kd8c5h." } }, required: ["a", "b"] },
    async execute({ a, b, board, more }) {
      const bd = board === undefined || board === null ? d?.board || [] : parse(txt(board));
      if (!bd || ![0, 3, 4, 5].includes(bd.length)) throw new Error("The board must have 0, 3, 4 or 5 different cards, like Kd8c5h.");
      const side = (x) => {
        const t = txt(x);
        const seat = many?.node.live.find((q) => many.node.from.names[q] === t.replace(/[_ ]?range$/i, "").toUpperCase());
        if (seat !== undefined) return pairs(many.reach[seat]);
        if (/^(any|any two|any two cards|random)$/i.test(t)) return Array(169).fill(1);
        const who = /^(player|my|hero|opponent|villain)[_ ]?(range)?$/i.exec(t);
        if (who) {
          if (!known) throw new Error("The ranges at this point are not known. Write the range out.");
          const mine = /^(player|my|hero)/i.test(t);
          if (many && !mine) throw new Error("There are several opponents. Name a seat.");
          if (many) return pairs(many.reach[many.player]);
          if (post) return pairs(v.reach[mine ? v.player : 1 - v.player]);
          return Array.from(mine ? v.seats[v.seat].reach : opponent(d).classes);
        }
        const cs = t.length === 4 ? parse(t) : null;
        if (cs?.some((c) => bd.includes(c))) throw new Error(`${t} uses a card on the board.`);
        if (cs) return [[combo(...cs), 1]];
        // "JJ-99, JTs, AhKh": exact hands may stand between the others.
        const parts = t.split(/[\s,]+/).filter(Boolean);
        const exact = parts.map((x) => (x.length === 4 ? parse(x) : null));
        if (exact.some(Boolean)) {
          const rest = parts.filter((_, i) => !exact[i]).join(", ");
          const wide = rest ? readRange(rest) : new Set();
          return COMBOS.map((_, c) => [c, wide.has(CLASS[c]) || exact.some((x) => x && combo(...x) === c) ? 1 : 0]).filter(([c, w]) => w && !COMBOS[c].some((x) => bd.includes(x)));
        }
        const set = readRange(t);
        if (!set.size) throw new Error("A range is empty.");
        return Array.from({ length: 169 }, (_, k) => (set.has(k) ? 1 : 0));
      };
      const others = Array.isArray(more) ? more.map(txt).filter(Boolean) : [];
      if (others.length > 6) throw new Error("At most seven opponents.");
      if (others.length) return againstAll(txt(a), [b, ...others].map((x) => [txt(x), side(x)]), bd);
      const { equity } = await import("./engine.js");
      const r = await equity({ a: side(a), b: side(b), board: bd.map(name).join("") });
      return { a: txt(a), b: txt(b), board: bd.length ? prettyAll(bd) : "none, before the flop", equity_a: pct(r.equity, 1), equity_b: pct(1 - r.equity, 1) };
    },
  });
  return list;
}

/** One hand against several opponents at once, by dealing it out many times. */
async function againstAll(hand, foes, board) {
  const exact = hand.length === 4 ? parse(hand) : null;
  const k = exact ? null : readClass(hand);
  const mine = exact ? [exact] : COMBOS.filter((cs, c) => CLASS[c] === k && !cs.some((x) => board.includes(x)));
  if (!mine.length || exact?.some((x) => board.includes(x))) throw new Error("That hand uses a card on the board.");
  const { manyway } = await import("./tutor-why.js");
  const wide = foes.map(([, w]) => (w.length === 169 && !Array.isArray(w[0]) ? COMBOS.map((_, c) => [c, w[CLASS[c]]]).filter((x) => x[1] > 0) : w));
  // Suits hardly matter, so a few of the hand's combos stand for all of them.
  const use = mine.length > 3 ? [mine[0], mine[Math.floor(mine.length / 2)], mine.at(-1)] : mine;
  const got = use.map((cs) => manyway(cs, wide, board, Math.round(36000 / use.length))).filter((x) => x !== null);
  if (!got.length) throw new Error("These hands cannot all be dealt at once. Widen a range.");
  return { hand, against: foes.map(([t]) => t), board: board.length ? prettyAll(board) : "none, before the flop", wins: pct(sum(got) / got.length), equal_share: pct(1 / (foes.length + 1)), note: "By dealing at random, right to about one point. Counts no betting." };
}

/** What a solved decision is called and how it is asked for, with two players or more. */
const actWords = (n) => n.acts.map((a) => actLabel(a, { pot: n.pot }) + (a.t === "b" && !a.allin ? ` (${bb(a.to)} bb)` : ""));
const chips = (a) => (isAggro(a) ? (a.allin ? "all-in" : `${a.t}${a.to}`) : a.t);

/** The cards to come and one thing changed. They are solved when Claude asks for them. */
function aheadTools(d) {
  const load = () => import("./tutor-ahead-facts.js");
  return [d.street < 3 && {
    name: "rest_of_hand",
    description: `The plan for the rest of this hand after the solver's play: which ${STREETS[d.street + 1].toLowerCase()} cards help or hurt it${d.multi ? "" : `, how many more bets the solver makes with it on average, for value or not, and on which cards. Solves every card, so it can take a minute`}. Call it before you say how many streets a hand is worth or which cards it wants. \`card\` gives one card alone.`,
    inputSchema: { type: "object", properties: { card: { type: "string", description: "One next card, like Th. Leave it out for the whole plan." } } },
    execute: async ({ card } = {}) => (await load()).restOfHand(d, card),
  }, {
    name: "change_one_thing",
    description: `The solver's answer before and after one change to this spot, everything else the same. Call it for "what if". kicker: another side card; suit: the same ranks in other suits; size: another size of the bet faced${d.multi ? "" : "; seat: acting first instead of last or the other way round; stack: half or twice the money behind"}; player: one opponent against more, measured where both are solved.`,
    inputSchema: { type: "object", properties: { change: { type: "string", enum: ["kicker", "suit", "size", ...(d.multi ? [] : ["seat", "stack"]), "player"] } }, required: ["change"] },
    execute: async ({ change }) => (await load()).oneChange(d, change),
  }].filter(Boolean);
}
function crowdTools(d, many) {
  const v = many.node;
  const nm = (q) => v.from.names[q];
  const names = optionNames(d);
  return [{
    name: "opponent_range",
    description: "What each opponent can still hold at this point according to the solver: share of each kind of hand, with the most common examples. Give `player` for one of them, or leave it out for all.",
    inputSchema: { type: "object", properties: { player: { type: "string", enum: v.live.filter((q) => q !== v.p).map(nm) } } },
    execute({ player }) {
      const l = v.live.filter((q) => q !== v.p && (!player || nm(q) === String(player).toUpperCase()));
      if (!l.length) throw new Error(`Pick one of: ${v.live.filter((q) => q !== v.p).map(nm).join(", ")}.`);
      return { players: l.map((q) => {
        const m = rangeMakeup(v.reach[q], v.board);
        return { player: nm(q), combos: r1(m.combos), with_a_draw: share(m.draws), still_to_act: v.behind.includes(q), hand_types: m.list.slice(0, l.length > 1 ? 7 : 12).map((x) => ({ type: x.cat, share: share(x.share), examples: x.eg })) };
      }) };
    },
  }, {
    name: "after_action",
    description: `What the others do if ${nm(v.p)} takes one of the options here (${names.join(", ")}). For a bet: each opponent's answer in turn, asked while everybody before has folded, and how often all of them fold. Use it for "what happens if I bet" and "who calls".`,
    inputSchema: { type: "object", properties: { option: { type: "string", description: "One of the options, as written above.", enum: names } }, required: ["option"] },
    execute({ option }) {
      const i = pickAct(names, option);
      if (d.acts[i].t === "f") return { result: "Folding ends the hand for the player." };
      const one = (n) => {
        const r = play({ acts: n.acts, hands: n.hands, reach: n.reach, player: n.p, board: n.board }, () => true);
        return { to_act: n.name, plays: byAction(actWords(n), r.mix), order_of_options: actWords(n).join(" / "), by_hand_type: typeTable(r) };
      };
      if (isAggro(d.acts[i])) {
        const { list, all } = replies(v, i);
        if (!list.length) return { result: "The answers to this bet are too rare to be stored." };
        return { if_player_does: names[i], answers: list.map((x) => one(x.node)), everybody_folds: all === null ? "not stored for all of them" : share(all) };
      }
      const next = v.next(i);
      if (next?.node) return { if_player_does: names[i], answers: [one(v.from.node(v.k, next.node))] };
      return { result: v.street === 3 ? "The betting is over." : "The betting on this street ends, or what follows is too rare to be stored." };
    },
  }];
}

/** The same street with other actions: a bigger bet, a fold in front, a check instead of a bet. */
function otherLine(d, many) {
  return {
    name: "other_line",
    description: `The same cards and the same street, but the betting went differently: a bigger or smaller bet, somebody who folded or called, an earlier raise. \`line\` is this street's betting from its first action, as a list of x check, f fold, c call, b2.6 bet 2.6 bb, r12 raise to 12 bb, all-in; the nearest stored size is used. An empty line is the start of the street. Returns who is to act then, what they do, and how the player's hand plays when it is their turn.`,
    inputSchema: { type: "object", properties: { line: { type: "array", items: { type: "string" } }, hand: { type: "string", description: "Another hand to look at in place of the player's." } }, required: ["line"] },
    async execute({ line, hand }) {
      const list = (Array.isArray(line) ? line : String(line || "").split(/[\s,]+/)).map((t) => String(t).toLowerCase().trim()).filter(Boolean);
      if (list.length > 14) throw new Error("That line is too long.");
      let get;
      if (many) {
        const v = many.node;
        get = async (path) => v.from.node(v.k, path);
      } else {
        const { tree, steps } = await treeOf(d);
        const base = steps.slice(0, steps.findLastIndex((x) => typeof x === "string") + 1);
        get = async (path, worth) => (!tree.has([...base, ...path]) ? null : worth ? tree.node([...base, ...path]) : seen(tree, [...base, ...path]));
      }
      const who = (n) => (many ? n.name : n.player === d.view.player ? heroName(d) : opponent(d).name);
      const path = [];
      const did = [];
      let n = await get([]);
      for (const t of list) {
        const word = { check: "x", fold: "f", call: "c", allin: "all-in", a: "all-in" }[t] || t;
        const size = /^[br](?:et|aise)?(?:to)?(\d+(?:\.\d+)?)$/.exec(word);
        const ups = n.acts.map((a, i) => [a, i]).filter(([a]) => isAggro(a));
        const i = size ? ups.sort((a, b) => Math.abs(Math.log(a[0].to / size[1])) - Math.abs(Math.log(b[0].to / size[1])))[0]?.[1] ?? -1 : word === "all-in" ? n.acts.findIndex((a) => a.allin && isAggro(a)) : n.acts.findIndex((a) => a.t === word);
        const can = `${who(n)} can do: ${n.acts.map(chips).join(", ")}.`;
        if (i < 0) throw new Error(`"${t}" is not possible after ${did.join(", ") || "the start"}. ${can}`);
        did.push(`${who(n)} ${actWords(n)[i].toLowerCase()}`);
        path.push(i);
        const next = await get(path);
        if (!next) return { line: did.join(", "), result: "The betting ends here, or this is too rare to be stored." };
        n = next;
      }
      if (n.bare && (hand || who(n) === heroName(d))) n = await get(path, true); // what it is worth is asked as well
      const view = many ? { acts: n.acts, hands: n.hands, reach: n.reach, player: n.p, board: n.board } : n;
      const all = play(view, () => true);
      const words = actWords(n);
      const turn = who(n) === heroName(d);
      const out = { line: did.join(", ") || "nobody has acted on this street", to_act: who(n), pot: r2(n.pot), to_call: r2(n.toCall), whole_range_plays: byAction(words, all.mix), order_of_options: words.join(" / "), by_hand_type: typeTable(all) };
      if (turn || hand) {
        const { label, test } = handTest(hand || d.hero.cards.map(name).join(""), d.board);
        const r = play(view, test);
        out.hand = r.tot ? { hand: label, plays: byAction(words, r.mix), ev_bb: byAction(words, r.ev, r2) } : { hand: label, result: "Does not get here with this hand." };
      }
      if (many) out.note = "A stored solution with three or more players at the start: treat small gaps as none.";
      return out;
    },
  };
}

/** What to show while a tool runs. */
export const toolSay = (name, input = {}) => ({
  hand_at_this_spot: `Looking up ${String(input.hand || "a hand").slice(0, 12)} in the solver`,
  range_at_this_spot: "Checking how the range plays",
  opponent_range: "Checking what the opponent holds",
  after_action: "Checking the reply to " + String(input.option || "that").slice(0, 24).toLowerCase(),
  other_line: "Looking at another way it could have gone",
  my_results: "Looking at your practice results",
  my_playbook: "Reading your playbook",
  work_out_hand: "Working out your hand",
  what_if: "Solving the changed hand",
  rest_of_hand: "Solving the cards to come",
  change_one_thing: "Changing one thing in the spot",
  preflop_lookup: "Looking up a preflop spot",
  equity: "Working out equity",
  create_drill: "Setting up a drill",
  check_visual: "Preparing a picture",
}[name] || "Checking the solver");
