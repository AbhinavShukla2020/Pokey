// A run of practice that was left in the middle of a question: by another tab, the back button, a reload, or a phone that ended the app.
// Kept in the player's own store: the question, as an answer would be stored but without one, and which sessions the run's answers are
// in. Coming back brings the same question and the same count. The day's session has a place of its own, since its plan goes on anyway.
import { gradeAnswer, gradeStored } from "./size-mark.js";
import * as store from "./store.js";
import { inWords, tiedBy } from "./close-opens.js";
import { grade, GRADES, attempt, counts, readAct } from "./model.js";
import { UNGRADED, alone, goneGrade, lateGone, noLonger, several } from "./guessed-answers.js";
import { replay, withAnswer } from "./drills.js";

const LASTS = 24 * 3600000; // after a day it is no longer "where you were"
const at = (mode) => (mode === "daily" ? "practice-open-day" : "practice-open");
const KEPT = ["item", "card", "again", "hard", "proxy", "rough", "wide", "step", "picked", "turn", "before", "moved"]; // what replay() cannot know

/** Whether none of its plays has a grade: in a close hand one can be without while another has one. */
const noneGraded = (d) => d.acts.every((_, i) => noLonger(attempt(d, i)) || (!d.street && !counts(grade(d, i))));
/** Remember the run `o` ({mode, drill, everything, focus, since, date, title, count, streak, ids}) with the decision or range question on screen, or null between two. */
export function keepOpen(o, d) {
  const x = d?.kind === "question" ? d.d : d;
  // `off`: it had no grade when it was asked either, as a turn or river on which a hand is played to its end. That is no reason to take it away.
  const q = x && { a: attempt(x, 0), ...(noneGraded(x) && { off: true }), more: Object.fromEntries([...KEPT.filter((k) => d[k]).map((k) => [k, d[k]])]), ...(x !== d && { ask: { type: d.type, title: d.title, ask: d.ask, options: d.options, right: d.right, ok: d.ok, after: d.after, picks: d.picks, ...(d.hands && { hands: d.hands }) } }) };
  store.put("meta", at(o.mode), { kind: "open", v: 1, ...o, q: q || null, t: Date.now() });
}
export const dropOpen = (mode) => store.get("meta", at(mode)) && store.remove("meta", at(mode));
/** The run that was left, or null. */
export function openRun(mode) {
  const o = store.get("meta", at(mode));
  return o && o.v === 1 && Array.isArray(o.ids) && Date.now() - o.t < LASTS && (o.q || o.count) ? o : null;
}
/** The same question again. Null where the solver has no answer for it any more. */
export async function openQuestion(o, how) {
  const { a, ask, more, off } = o.q || {};
  // A spot that has lost its grade since is not asked. Two hands compared before the flop have a measure of their own (which-hand.js), and no answer here to be graded.
  const own = off || (ask?.type === "which" && !a?.s);
  if (!a || (!own && (alone(a) || several(a) || lateGone(a)))) return null; // a whole kind: known without solving it again
  const d = await replay(a, how).catch(() => null);
  if (d && !own && noneGraded(d)) return null; // not by `a` alone, which stands for its first choice
  if (!d || String(d.acts.map((x) => x.t)) !== String(a.acts.map((x) => x[0]))) return null; // other choices than the ones on screen then
  if (a.n) d.title = a.n;
  return ask ? { kind: "question", d, sig: d.sig, flop: d.flop, ...ask, ...more } : Object.assign(d, more);
}

/** The answers given before, as the trainer keeps its own. Their tables are not stored: whole(e) brings one back. */
export function earlier(o) {
  const docs = o.ids.map((id) => [id, store.get("sessions", id)]).filter(([, s]) => s);
  const all = docs.flatMap(([run, s]) => (s.hands || []).filter((a) => GRADES[a?.g] && Array.isArray(a.acts) && a.acts[a.a] && Array.isArray(a.f)).map((a) => ({
    a, i: a.a, run, old: true, bare: true, g: noLonger(a) ? goneGrade(a) : gradeStored(a) || (!counts(a.g) ? { ...UNGRADED, ...(tiedBy(a, a.a) && { tied: tiedBy(a, a.a) }) } : { grade: a.g, loss: a.l ?? null, share: null, score: GRADES[a.g].score, ...(a.cl && { close: true }) }),
    d: { key: a.k, drill: a.d, title: a.n, street: a.s || 0, board: a.b || [], pot: a.pot, acts: a.acts.map(readAct), freq: a.f.map((x) => x / 100), ev: a.e || null, hero: { seat: 0, cards: a.c }, seats: [{ name: a.p }], history: [] },
  })));
  for (const { d } of all) d.freq = inWords(d);
  const asked = docs.flatMap(([, s]) => (s.asks || []).map((t) => ({ t, i: t.a, right: !!t.ok, old: true, q: { title: t.n || "A question about a range", after: ["You missed this one before you left."] } })));
  return { all, asked };
}
export async function whole(e) {
  if (!e.bare) return e;
  const d = withAnswer(await replay(e.a), e.a);
  const i = d.did ?? Math.min(e.i, d.acts.length - 1);
  // As in the history: an old answer keeps its grade, and where today's numbers would give another one that is said.
  return Object.assign(e, { d, i, bare: false, since: d.then && gradeAnswer(d, i, { simple: e.a.sm }) });
}
