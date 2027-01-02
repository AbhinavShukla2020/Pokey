// The reasons Study shows by itself, in the app's own words: for a whole range and for one hand. No page elements here, no Claude.
//
//   say(at, k, combo) -> {title, text, change, low, note, mark, uncertain, d, kind}, or null when there is nothing to say
//
//   at = {v, names, tree, steps, title, id, history}       after the flop with two players (NodeView of tree.js)
//        {pf, line, stack, players, title, doubt}           before the flop
//        {multi: v}                                         a stored pot with three or more players (multiway.js)
//
// One hand is explained by what Practice says under an answer (plain.js, plain-multi.js, low-stakes.js), so its claims are checked there.
// The sentences about a whole range are written here, each from a figure of the solution; test/study/says.test.mjs works every one out anew.
import { seen } from "./because.js";
import { bb, sum } from "./util.js";
import { COMBOS, classCombos, className, prettyAll, read } from "./cards.js";
import { kindOff, TURN_SAYS, turnDoubt, HINT_SAY, ROUGH, disorder, isAggro, kindOf, mainOf, offLine, preKey, preflopDecision, preflopMix, price, agreeSay, isLate, laterOff } from "./model.js";
import { chartSay } from "./tsolver.js";
import { SAY, nuts, own, plain, times, verb } from "./plain.js";
import { MARKED_PLAYS, NO_MARK } from "./how-exact.js";

/** From which share on a word is used. */
export const WORD = { nearly: 0.85, most: 0.6, half: 0.4, some: 0.15, few: 0.02, small: 0.4, big: 0.75, gap: 0.04, times: 1.5, ahead: 0.54, spare: 0.03, part: 0.06, tight: 0.09, wide: 0.35 };
export const NOT_GRADED = "Good for what to do. Not exact enough to grade.";
/** With several players a solution is rougher than that. */
export const NOT_GRADED_MULTI = "Trust what most hands do here, not one single hand. Single plays are not graded.";
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const join = (l) => l.filter(Boolean).join(" ");
const and = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];

/* ---------- what may be said ---------- */

/**
 * What a solution may be used for. THE one place in Study's reasons that decides it:
 *   ""       everything, right and wrong and what a play costs
 *   "rough"  only what the solver does is certain: no grades, no costs, shares in words. A solution says so itself, on the tree or the decision
 *   "set"    the player made this strategy
 *   "none"   nothing: a flop solved on the device, as long as it carries no such mark. These missed their accuracy test
 */
export function limitOf(v, tree) {
  if (v.unpriced) return "set";
  if ([v, tree].some((x) => x && (x.ungraded || x.graded === false))) return "rough";
  return v.street === 1 && v.source === "live" ? "none" : "";
}

/* ---------- a place as a decision ---------- */

export function postDecision(at, c) {
  const { v, names, tree, steps } = at;
  const q = v.at(c);
  const t = sum(q.freq) || 1;
  const p = v.player;
  return {
    kind: "postflop", key: at.id || `study|${v.board.join("-")}|${steps.join(".")}`, title: at.title, street: v.street, board: v.board, pot: v.pot, toCall: Math.min(v.toCall, v.stacks[p]), exploit: v.exploit,
    seats: names.map((name, i) => ({ name, stack: v.stacks[i], bet: v.bets[i], hero: i === p })), hero: { seat: p, cards: [...COMBOS[c]].reverse() }, history: at.history || [], trail: at.trail || [],
    acts: v.acts, freq: q.freq.map((x) => x / t), ev: q.ev, view: v, tree, steps,
  };
}
/** What was done on the way here, as far as the tree knows it: [{street, p, a, i, mix} or {street, card}]. */
async function trailOf(tree, steps) {
  const out = [];
  for (let k = 0; k < steps.length; k++) {
    if (typeof steps[k] !== "number") continue;
    const up = steps.slice(0, k);
    if (!tree?.has?.(up)) return [];
    const n = await seen(tree, up);
    out.push({ street: n.street, p: n.player, a: n.acts[steps[k]], pot: n.pot, i: steps[k], mix: n.mix[steps[k]] });
    if (steps[k + 1] !== undefined && typeof steps[k + 1] !== "number") out.push({ street: n.street + 1, card: steps[k + 1] });
  }
  return out;
}
async function decide(at, k, c) {
  if (at.pf) {
    const { weigh } = await import("./preflop-why.js");
    const { preOpt } = await import("./seats.js");
    const cards = [...COMBOS[classCombos(k)[0]]].reverse();
    return weigh(preflopDecision(at.pf, at.line, cards, { key: preKey(at.line, at.stack, at.players), title: at.title, stackSize: at.stack, ...(at.doubt && { doubt: at.doubt }) }), preOpt(at.stack, at.players));
  }
  if (at.multi) return (await import("./multiway.js")).decision(at.multi, [...COMBOS[c]].reverse());
  return postDecision({ ...at, trail: await trailOf(at.tree, at.steps).catch(() => []) }, c);
}

