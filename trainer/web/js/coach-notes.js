// What a run of practice says about the player, and the few short notes the tutor keeps about it.
// Notes live in one small `meta` document, are written by the app (never by Claude), and the player can delete them.
import { day, sum } from "./util.js";
import { NOTES } from "./join.js";
import * as store from "./store.js";
import { settings } from "./settings.js";
import { tooClose } from "./close-opens.js";
import { habitSay, leanFact } from "./lean.js";
import { evOfRun, flatten, handKind } from "./leaks.js";
import { reasonFacts } from "./reasons.js";
import { onceOf, reasoning, reasoningFacts } from "./reasoning.js";
import { costOf, potOf } from "./patterns.js";
import { STREETS, attempt, counts, grade, isAggro, kindOf, readPreKey } from "./model.js";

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
/** Does a note rest on exceptions among the hands solved ahead (odd-hands.js), or on answers whose kind has lost its grade? The run it was made after is counted again without them, by the rule of remember(). The note itself stays as it is. */
export function restsOnOdd(note, sessions = store.all("sessions")) {
  const run = sessions.map((s) => [s, Math.max(0, ...(s.hands || []).map((a) => a.t || 0).filter((t) => t <= note.t))]).reduce((x, y) => (y[1] > x[1] ? y : x), [null, 0])[0];
  const [, id, street] = /^(.*?)(\d?)$/.exec(note.id);
  const wrong = flatten(run ? [run] : [], { all: true }).filter((h) => h.t <= note.t && h.score < 100 && (!street || h.s === +street) && `${!h.s ? "pre" : h.x.some((a) => a.t === "f") ? "facing" : "first"}-${kind(h.x[h.a])}` === id && kind(h.x[h.f.indexOf(Math.max(...h.f))]) !== kind(h.x[h.a]));
  const left = wrong.filter((h) => !h.od && !h.guess).length; // `guess`: its kind of decision has no grade any more (noLonger in guessed-answers.js)
  return left < wrong.length && left < 2;
}
/** For the first message of a chat: what the tutor may know about this player. */
export const noteLines = () => {
  const l = notes().filter((x) => !restsOnOdd(x)).slice(0, 6);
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

/* ---------- what a session cost, by idea ---------- */

/** The same wrong plays for the look back at one session: [what happened, why it costs]. By what would have been better, where that makes it another mistake. */
const LOOK = {
  "pre-f": ["folding hands that were worth playing", "A fold feels free. With a hand that earns money it is not."],
  "pre-c-f": ["calling before the flop with hands to let go", "Such a call looks cheap, but the hand gets into trouble more often than it gets paid."],
  "pre-c-raise": ["only calling before the flop where a raise was better", "A call wins nothing right away and leaves the lead to somebody else."],
  "pre-x": ["checking in the big blind where a raise was better", "A good hand wants money in the pot while the others are still in."],
  "pre-raise": ["raising hands that were not good enough for it", "A raise makes the pot big, and mostly the better hands stay in it."],
  "facing-f": ["giving up hands that should have stayed in", "You do not have to be ahead most of the time to stay in. A fold throws away everything the hand could still win."],
  "facing-c-f": ["calling bets that were better let go", "A call has to earn back what it costs by the end of the hand. These did not."],
  "facing-c-raise": ["only calling where a raise was better", "Just calling leaves the next move to them, with a hand that wanted to make it."],
  "facing-raise": ["raising where a raise was too much", "A raise makes the pot big, and mostly what beats you stays in it."],
  "first-x": ["checking hands that wanted to bet", "A check lets them see the next card, or your hand, for nothing."],
  "first-raise": ["betting hands that wanted to check", "A bet needs a worse hand that calls or a better one that folds. Without them it only builds the pot for somebody else."],
  size: ["the right play in the wrong size", "The size decides which hands stay in against you."],
};
/** Two ways to go wrong in one place: who does both has no lean to one side. [place, one side, the other] */
const SIDES = [["facing bets", "facing-f", "facing-c-f", "gave up too early", "stayed in too long"], ["with the choice to bet", "first-x", "first-raise", "held back", "bet too much"], ["before the flop", "pre-f", "pre-raise", "folded too much", "raised too much"]];
const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const mainOf = (d) => d.acts[d.freq.indexOf(Math.max(...d.freq))];
const wrongIn = (e) => {
  const [mine, best, place] = [kind(e.d.acts[e.i]), kind(mainOf(e.d)), placeOf(e.d)];
  return mine === best ? "size" : [`${place}-${mine}`, `${place}-${mine}-${best}`].find((k) => LOOK[k]) || null;
};
/** Reasons given before the answer was seen that the solver's data could judge. */
const judgedOf = (e) => (Array.isArray(e.a?.why?.r) && !e.a.why.late ? e.a.why.r.filter((r) => r && ["main", "minor", "wrong"].includes(r.v)) : []);
const price = (e) => costOf({ l: e.g.loss, s: e.d.street, g: e.g.grade });

/**
 * What cost most in a session, dearest first, at most two: [{id, reason: bool, text, truth, ask, n, of, lost: bb or null where a price is missing, es, wrong: how many of them were wrong plays, hand: the entry
 * that shows it, said: the wrong reason of that hand}], and `both`: a sentence for who went wrong in both directions. A wrong play belongs to the reason behind it when that was wrong, else to the
 * kind of play: never to both. Choices too close to call wrong are no mistakes and are left out.
 */
function ideasOf(list) {
  const by = new Map();
  const add = (id, x, e, r) => by.set(id, { ...x, id, es: [...(by.get(id)?.es || []), { e, r }] });
  const bad = (e) => e.g.score < 100 && !tooClose(e.d, e.i);
  for (const e of list) {
    const r = judgedOf(e).find((x) => x.v === "wrong" && onceOf(kindOf(e.d.acts[e.i]), x.i));
    if (r) {
      const { id, ...x } = onceOf(kindOf(e.d.acts[e.i]), r.i);
      add(id, { ...x, reason: true }, e, r);
    } else if (bad(e)) {
      const id = wrongIn(e);
      if (id) add(id, { reason: false, text: LOOK[id][0], truth: LOOK[id][1], ask: (SAY[id] || SAY[id.replace(/-\w+$/, "")])[1] }, e);
    }
  }
  const all = [...by.values()].map((x) => {
    const wrong = x.es.filter(({ e }) => bad(e));
    const cost = sum(wrong.map(({ e }) => price(e)));
    const dear = [...(wrong.length ? wrong : x.es)].sort((a, b) => price(b.e) - price(a.e) || a.e.g.score - b.e.g.score)[0];
    const place = x.id.split("-")[0];
    const of = x.reason ? list.filter((e) => judgedOf(e).some((r) => onceOf(kindOf(e.d.acts[e.i]), r.i)?.id === x.id)).length : list.filter((e) => (x.id === "size" ? isAggro(e.d.acts[e.i]) : placeOf(e.d) === place)).length;
    const first = x.id === "pre-f" && !(readPreKey(dear.e.d.key)?.line || ["r"]).some((t) => /^[ra]/.test(t));
    return { ...x, ...(first && { ask: "Before you fold with nobody in yet, count the players behind you. The fewer there are, the more hands are worth a raise." }), es: x.es.map(({ e }) => e), n: x.es.length, of, wrong: wrong.length, cost, points: sum(wrong.map(({ e }) => 100 - e.g.score)),
      lost: wrong.length && wrong.every(({ e }) => typeof e.g.loss === "number") ? cost : null, hand: dear.e, said: dear.r || null };
  }).sort((a, b) => b.cost - a.cost || b.points - a.points || b.n - a.n);
  // A reason that cost nothing yet is worth a word when it came twice. A second idea has to be more than one hand, and not small beside the first.
  const some = all.filter((x) => x.wrong || x.n > 1);
  const ideas = some.slice(0, 1).concat(some.slice(1).filter((x) => x.n > 1 && (x.cost >= some[0].cost / 3 || !x.wrong)).slice(0, 1));
  const n = (id) => list.filter((e) => bad(e) && wrongIn(e) === id).length;
  const side = SIDES.map(([where, a, b, x, y]) => ({ where, x, y, a: n(a), b: n(b) })).filter((s) => Math.min(s.a, s.b) >= 3 && Math.min(s.a, s.b) >= Math.max(s.a, s.b) / 2).sort((s, t) => t.a + t.b - s.a - s.b)[0];
  return { ideas, both: side ? `You went wrong in both directions ${side.where}: ${times(side.a)} you ${side.x}, ${times(side.b)} you ${side.y}. That is no lean to one side. You are missing what to go by.` : "" };
}
/** Is so much right more than somebody gets who picks blindly? In many spots two plays are fine, and praise for those would be worth nothing. */
function beatsGuessing(l) {
  const p = l.map((e) => {
    try {
      const g = e.d.acts.map((_, i) => grade(e.d, i)).filter(counts);
      return g.length ? g.filter((x) => x.score === 100).length / g.length : 1;
    } catch {
      return 1 / e.d.acts.length;
    }
  });
  return l.filter((e) => e.g.score === 100).length - sum(p) >= 2 * Math.sqrt(sum(p.map((x) => x * (1 - x)))) && sum(p) < 0.9 * l.length;
}
/** How much a session says, "" when it is long enough and the idea came often enough. */
export function howSure(r) {
  if (r.n < FEW) return `${r.n === 1 ? "That was one graded hand. It shows" : `Those were ${r.n} graded hands. They show`} what happened today, not how you play.`;
  if (r.good < r.n / 2) return "More than half of the answers were wrong, so this one idea is not the whole story.";
  if (r.ideas[0] && r.ideas[0].n < 4) return `${r.ideas[0].n === 1 ? "It was only one hand, so it may be chance." : "A few hands prove no habit yet."}`;
  return "";
}
/** Ten hands on an idea: {spec, say} or {drill}, or null where nothing sure can be dealt. `m`: drills.js. After the flop any seats, but the same street, the same question and the same kinds of hand. */
export function tenFor(idea, m) {
  const { d } = idea.hand;
  const own = () => ((x) => x && x.available !== false && x.id !== "mixed" ? { drill: x.id } : null)(m.drill(d.drill));
  if (d.multi || d.seats?.length < 2) return own();
  if (idea.id === "size") return d.street === 2 && m.drill("how-much")?.available !== false && m.drill("how-much") ? { drill: "how-much" } : own();
  const cap = (t) => t[0].toUpperCase() + t.slice(1);
  const orOf = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} or ${l.at(-1)}` : l[0]);
  const seatOf = (x) => x.seats[x.hero.seat].name;
  const same = idea.es.filter((e) => e.d.street === d.street && !e.d.multi && placeOf(e.d) === placeOf(d));
  const six = d.seats?.length > 6 ? { seats: d.seats.length } : {};
  const tries = [];
  if (d.street) {
    const street = STREETS[d.street].toLowerCase();
    const raised = (x) => (x.trail || []).filter((t) => t.a && t.street === x.street && isAggro(t.a)).length > 1;
    const facing = !(d.toCall > 0.001) ? "check" : raised(d) ? "raise" : "bet";
    const kinds = [...new Set(same.map((e) => handKind(e.a || attempt(e.d, e.i))))];
    const pot = potOf(flatten([{ start: 1, hands: [attempt(d, idea.hand.i)] }], { all: true })[0] || { s: d.street, x: d.acts });
    const what = `${facing === "check" ? "nobody has bet yet" : `facing a ${facing}`} on the ${street}`;
    const base = { street, facing, ...(["raised", "3bet", "4bet", "limped"].includes(pot) && { pot: [pot] }), ...six };
    if (kinds.length < 4) tries.push([{ ...base, hands: kinds }, `${cap(what)}, with ${orOf(kinds)}.`]);
    tries.push([base, `${cap(what)}, with all kinds of hands.`]);
  } else {
    const spotOf = (x) => ((l) => (l.includes("c") ? null : ["rfi", "vs_open", "vs_3bet"][l.filter((t) => /^[ra]/.test(t)).length]))(readPreKey(x.key)?.line || ["c"]);
    const spot = spotOf(d);
    const seats = [...new Set(same.filter((e) => spotOf(e.d) === spot).map((e) => seatOf(e.d)))];
    const what = { rfi: "nobody is in yet", vs_open: "somebody raised before you", vs_3bet: "you raised and got reraised" }[spot];
    if (spot) tries.push([{ street: "preflop", spots: [spot], hero: seats, ...six }, `You are ${orOf(seats)} and ${what}.`]);
  }
  for (const [x, say] of tries) {
    const v = m.validateSpec({ ...x, name: cap(idea.text), blurb: say });
    if (v?.ok && m.sureOf(v.spec) !== "none") return { spec: v.spec, say };
  }
  return own();
}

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
    if (e.g.score < 100 && SAY[id] && !e.d.odd) { // what is found here is kept as a note about the player: not from exceptions among the hands solved ahead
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
  }).filter((x) => !(lean && x.p === "first") && x.n >= 10 && x.ok / x.n >= 0.8 && beatsGuessing(list.filter((e) => placeOf(e.d) === x.p))).sort((a, b) => b.ok / b.n - a.ok / a.n || b.n - a.n).slice(0, 2).map((x) => `${NAMES[x.p]}: ${x.ok} of ${x.n} right.`);
  const thought = list.map((e) => judgedOf(e)).filter((l) => l.length);
  const named = thought.filter((l) => l.some((r) => r.v === "main") && !l.some((r) => r.v === "wrong")).length;
  if (thought.length >= 10 && named / thought.length >= 0.8) well.unshift(`Your thinking: in ${named} of ${thought.length} hands you named what really decides them.`);
  // Under a habit the only idea is that habit: it is not told again, but it can be practised (`same`).
  const same = habit && here.length ? ideasOf(here).ideas.find((x) => !x.reason) || null : null;
  if (same) same.most = ideasOf(list).ideas[0]?.id === same.id;
  const { ideas: found, both } = habit ? { ideas: [], both: "" } : ideasOf(list);
  const ideas = found.filter((x) => x.id !== (lean && (lean.act === "bet" ? "first-raise" : "first-x"))); // the screen says at its top how often they bet or check
  return { ideas, both, ...(same && { same }), n: list.length, good: list.filter((e) => e.g.score === 100).length, well, pattern, once: pattern?.n === 1, drills: pattern?.drill ? [pattern.drill] : [] };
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
  if (r.ideas?.length) out.push(`The player has just read under their score: ${r.both ? `"${r.both}" ` : ""}${r.ideas.map((x, k) => `"${k ? "Also" : x.wrong ? "What cost most" : "No play cost anything, but the thinking did"}: ${x.text}. ${x.truth} ${x.ask}"${x.reason ? " (from a reason they gave themselves)" : ""}`).join(" ")} Build on that, do not say it again and do not contradict it.`);
  if (r.well.length) out.push(`Right, over ten spots or more: ${r.well.join(" ")}`);
  if (r.n < FEW) out.push(`${r.n} graded spots are too few to prove a habit, good or bad.`);
  out.push(...reasonFacts(all.map((e) => e.a || {})));
  const wrong = all.filter((e) => e.g.score < 100).sort((a, b) => a.g.score - b.g.score).slice(0, 8);
  return [out, wrong];
}
