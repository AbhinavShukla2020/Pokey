// Does the player bet, or check, far more often than the solver does with the very same hands? Pure functions, no page and no storage.
//
// After the flop, with no bet yet, most single hands may bet or check: the solution cannot tell the two apart, so neither is graded as a mistake
// (menu.js). Somebody who always bets the flop is marked wrong on 3 hands in 100 and scores 98 without looking at a card
// (test/practice/habits.mjs). No grade is changed here. What a grade cannot see, the count can: how often the player bets, against the solver's own
// frequencies for the hands that were dealt. Wherever a score or a word of praise rests on such answers, this is said beside it.
import { sum } from "./util.js";
import { readAct } from "./model.js";

/**
 * `never`: the gap that is enough for who does the same at least 9 times in 10. On the turn the solver itself bets only about 1 hand in 4, so who never bets is not far off in number.
 * Hands before anything is said, how far apart both have to be, as a share of the hands, and by how many times what chance does. Looked at after every hand of 1,500, none of 60
 * simulated players who mix like the solver, or always take its favourite play, was told anything, nor on the flop one who slips on 15 hands in 100; who always bets or checks the flop was after 20 to 26.
 */
export const LEAN = { n: 20, gap: 0.25, z: 4, last: 60, never: 0.15 };
const isBet = (t) => t === "b" || t === "r";

/** The answers that count (not the exceptions among the hands solved ahead, `od`): two players, after the flop, free to check or bet. Also those without a grade, or the very bets that show the habit would be missing. */
export const freeOnes = (answers) => answers.filter((a) => a.s > 0 && !a.od && !a.guess && !a.hint && !(a.np > 2) && !/^mw/.test(a.k || "") && Array.isArray(a.acts) && a.acts[a.a] && Array.isArray(a.f)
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
  const same = Math.max(c.bets, c.n - c.bets) >= 0.9 * c.n;
  if (c.n < LEAN.n || Math.abs(c.bets - c.solver) < (same ? LEAN.never : LEAN.gap) * c.n || Math.abs(c.z) < LEAN.z) return null;
  const act = c.bets > c.solver ? "bet" : "check";
  const did = act === "bet" ? c.bets : c.n - c.bets;
  const l = freeOnes(answers).slice(-LEAN.last);
  const most = (f) => ((m) => (l.forEach((a) => m.set(f(a), (m.get(f(a)) || 0) + 1)), [...m].sort((x, y) => y[1] - x[1])[0][0]))(new Map());
  return { act, always: did >= 0.9 * c.n, n: c.n, did, solver: Math.round(act === "bet" ? c.solver : c.n - c.solver), wrong: c.wrong, street: new Set(l.map((a) => a.s)).size === 1 ? l[0].s : null, drill: most((a) => a.d) };
}
/** The clearest one over all answers, looked for street by street, since somebody may always bet the flop and never the river. */
export const leanIn = (answers) => [1, 2, 3].map((s) => leanOf(answers.filter((a) => a.s === s))).filter(Boolean).sort((a, b) => Math.abs(b.did - b.solver) / b.n - Math.abs(a.did - a.solver) / a.n)[0] || null;

