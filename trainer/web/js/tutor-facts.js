// What the tutor knows: exact facts about a decision, and tools that ask the real solver.
// No page elements here, so it can be tested on its own.
import { bb, pct, signed, sum } from "./util.js";
import { CLASS, COMBOS, RANKS, classFrom, className, classOf, classSize, combo, listed, name, parse, prettyAll, read, texture } from "./cards.js";
import { STREETS, SEATS, actLabel, actSay, grade, GRADES, isAggro, order, preflopMix, price, readPreKey } from "./model.js";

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

/**
 * Does the chart contradict itself at class k? True when this hand folds while one with a worse kicker plays, or the
 * other way round. No strategy does that on purpose, except with aces, where the low ones make straights: it is what
 * self-play leaves behind in rare lines, and nothing to teach. Returns the hand it clashes with, or null.
 */
export function clash(pf, k) {
  const f = pf.acts.findIndex((a) => a.t === "f");
  const [r, c] = [Math.floor(k / 13), k % 13];
  const [hi, lo] = [Math.max(r, c), Math.min(r, c)];
  if (f < 0 || (hi === 12 && lo < 12) || !pf.grid[k]) return null;
  const at = (x) => (r === c ? x * 14 : r > c ? hi * 13 + x : x * 13 + hi);
  const plays = (j) => 1 - pf.grid[j][f];
  const ok = (j) => pf.grid[j] && (pf.seats[pf.seat].reach[j] || 0) >= 0.1;
  const me = plays(k);
  for (let gap = 1; gap < 13; gap++) for (const x of [lo - gap, lo + gap]) {
    if (x < 0 || x >= (r === c ? 13 : hi) || !ok(at(x))) continue;
    if (x < lo ? me < 0.3 && plays(at(x)) > 0.7 : me > 0.7 && plays(at(x)) < 0.3) return at(x);
  }
  return null;
}

/**
 * The softer question for explanations: is this hand on the wrong side of the line, next to its own kind? A hand of the
 * same kind with a worse kicker (or the same ranks offsuit) plays while this one folds, or the other way round, by a
 * quarter of the time or more. Returns that hand or null. Such an answer is never explained, only called uncertain.
 */
export function outOfOrder(pf, k, gap = 0.25) {
  const f = pf.acts.findIndex((a) => a.t === "f");
  if (f < 0 || !pf.grid[k]) return null;
  const [r, c] = [Math.floor(k / 13), k % 13];
  const [hi, lo] = [Math.max(r, c), Math.min(r, c)];
  const ok = (j) => pf.grid[j] && (pf.seats[pf.seat].reach[j] || 0) >= 0.1;
  const plays = (j) => 1 - pf.grid[j][f];
  const me = plays(k);
  const wrong = (j, worse) => ok(j) && (worse ? me < 0.5 && plays(j) >= 0.5 && plays(j) - me >= gap : me >= 0.5 && plays(j) < 0.5 && me - plays(j) >= gap);
  if (r !== c && wrong(c * 13 + r, r > c)) return c * 13 + r;
  for (let far = 1; far < 13; far++) for (const x of [lo - far, lo + far]) {
    if (x < 0 || x >= (r === c ? 13 : hi)) continue;
    if (r !== c && hi === 12 && (x <= 3 || lo <= 3)) continue; // an ace with a five or lower makes straights
    const j = r === c ? x * 14 : r > c ? hi * 13 + x : x * 13 + hi;
    if (wrong(j, x < lo)) return j;
  }
  return null;
}

/**
 * How far a whole chart is out of order, 0 to 1: how much more often the solver plays a hand of the same kind with a
 * worse kicker, on average over the range. Charts that were trained well are at 0.01 to 0.05. Lines that training seldom
 * reached, such as an open with four callers, have an answer for every hand and are at 0.15 and more: noise as a whole,
 * though few hands flatly `clash`. Above ROUGH nobody is graded by them. Measured on the charts of December 2026.
 */