/* ---------- one hand ---------- */

const drawn = (r) => r.draws.find((x) => x.k !== "backdoor")?.k || "";
const VERB = { fold: "folds", check: "checks", call: "calls", raise: "raises" };
const verbOf = (a) => (a.t === "b" ? "bets" : VERB[kindOf(a)]);
/** Shares by kind of action. */
export function kinds(acts, freq) {
  const by = {};
  acts.forEach((a, i) => (by[kindOf(a)] = (by[kindOf(a)] || 0) + freq[i]));
  return by;
}
/**
 * The suits to explain a hand by. A hand with a flush draw and one without are different hands: they are kept apart, and the commonest is
 * taken. {c, note}, or null when the player to act cannot have the hand.
 */
export function suitsOf(v, reach, k, only = null) {
  const by = new Map();
  for (const c of classCombos(k)) {
    if (!(reach[c] > 0) || (only !== null && c !== only)) continue;
    const q = v.at(c);
    if (!q) continue;
    const i = mainOf({ acts: v.acts, freq: q.freq });
    const r = read(COMBOS[c], v.board);
    const id = `${kindOf(v.acts[i])}|${r.text}|${drawn(r)}`;
    const e = by.get(id) || { w: 0, top: 0, c, does: verbOf(v.acts[i]) };
    e.w += reach[c];
    if (reach[c] > e.top) (e.top = reach[c]), (e.c = c);
    by.set(id, e);
  }
  const l = [...by.values()].sort((a, b) => b.w - a.w);
  if (!l.length) return null;
  const name = (e) => prettyAll([...COMBOS[e.c]].reverse());
  const other = l.find((e) => e.does !== l[0].does);
  const note = only !== null || l.length < 2 ? "" : other ? `It depends on the suits: ${name(l[0])} mostly ${l[0].does}, ${name(other)} mostly ${other.does}. This is about ${name(l[0])}.` : `This is about ${name(l[0])}. With other suits the hand is not quite the same.`;
  return { c: l[0].c, note };
}

/** Where nothing may be graded: what the solver mostly does with the hand, and where it stands. */
function certain(d, name) {
  const by = kinds(d.acts, d.freq);
  const k = kindOf(d.acts[mainOf(d)]);
  const does = verbOf(d.acts[mainOf(d)]);
  const l = Object.entries(by).filter(([x, f]) => x !== k && f >= 0.25).map(([x]) => (x === "raise" ? verbOf(d.acts.find(isAggro)) : VERB[x]));
  const first = by[k] >= SAY.most ? `The solver mostly ${does} ${name} here.` : l.length ? `The solver mixes here: ${name} ${and([does, ...l].map((x) => `often ${x}`))}. No choice stands out.` : `The solver ${does} ${name} more than anything else here.`;
  const b = d.meet?.beats;
  if (typeof b !== "number") return first;
  const me = own(d);
  const hold = d.toCall > 0 ? `the hands ${d.meet.foe} ${d.seats[d.hero.seat].bet > 0.01 ? "raises" : "bets"} here` : `${d.meet.foe}'s hands`;
  const s = cap(me[0]);
  const [is, beats] = [verb(me, "is", "are"), verb(me, "beats", "beat")];
  return `${first} ${b > 0.98 && nuts(d) ? `No hand beats ${me[0]} ${d.street < 3 ? "right now" : "here"}.` : b >= SAY.nearlyAll ? `${s} ${beats} almost all of ${hold}.` : b >= SAY.most ? `${s} ${is} ahead of most of ${hold}.` : b >= SAY.half ? `${s} ${beats} about half of ${hold}.` : b >= SAY.few ? `${s} ${is} behind most of ${hold}.` : `${s} ${beats} almost none of ${hold}.`}`;
}