const WHERE = ["", " on the flop", " on the turn", " on the river"];
/** {head, count, why, reason: `why` without the word about the score, fix}: in words. `count` alone is enough beside a number. */
export function leanSay(l) {
  const bet = l.act === "bet";
  const few = l.wrong <= 0.15 * l.n;
  const reason = bet ? "Betting that often puts too many weak hands into your bets. Whoever notices can raise and call you more." : "Betting that rarely lets weaker hands see the next card for free, and your good hands win small pots.";
  return {
    head: `You ${bet ? "bet" : "check"} ${l.always ? "nearly every hand" : "too many hands"}${WHERE[l.street || 0]}`,
    count: `You ${bet ? "bet" : "checked"} ${l.did === l.n ? `all ${l.n}` : `${l.did} of ${l.n}`} hands. The solver ${bet ? "bets" : "checks"} about ${l.solver} of the same ones.`,
    why: `${few ? `${l.wrong ? `Only ${l.wrong} of your answers ${l.wrong === 1 ? "was" : "were"}` : "None of your answers was"} marked as a mistake, because one hand played either way costs little. So your score does not show this. ` : ""}${reason}`,
    reason,
    fix: bet ? "Before you bet, name a worse hand that calls or a better one that folds. Without either, check." : "When you hold a good hand or a draw, ask who would call or fold to a bet before you check.",
  };
}
/**
 * The habit of one run of whole hands: the same play nearly every time in the same place, and the answers where the solver is sure that another one was better. Unlike leanOf() this claims nothing about
 * other days: it counts what was done and names the hands. {street, free: nobody had bet yet, act, n, did, solver, at: places in `answers`, dearest first, better: the kind that was right in all
 * of them, or ""}, or null. The habit that cost the most comes first. `least`: decisions in that place, and wrong ones, before anything is said.
 */
export function habitOf(answers, { least = 4, wrong = 2 } = {}) {
  const l = answers.map((a, at) => {
    if (!(a.s > 0) || a.od || a.guess || a.hint || a.np > 2 || !a.acts?.[a.a] || !Array.isArray(a.f)) return null;
    const kinds = a.acts.map((x) => ((t) => ({ x: "check", f: "fold", c: "call" })[t] || "bet")(readAct(x).t));
    const share = (k) => sum(a.f.map((f, i) => (kinds[i] === k ? f || 0 : 0))) / 100;
    const best = [...new Set(kinds)].sort((x, y) => share(y) - share(x))[0];
    const act = kinds[a.a];
    return { at, s: a.s, free: kinds.includes("check"), act, share, best, bad: ["inaccuracy", "mistake", "blunder"].includes(a.g) && best !== act, loss: a.l || 0 };
  }).filter(Boolean);
  const out = [];
  for (const s of [1, 2, 3]) for (const free of [true, false]) {
    const here = l.filter((x) => x.s === s && x.free === free);
    for (const act of new Set(here.map((x) => x.act))) {
      const did = here.filter((x) => x.act === act);
      const bad = did.filter((x) => x.bad).sort((x, y) => y.loss - x.loss);
      if (here.length < least || did.length < 0.8 * here.length || bad.length < wrong) continue;
      const better = new Set(bad.map((x) => x.best));
      out.push({ street: s, free, act, n: here.length, did: did.length, solver: Math.round(sum(here.map((x) => x.share(act)))), at: bad.map((x) => x.at), better: better.size === 1 ? [...better][0] : "", loss: sum(bad.map((x) => x.loss)) });
    }
  }
  return out.sort((x, y) => y.loss - x.loss)[0] || null;
}
const NUMBER = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const PLACE = ["", "flop", "turn", "river"];
/** {head, count, why, fix}: in words. `shown`: how many of the hands are listed under it. */
export function habitSay(h, shown = h.at.length) {
  const up = h.act === "bet" && !h.free ? "raise" : h.act;
  const [past, s3] = { bet: ["bet", "bets"], check: ["checked", "checks"], call: ["called", "calls"], fold: ["folded", "folds"], raise: ["raised", "raises"] }[up];
  const ways = { bet: h.free ? "betting" : "raising", check: "checking", call: "calling", fold: "folding" };
  const all = h.did === h.n;
  const what = h.free ? (all ? `every ${PLACE[h.street]}` : `${h.did} of ${h.n} ${PLACE[h.street]}s`) : all ? `every time there was a bet on the ${PLACE[h.street]}` : `${h.did} of ${h.n} times there was a bet on the ${PLACE[h.street]}`;
  const num = NUMBER[h.at.length] || h.at.length;
  return {
    head: `You ${past} ${what}; here are ${shown < h.at.length ? `the ${NUMBER[shown] || shown} dearest of ${num}` : `the ${num}`} where ${ways[h.better] || "another play"} was better`,
    count: `${h.free ? "Counted where nobody had bet before you" : "Counted where you had to answer a bet"}: you ${past} ${all ? `all ${h.n}` : `${h.did} of ${h.n}`}, the solver ${s3} about ${h.solver} of the same ones.`,
    why: { bet: h.free ? "A bet needs a reason: a worse hand that calls, or a better one that folds. These hands had neither often enough." : "A raise mostly gets called by hands that beat you when yours is only fair.", check: "Checking a good hand or a good draw lets the other player see the next card for free, and the pot stays small when you are ahead.",
      call: "Calling feels safe, but the other player's bet says something. Your hand has to win often enough for the price, or be good enough to raise.", fold: "Folding feels safe, but whoever bets a lot is often bluffing. Hands that win often enough for the price have to stay in." }[h.act],
    fix: { bet: h.free ? "Before you bet, name a worse hand that calls or a better one that folds. Without either, check." : "Before you raise, name a worse hand that calls or a better one that folds.", check: "With a good hand or a draw, ask who would call or fold to a bet before you check.",
      call: "Before you call, name the bluffs and the worse hands they can bet. If you can name neither, fold. If many worse hands would call you, raise.", fold: "Before you fold, look at the price and name the bluffs they can have. If there are enough, call." }[h.act],
  };
}

