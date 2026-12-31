// What a run of practice says about the player, and the few short notes the tutor keeps about it.
// Notes live in one small `meta` document, are written by the app (never by Claude), and the player can delete them.
import { day, sum } from "./util.js";
import { NOTES } from "./join.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { tooClose } from "./close-opens.js";
import { habitSay, leanFact } from "./lean.js";
import { evOfRun, flatten } from "./leaks.js";
import { reasonFacts } from "./reasons.js";
import { reasoning, reasoningFacts } from "./reasoning.js";
import { STREETS, counts, isAggro } from "./model.js";

const DOC = "coach-notes";
/** Fewer spots than this say nothing about how somebody plays. */
export const FEW = 20;

/** [{id, t, n, of, text, drill}] newest first. Anything odd in storage is skipped. */
export const notes = () => (Array.isArray(store.get("meta", DOC)?.list) ? store.get("meta", DOC).list : []).filter((x) => x && typeof x.text === "string" && x.text.length < 300 && x.id);
// `dropped` {id: t}: what the player deleted, so that it does not come back from another device.
const write = (list, dropped = store.get("meta", DOC)?.dropped || {}) => store.put("meta", DOC, { kind: "coach-notes", list: list.slice(0, NOTES), dropped });
const drop = (ids) => write(notes().filter((x) => !ids.includes(x.id)), { ...store.get("meta", DOC)?.dropped, ...Object.fromEntries(ids.map((id) => [id, Date.now()])) });
export const dropNote = (id) => drop([id]);
export const dropNotes = () => drop(notes().map((x) => x.id));
/** For the first message of a chat: what the tutor may know about this player. */
export const noteLines = () => {
  const l = notes().slice(0, 6);
  const first = settings().socratic ? ["The player likes to be asked first. When they bring a decision or a hand, open with one short question that leads to the point (who has more strong hands here, what are they getting paid by), then stop and wait. React to their reply before explaining. Skip this for plain factual questions, when they already answered one, or when the app asks for an explanation."] : [];
  // Only what is proven about the player's reasoning: the rest stands in my_results.
  const r = reasoning(flatten(store.all("sessions")));
  return [...first, ...(r.lead ? reasoningFacts(r).slice(0, 2) : []), ...(l.length ? [`Notes from this player's earlier practice, to mention only where they bear on the question: ${l.map((x) => `${x.text} (${day(x.t)})`).join("; ")}.`] : [])];
};

const placeOf = (d) => (!d.street ? "pre" : d.toCall > 0.001 ? "facing" : "first");
const kind = (a) => (isAggro(a) ? "raise" : a.t);
const SAY = {
  "pre-f": ["folding hands worth playing before the flop", "Before folding, ask who raised and what the price is."],
  "pre-c": ["calling before the flop where the solver folds or raises", "If a call feels comfortable, check whether raising or folding would be cleaner."],
  "pre-x": ["checking your option where the solver raises", "In the big blind against limpers, raise your good hands."],
  "pre-raise": ["raising too many hands before the flop", "Count the players behind you before you open or reraise."],
  "facing-f": ["folding too much against bets", "Work out the price before you look at how weak your hand feels."],
  "facing-c": ["calling bets you could let go or raise", "Name the worse hands that would bet like this before you call."],
  "facing-raise": ["raising bets that are better called or folded", "Before you raise, ask which worse hands stay in."],
  "first-x": ["checking hands the solver bets", "When you check a good hand, have a reason: which worse hands does it keep in?"],
  "first-raise": ["betting hands the solver checks", "Before you bet, name a worse hand that calls or a better one that folds."],
  size: ["picking the wrong size", "Settle what the bet is for first, then the size."],
};

/**
 * Look back at a run. all: [{d, i, g}]. Returns
 * {n, good, well: [string], pattern: {id, text, fix, n, of, drill, street, lost: bb where the price is known} | null, once: bool, drills: [id]}
 * `lean` (lean.js): betting or checking far more than the solver. Then choosing whether to bet is not told as something that went well.
 * `habit`: {act, street, free} of habitOf(), or what leanOf() found, already said above it. Then the pattern is that one or none: two different "biggest problems" on one screen help nobody.
 */
