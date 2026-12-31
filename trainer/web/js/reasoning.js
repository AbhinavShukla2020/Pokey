// Which kind of wrong reasoning comes back, over all answers where the player said why first. No page, no Claude.
//
//   reasoning(answers) -> {given, open, plays, slips, beside, sound, kinds, lead}
//        answers: flatten(sessions). Only reasons given before the answer was seen, and only those the solver's data could judge (reasons.js).
//        kinds: [{id, title, truth, ask, n, of, off, sure, proof}]   n of the last `of` answers with such a reason had a wrong one; in `off` of
//               those the play was off, too; `sure` when that is more than slips explain; proof: [{a, id, q, say}] the newest of them
//        lead: the kind to work on: the first sure one, or null
//   overall(r), kindSay(k), proofSay(p)  the same in words
//   reasoningFacts(r) -> lines for Claude
//   sizing(answers) -> {of, wrong, kinds: [{id: "big" | "small" | "both", n, of, street: 2 | 3 | 0, sure, proof: [answers]}], lead}: does the player bet too big or too small on turns and rivers
//   sizingSay(k), sizingTitle(k), sizingFacts(s) the same in words
//   weekLine(r, leaks) -> one line for "This week", or "" where a proven weakness in the plays comes first
//
// Counting: one answer counts once for a kind, whatever number of reasons it had, and the same hand in the same spot counts once (the newest time).
// A kind is "sure" when somebody who goes wrong once in four times would hardly ever get there (luck() in reasons.js). test/tutor/reasoning.test.mjs
// plays such players through and counts how many are accused.
import { HABIT, LUCK, known, luck, textOf } from "./reasons.js";
import { roomOf } from "./size-mark.js";

/** Right plays with a judged reason before anything is said about them, and wrong reasons before a kind is named at all. */
export const PLAYS = 10;
export const NAMED = 3;
const RECENT = 30; // what was wrong long ago and is right since is no habit any more

/** [title, what the check found, what to ask instead, {kind of play: reasons}] The check only knows the reason that was given, so no title says more than that. */
const KINDS = {
  protect: ['Your bets "to protect" do not protect', "Either you were not ahead, or nobody who could catch up folded, or no card was left to come.", "Which hand folds now that could still have beaten me? If you cannot name one, protection is no reason to bet.", { raise: ["protect"] }],
  folds: ["You count on folds that do not come", "You said the others would fold, or that better hands would. That does not happen often enough here.", "Which better hands really fold here, and are there enough of them? A bluff lives on folds.", { raise: ["better-fold", "folds-pay"] }],
  value: ["You bet for value that is not there", "You said you were ahead, or that worse hands would pay you. The check says otherwise.", "Which worse hands call this? If more better ones do, it is no value bet.", { raise: ["worse-call", "ahead", "ahead-called"] }],
  hope: ["You call because the hand looks good", "The draw was not there, or the hand earns less later on than you hoped.", "What exactly has to come, and who pays me then? A pretty hand is no reason by itself.", { call: ["draw", "playable", "win-later"] }],
  light: ["You think you win more often than you do when you call", "You said the price was good, or that you beat enough of their hands. You do not win often enough for that.", "Which worse hands play like this? Count those, not the ones you would like to see.", { call: ["price", "worse-bets", "ahead"] }],
  fear: ["You fold because you feel beaten when the numbers say otherwise", "You said you were behind, or that it costs too much. That was not so.", "Which worse hands bet like this, too? Think of all their hands, not of the one that beats you.", { fold: ["price-bad", "behind", "few-worse", "their-range", "more-bets", "plays-badly"] }],
  timid: ["Your reasons for not betting do not hold", "The danger you named, or the gain you saw in waiting, was not there.", "Which worse hands would pay me now? If there are many, say so before you look for a reason to wait.", { check: ["better-call", "no-folds", "trap", "chase", "raised", "behind", "showdown"], call: ["raise-better", "raise-worse"] }],
  table: ["You misread what is on the table", "How many are still to act, who acts last, or what you hold: you had it wrong.", "Before anything else: who is still to act, who acts last after the flop, and what do I really have?", {
    raise: ["draw", "few-behind", "position"], check: ["free", "act-first"], call: ["position", "closing", "called"], fold: ["nothing", "many-behind", "crowd", "act-first"] }],
};
const kindFor = (play, id) => Object.keys(KINDS).find((k) => KINDS[k][3][play]?.includes(id)) || null;

