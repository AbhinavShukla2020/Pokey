// Missed ideas and when they come back. Pure functions; practice.js keeps the documents (`cards/<id>`: {attempt, box, due, seen}).
import { kindOf, readAct } from "./model.js";
import { speaksTo } from "./patterns.js";

const DAY = 864e5;
/** Days until a missed idea comes back, one step further after each right answer. */
export const STEPS = [1, 3, 7, 16, 35];
const next = (box, now) => now + STEPS[box] * DAY - DAY / 6; // a little early, so the same hour next day counts

/**
 * A missed idea is kept for later, a known one moves along: {card: the document, null to delete it or undefined to leave things as they
 * are, say: "missed" | "unsure" | "kept" | "learned" | null}. A right answer the player was unsure of stays where it is, or comes
 * back once if it was new; one missed while feeling sure starts over whatever it scored.
 */
export function nextCard(was, a, score, now = Date.now()) {
  if (a.g === "slip") return { card: putOff(was, now), say: null }; // next to nothing lost: no mistake to come back to
  if (score < 60 || (score < 100 && (was || a.conf === "sure"))) return { card: { attempt: was?.attempt || a, box: 0, due: next(0, now), seen: (was?.seen || 0) + 1 }, say: "missed" };
  if (!was && a.conf === "unsure") return { card: { attempt: a, box: 1, due: next(1, now), seen: 1 }, say: "unsure" };
  if (!was || was.due > now) return { card: was || undefined, say: null };
  const box = (was.box || 0) + (a.conf === "unsure" ? 0 : 1);
  if (box >= STEPS.length) return { card: null, say: "learned" };
  return { card: { attempt: was.attempt, box, due: next(box, now), seen: (was.seen || 0) + 1 }, say: "kept" };
}

/**
 * A due idea whose answer was not graded (too close to call, or the solver is unsure there). It was neither known nor missed, so it stays as
 * well known as it was, and comes back when it would have after a right answer. Undefined when nothing changes.
 */
export const putOff = (was, now = Date.now()) => (was && !(was.due > now) ? { ...was, due: next(Math.min((was.box || 0) + 1, STEPS.length - 1), now) } : undefined);

/** What an idea is worth coming back for: what the mistake cost, in points and against the pot. */
const cost = (a) => {
  const points = { blunder: 1, mistake: 0.75, inaccuracy: 0.4 }[a.g] ?? 0.2;
  return points + (typeof a.l === "number" ? Math.min(1, a.l / Math.max(1, a.pot || 1)) : 0);
};
/**
 * The order in which due ideas come back. Players miss more than there is time to repeat, so the oldest first would fill the
 * day with small slips: ideas that belong to a weakness go first, then those that cost more, and waiting longer helps a little.
 * `found`: leaks.analyse(), or nothing.
 */
export function inOrder(cards, now = Date.now(), found = null) {
  const marks = [...(found?.leaks || []).map((l) => [l.id, 1.5]), ...(found?.signs || []).map((l) => [l.id, 0.7])];
  const worth = (c) => {
    const a = c.attempt;
    const acts = a.acts.map(readAct);
    const x = { ...a, s: a.s || 0, x: acts, kind: kindOf(acts[a.a]), lost: 1 };
    // Something already half learned is lost again if it is not repeated in time.
    return cost(a) + Math.max(0, ...marks.map(([id, w]) => (speaksTo(id, x) ? w : 0))) + 0.15 * Math.min(4, (now - (c.due || 0)) / (7 * DAY)) + 0.25 * Math.min(2, c.box || 0);
  };
  return cards.map((c) => [worth(c), c]).sort((a, b) => b[0] - a[0] || (a[1].due || 0) - (b[1].due || 0)).map((x) => x[1]);
}