export const ROUGH = 0.1;
const rough = new WeakMap();
export function disorder(pf) {
  if (!rough.has(pf)) {
    const reach = pf.seats[pf.seat].reach;
    const f = pf.acts.findIndex((a) => a.t === "f");
    const ok = (k) => pf.grid[k] && reach[k] >= 0.1;
    let [all, gaps] = [0, 0];
    if (f >= 0) pf.grid.forEach((q, k) => {
      if (!ok(k)) return;
      const w = reach[k] * classSize(k);
      all += w;
      const [r, c] = [Math.floor(k / 13), k % 13];
      const [hi, lo] = [Math.max(r, c), Math.min(r, c)];
      if (hi === 12 && lo < 12) return; // low aces make straights
      let gap = 0;
      for (let x = 0; x < lo; x++) {
        const j = r === c ? x * 14 : r > c ? hi * 13 + x : x * 13 + hi;
        if (ok(j)) gap = Math.max(gap, q[f] - pf.grid[j][f]);
      }
      gaps += w * gap;
    });
    rough.set(pf, all ? gaps / all : 0);
  }
  return rough.get(pf);
}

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
export function exactness(d) {
  const v = d.view;
  const many = d.seats.filter((s) => !s.folded).length > 2;
  if (d.multi) return `How exact: a stored solution for all the players in the pot and a few bet sizes. ${d.multi.exact()} With three or more players no solution is proven best. The preflop ranges come from the app's own charts.`;
  if (isNode(v)) {
    const x = typeof v.exploit === "number" ? v.exploit : null;
    return `How exact: ${v.source === "library" ? "a stored solution" : v.source === "live" ? "solved on this device" : "a solution"} for these two players and a few bet sizes${x === null ? "" : `, within ${pct(x, 1)} of the pot (${(x * d.pot).toFixed(2)} bb) of perfect play. EV gaps smaller than that are noise`}. Both ranges come from the preflop charts, so real opponents differ. Equities count only this board and no later betting.`;
  }
  if (isPre(v)) return `How exact: preflop frequencies come from self-play. They are noisy for single hands, so read 60% as "mostly".${d.ev ? " The preflop EVs are estimates from played-out hands." : ""}${many ? " More than two players are still in, and with three or more there is no proven best play after the flop: treat what happens later as judgement." : ""}`;
  return many ? "How exact: three or more players are in and nothing here is solved. Any advice is an estimate: say so once." : "How exact: nothing here is solved. Any advice is an estimate: say so once.";
}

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
  let pot = `The pot is ${bb(d.pot)} bb including all bets, and the player has ${bb(d.seats[d.hero.seat].stack)} bb behind.`;
  if (d.toCall > 0 && d.acts?.some((a) => a.t === "c")) pot += ` It costs ${bb(d.toCall)} bb to call, ${price(d).win < d.pot - 0.01 ? `and only ${bb(price(d).win)} bb of the pot can be won, because the bet is larger than the stack, ` : ""}so a call needs ${pct(price(d).need)} equity to break even${d.street === 3 || others.every((s) => s.stack < 0.01) ? "" : " before later streets are counted"}.`;
  if (d.street && left > 0.01) pot += ` Stack-to-pot ratio ${(left / d.pot).toFixed(1)}.`;
  out.push(pot);
  if (cs && d.board.length) {
    const r = read(cs, d.board);
    const back = r.draws.filter((x) => x.k === "backdoor").map((x) => x.text);
    out.push(`The hand is ${r.label}${back.length ? ", with a " + back.join(" and ") : ""}.`);
  }
  if (cs && d.freq?.length) out.push(`Solver play for ${d.proxy ? `${prettyAll(d.proxy)}, not the player's hand` : "this exact hand"}: ${opts.map((n, i) => `${n} ${share(d.freq[i])}${d.ev ? ` (EV ${signed(d.ev[i])} bb)` : ""}`).join(", ")}.${d.ev ? " EV is counted from this point on, with folding as 0." : " The preflop solver gives frequencies only, no EV."}`);
  if (cs && isPre(d.view) && d.view.seats[d.view.seat]?.reach?.[classOf(...cs)] < 0.02) out.push("The solver almost never gets here with this hand, so its frequencies here are a guess. Do not explain them as strategy.");
  const odd = cs && isPre(d.view) ? outOfOrder(d.view, classOf(...cs)) : null;
  if (odd !== null) out.push(`The chart contradicts itself here: ${className(classOf(...cs))} mostly ${d.freq[d.acts.findIndex((a) => a.t === "f")] > 0.5 ? "folds" : "plays"} and ${className(odd)}, ${betterThan(odd, classOf(...cs)) ? "a better" : "a worse"} hand, does the opposite. That is noise from training. Say that the answer for this hand is uncertain, judge by the equity and the price, and do not call the player's choice a mistake.`);
  if (d.proxy) out.push(`The solver never gets here with the player's hand, so it has no answer for it. The play and EVs above belong to the nearest hand that does get here, ${prettyAll(d.proxy)}. Say so. Advice for the player's own hand is judgement.`);
  if (d.doubt) out.push(d.doubt);
  if (d.rough) out.push("An earlier action in this hand is one the solver almost never takes, so its numbers from there on are rough.");
  if (chosen !== undefined && chosen !== null && d.acts[chosen]) {
    const g = grade(d, chosen, { simple });
    out.push(d.proxy || odd !== null ? `The player chose: ${opts[chosen]}. This is not graded.` : `The player chose: ${opts[chosen]}. Grade: ${GRADES[g.grade].label}${g.loss ? `, giving up ${g.loss.toFixed(2)} bb (${pct(g.loss / d.pot, 1)} of the pot)` : g.loss === 0 ? ", no EV lost" : ""}.${simple && isAggro(d.acts[chosen]) ? " The player answered without a size, so the size is not theirs and is not graded." : ""}`);
  } else out.push("The player is looking at this spot and has not chosen an action.");
  out.push(exactness(d));
  return out.concat(extra);
}