const SET = { title: "Your own strategy", text: "You set how this range plays, so there is no reason of the solver's to give. Follow an action to see the best answer to it.", kind: "set" };
export const STRAYS = "This is play against somebody who strays from the solver, not against a perfect player.";

export async function sayHand(at, k, only = null) {
  const v = at.v || at.multi;
  // After a flop that only goes by what several solutions agree on, Practice's own words say that and why: the same here.
  const limit = at.v && !laterOff(at.v) ? limitOf(at.v, at.tree) : "";
  if (limit === "none") return null;
  if (limit === "set") return SET;
  let c = null;
  let note = "";
  if (at.pf) {
    const { pf } = at;
    if (!pf.grid?.[k] || !(pf.seats[pf.seat].reach[k] >= 0.02)) return null;
  } else {
    const s = suitsOf(v, at.multi ? v.reach[v.p] : v.reach[v.player], k, only);
    if (!s) return null;
    ({ c, note } = s);
  }
  const { rangeEquity, flips } = await import("./drills.js");
  const d = await decide(at, k, c);
  await rangeEquity(d);
  const i = mainOf(d);
  const name = c !== null && (only !== null || note) ? prettyAll(d.hero.cards) : className(k);
  const mostly = kinds(d.acts, d.freq)[kindOf(d.acts[i])] >= SAY.most;
  const base = { d, note, kind: kindOf(d.acts[i]), name, hand: true };
  if (limit) return { ...base, title: `What ${className(k)} does here`, text: certain(d, name), mark: NOT_GRADED, uncertain: true, rough: true };
  let text;
  if (d.multi) text = (await import("./plain-multi.js")).plainMulti(d, i)?.text;
  else {
    text = plain(d, i)?.text;
    if (!text) {
      const w = (await import("./why.js")).why(d, i);
      text = w && (w.plain?.text || (w.lines || []).slice(0, 2).join(" "));
    }
  }
  if (!text) return null;
  const shut = !!d.multi && at.multi.doubt === null;
  const off = kindOff(d);
  const uncertain = shut || !!off || /^Not sure\. |uncertain|no sure answer/.test(text);
  const out = { ...base, ...(d.marks && { mark: NO_MARK, marked: true }), title: uncertain ? `What to make of ${className(k)}` : d.freq.words || !mostly || (at.pf?.standard && /either is fine/.test(text)) ? `Why ${className(k)} is a mix` : `Why ${className(k)} ${verbOf(d.acts[i])}`, text, uncertain, ...(shut && { rough: true }) };
  if (!uncertain) out.change = (await Promise.resolve(flips(d)).catch(() => null)) || "";
  const strays = at.tree?.lean || at.tree?.lock;
  if (strays) out.note = join([STRAYS, note]);
  else if (!uncertain) {
    const L = await import("./low-stakes.js");
    if (!L.isOff()) {
      await L.meetLow(d);
      out.low = L.lowStakes(d, i)?.text || "";
    }
  }
  return out;
}

/* ---------- a whole range after the flop ---------- */

