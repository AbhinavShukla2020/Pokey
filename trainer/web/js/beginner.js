// Beginner mode: for somebody new to poker. One setting (`beginner` in meta/settings), off unless the player turns it on: on their first
// visit, in one tap with the question how they play (setup.js), or in Settings. No page in here.
//
// It changes what is dealt, how much is on the screen and how things are explained. It never changes a grade.
//   what is dealt    four steps (STEPS). In the first three Endless and the day's session keep to a few kinds of spot, and within those to
//                    hands where every other play is graded a mistake (clearHand). It only ever leaves spots out: what trust.js and menu.js
//                    allow is asked first, as for everybody. A drill the player opens by name that no step holds is dealt at its easiest.
//   the next step    comes by itself, after NEED right of the last OF such answers. It is worked out from the answers (`st` in each says
//                    which step it was dealt for), so it is the same on every device and nothing else is stored.
//   on the screen    buttons without bet sizes and no values, unless the player asks for them (simple, figures)
import * as store from "./store.js";
import { settings } from "./settings.js";
import { sum } from "./util.js";
import { lateOwn } from "./trust.js";
import { noLonger } from "./guessed-answers.js";
import { byKind, counts, grade, kindOf, mainOf, margin, wrongLine, price } from "./model.js";

export const isBeginner = () => settings().beginner === true;

/** Turn it on or off. A leftover "with sizes" or "with values", which is what everybody has anyway, does not stand in its way. Nothing else is touched. */
export function setBeginner(on) {
  const { simple, showEv, ...rest } = store.get("meta", "settings") || {};
  store.put("meta", "settings", { ...rest, ...(simple !== undefined && !(on && !simple) && { simple }), ...(showEv !== undefined && !(on && showEv) && { showEv }), beginner: !!on });
}
const chosen = (k) => store.get("meta", "settings")?.[k];
/** Are the answers given without bet sizes? */
export const simple = () => !!(chosen("simple") ?? isBeginner());
/** Are values (EV) shown? */
export const figures = () => (isBeginner() ? chosen("showEv") === true : settings().showEv);

/* ---------- the steps ---------- */

export const [NEED, OF] = [10, 12];
const CHART = 0.8;
/** While any of these turns or rivers has no grades (LATE_PARTS in trust.js) the second and third step do without them all. */
const LATER = !["turn", "open", "facing"].every(lateOwn);
/**
 * `lead`: after the flop the best play is ahead of every other one by this share of the pot at least. Flop bets of one's own come last on purpose: on most
 * flops betting and checking are nearly as good, and with the few clear hands the answer would be "bet" every time in one seat and "check" in the other.
 */
export const STEPS = [
  { n: 1, name: "Clear hands", drills: ["open", "vs-cbet"], lead: 0.05, words: "Is this hand worth a raise when nobody has played yet, and is it worth a call when somebody bets the flop?" },
  LATER ? { n: 2, name: "Facing a raise or a bet", drills: ["open", "bb-defend", "vs-cbet"], lead: 0.04, words: "Now also calls from the big blind, and closer hands when somebody bets the flop." }
    : { n: 2, name: "Facing a raise or a bet", drills: ["open", "bb-defend", "vs-cbet", "turn-defence", "river-call"], lead: 0.04, words: "Now also calls from the big blind, and bets on the last two cards." },
  LATER ? { n: 3, name: "Draws and raises", drills: ["open", "bb-defend", "vs-cbet", "draws", "vs-raise"], lead: 0.025, words: "Now also hands that can still get better, what to do when your bet is raised, and hands that are less clear." }
    : { n: 3, name: "Your own bets", drills: ["open", "bb-defend", "vs-cbet", "turn-defence", "river-call", "turn-barrel", "river-bet"], lead: 0.025, words: "Now also when to bet yourself, and hands that are less clear." },
  { n: 4, name: "Every spot", drills: null, lead: 0, words: "All common spots, close ones too." },
];
const graded = (a) => !!a?.st && counts(a.g) && !noLonger(a); // not one of a spot that has no grades any more
const right = (a) => a.g === "best" || a.g === "good";
/** Where the player stands: {step, n, right, of}: `right` of the last `of` answers of this step were right. `sessions` as stored. */
export function standing(sessions = store.all("sessions")) {
  const all = sessions.flatMap((s) => s.hands || []).filter(graded).sort((a, b) => a.t - b.t);
  let at = 0;
  let last = [];
  for (const a of all) {
    if (at >= STEPS.length - 1) break;
    if (a.st < STEPS[at].n) continue; // dealt before the step was reached
    last = [...last.slice(1 - OF), right(a)];
    if (last.filter(Boolean).length >= NEED) at++, (last = []);
  }
  return { step: STEPS[at], n: at + 1, right: last.filter(Boolean).length, of: last.length };
}
/** The step that narrows what is dealt now, or null: the mode is off, or every step is done. */
export function narrow() {
  const { step } = isBeginner() ? standing() : {};
  return step?.drills ? step : null;
}
/** Is this the very beginning? Then a run opens with hands nobody has raised yet: two choices, and nothing on the table to read. */
export const opening = () => isBeginner() && ((at) => at.n === 1 && at.of < 4)(standing());
/** Of these drills those that belong to the player's step; all of them where that leaves none. */
export function within(list, step = narrow()) {
  const some = step ? list.filter((d) => step.drills.includes(d.id)) : list;
  return some.length ? some : list;
}
/** What make() of a drill gets for this player, over what tuned() in drills.js found. */
export function eased(d, opt) {
  if (!isBeginner()) return opt;
  const step = narrow();
  if (!step) return { ...opt, level: Math.min(2, opt.level) };
  return { ...opt, level: 1, tend: undefined, ...(step.drills.includes(d.id) && { clear: step }) };
}