const rankOf = (k) => Math.min(Math.floor(k / 13), k % 13);
/** Of two hands of one kind, or the same ranks suited and offsuit. */
const betterThan = (a, b) => (rankOf(a) !== rankOf(b) ? rankOf(a) > rankOf(b) : className(a).endsWith("s"));
const mixText = (d, mix) => optionNames(d).map((n, i) => `${n} ${share(mix[i])}`).join(", ");

/** Slower facts: both ranges and equity. Each part is optional and never holds up the answer for long. */
export async function gather(d, chosen) {
  const out = [];
  const within = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("too slow")), 6000))]);
  const opp = opponent(d);
  let why = []; // the reasons, computed; they replace the plainer range lines of drills.js
  try {
    const m = await import("./tutor-why.js");
    why = (await within(m.reasons(d, chosen))).lines;
  } catch { /* the plain facts below do */ }
  const said = (l) => !why.length || /whole range here|gets here with/.test(l);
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
  return [...new Set([...out, ...why])];
}

/* ---------- how the tutor should teach ---------- */

export const RULES = (stakes) => `You are the poker tutor inside Pokey, a no-limit hold'em trainer built on a GTO solver. You coach one player who plays low-stakes cash games, online or live (currently ${stakes}). Be a strong, patient coach: honest about mistakes, never harsh, never flattering.

How to answer:
- Answer the question in the first sentence, with the reason. Then the one or two numbers that decide it.
- 60 to 100 words unless the player asks for more, fewer for an easy hand. Short paragraphs, or a short list when comparing. No headings.
- Plain words. Explain a term like range advantage, blocker or SPR in a few words when you first use it.
- Teach one idea per answer, not three, and end with it for the table: something the player can check or do in similar spots. Followed in this very hand, it must lead to what the solver does. If the facts list exceptions, fit them or say "usually". Leave it out when there is none worth having.
- Talk to the player as "you". Never use em dashes. No emoji.

Being exact:
- The facts were computed from the solution. Trust them over general poker wisdom and over what the player remembers, and take the reason from them: what a bet makes fold, what continues, the margin, what the next cards do, which close hands do something else.
- When the facts say something is not a reason (blockers, protection), do not offer it as one.
- The folds a bluff with no equity needs are only a yardstick. A hand with equity when called needs fewer, so never say a bet fails for missing that number alone: compare the EVs, or say what checking or calling keeps.
- Never invent a frequency, EV, equity, pot size or how another hand plays, and do not work out new figures from those you are given. Without a number, do without.
- Do not explain a single odd hand on the chart. Name the line that most hands follow.
- A reason of your own that the facts do not show needs "probably".
- When the margin is close or the solver mixes, say so first and do not call either choice a mistake. When the player got it right, say why it works instead of looking for faults.
- If tools are available, look things up before answering "what if" questions or questions about other hands and what the opponent holds. Two or three lookups are usually enough. If a lookup fails, say what you could not check.
- "How exact" in the facts says what is solved and what is an estimate. Mention it only when it changes the answer, but never present an estimate as solved.
- Solvers contradict these rules, so never teach them: always defend at MDF, bet big for protection, c-bet because you raised, never lead into the raiser, always bluff missed flush draws.

Without a solution (three or more players, or a hand told in words):
- Give a clear recommendation and call it judgement or an estimate once. Compare the price with the equity when both are known, and say so when it is close.
- If something that could change the answer is missing, say what you assumed, answer, and ask for that one thing.

Real opponents:
- When it would change the play, add one sentence starting "Against typical opponents at your stakes:". Coaches commonly say many call too much and rarely bluff the river. Word it as an opinion ("many seem to", "I would"), not as a measured fact, and still end with the idea for the table.

Stay on poker and this app.`;