/** Shares of a range by what the hands are: big = two pair or better, top = top pair or an overpair, pair = less, none = no pair. */
export function makeup(reach, board) {
  const t = { big: 0, top: 0, pair: 0, none: 0 };
  let all = 0;
  reach.forEach((w, c) => {
    if (!(w > 0) || board.includes(COMBOS[c][0]) || board.includes(COMBOS[c][1])) return;
    const g = read(COMBOS[c], board).group;
    t[g >= 5 ? "big" : g === 4 ? "top" : g >= 2 ? "pair" : "none"] += w;
    all += w;
  });
  for (const k of Object.keys(t)) t[k] /= all || 1;
  return t;
}
const FAMILY = { value: "strong hands", mid: "smaller pairs", draw: "draws", air: "hands with nothing", strong: "strong hands", top: "good top pairs", pair: "smaller pairs" };
/** Strong hands are good top pairs or better; with several players, where good top pairs have a name of their own, two pair or better. Which kinds of hand mostly do one thing: "Your draws mostly bet. Your smaller pairs mostly check." `l` = [{id, share, mix}]. */
function groups(l, acts, skip) {
  const by = new Map();
  for (const x of l) {
    if (x.share < WORD.part || !x.mix) continue;
    const k = kinds(acts, x.mix);
    const top = Object.keys(k).reduce((a, b) => (k[b] > k[a] ? b : a));
    if (k[top] >= WORD.most && top !== skip) by.set(top, [...(by.get(top) || []), FAMILY[x.id]]);
  }
  const word = (k) => (k === "raise" && acts.some((a) => a.t === "b") ? "bet" : k);
  return ["raise", "call", "check", "fold"].filter((k) => by.has(k)).map((k) => `Your ${and(by.get(k))} mostly ${word(k)}.`).join(" ");
}
/** "Fold most hands, call with some and raise with a few" */
export function verdict(acts, mix, { small, big, again } = {}) {
  const by = kinds(acts, mix);
  const how = { fold: "fold", check: "check", call: "call with", raise: acts.some((a) => a.t === "b") ? `bet${big ? " big" : small ? " small" : ""} with` : again ? "reraise with" : "raise with" };
  const much = (x) => (x >= WORD.nearly ? "nearly everything" : x >= WORD.most ? "most hands" : x >= WORD.half ? "about half of your hands" : x >= WORD.some ? "some" : "a few");
  const l = Object.entries(by).filter(([, x]) => x >= WORD.few).sort((a, b) => b[1] - a[1]);
  const rest = l[0][1] >= WORD.nearly ? l.slice(0, 1) : l;
  return cap(rest.map(([k, x], i) => `${how[k]} ${i && rest.length === 2 && x >= WORD.some ? "the rest" : i && x >= WORD.half ? "nearly as many" : much(x)}`).reduce((a, b, i, all) => (i === 0 ? b : `${a}${i === all.length - 1 ? " and" : ","} ${b}`), ""));
}

/** What a paragraph about a range rests on. */
export async function rangeFacts({ v, tree, steps, names }) {
  const me = v.player;
  const { equities, families } = await import("./study-kit.js");
  const e = await equities(v.reach, v.board).catch(() => null);
  const f = { foe: names[1 - me], mine: makeup(v.reach[me], v.board), theirs: makeup(v.reach[1 - me], v.board), eq: e ? e.avg[me] : null, by: kinds(v.acts, v.mix) };
  f.kinds = families({ reach: v.reach[me], board: v.board, node: v }).map((x) => ({ id: x.id, share: x.share, mix: x.freq }));
  const ups = v.acts.map((a, i) => [i, v.mix[i]]).filter(([i]) => isAggro(v.acts[i]));
  const all = sum(ups.map((x) => x[1]));
  if (v.acts.some((a) => a.t === "b") && all >= WORD.some) {
    const part = (ok) => sum(ups.filter(([i]) => ok((v.acts[i].to - v.bets[me]) / v.pot)).map((x) => x[1])) / all;
    // A stored flop says reliably that a hand bets, not how much (menu.js). So nothing is said about how much.
    f.small = !v.close && part((x) => x <= WORD.small) >= 0.7;
    f.big = !v.close && part((x) => x >= WORD.big) >= 0.7;
    const top = ups.reduce((a, b) => (b[1] > a[1] ? b : a));
    if (top[1] / all >= 0.5 && tree?.has?.([...steps, top[0]])) {
      const n = await seen(tree, [...steps, top[0]]).catch(() => null);
      const i = n?.acts?.findIndex((a) => a.t === "f") ?? -1;
      const risk = v.acts[top[0]].to - v.bets[me];
      if (i >= 0) Object.assign(f, { folds: n.mix[i], needs: risk / (risk + v.pot) });
    }
  }
  const x = v.acts.findIndex((a) => a.t === "x");
  if (me === 0 && x >= 0 && tree?.has?.([...steps, x])) {
    const n = await seen(tree, [...steps, x]).catch(() => null);
    if (n && n.street === v.street && n.player !== me) f.after = sum(n.acts.map((a, i) => (isAggro(a) ? n.mix[i] : 0)));
  }
  return f;
}