const JUDGED = ["main", "minor", "wrong"];
const right = (a) => a.g === "best" || a.g === "good";

export function reasoning(answers) {
  const last = new Map(); // the same hand in the same spot: only the newest time
  for (const a of [...answers].sort((x, y) => x.t - y.t)) if (Array.isArray(a?.why?.r) && !a.why.late) last.delete(`${a.k}|${a.c}`), last.set(`${a.k}|${a.c}`, a);
  const all = [...last.values()];
  const reasons = (a) => a.why.r.filter((r) => r && known(r.i) && JUDGED.includes(r.v));
  const l = all.filter((a) => reasons(a).length);
  const plays = l.filter(right);
  const has = (a, ...v) => reasons(a).some((r) => v.includes(r.v));
  const by = new Map();
  for (const a of l) {
    const mine = new Map();
    for (const r of reasons(a)) {
      const k = kindFor(a.kind, r.i);
      if (k && (!mine.has(k) || r.v === "wrong")) mine.set(k, r);
    }
    for (const [k, r] of mine) by.set(k, [...(by.get(k) || []), { a, r }]);
  }
  const kinds = [...by].map(([id, uses]) => {
    const now = uses.slice(-RECENT);
    const bad = now.filter((x) => x.r.v === "wrong");
    const [title, truth, ask] = KINDS[id];
    const p = luck(bad.length, now.length);
    return { id, title, truth, ask, n: bad.length, of: now.length, off: bad.filter((x) => !right(x.a)).length, p, sure: bad.length >= HABIT && p < LUCK,
      proof: bad.slice(-3).reverse().map(({ a, r }) => ({ a, id: r.i, q: typeof r.q === "string" ? r.q : "", say: typeof r.s === "string" ? r.s : "" })) };
  }).filter((k) => k.n >= NAMED && k.n >= 0.3 * k.of).sort((x, y) => y.sure - x.sure || x.p - y.p);
  return { given: all.length, open: all.length - l.length, plays: plays.length, slips: plays.filter((a) => has(a, "wrong") && !has(a, "main")), beside: plays.filter((a) => !has(a, "wrong", "main")),
    sound: l.filter((a) => !right(a) && !has(a, "wrong")), kinds, lead: kinds.find((k) => k.sure) || null };
}

/* ---------- in words ---------- */

const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
/** The verdict over all, as [sentence, sentence]. */
export function overall(r) {
  if (!r.given) return [];
  if (r.plays < PLAYS) return [`So far you were right ${times(r.plays)} with a reason that could be checked. It takes ${PLAYS} before that says anything about how you think.`];
  const n = r.slips.length;
  return [n ? `Of ${r.plays} right plays, ${n} came from a reason that does not hold.` : `Of ${r.plays} right plays, none came from a reason that does not hold.`,
    ...(r.beside.length ? [`In ${n ? `${r.beside.length} more` : r.beside.length} the reason was true but not what decides the hand.`] : []),
    ...(n ? ["The play was right, the thinking was not. In a hand that only looks the same, that can cost you."] : [])];
}
export const kindSay = (k) => {
  const ok = k.n - k.off;
  const play = !k.off ? "The plays themselves were right, but not for that reason." : !ok ? "The plays were off, too." : `In ${k.off} of these the play was off, too. In the other ${ok} it was right, but not for that reason.`;
  return `${k.n} of the last ${k.of} times you gave a reason like this, it was wrong. ${play} ${k.sure ? "That is too often to be a slip now and then." : "That may still be chance, so take it as something to watch."}`;
};
/** What was said in one hand and what the check found. Older answers do not keep the finding. */
export const proofSay = (p) => `You said: "${p.q || textOf(p.id)}". ${p.say || "That was not so."}`;

export function reasoningFacts(r) {
  if (!r.given) return [];
  const out = [`The player's reasons, given before the answer was shown and checked by the app against the solver's data: ${overall(r).join(" ")}${r.open ? ` In ${r.open} of ${r.given} answers the reason could not be checked; those say nothing either way.` : ""}`];
  for (const k of r.kinds.slice(0, 3)) out.push(`${k.sure ? "A proven habit in their reasoning" : "Not proven, so do not call it a habit"}: ${k.title}. ${kindSay(k)} ${k.truth} What to ask instead: ${k.ask}${k.proof[0] ? ` The latest: ${proofSay(k.proof[0])}` : ""}`);
  if (r.plays >= PLAYS && !r.lead) out.push("No kind of wrong reasoning is proven for this player, so claim none.");
  return out;
}
export const weekLine = (r, leaks = []) => (r.lead && !leaks.length ? `Your clearest weakness is not a play but a reason: ${r.lead.title[0].toLowerCase()}${r.lead.title.slice(1)}. Ask yourself each time: ${r.lead.ask[0].toLowerCase()}${r.lead.ask.slice(1).split("?")[0]}?` : "");