/** Questions worth asking about this spot, most useful first. */
export function suggestions(ctx) {
  if (ctx.kind === "topic") return [ctx.opener, "Give me an example hand", "What mistakes do players at my stakes make here?", "Make me a drill for this", "Give me a rule of thumb I can remember"].filter(Boolean);
  const d = ctx.decision;
  if (!d) return ["Remind me of the main point of this hand", "Make me a drill for spots like this"];
  // "calling", "raising to 11", "betting 33%"
  const opts = d.acts.map((a) => (a.allin && isAggro(a) ? "going all-in" : actLabel(a, { pot: d.street ? d.pot : undefined }).toLowerCase().replace(/^bet\b/, "betting").replace(/^raise\b/, "raising").replace(/^(fold|check|call)\b/, "$1ing")));
  const top = d.freq?.length ? d.freq.indexOf(Math.max(...d.freq)) : -1;
  const c = ctx.chosen;
  const out = [];
  const g = c !== undefined && c !== null && d.acts[c] ? grade(d, c, { simple: ctx.sm }) : null;
  if (g && g.score < 100) out.push(top === c ? "What makes this spot close?" : `Why is ${opts[top]} better than ${opts[c]}?`);
  else if (top >= 0 && holeCards(d)) out.push(d.freq[top] < 0.85 ? "Why does the solver mix here?" : `Why is ${opts[top]} right here?`);
  const opp = opponent(d);
  if (opp?.reach || opp?.classes) out.push(`Show me ${opp.name}'s range here`);
  out.push("Show me a similar hand");
  if (d.street && d.street < 3) out.push(`Pick a ${STREETS[d.street + 1].toLowerCase()} card I can solve`);
  if (d.toCall > 0 && d.street) out.push("What if the bet was bigger?");
  else if (d.street && d.acts.filter(isAggro).length > 1) out.push("How do I pick a bet size here?");
  if (d.street && d.street < 3) out.push(`Which ${STREETS[d.street + 1].toLowerCase()} cards are good for me?`);
  if (!d.street) out.push("Which similar hands play the same way?");
  if (g && g.score < 100) out.splice(2, 0, "Make me a drill for spots like this");
  out.push("How should I play my whole range here?", "What changes against loose, passive players?", "Make me a drill for spots like this", "Give me a rule of thumb I can remember");
  return [...new Set(out)];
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

const byAction = (names, xs, f = share) => Object.fromEntries(names.map((n, i) => [n, f(xs[i])]));
const mainly = (v, names, ok = () => true) => {
  const reach = v.seats[v.seat].reach;
  return Object.fromEntries(names.map((n, i) => [n, rangeText(v.grid.map((q, k) => (q && ok(k) && reach[k] > 0.1 && q[i] >= 0.5 ? 1 : 0))).slice(0, 500) || "none"]));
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

async function askPreflop(line, { hand, players = 6, stack, stacks } = {}) {
  const { preflop } = await import("./engine.js");
  const v = await preflop(line, stacks ? { stacks } : { players, ...(stack && { stack }) });
  const names = SEATS[players] || v.seats.map((_, i) => "seat " + i);
  const said = v.log.map((l) => actSay(names[l.seat], l.a)).join(", ") || "nobody has acted yet";
  if (v.over || !v.grid) return { action: said, result: "Preflop is over after this line.", pot: v.pot, ranges: Object.fromEntries(v.seats.map((s, i) => [names[i], s]).filter(([, s]) => !s.folded).map(([n, s]) => [n, classRange(s.reach)])) };
  const opts = v.acts.map((a) => actLabel(a));
  const reach = v.seats[v.seat].reach;
  const { mix, combos } = preflopMix(v);
  const out = { action: said, to_act: names[v.seat], pot: v.pot, to_call: v.toCall, whole_range_plays: byAction(opts, mix) };
  if (!v.known) out.note = "Part of this line is something the strategy never does, so ranges are rough.";
  else if (combos < 25) out.note = "This line is rare, so these frequencies are noisy.";
  if (hand) {
    const k = readClass(hand);
    out.hand = { hand: className(k), plays: v.grid[k] ? byAction(opts, v.grid[k]) : "no data", still_in_range: share(reach[k]) };
  } else out.hands_by_main_action = mainly(v, opts);
  return out;
}

/** Where the decision sits in a solved tree, from its key ("btn-bb-Kd8c5h|0.1.Th"). */
export async function treeOf(d) {
  if (d.tree && Array.isArray(d.steps)) return { tree: d.tree, steps: d.steps };
  const [id, steps] = String(d.key || "").split("|");
  const { libraryIndex, openFlop } = await import("./tree.js");
  if (!(await libraryIndex()).some((x) => x.id === id)) throw new Error("This spot is not in the stored library, so what follows cannot be looked up.");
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

/** The solver tools for a context. Each returns small plain data or throws words Claude can act on. */
export function toolsFor(ctx) {
  const d = ctx.kind === "decision" ? ctx.decision : null;
  const v = d?.view;
  const post = isNode(v);
  const pre = isPre(v);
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
          return v.grid[k] ? { hand: className(k), plays: byAction(names, v.grid[k]), still_in_range: share(v.seats[v.seat].reach[k]) } : { hand: className(k), plays: "no data" };
        }
        const { label, test, has } = handTest(t, d.board);
        const r = play(v, test);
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
          v.grid.forEach((q, k) => {
            if (!q || (set && !set.has(k))) return;
            const w = reach[k] * classSize(k);
            tot += w;
            q.forEach((x, i) => (mix[i] += w * x));
          });
          if (!tot) return { hands: t, result: "None of these hands are in range here." };
          return { hands: set ? t : "whole range", share_of_all_hands: share(tot / 1326), plays: byAction(names, mix.map((x) => x / tot)), hands_by_main_action: mainly(v, names, (k) => !set || set.has(k)) };
        }
        const { label, test } = handTest(t, d.board);
        const r = play(v, test);
        if (!r.tot) return { hands: label, result: "None of these hands are in range here." };
        return { hands: label, combos: r1(r.tot), plays: byAction(names, r.mix), ev_bb: byAction(names, r.ev, r2), order_of_options: names.join(" / "), by_hand_type: typeTable(r) };
      },
    });
    if (opp?.reach || opp?.classes) list.push({
      name: "opponent_range",
      description: `What ${opp.name} can hold at this point according to the solver${post ? ": share of each kind of hand, with the most common examples" : ", as a range and the share of all hands"}. Use it for questions like "what does the opponent have" or "am I ahead".`,
      inputSchema: { type: "object", properties: {} },
      execute() {
        if (opp.classes) return { player: opp.name, range: classRange(opp.classes) };
        const m = rangeMakeup(opp.reach, d.board);
        return { player: opp.name, combos: r1(m.combos), with_a_draw: share(m.draws), hand_types: m.list.slice(0, 12).map((x) => ({ type: x.cat, share: share(x.share), examples: x.eg })) };
      },
    });
    list.push({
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
        const n = await tree.node([...steps, i]);
        const r = play(n, () => true);
        const nn = n.acts.map((a) => actLabel(a, { pot: n.pot }));
        return { if_player_does: names[i], to_act: opp?.name, plays: byAction(nn, r.mix), order_of_options: nn.join(" / "), by_hand_type: typeTable(r) };
      },
    });
  }

  const table = pre ? d.seats.length : 6; // a line is read at the table this is about
  list.push({
    name: "preflop_lookup",
    description: "The solver's preflop strategy at the end of any line, " + (table === 6 ? "6-max" : `with ${table} players`) + ", with 100 bb stacks unless `stack` is given. `line` lists actions from the first player to act: f fold, c call or limp, x check, r2.5 raise to 2.5 bb, a all-in. Seats act in the order " + order(table).map((i) => SEATS[table][i]).join(", ") + ". " + (table === 6 ? "Example: \"f f f r2.5 f\" is BTN raising to 2.5 with BB to act; an empty line is UTG first to act." : "An empty line is the first seat to act.") + " Give `hand` for one hand, or leave it out to see the whole range.",
    inputSchema: { type: "object", properties: { line: { type: "string" }, hand: HAND, stack: { type: "number", description: "Stack in bb, 5 to 300." } }, required: ["line"] },
    async execute({ line, hand, stack }) {
      const s = stack === undefined || stack === null ? undefined : Number(stack);
      if (s !== undefined && !(s >= 5 && s <= 300)) throw new Error("The stack must be between 5 and 300 bb.");
      return { seats_in_order: order(table).map((i) => SEATS[table][i]).join(" "), ...(await askPreflop(readLine(line), { hand: txt(hand) || undefined, stack: s, players: table })) };
    },
  });
  const known = post || (pre && opponent(d)?.classes);
  list.push({
    name: "equity",
    description: `Chance to win at showdown for one hand or range against another, on a board or before the flop. Ranges look like QQ+, AKs, KQo; exact hands like AhKd.${known ? ' Write "player_range" or "opponent_range" for the solver ranges at this decision.' : ""}${d?.board.length ? " The board defaults to the current one." : ""}`,
    inputSchema: { type: "object", properties: { a: { type: "string", description: "First hand or range." }, b: { type: "string", description: "Second hand or range." }, board: { type: "string", description: "0, 3, 4 or 5 cards, like Kd8c5h." } }, required: ["a", "b"] },
    async execute({ a, b, board }) {
      const bd = board === undefined || board === null ? d?.board || [] : parse(txt(board));
      if (!bd || ![0, 3, 4, 5].includes(bd.length)) throw new Error("The board must have 0, 3, 4 or 5 different cards, like Kd8c5h.");
      const side = (x) => {
        const t = txt(x);
        const who = /^(player|my|hero|opponent|villain)[_ ]?(range)?$/i.exec(t);
        if (who) {
          if (!known) throw new Error("The ranges at this point are not known. Write the range out.");
          const mine = /^(player|my|hero)/i.test(t);
          if (post) return pairs(v.reach[mine ? v.player : 1 - v.player]);
          return Array.from(mine ? v.seats[v.seat].reach : opponent(d).classes);
        }
        const cs = t.length === 4 ? parse(t) : null;
        if (cs?.some((c) => bd.includes(c))) throw new Error(`${t} uses a card on the board.`);
        if (cs) return [[combo(...cs), 1]];
        const set = readRange(t);
        if (!set.size) throw new Error("A range is empty.");
        return Array.from({ length: 169 }, (_, k) => (set.has(k) ? 1 : 0));
      };
      const { equity } = await import("./engine.js");
      const r = await equity({ a: side(a), b: side(b), board: bd.map(name).join("") });
      return { a: txt(a), b: txt(b), board: bd.length ? prettyAll(bd) : "none, before the flop", equity_a: pct(r.equity, 1), equity_b: pct(1 - r.equity, 1) };
    },
  });
  return list;
}

/** What to show while a tool runs. */
export const toolSay = (name, input = {}) => ({
  hand_at_this_spot: `Looking up ${String(input.hand || "a hand").slice(0, 12)} in the solver`,
  range_at_this_spot: "Checking how the range plays",
  opponent_range: "Checking what the opponent holds",
  after_action: "Checking the reply to " + String(input.option || "that").slice(0, 24).toLowerCase(),
  preflop_lookup: "Looking up a preflop spot",
  equity: "Working out equity",
  create_drill: "Setting up a drill",
  check_visual: "Preparing a picture",
}[name] || "Checking the solver");
