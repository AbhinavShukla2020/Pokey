// What the words say where a whole kind of decision after the flop has no grades: told from the street and the bet, and by asking for the grade of every play.
import { model } from "./app.mjs";

/** Has no play here a grade? */
export const ungraded = (d) => !d.acts.some((_, i) => model.counts(model.grade(d, i)));
export const OFF_LATE = /^Our grades for (turns|rivers with no bet to answer|rivers facing a bet) are being checked again, so nothing is graded here\./;
export const OFF_FLOP = /^The flop in this pot gets no grades for now: our checks of it did not agree well enough\./;
export const offHere = (m, d) => ungraded(d) && (m[1] === "turns" ? d.street === 2 : d.street === 3 && /facing/.test(m[1]) === d.toCall > 0);
export const DOES_HERE = /^Our solution (folds|checks|calls|raises|bets) (\d+)% of the time with this hand\.$/;
export const doesHere = (m, t, d) => { const k = { folds: "fold", checks: "check", calls: "call" }[m[1]] || "raise"; return (ungraded(d) && model.kindOf(d.acts[model.mainOf(d)]) === k && Math.abs(100 * d.freq.reduce((s, x, j) => s + (model.kindOf(d.acts[j]) === k ? x : 0), 0) - +m[2]) < 1.01); };