/* ---------- bet sizes ---------- */

/**
 * The same caution for sizes. Only right bets count whose size could be judged, and for "too big" only those where a bet could have been too big. Somebody who guesses is wrong
 * in both directions, most of all in the drill "How much to bet", so one direction is a habit only when it is wrong more often than the other explains; else it is "both".
 */
export function sizing(answers) {
  const last = new Map();
  for (const a of [...answers].sort((x, y) => x.t - y.t)) {
    if (!(a.s > 1)) continue;
    const room = roomOf(a);
    if (room) last.delete(`${a.k}|${a.c}`), last.set(`${a.k}|${a.c}`, { a, room });
  }
  const all = [...last.values()];
  const of = (id) => {
    const l = all.filter((x) => id === "both" || x.room[id]).slice(-RECENT);
    return { id, l, bad: l.filter((x) => (id === "both" ? x.room.was : x.room.was === id)) };
  };
  const [big, small, both] = ["big", "small", "both"].map(of);
  const kind = (x, other) => {
    const [n, m] = [x.bad.length, x.l.length];
    // What a player without a lean gets wrong: one in four, but in the drill, where only one size is right, about what a guess does.
    const plain = m ? x.l.reduce((s, y) => s + (y.a.d === "how-much" ? (x.id === "both" ? 0.65 : 0.5) : 0.25), 0) / m : 0.25;
    const usual = other && other.l.length ? Math.max(plain, (other.bad.length + 1) / (other.l.length + 4)) : plain;
    const p = m ? luck(n, m, Math.min(0.9, usual)) : 1;
    const on = [2, 3].filter((s) => x.bad.filter((y) => y.a.s === s).length >= 0.8 * n);
    // One street is named only where the other one gave as good a chance to go wrong.
    const street = on.length === 1 && x.l.filter((y) => y.a.s !== on[0]).length >= 8 ? on[0] : 0;
    return { id: x.id, n, of: m, street, p, sure: n >= HABIT && p < LUCK, proof: x.bad.slice(-3).reverse().map((y) => y.a) };
  };
  const one = [kind(big, small), kind(small, big)].filter((k) => k.n >= NAMED && k.n >= 0.3 * k.of).sort((x, y) => y.sure - x.sure || x.p - y.p);
  const two = kind(both, null);
  const kinds = one.some((k) => k.sure) ? one.filter((k) => k.sure) : two.sure ? [two] : one.slice(0, 1);
  return { of: all.length, wrong: all.filter((x) => x.room.was).length, kinds, lead: kinds.find((k) => k.sure) || null };
}
const WHERE = { 0: "on turns and rivers", 2: "on the turn", 3: "on the river" };
export const sizingTitle = (k) => (k.id === "both" ? "Your bet sizes miss in both directions" : `You bet too ${k.id} ${WHERE[k.street]}`);
export const sizingSay = (k) => `${k.id === "both" ? `Of your last ${k.of} right bets on turns and rivers whose size could be judged, ${k.n} had a wrong size.` : `In ${k.n} of the last ${k.of} right bets where a size could be too ${k.id}, yours was.`} ${k.sure ? "That is too often to be a slip now and then." : "That may still be chance, so take it as something to watch."}`;
export const SIZE_ASK = { big: "Which worse hands still call this much?", small: "Would most of the worse hands that call also pay more?", both: "Before you pick a size: who do I want to call, and who do I want to fold?" };
export function sizingFacts(s) {
  if (!s.of) return [];
  const k = s.kinds[0];
  return [`Bet sizes on turns and rivers, right bets only: ${s.wrong} of ${s.of} had a size the app marks as wrong. ${k ? `${k.sure ? "A proven habit" : "Not proven, so do not call it a habit"}: ${sizingTitle(k)}. ${sizingSay(k)}` : "No habit shows, so claim none."}`];
}