export function review(all, lean = null, habit = null) {
  const list = all.filter((e) => !e.d.rough && !e.d.proxy && counts(e.g));
  const by = new Map();
  for (const e of list) {
    const best = e.d.acts[e.d.freq.indexOf(Math.max(...e.d.freq))];
    const mine = e.d.acts[e.i];
    const place = placeOf(e.d);
    const id = kind(best) === kind(mine) ? "size" : `${place}-${kind(mine)}`;
    if (e.g.score < 100 && SAY[id]) {
      const x = by.get(id) || { id, es: [], cost: 0, lost: 0 };
      x.es.push(e);
      x.cost += 100 - e.g.score;
      x.lost += e.g.loss || 0;
      by.set(id, x);
    }
  }
  // What it cost comes first. Grade points count two small slips for more than one that lost four times as much; they decide only where no price is known.
  const said = habit && by.get(`${habit.free === false ? "facing" : "first"}-${{ bet: "raise", check: "x", call: "c", fold: "f" }[habit.act]}`);
  const here = said && habit.street ? said.es.filter((e) => e.d.street === habit.street) : said?.es || [];
  const worst = habit ? here.length > 0 && { ...said, es: here, lost: sum(here.map((e) => e.g.loss || 0)) } : [...by.values()].sort((a, b) => b.lost - a.lost || b.cost - a.cost)[0];
  let pattern = null;
  if (worst) {
    const place = worst.id.split("-")[0];
    const streets = [...new Set(worst.es.map((e) => e.d.street))];
    const where = place !== "pre" && streets.length === 1 && streets[0] ? ` on the ${STREETS[streets[0]].toLowerCase()}` : "";
    // Where the words name one street, only the spots of that street are counted.
    const of = list.filter((e) => (worst.id === "size" ? isAggro(e.d.acts[e.i]) : placeOf(e.d) === place) && (!where || e.d.street === streets[0])).length;
    const count = new Map();
    worst.es.forEach((e) => count.set(e.d.drill, (count.get(e.d.drill) || 0) + 1));
    pattern = { id: worst.id, text: SAY[worst.id][0] + where, fix: SAY[worst.id][1], lost: worst.lost, n: worst.es.length, near: worst.es.filter((e) => tooClose(e.d, e.i)).length, of, street: streets.length === 1 ? streets[0] : null, drill: [...count].sort((a, b) => b[1] - a[1])[0][0] };
  }
  // What was right, best first, and only where there are enough spots to say so.
  const NAMES = { pre: "Preflop decisions", facing: "Facing bets", first: "Choosing whether to bet" };
  const well = Object.keys(NAMES).map((p) => {
    const l = list.filter((e) => placeOf(e.d) === p);
    return { p, n: l.length, ok: l.filter((e) => e.g.score === 100).length };
  }).filter((x) => !(lean && x.p === "first") && x.n >= 10 && x.ok / x.n >= 0.8).sort((a, b) => b.ok / b.n - a.ok / a.n || b.n - a.n).slice(0, 2).map((x) => `${NAMES[x.p]}: ${x.ok} of ${x.n} right.`);
  const hard = list.filter((e) => e.g.score === 100 && !(lean && placeOf(e.d) === "first") && Math.max(...e.d.freq) < 0.75).length;
  if (well.length < 2 && hard >= 5) well.push(`${hard} close spots played as the solver plays them.`);
  return { n: list.length, good: list.filter((e) => e.g.score === 100).length, well, pattern, once: pattern?.n === 1, drills: pattern?.drill ? [pattern.drill] : [] };
}

/** Keep the pattern of a run for later chats, once it showed up more than once. The same pattern updates its note. */
export function remember(r, now = Date.now()) {
  const p = r.pattern;
  if (!p || p.n - (p.near || 0) < 2 || r.n < 5) return false; // choices that were too close to call prove no habit
  const id = p.id + (p.street ?? "");
  const text = `${p.text[0].toUpperCase()}${p.text.slice(1)}: ${p.n} of ${p.of} spots in one run`;
  write([{ id, t: now, text, drill: p.drill }, ...notes().filter((x) => x.id !== id)]);
  return true;
}
/** What has to be said with a pattern when some of it was too close to call wrong; "" for most. */
export const nearWords = (p) => (!p?.near ? "" : p.near === p.n ? ` ${p.n === 1 ? "It was" : "All of them were"} too close to call wrong, so nothing is proven by it.` : ` ${p.near} of them ${p.near === 1 ? "was" : "were"} too close to call wrong.`);
/** The run in lines for Claude. */
export function runFacts(all, r, lean = null, habit = null) {
  all = all.filter((e) => counts(e.g)); // where the solver itself is in doubt there is nothing to say about the player
  const lost = evOfRun(all).evLost;
  const out = [`A practice run of ${all.length} spots has just ended: ${all.filter((e) => e.g.score === 100).length} answers were the solver's own play${lost > 0.005 ? `, and the postflop answers gave up ${lost.toFixed(2)} bb in total` : ""}.`];
  if (lean) out.push(leanFact(lean));
  if (habit?.at) out.push(`The app put this habit above the score: ${habitSay(habit).head.split(";")[0]}. ${habitSay(habit).count} ${habit.at.length} of these answers were surely wrong. Start with it, not with another mistake.`);
  if (r.pattern) out.push(`${r.pattern.near === r.pattern.n ? "What went against the solver most, by the app's count, and no problem yet" : r.pattern.lost > 0.005 ? `Biggest problem, the pattern that gave up most (${r.pattern.lost.toFixed(2)} bb where the cost is known)` : "Biggest problem, by how badly it was graded; what it cost is not known"}: ${r.pattern.text} (${r.pattern.n} of ${r.pattern.of} spots).${nearWords(r.pattern)}${r.once ? " That is a single hand, so it may be chance." : ""}`);
  if (r.well.length) out.push(`Right, over ten spots or more: ${r.well.join(" ")}`);
  if (r.n < FEW) out.push(`${r.n} graded spots are too few to prove a habit, good or bad.`);
  out.push(...reasonFacts(all.map((e) => e.a || {})));
  const wrong = all.filter((e) => e.g.score < 100).sort((a, b) => a.g.score - b.g.score).slice(0, 8);
  return [out, wrong];
}