const STRONG = "very strong hands (two pair or better)";
async function sayPost(at) {
  const { v, names, tree } = at;
  const limit = limitOf(v, tree);
  if (limit === "none") return null;
  if (limit === "set") return SET;
  const me = names[v.player];
  const foe = names[1 - v.player];
  if (v.hint) return { title: `What to make of ${me}'s play`, text: HINT_SAY, uncertain: true, kind: "rare" };
  if (offLine({ street: v.street, view: v })) return { title: `What to make of ${me}'s play`, text: `The solver seldom takes the line that led here, so what ${foe} holds is partly a guess. There is no rule in this spot to learn.`, uncertain: true, kind: "rare" };
  const f = await rangeFacts(at);
  const more = f.mine.big - f.theirs.big >= WORD.gap && f.mine.big >= WORD.times * f.theirs.big;
  const less = f.theirs.big - f.mine.big >= WORD.gap && f.theirs.big >= WORD.times * f.mine.big;
  const ahead = f.eq !== null && f.eq >= WORD.ahead;
  const behind = f.eq !== null && f.eq <= 1 - WORD.ahead;
  const what = verdict(v.acts, v.mix, f);
  const said = [];
  if (v.toCall > 0.001) {
    const toCall = Math.min(v.toCall, v.stacks[v.player]);
    const p = price({ pot: v.pot, toCall, seats: names.map((_, i) => ({ stack: v.stacks[i], bet: v.bets[i] })), hero: { seat: v.player } });
    const did = v.bets[v.player] > 0.01 ? "raise" : "bet";
    const t = f.theirs;
    const rest = v.street < 3 ? " yet" : "";
    said.push(`${what}.`, t.big >= 0.55 ? `${foe} ${did}s mostly with two pair or better here.` : t.big + t.top >= WORD.most ? `${foe} ${did}s mostly with top pair or better here.` : t.none >= 0.5 ? `More than half of the hands ${foe} ${did}s here have no pair${rest}.` : t.none >= 0.25 ? `${foe} ${did}s with good hands here, but also with plenty that have no pair${rest}.` : `${foe} mostly has a pair or better for this ${did}.`,
      `For ${bb(toCall)} bb you can win ${bb(p.win)} bb, so a call has to win ${times(p.need)}${v.street < 3 && v.stacks.every((x, i) => x - (i === v.player ? toCall : 0) > 0.01) ? ", before any later bets" : ""}.`, groups(f.kinds, v.acts, f.by.fold >= WORD.nearly ? "fold" : null));
  } else {
    const bets = f.by.raise || 0;
    const good = [more && `you have more of the ${STRONG} than ${foe}`, ahead && `your hands are ahead of ${foe}'s overall`].filter(Boolean);
    const bad = [less && `${foe} has more of the ${STRONG} than you`, behind && `${foe}'s hands are ahead of yours overall`].filter(Boolean);
    if (bets >= WORD.half) {
      const pays = f.folds !== undefined && f.folds >= f.needs + WORD.spare && !limit && `${foe} folds so often that this bet makes money even with a hand that can never win.`;
      said.push(good.length ? `${what}: ${and(good)}.` : `${what}.`, pays,
        !good.length && (bad.length ? `This is not strength overall: ${bad[0]}.` : !pays && "Neither side is clearly stronger here, so it comes down to the single hand."));
    } else {
      const comes = f.after >= 0.5;
      said.push(bad.length ? `${what}: ${and(bad)}.` : `${what}.`, comes && `${foe} often bets after your check, so a good hand still gets chips in.`,
        !bad.length && !comes && (good.length ? `That is not for weakness: ${and(good)}. No single reason stands out in the numbers.` : "Neither side is clearly stronger here, so there is no lead to press with a bet."));
    }
    said.push(groups(f.kinds, v.acts, bets >= WORD.nearly ? "raise" : f.by.check >= WORD.nearly ? "check" : null));
  }
  return { title: `Why ${me} plays it this way`, text: join(said), kind: "range", ...((limit || isLate(v)) && { mark: laterOff(v) ? (!isLate(v) && turnDoubt({ street: v.street, view: v }) ? TURN_SAYS : agreeSay(v)) : NOT_GRADED, uncertain: true, rough: true }), note: tree?.lock || tree?.lean ? STRAYS : "" };
}

