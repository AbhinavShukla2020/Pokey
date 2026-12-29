// Does the player bet, or check, far more often than the solver does with the very same hands? Pure functions, no page and no storage.
//
// After the flop, with no bet yet, most single hands may bet or check: the solution cannot tell the two apart, so neither is graded as a mistake
// (menu.js). Somebody who always bets the flop is marked wrong on 3 hands in 100 and scores 98 without looking at a card
// (test/practice/habits.mjs). No grade is changed here. What a grade cannot see, the count can: how often the player bets, against the solver's own
// frequencies for the hands that were dealt. Wherever a score or a word of praise rests on such answers, this is said beside it.
import { sum } from "./util.js";
import { readAct } from "./model.js";

/**
 * Hands before anything is said, how far apart both have to be, as a share of the hands, and by how many times what chance does. Looked at after every hand of 1,500, none of 60
 * simulated players who mix like the solver, or always take its favourite play, was told anything, nor one who slips on 15 hands in 100; who always bets or checks the flop was after 20 to 26.
 */
export const LEAN = { n: 20, gap: 0.25, z: 4, last: 60 };
const isBet = (t) => t === "b" || t === "r";

/** The answers that count: two players, after the flop, free to check or bet. Also those without a grade, or the very bets that show the habit would be missing. */
export const freeOnes = (answers) => answers.filter((a) => a.s > 0 && !a.guess && !a.hint && !(a.np > 2) && !/^mw/.test(a.k || "") && Array.isArray(a.acts) && a.acts[a.a] && Array.isArray(a.f)
  && ((t) => t.includes("x") && t.some(isBet))(a.acts.map((x) => readAct(x).t)));

/** {n, bets, solver: how many of these hands it bets, z}, of the latest ones. */
export function betCount(answers) {
  const l = freeOnes(answers).slice(-LEAN.last);
  const p = l.map((a) => Math.min(1, sum(a.acts.map((x, i) => (isBet(readAct(x).t) ? a.f[i] || 0 : 0))) / 100));
  const bets = l.filter((a) => isBet(readAct(a.acts[a.a]).t)).length;
  const solver = sum(p);
  return { n: l.length, bets, solver, z: (bets - solver) / Math.sqrt(sum(p.map((x) => x * (1 - x))) + 1), wrong: l.filter((a) => a.g && !["best", "good", "unsure"].includes(a.g)).length };
}
/** {act: "bet" | "check", always, n, did, solver, wrong, street: when all are of one, drill} when it is clear, else null. Answers in the order they were given. */
export function leanOf(answers) {
  const c = betCount(answers);
  if (c.n < LEAN.n || Math.abs(c.bets - c.solver) < LEAN.gap * c.n || Math.abs(c.z) < LEAN.z) return null;
  const act = c.bets > c.solver ? "bet" : "check";
  const did = act === "bet" ? c.bets : c.n - c.bets;
  const l = freeOnes(answers).slice(-LEAN.last);
  const most = (f) => ((m) => (l.forEach((a) => m.set(f(a), (m.get(f(a)) || 0) + 1)), [...m].sort((x, y) => y[1] - x[1])[0][0]))(new Map());
  return { act, always: did >= 0.9 * c.n, n: c.n, did, solver: Math.round(act === "bet" ? c.solver : c.n - c.solver), wrong: c.wrong, street: new Set(l.map((a) => a.s)).size === 1 ? l[0].s : null, drill: most((a) => a.d) };
}
/** The clearest one over all answers, looked for street by street, since somebody may always bet the flop and never the river. */
export const leanIn = (answers) => [1, 2, 3].map((s) => leanOf(answers.filter((a) => a.s === s))).filter(Boolean).sort((a, b) => Math.abs(b.did - b.solver) / b.n - Math.abs(a.did - a.solver) / a.n)[0] || null;

const WHERE = ["", " on the flop", " on the turn", " on the river"];
/** {head, count, why, fix}: in words. `count` alone is enough beside a number. */
export function leanSay(l) {
  const bet = l.act === "bet";
  const few = l.wrong <= 0.15 * l.n;
  return {
    head: `You ${bet ? "bet" : "check"} ${l.always ? "nearly every hand" : "too many hands"}${WHERE[l.street || 0]}`,
    count: `You ${bet ? "bet" : "checked"} ${l.did === l.n ? `all ${l.n}` : `${l.did} of ${l.n}`} hands. The solver ${bet ? "bets" : "checks"} about ${l.solver} of the same ones.`,
    why: `${few ? `${l.wrong ? `Only ${l.wrong} of your answers ${l.wrong === 1 ? "was" : "were"}` : "None of your answers was"} marked as a mistake, because one hand played either way costs little. So your score does not show this. ` : ""}${bet
      ? "Somebody who always bets has too many weak hands in it, and whoever notices can raise and call them more." : "Somebody who hardly ever bets lets weaker hands see the next card for free and wins small pots with the good ones."}`,
    fix: bet ? "Before you bet, name a worse hand that calls or a better one that folds. Without either, check." : "When you hold a good hand or a draw, ask who would call or fold to a bet before you check.",
  };
}
/** Beside the score of a drill. */
export const leanWord = (l) => (l.act === "bet" ? "you bet too often" : "you check too often");
/** The same for Claude, in one line. */
export const leanFact = (l) => { const s = leanSay(l); return `${s.head}: ${s.count} This is clear beyond chance. The grades do not show it, so do not praise the score of such spots, and do not call single ones of these hands mistakes unless they are marked as one.`; };
