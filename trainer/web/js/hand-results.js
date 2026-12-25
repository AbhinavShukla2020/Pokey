// What the solver found out about the hands in My hands after the flop. A flop takes up to a minute, so it is worked out in the
// background, one hand at a time, goes on while the player looks at other pages, and is remembered: the short form with the
// player's data, the whole solution (for Study and the tutor) while the page is open.
//
//   follow(hand, key, hear)  the solve of this hand, going already or begun now: {solve, leave()}
//   adopt(solve)             gives another solve of the same hand what is known in full
//   forget(keys)             for hands that are deleted
import * as store from "./store.js";
import { SEATS, STREETS, grade } from "./model.js";
import { HandSolve } from "./hand-solve.js";

const RULES = 1; // goes up when hands are solved or graded another way
const FULL = 6; // hands kept with their whole solutions
/** Which charts an answer came from: after new ones the hand is worked out afresh. */
const charts = () => `${RULES}|${(globalThis.pokeyData?.tables || []).map((f) => String(f).slice(-24)).join(",")}`;
const idOf = (key) => "hs-" + key.replace(/[^\w-]/g, "");
const same = (hand) => JSON.stringify([hand.n, hand.hero, hand.cards, hand.board, hand.acts, hand.stacks.map((x) => Math.round(x * 100))]);
const full = new Map();

const r4 = (x) => (x === null || x === undefined ? null : Math.round(x * 1e4) / 1e4);
const EXTRA = ["exploit", "why", "rough", "bare", "spread", "players", "equity", "need", "doubt", "forced"];
/** A decision after the flop, short enough to keep and with all its words need. The grade is kept as it was given. */
export const short = (x) => ({
  at: x.at, from: x.from, i: x.chosen, g: x.g, pot: r4(x.d.pot), call: r4(x.d.toCall), acts: x.d.acts.map(({ t, to, allin }) => ({ t, ...(to !== undefined && { to: r4(to) }), ...(allin && { allin: true }) })),
  f: x.d.freq.map(r4), e: x.d.ev ? x.d.ev.map(r4) : null, ...(x.d.estimate && { est: 1 }), ...Object.fromEntries(EXTRA.filter((k) => x[k] !== undefined).map((k) => [k, typeof x[k] === "number" ? r4(x[k]) : x[k]])),
});
const fits = (y, x) => y && x.street > 0 && Array.isArray(y.acts) && y.acts.length > 0 && Array.isArray(y.f) && y.f.length === y.acts.length && (y.e === null || y.e?.length === y.acts.length) && y.f.every(Number.isFinite);
/** The answer again, without the solution behind it (`view` is null). */
function long(y, x, hand) {
  const d = { kind: "postflop", key: "hand|" + x.at, drill: "hand", title: `${SEATS[hand.n][hand.hero]}, ${STREETS[x.street].toLowerCase()}`, street: x.street, board: x.step.board, pot: y.pot, toCall: y.call, seats: x.step.seats, hero: x.step.hero, history: x.step.history, acts: y.acts, freq: y.f, ev: y.e, view: null, ...(y.est && { estimate: true }) };
  return { state: "done", d, from: y.from, chosen: y.i, g: y.i === null ? null : y.g || grade(d, y.i), kept: true, ...Object.fromEntries(EXTRA.filter((k) => y[k] !== undefined).map((k) => [k, y[k]])) };
}
function recall(solve, hand, key) {
  const doc = store.get("meta", idOf(key));
  if (doc?.kind !== "solved" || doc.v !== charts() || doc.of !== same(hand) || !Array.isArray(doc.spots)) return;
  for (const x of solve.spots) {
    const y = doc.spots.find((s) => s?.at === x.at);
    if (x.state === "wait" && fits(y, x)) Object.assign(x, long(y, x, hand));
  }
}
export function adopt(solve) {
  const known = full.get(same(solve.hand));
  if (known) for (const x of solve.spots) {
    const y = known.find((s) => s.at === x.at);
    if (y && x.state === "wait") Object.assign(x, y, { step: x.step });
  }
  return solve;
}

let job = null; // the hand being worked out
export function follow(hand, key, hear, opt) {
  if (job?.key !== key || job.of !== same(hand) || job.solve.gone) {
    job?.solve.stop();
    const me = (job = { key, of: same(hand), hear: null, solve: null });
    let saved = 0;
    const solve = (me.solve = adopt(new HandSolve(hand, () => {
      const done = solve.spots.filter((x) => x.street && x.state === "done");
      const whole = done.filter((x) => !x.kept);
      if (whole.length > saved) {
        saved = whole.length;
        full.delete(me.of);
        full.set(me.of, whole.map((x) => ({ ...x })));
        if (full.size > FULL) full.delete(full.keys().next().value);
        store.put("meta", idOf(key), { kind: "solved", v: charts(), of: me.of, spots: done.map(short) });
      }
      me.hear?.();
    }, opt)));
    recall(solve, hand, key);
  }
  const me = job;
  me.hear = hear;
  me.solve.behind = false;
  queueMicrotask(() => me.solve.run()); // the caller has its answer before it hears the first news
  return { solve: me.solve, leave: () => me.hear === hear && ((me.hear = null), (me.solve.behind = true)) };
}
export function forget(keys) {
  if (keys.includes(job?.key)) job.solve.stop(), (job = null);
  keys.forEach((k) => store.get("meta", idOf(k)) && store.remove("meta", idOf(k)));
}