/* ---------- a whole range before the flop ---------- */

/** "about one hand in five": a share of all hands. */
const PARTS = [[1 / 20, "one hand in twenty"], [0.1, "one hand in ten"], [1 / 8, "one hand in eight"], [1 / 6, "one hand in six"], [0.2, "one hand in five"], [0.25, "one hand in four"], [1 / 3, "one hand in three"], [0.4, "two hands in five"], [0.5, "half of all hands"], [0.6, "three hands in five"], [2 / 3, "two hands in three"], [0.75, "three hands in four"]];
export const partOf = (x) => (x < 0.035 ? "hardly any hands" : x > 0.9 ? "nearly every hand" : x > 0.8 ? "most hands" : `about ${PARTS.reduce((a, b) => (Math.abs(Math.log(b[0] / x)) < Math.abs(Math.log(a[0] / x)) ? b : a))[1]}`);
const ofClass = (k) => [Math.floor(k / 13), k % 13];
const size = (k) => { const [r, c] = ofClass(k); return r === c ? 6 : r > c ? 4 : 12; };
export const shareOf = (reach) => sum(Array.from(reach, (w, k) => w * size(k))) / 1326;
/** Hands that are held and mostly raise, the best first: pairs and high cards before the rest. */
export function raisers(pf) {
  const reach = pf.seats[pf.seat].reach;
  const worth = (k) => { const [r, c] = ofClass(k); return r === c ? 30 + 2 * r : r + c + (className(k).endsWith("s") ? 1 : 0); };
  return pf.grid.map((q, k) => (q && !q.words && reach[k] >= 0.5 && kinds(pf.acts, q).raise >= 0.7 ? k : -1)).filter((k) => k >= 0).sort((a, b) => worth(b) - worth(a));
}
function sayPre({ pf, line }) {
  if (!pf.grid || pf.over || !pf.acts?.length) return null;
  const me = pf.seat;
  const d = preflopDecision(pf, line, [...COMBOS[0]]);
  const names = d.seats.map((s) => s.name);
  if (!pf.known || disorder(pf) > ROUGH) return { title: `What to make of ${names[me]}'s play`, text: "Training seldom got here, so parts of this chart contradict each other. Take the broad picture from it and no rule for a single hand.", uncertain: true, kind: "rough" };
  const { mix } = preflopMix(pf);
  const by = kinds(pf.acts, mix);
  const ups = pf.log.filter((l) => isAggro(l.a));
  const live = pf.seats.map((s, i) => i).filter((i) => i !== me && !pf.seats[i].folded);
  const said = [];
  if (!pf.log.some((l) => l.a.t !== "f")) {
    // First in. Seats are in the order they act after the flop.
    const plays = 1 - (by.fold || 0);
    const over = live.filter((i) => i > me);
    said.push(by.call >= 0.05 ? `Play ${partOf(plays)}: ${by.call > by.raise ? "more often with a call than with a raise" : "mostly raise, sometimes just call"}.` : plays > 0.9 ? `Raise ${partOf(plays)}.` : `Raise ${partOf(plays)} and fold the rest.`);
    if (live.length === 1) said.push(me > live[0] ? `Only ${names[live[0]]} is left to get past, and you act last on every later street. That lets many weaker hands in.` : `Only ${names[live[0]]} is left to get past, which lets weaker hands in. But you act first on every later street, which is a real drawback.`);
    else if (!over.length) said.push("Only the blinds are left to get past, and you act after both of them on every later street. That lets many weaker hands in.");
    else said.push(`${cap(COUNT[live.length])} players are still to act, and any of them can wake up with a strong hand. ${cap(COUNT[over.length])} of them would also act after you on every later street. ${live.length > 4 ? "So stay with the better hands." : "So you still have to be choosy."}`);
  } else if (!ups.length) {
    said.push(`${verdict(pf.acts, mix)}.`, `${and([...new Set(pf.log.filter((x) => x.a.t === "c").map((x) => names[x.seat]))])} only called, so nobody has raised yet${live.every((i) => i < me) ? ", and you act last on every later street" : ""}.`);
  } else {
    const r = ups.at(-1).seat;
    const has = shareOf(pf.seats[r].reach);
    const p = price(d);
    said.push(`${verdict(pf.acts, mix, { again: true })}.`,
      `${names[r]} comes this far with ${partOf(has)}, ${has <= WORD.tight ? "so you are up against a strong range" : has >= WORD.wide ? "so many of those hands are weak" : ""}.`.replace(", .", "."),
      d.toCall > 0 && pf.acts.some((a) => a.t === "c") && `For ${bb(d.toCall)} bb you can win ${bb(p.win)} bb, so a call has to win ${times(p.need)}${pf.seats[r].stack > 0.01 ? `, and you act ${r > me ? "before" : "after"} ${names[r]} on every later street` : ""}.`,
      live.some((i) => i !== r && !pf.log.some((x) => x.seat === i)) && "Somebody behind you can still raise.");
    const l = raisers(pf);
    if (l.length > 3) {
      const top = l.slice(0, 2);
      const low = l.slice(2).find((k) => { const [a, b] = ofClass(k); return a !== b && Math.min(a, b) <= 6; });
      said.push(low !== undefined ? `Not only big hands like ${and(top.map(className))} reraise, some weaker ones like ${className(low)} do too.` : `The reraises are hands like ${and(top.map(className))}.`);
    }
  }
  return { title: `Why ${names[me]} plays it this way`, text: join(said), kind: "range", ...((off) => off && { ...(!chartSay(pf) && { mark: off }), uncertain: true })(kindOff(d)) };
}

