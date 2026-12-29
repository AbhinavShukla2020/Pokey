// Players whose strength is known, who take the skill test out of the stock of pool.mjs.
import { rng } from "../core/shim.mjs";
import { layout } from "../../web/js/skill-test.js";

const stopOf = (h) => (h.kinds.includes("fold") ? "fold" : "check");
const fit = (h, k) => (h.kinds.includes(k) ? k : k === "raise" && h.kinds.includes("call") ? "call" : k === "call" ? "raise" : stopOf(h));
const any = (h, r) => h.kinds[Math.floor(r() * h.kinds.length)];
/** What a wrong play gives up to the eye. Before the flop there is often no price, so it is a small one. */
const price = (h, i) => (h.cost[i] < 0 ? 0 : h.street ? h.cost[i] : Math.max(0.05, h.cost[i]));
const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Does the same thing whatever the cards are, or the opposite of the rule of thumb. */
export const BLIND = {
  "guesses": (h, r) => any(h, r),
  "never puts money in": (h) => stopOf(h),
  "always calls or checks": (h) => (h.kinds.includes("check") ? "check" : fit(h, "call")),
  "always bets or raises": () => "raise",
  "opposite of the rule": (h, r) => { const k = fit(h, h.sight[0]); const o = h.kinds.filter((x) => x !== k); return o[Math.floor(r() * o.length)]; },
};
/** Goes by one rule of thumb, sees through a hand with the chance `sees`, and slips `slips` of the time. `rule`: which simple player, or any (a new one for every player). */
export const byRule = (sees, slips, rule) => (h, r, who) => (r() < slips ? any(h, r) : r() < sees ? h.best : fit(h, h.sight[(rule ?? who) % h.sight.length]));
/** Knows no rule and no solution, but feels what a play gives up, blurred by `blur` of the pot. */
export const byEye = (blur) => (h, r) => h.kinds.reduce((a, k, i) => { const v = -price(h, i) + blur * normal(r); return v > a[1] ? [k, v] : a; }, [null, -9])[0];
/** A player who has a leak: strong but for one sort of hand. */
export const but = (play, when, does) => (h, r, who) => (when(h) ? fit(h, does) : play(h, r, who));

/** The ladder, weakest first. */
export const LADDER = {
  "rule of thumb, careless": byRule(0, 0.2),
  "rule of thumb": byRule(0, 0.06),
  "sees through 1 in 4": byRule(0.25, 0.05),
  "sees through half": byRule(0.5, 0.04),
  "sees through 3 in 4": byRule(0.75, 0.03),
  "near the solver, with noise": byRule(0.93, 0.02),
};
export const EYES = { "eye, very blurred": byEye(0.2), "eye, blurred": byEye(0.08), "eye, good": byEye(0.03), "eye, sharp": byEye(0.01) };
const bets = (h) => /^bet/.test(h.slot);
/** Strong players with one leak, for what the test says stands out. */
const good = byRule(0.8, 0.03);
export const LEAKS = {
  "strong, calls too much": but(good, (h) => /^(blind|face)/.test(h.slot) && h.best === "fold" && h.sight.includes("call"), "call"),
  "strong, folds too much": but(good, (h) => /^(blind|face)/.test(h.slot) && h.slot.endsWith("hard") && h.best !== "fold", "fold"),
  "strong, never bluffs": but(good, (h) => bets(h) && h.slot.endsWith("go hard"), "check"),
  "strong, bets too much": but(good, (h) => bets(h) && h.slot.endsWith("hard"), "raise"),
};

/** One test of a player, `who` says which rule of thumb is theirs: [{slot, ok, did, hand}] in the order dealt, with no place twice. */
export function take(pool, play, seed, who = 0) {
  const r = rng(seed);
  for (let i = 0; i < 5; i++) r();
  const used = new Set();
  return layout(r).map((slot) => {
    const places = pool.by[slot];
    let l;
    for (let i = 0; i < 40; i++) {
      l = places[Math.floor(r() * places.length)];
      if (l[0].at.startsWith("pf|") || !used.has(l[0].at)) break;
    }
    used.add(l[0].at);
    let t = r() * l.reduce((a, h) => a + h.w, 0);
    const hand = l.find((h) => (t -= h.w) < 0) || l[0];
    hand.street = +!hand.at.startsWith("pf|");
    const did = play(hand, r, who);
    return { slot, did, ok: hand.cost[hand.kinds.indexOf(did)] < 0, hand };
  });
}