/* ---------- which hands are clear ---------- */

/** How much each kind of play is dealt as the answer, where clear hands of it exist. Clear raises over a raise are few hands, and always the same. */
export const SHARE = { first: { fold: 0.45, raise: 0.55, call: 0.2 }, facing: { fold: 0.42, call: 0.42, raise: 0.16 }, own: { check: 0.5, raise: 0.5 } };
export const splitOf = (acts, first) => SHARE[acts.some((a) => a.t === "x") ? "own" : first ? "first" : "facing"];
/** New weights: hands that are not `ok` go, and each kind of play gets its share. null when none is left. `plays`: the best kind for each hand. */
export function balance(w, ok, plays, share) {
  const out = w.map((x, i) => (ok[i] ? x : 0));
  const by = {};
  out.forEach((x, i) => (by[plays[i]] = (by[plays[i]] || 0) + x));
  return out.some((x) => x > 0) ? out.map((x, i) => (x ? (x / by[plays[i]]) * (share[plays[i]] ?? 0.3) : 0)) : null;
}
/** How far the best kind of play is ahead of the next one, as a share of what is at stake (as graded() in model.js counts it). */
export function leadOf(d) {
  const best = byKind(d).map((g) => Math.max(...g.all.map((j) => d.ev[j]))).sort((a, b) => b - a);
  return best.length < 2 ? 0 : (best[0] - best[1]) / Math.max(d.toCall > 0 && d.seats ? price(d).win : d.pot, 1);
}
/**
 * Is this decision clear enough for the step? The best play is graded right and every other kind of play a mistake or a blunder. After the first step
 * a play the solver is unsure of may stand beside them before the flop: nearly every call from the big blind has a raise like that. In the third one that is
 * graded wrong at all will do there. After the flop the lead has to be there as well, and twice what the solution can be off.
 */
export function clearHand(d, step) {
  const top = mainOf(d);
  const of = (i) => grade(d, i, { simple: true });
  if (!counts(of(top)) || of(top).score < 100 || of(top).close) return false;
  // Before the flop the chart itself has to do it nearly always: "our chart folds this, but a more exact check found the call better" is not for a first lesson.
  if (!d.street && (d.freq.words || sum(d.freq.filter((_, i) => kindOf(d.acts[i]) === kindOf(d.acts[top]))) < CHART)) return false;
  const others = d.acts.map((_, i) => i).filter((i) => kindOf(d.acts[i]) !== kindOf(d.acts[top])).map(of);
  const known = others.filter(counts);
  if (!known.length || (known.length < others.length && (d.street || step.n < 2))) return false;
  if (!known.every((g) => g.score <= (d.street || step.n < 3 ? 25 : 60))) return false;
  return !d.street || (!!d.ev && leadOf(d) >= Math.max(step.lead, 2 * margin(d), wrongLine(d)));
}