/* ---------- a whole range with several opponents ---------- */

async function sayMulti(v) {
  const { byKind } = await import("./multiway-lib.js");
  const { howExact } = await import("./how-exact.js");
  const n = v.live.length - 1;
  const l = Object.entries(byKind(v)).filter(([k]) => FAMILY[k]).map(([id, x]) => ({ id, share: x.share, mix: x.mix }));
  const by = kinds(v.acts, v.mix);
  const [e, even] = [v.eq[v.p], 1 / (n + 1)];
  const said = [`${verdict(v.acts, v.mix)}.`];
  if (n > 1) said.push(v.toCall > 0.001 ? `${cap(COUNT[n])} opponents are still in, and a call has to beat every one of them.` : `A bet has to get past ${COUNT[n]} opponents, and one good hand among them is enough to spoil a bluff.`);
  if (e > even + 0.04) said.push("Your hands win more than an equal share of the pot on average.");
  else if (e < even - 0.04) said.push("Your hands win less than an equal share of the pot on average.");
  if (v.toCall > 0.001 && v.behind.length) said.push(`${v.behind.length === 1 ? "One player" : `${cap(COUNT[v.behind.length])} players`} can still raise behind you.`);
  said.push(groups(l, v.acts, by.fold >= WORD.nearly ? "fold" : by.check >= WORD.nearly ? "check" : null));
  return { title: `Why ${v.name} plays it this way`, text: join(said), kind: "range", ...(v.doubt === null && { mark: v.marked ? MARKED_PLAYS : NOT_GRADED_MULTI, uncertain: true, rough: true, ...(v.marked && { marked: true }) }), note: howExact(v).id === "first" ? "First impression only: it has not been solved for long enough to lean on." : "" };
}

export const sayRange = async (at) => (at.pf ? sayPre(at) : at.multi ? sayMulti(at.multi) : sayPost(at));
/** The words for a place: of the hand when one is picked and can be held here, otherwise of the range. */
export const say = async (at, k = null, c = null) => (k === null ? null : await sayHand(at, k, c)) || sayRange(at);
