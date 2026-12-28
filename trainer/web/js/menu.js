// Which bet sizes a solution of a flop has to have been solved with before the app shows it or grades by it. The one place that says so.
//
// The player would rather have no answer than a poor one. Two kinds of flop solutions are poor:
//
// 1. Those with the simplified tree (`flop_sizes` in engine/src/lib.rs): one bet size on the turn and no raises after the flop. On 6 flops a
//    richer tree changed 7.4% of the right and wrong marks, against 1.6% for noise. They are told by the sizes a solution records
//    (`betting` in the head of a stored file and in the list of flops), never by where it came from. A file that records none is one of them.
// 2. Those of the device's own solver, with whatever sizes: see DEVICE below.
//
// Turns and rivers are solved exactly on the device, from the ranges a flop ends with. So what follows a poor flop is not used either.

/** Study's sizes until the player chooses others: three bets and a raise on every street, on stacks of any depth. All-in comes on top when it is near. */
export const MENU = Object.freeze({ flopBet: [0.33, 0.75, 1.3], flopRaise: [0.75], turnBet: [0.5, 1, 1.5], turnRaise: [0.75], riverBet: [0.33, 0.75, 1.3], riverRaise: [0.75] });

/** The sizes of a stored flop under the names a Tree uses, or null where the file does not say. */
export const recorded = (betting) => (Array.isArray(betting?.bet) && Array.isArray(betting.raise)
  ? Object.fromEntries(["flop", "turn", "river"].flatMap((s, i) => [[s + "Bet", betting.bet[i] || []], [s + "Raise", betting.raise[i] || []]])) : null);
/** Is a flop solved with these sizes a simplified one? It takes two bets on the turn, one on the river and a raise on both. */
export const simplified = (s) => !(s?.turnBet?.length > 1 && s.turnRaise?.length && s.riverBet?.length && s.riverRaise?.length);

/**
 * How a stored flop is graded (`graded` in model.js):
 *   Sizes are never graded: all bets of a hand are one play and all raises are one. The size is shown as a detail.
 *   Right: the hand's favourite play, and one made at least 15% of the time.
 *   No grade, neither right nor wrong: a play made less often than that which loses under this share of the pot, also when it loses next to nothing.
 *   Wrong: such a play when it loses more.
 * With a single bet size on the river the rule was found after the fact on 8 flops solved again with more river sizes. It then had to hold on 60 flops nobody had looked at; that test,
 * with its limits, was written down before them: bot/eval/auto-sizes-plan.md and size-check.mjs.
 * Flops with three sizes on every street keep it with a line of their own, THREE: against four sizes, on four flops, 2.09% of the marks turned with the line at 1%
 * and 1.17% at 1.5% (limit 1.5, fixed before; same plan, "Which rule the three-size files get").
 * Goes by the sizes in the file. No stored flop has two on the river, and none may ship before that is measured too (test/core/full-menu.test.mjs);
 * the sample flop of the tests says it has two, so that the words for graded sizes, which turns and rivers need, are still tried on it.
 */
export const ONE_RIVER = 0.01;
export const THREE = 0.015;
export const oneRiver = (s) => !(s?.riverBet?.length > 1);
export const closeUnder = (s) => (oneRiver(s) ? ONE_RIVER : s.riverBet.length > 2 ? THREE : 0);
/** Has the rule passed that test? Without it these flops can be looked at in Study, but nothing is graded by them and Practice does not deal them.
 *  It passed on Dec 27, 2026, on all 60 flops drawn for it, looked at once: 0.99% of the marks turned (limit 1.5), 0.19% by a large mistake (0.3). */
export const ONE_RIVER_PASSED = true;
export const ungraded = (s) => oneRiver(s) && !(globalThis.pokeyOneRiver ?? ONE_RIVER_PASSED); // tests look at both

/**
 * May a flop solved on the device be shown and graded by? Its solver (bot/src/live.rs) deals only some rivers and groups the hands on them, and
 * how exact it is it can only estimate. The rule was fixed before anything was measured: with the sizes of a stored flop, at most one point more
 * changed marks than when the exact solver repeats itself, and a true loss of at most 0.3% of the pot.
 * It misses that: on 8 flops 8.6% of the marks changed, against 1.3% for the repeat. Showing only the plays, without grades, was tried twice with rules
 * of their own (test/flops/typed-flops.json) and missed twice. Its own estimate can be badly wrong: on one flop it said 0.12% of the pot and the true
 * loss was 1.0%, on a line that it hardly ever takes itself. So nothing may rest on that figure.
 */
export const DEVICE = false;
export const deviceFlops = () => globalThis.pokeyDeviceFlops ?? DEVICE; // tests look at both
/** Said where a flop was asked for that is not stored. */
export const NOT_STORED = "This flop is not among the solved ones, and this device cannot solve a flop well enough to go by.";
export const OLD_FLOP = "This flop was solved with too few bet sizes to go by, so it is not used any more.";
export const GONE = "This flop is not among the solved ones any more.";
/** Said by a page that was open while a new version arrived, when a file of its own is no longer there. Errors about that have `newer: true`. */
export const NEWER = "There is a new version of Pokey. Load the page again to go on. Your answers so far are safe.";
/** An error whose words are for the player; `unsolved` tells it from a fault. */
export const noFlop = (text = NOT_STORED) => Object.assign(new Error(text), { unsolved: true });

/** A place in Study is kept as the choices that lead to it, by number. Are the bets on that way other ones by now? `was` and `now`: the line in words, as `sub` has it. */
export const otherBets = (was, now) => ((f) => f(was) !== f(now))((x) => String(String(x || "").match(/\b(?:bets|to) [\d.]*\d/g)));