/** Beside the score of a drill. */
export const leanWord = (l) => (l.act === "bet" ? "you bet too often" : "you check too often");
/** The same for Claude, in one line. */
export const leanFact = (l) => { const s = leanSay(l); return `${s.head}: ${s.count} This is clear beyond chance. The grades do not show it, so do not praise the score of such spots, and do not call single ones of these hands mistakes unless they are marked as one.`; };

/** Hands against one seat before its folds are told at all. */
export const PER_SEAT = 12;
/**
 * After a drill where only the seat of the raiser changes: [{seat, n, folds, solver, off: "fold" | "stay" | null}], the seats with enough hands, or [] when fewer than two have them, since it
 * is about comparing. `off` only where it is clear beyond chance. rows: [{seat, a: stored answer}].
 */
export function foldsBySeat(rows) {
  const by = new Map();
  for (const { seat, a } of rows) {
    const i = a.acts?.findIndex((x) => readAct(x).t === "f") ?? -1;
    if (seat && i >= 0 && Array.isArray(a.f) && !a.guess && !a.hint) by.set(seat, [...(by.get(seat) || []), [Math.min(1, (a.f[i] || 0) / 100), +(a.a === i)]]);
  }
  const out = [...by].filter(([, l]) => l.length >= PER_SEAT).map(([seat, l]) => {
    const [folds, solver] = [sum(l.map((x) => x[1])), sum(l.map((x) => x[0]))];
    const far = Math.abs(folds - solver) >= LEAN.gap * l.length && Math.abs(folds - solver) / Math.sqrt(sum(l.map(([p]) => p * (1 - p))) + 1) >= 3;
    return { seat, n: l.length, folds, solver: Math.round(solver), off: far ? (folds > solver ? "fold" : "stay") : null };
  });
  const at = (x) => ["UTG", "HJ", "CO", "BTN", "SB"].indexOf(x.seat);
  return out.length > 1 ? out.sort((a, b) => at(a) - at(b)) : [];
}
/** One sentence about them. */
export function seatsSum(l) {
  const of = (k) => l.filter((x) => x.off === k).map((x) => x.seat);
  const [f, s] = [of("fold"), of("stay")];
  return [f.length && `You fold too much against ${f.join(", ").replace(/, (?=[^,]*$)/, " and ")}.`, s.length && `You fold too little against ${s.join(", ").replace(/, (?=[^,]*$)/, " and ")}.`].filter(Boolean).join(" ") || "Against none of these seats are you clearly off. Small gaps can be chance.";
}
