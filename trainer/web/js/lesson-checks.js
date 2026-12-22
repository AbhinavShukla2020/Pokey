// Proven lessons come back for a short check after some weeks, so that what was learned stays. Pure functions.
//
// A lesson proven once is asked again after three weeks, then after seven more, then after sixteen more; then it is kept for good.
// A check that goes wrong brings it back a week later and starts over. The proof itself is never taken away.
// One a day at the most, however many are due: whoever proved ten lessons in one weekend gets them back one by one.
//
// Kept in `meta/lessons` with the proof, all optional: mastery[id] = {at, right, of, box: checks passed in a row, seen: time of the last check, miss: 1 if it went wrong}
import { day } from "./util.js";

const DAY = 864e5;
export const CHECK = { of: 4, pass: 3 };
const WAIT = [21, 49, 112];
const AGAIN = 7;
const num = (v) => typeof v === "number" && Number.isFinite(v);

/** When a proven lesson is asked again, or null when it is not any more (or the note is not readable). */
export function dueAt(m) {
  if (!m || !num(m.at)) return null;
  const box = num(m.box) ? m.box : 0;
  if (m.miss) return Math.max(m.at, m.seen || 0) + AGAIN * DAY;
  return box >= WAIT.length ? null : Math.max(m.at, m.seen || 0) + WAIT[box] * DAY;
}
/**
 * The one lesson to check today, or null: {id, m, waited: days since it was last shown, missed}. The one waiting longest goes first; one that went
 * wrong last time goes before the others. `has(id)`: whether the lesson exists and has questions.
 */
export function dueCheck(mastery, has = () => true, now = Date.now()) {
  const all = Object.entries(mastery || {}).filter(([id, m]) => m && has(id));
  if (all.some(([, m]) => num(m.seen) && day(m.seen) === day(now))) return null;
  const due = all.map(([id, m]) => ({ id, m, at: dueAt(m) })).filter((x) => x.at !== null && x.at <= now).sort((a, b) => (b.m.miss || 0) - (a.m.miss || 0) || a.at - b.at || (a.id < b.id ? -1 : 1))[0];
  return due ? { id: due.id, m: due.m, waited: Math.round((now - Math.max(due.m.at, due.m.seen || 0)) / DAY), missed: !!due.m.miss } : null;
}
/** The note after a check of CHECK.of questions. */
export function checked(m, right, now = Date.now()) {
  const { miss, ...rest } = m;
  return right >= CHECK.pass ? { ...rest, box: (m.box || 0) + 1, seen: now } : { ...rest, box: 0, seen: now, miss: 1 };
}
/** The note after a full proof, the first or another round. A round that was due counts as a check. */
export function proved(m, right, of, now = Date.now()) {
  const { miss, ...rest } = m || {};
  const due = m && dueAt(m);
  return { ...rest, at: now, right: Math.max(right, m?.right || 0), of, ...(due && due <= now && !miss && { box: (m.box || 0) + 1 }) };
}
/** Of two notes on one lesson, from two devices, the one that knows more. */
export const later = (a, b) => (!a ? b : !b ? a : Math.max(b.at || 0, b.seen || 0) > Math.max(a.at || 0, a.seen || 0) ? b : a);

/** When it is asked again, in words. */
export function againSay(m, now = Date.now()) {
  const at = dueAt(m);
  if (at === null) return "It has held for months, so it is yours. It will not be asked again.";
  const d = Math.max(1, Math.round((at - now) / DAY));
  return d < 14 ? `It comes back in ${d} day${d === 1 ? "" : "s"}.` : `It comes back in about ${Math.round(d / 7)} weeks.`;
}
