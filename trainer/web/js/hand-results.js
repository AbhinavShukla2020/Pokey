// What the solver found out about the hands in My hands after the flop. A turn takes some seconds, so it is worked out in the
// background, one hand at a time, goes on while the player looks at other pages, and is remembered: the short form with the
// player's data, the whole solution (for Study and the tutor) while the page is open.
//
//   follow(hand, key, hear)  the solve of this hand, going already or begun now: {solve, leave()}
//   adopt(solve)             gives another solve of the same hand what is known in full
//   forget(keys)             for hands that are deleted
//   known(hand, key)         the remembered answers after the flop: [spot], or null for a hand that was not worked out yet
//   again(list)              works out afresh the hands whose flop this device has solved since (flop-job.js)
//   catchUp(list, hear)      works out many hands, one behind the other; a hand that is opened goes first
import * as store from "./store.js";
import { SEATS, STREETS, counts, grade, isAggro, kindOf, margin, lateGrade, LATE_LINE, ledTurn, isLate } from "./model.js";
import { leadFromLine, shutLine, sizeHas, wrongFromLine } from "./menu.js";
import { HandSolve, unsure } from "./hand-solve.js";
import { name } from "./cards.js";
import { follow as steps } from "./hand.js";
import { inBB } from "./dealer.js";
import { sameRules } from "./join.js";
import { sizedFor, withFlopSize } from "./size-mark.js";

const RULES = 3; // goes up when hands are solved or graded another way
const FULL = 6; // hands kept with their whole solutions
/** Which charts an answer came from: after new ones the hand is worked out afresh. "t": a table of seven or eight, no longer judged by the charts for six. */
const charts = (n) => `${RULES}${n > 6 ? "t" : ""}|${(globalThis.pokeyData?.tables || []).map((f) => String(f).slice(-24)).join(",")}`;
const idOf = (key) => "hs-" + key.replace(/[^\w-]/g, "");
const same = (hand) => JSON.stringify([hand.n, hand.hero, hand.cards, hand.board, hand.acts, hand.stacks.map((x) => Math.round(x * 100))]);
const full = new Map();

const r4 = (x) => (x === null || x === undefined ? null : Math.round(x * 1e4) / 1e4);
const EXTRA = ["exploit", "why", "rough", "bare", "hint", "spread", "players", "equity", "need", "doubt", "forced", "said"];
/** A decision after the flop, short enough to keep and with all its words need. The grade is kept as it was given. */
export const short = (x) => ({
  at: x.at, from: x.from, i: x.chosen, g: x.g, pot: r4(x.d.pot), call: r4(x.d.toCall), acts: x.d.acts.map(({ t, to, allin }) => ({ t, ...(to !== undefined && { to: r4(to) }), ...(allin && { allin: true }) })),
  m: x.d.ev && !x.d.estimate ? r4(margin(x.d)) : null, f: x.d.freq.map(r4), e: x.d.ev ? x.d.ev.map(r4) : null, ...(x.d.estimate && { est: 1 }), ...Object.fromEntries(EXTRA.filter((k) => x[k] !== undefined).map((k) => [k, typeof x[k] === "number" ? r4(x[k]) : x[k]])),
});
const fits = (y, x) => y && x.street > 0 && Array.isArray(y.acts) && y.acts.length > 0 && Array.isArray(y.f) && y.f.length === y.acts.length && (y.e === null || y.e?.length === y.acts.length) && y.f.every(Number.isFinite);
/**
 * An answer kept before turns and rivers after a flop that is not stored lost their grades (HINT_SAY in model.js), or by a version of the app from before
 * that on another device: solved here, in a hand without an answer from a stored flop.
 */
const loose = (y, x, doc) => (!!y.hint && y.from !== "own") || (x.street > 1 && y.from === "solver" && !doc.spots.some((s) => s?.from === "library"));
const NONE = Object.freeze({ grade: "unsure", loss: null, share: null, score: 100 });
/** The line of the first player's first bet (LEAD in menu.js), or 0 for any other play. */
const leads = (y, hand) => (!y.call && y.acts[y.i]?.t === "b" ? leadFromLine(hand.acts.slice(0, hand.n).map(String), hand.hero) : 0);
/** The answer again, without the solution behind it (`view` is null). Its grade goes by the rules of today; what is stored stays as it is. */
function long(y, x, hand, doc) {
  // `lost`: called wrong in its time and without a grade today, so it counts neither way (own-hands.js).
  let fresh = false; // a turn or river graded before sizes had a rule of their own (bySize in model.js)
  if (loose(y, x, doc)) y = { ...y, hint: true, said: undefined, g: null };
  else if (x.street > 1 && y.from === "solver" && y.g) {
    const g = lateGrade(y.g, y.f, y.i, x.street, y.acts);
    if (g !== y.g) y = { ...y, g, said: undefined };
    // Kept since the line above went to 4% and more, but with the old reason: that the solution can be off by so much. `m`: where it can, that reason stays the true one.
    else if (g.near >= Math.max(LATE_LINE, y.m || 0) * y.pot && !g.ranges && !g.tied && !g.deep) y = { ...y, g: { ...g, ranges: "late" }, said: undefined };
    fresh = y.i !== null && counts(y.g) && !!y.e;
  }
  // The flop of a pot without grades (SHUT in menu.js).
  else if (x.street === 1 && y.from === "library" && shutLine(hand.acts.slice(0, steps(hand).steps.filter((q) => q.street === 0 && q.act).length).map(String), x.step.board.slice(0, 3).map(name).join(""))) y = { ...y, shut: true, g: null, said: undefined };
  // A flop graded before its pot, or the first player's first bet, had a line of its own (EARLY and LEAD in menu.js).
  else if (x.street === 1 && y.from === "library" && counts(y.g) && y.g.score < 100 && y.g.share < Math.max(wrongFromLine(hand.acts.slice(0, hand.n).map(String)), leads(y, hand)) && y.f.filter((_, j) => kindOf(y.acts[j]) === kindOf(y.acts[y.i])).reduce((a, b) => a + b, 0) < 0.15)
    y = { ...y, g: { grade: "unsure", loss: null, share: null, score: 100, near: y.g.loss, ranges: leads(y, hand) ? "lead" : true }, said: undefined };
  const led = x.street === 3 && x.step.seats.filter((s) => !s.folded).length === 2 && ledTurn(steps(hand).steps.slice(0, x.at).map((q) => q.act).filter(Boolean));
  if (led) y = { ...y, g: null, said: undefined }; // no grade on such a river any more
  const d = { ...(led && { led }), kind: "postflop", key: "hand|" + x.at, drill: "hand", title: `${SEATS[hand.n][hand.hero]}, ${STREETS[x.street].toLowerCase()}`, street: x.street, board: x.step.board, pot: y.pot, toCall: y.call, seats: x.step.seats, hero: x.step.hero, history: x.step.history, acts: y.acts, freq: y.f, ev: y.e, view: null, ...(y.est && { estimate: true }) };
  if (y.hint) d.hint = true;
  if (y.shut) d.shut = true;
  // And one whose size had a verdict that it has no more (FLOP_SIZES in trust.js): the play was right.
  const flopKey = `f:${hand.acts.slice(0, hand.n).join("-")}:100:`;
  if (x.street === 1 && y.g?.size && !sizeHas(flopKey, y.g.size.mark)) y = { ...y, g: { grade: "best", loss: 0, share: 0, score: 100 }, said: undefined };
  // A flop bet kept before the size had a verdict here as in Practice.
  if (x.street === 1 && y.from === "library" && y.g && !y.g.size && y.m) {
    const g = withFlopSize({ ...d, stored: flopKey, view: { close: y.m } }, y.i, y.g, inBB(x.step.act?.to ?? 0));
    if (g !== y.g) y = { ...y, g, said: undefined };
  }
  if (fresh && y.g && isAggro(d.acts[y.i])) { const g = grade(d, y.i); const [was, now] = [y.g.score === 100, !counts(g) ? "open" : g.score === 100];
    if (now === "open") y = { ...y, g: { ...g, ...(!was && { lost: true }) }, said: undefined };
    else if (now && !was) y = { ...y, g: { ...NONE, lost: true }, said: undefined };
    else if (g.wrongSize && !was) y = { ...y, g: { ...y.g, wrongSize: true } }; }
  // A turn or river graded before its part lost the grades (LATE_PARTS in trust.js), wherever its solution came from.
  if (counts(y.g) && isLate(d)) y = { ...y, g: null, said: undefined };
  return { state: "done", d, from: y.from, chosen: y.i, g: y.i === null ? null : y.g || ((g) => (counts(g) ? NONE : g))(grade(d, y.i)), kept: true, ...Object.fromEntries(EXTRA.filter((k) => y[k] !== undefined).map((k) => [k, y[k]])) };
}
const kept = (hand, key) => ((doc) => (doc?.kind === "solved" && sameRules(doc.v, charts(hand.n)) && doc.of === same(hand) && Array.isArray(doc.spots) ? doc : null))(store.get("meta", idOf(key)));
function recall(solve, hand, key) {
  const doc = kept(hand, key);
  if (doc) for (const x of solve.spots) {
    const y = doc.spots.find((s) => s?.at === x.at);
    if (x.state === "wait" && fits(y, x)) Object.assign(x, long(y, x, hand, doc));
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

/** `over` on the list: nothing is left to find out. `m` on a spot is how far its solution can have been off, as a share of the pot. */
export function known(hand, key) {
  const doc = kept(hand, key);
  if (!doc) return null;
  const all = steps(hand).steps;
  const out = doc.spots.flatMap((y) => {
    const x = y && { at: y.at, street: all[y.at]?.street, step: all[y.at] };
    return x?.street && fits(y, x) ? [{ ...x, ...long(y, x, hand, doc), m: y.m ?? null }] : [];
  });
  return Object.assign(out, { over: !!doc.over });
}

/**
 * The reason for a graded answer in a coach's words, as under an answer in Practice, kept as `said`: {text, tip}, and what the story
 * of the whole hand needs of this decision (hand-line.js): `about`, and `low` where the note on low-stakes players says something else than the solver. It is read out of the
 * whole solution, so it is worked out while that is there. Nothing is said where plain.js cannot prove it, or about an estimate.
 */
export async function reason(d, i, g = null) {
  const [{ rangeEquity }, { plain }] = await Promise.all([import("./drills.js"), import("./plain.js")]);
  await rangeEquity(d);
  const p = plain(d, i, sizedFor(d, g));
  if (!p) return p;
  const [about, low] = await import("./hand-line.js").then((m) => Promise.all([m.gist(d, i), m.noteFor(d, i)])).catch(() => [null, null]);
  return { text: p.text, tip: p.tip, ...(about && { about: { ...about, beats: r4(about.beats), made: r4(about.made) } }), ...(low && { low }) };
}
const speaks = (x) => x.street > 0 && x.state === "done" && !x.kept && x.said === undefined && x.g && counts(x.g) && !unsure(x);

let job = null; // the hand being worked out
function begin(hand, key, opt) {
  job?.solve.stop();
  const me = (job = { key, of: same(hand), hand, opt, hear: null, solve: null });
  let saved = "";
  const save = () => {
    if (me.gone) return; // the hand was deleted
    const done = solve.spots.filter((x) => x.street && x.state === "done");
    const whole = done.filter((x) => !x.kept);
    const over = (me.over ||= !!solve.over && !solve.gone);
    const now = JSON.stringify([whole.map((x) => [x.at, !!x.said]), over]);
    if (now === saved || (!whole.length && (!over || kept(hand, key)?.over))) return;
    saved = now;
    if (whole.length) {
      full.delete(me.of);
      full.set(me.of, whole.map(({ thinking, ...x }) => ({ ...x, said: thinking ? undefined : x.said })));
      if (full.size > FULL) full.delete(full.keys().next().value);
    }
    store.put("meta", idOf(key), { kind: "solved", v: charts(me.hand?.n), of: me.of, ...(over && { over }), spots: done.map(short) });
  };
  let last = Promise.resolve();
  const solve = (me.solve = adopt(new HandSolve(hand, () => {
    for (const x of solve.spots.filter(speaks)) {
      x.said = null; // asked once
      x.thinking = true;
      last = last.then(() => reason(x.d, x.chosen, x.g)).then((p) => (x.said = p), () => {}).then(() => {
        delete x.thinking;
        save();
        if (job === me) me.hear?.();
      });
    }
    save();
    me.hear?.();
  }, opt)));
  recall(solve, hand, key);
  me.run = () => solve.run().then(() => last);
  return me;
}
export function follow(hand, key, hear, opt) {
  if (job?.key !== key || job.of !== same(hand) || job.solve.gone) {
    if (line && job && line.now === job && !job.solve.over) line.list.unshift(job); // the one that has to wait comes next
    begin(hand, key, opt);
  }
  const me = job;
  me.hear = hear;
  me.solve.behind = false;
  queueMicrotask(() => me.run().then(() => job === me && next())); // the caller has its answer before it hears the first news
  return { solve: me.solve, leave: () => me.hear === hear && ((me.hear = null), (me.solve.behind = true)) };
}

let line = null; // hands waiting for their turn: {list: [{hand, key, opt}], now, hear}
/** list: [{hand, key}]. hear() is called after each; `left()` hands to go, 0 when done. Anything else that needs the solver goes first. */
export function catchUp(list, hear, opt) {
  line = { list: list.map((x) => ({ opt, ...x })), now: null, hear };
  if (!job || job.solve.over || job.solve.gone) next();
}
export const again = (list, opt) => {
  const more = list.filter((x) => x.key !== job?.key || job.solve.over).map((x) => ({ opt, ...x, fresh: true }));
  if (more.length) catchUp([...(line?.list || []), ...more], line?.hear);
};
/** follow() for a hand that is open while its flop comes in: worked out afresh. */
export function refresh(hand, key, hear, opt) {
  if (job?.key === key) job.solve.stop();
  return follow(hand, key, hear, opt);
}
export const catching = () => (line ? { left: line.list.length + (line.now ? 1 : 0), busy: line.now?.solve.busy || "", listen: (f) => line && (line.hear = f) } : null);
export function stopCatching() {
  if (line?.now && job === line.now && !job.hear) job.solve.stop(), (job = null);
  line = null;
}
function next() {
  if (!line) return;
  const { hear } = line;
  const x = line.list.shift();
  line.now = null;
  if (!x) return (line = null), void hear?.();
  if (!x.fresh && kept(x.hand, x.key)?.over) return void queueMicrotask(next);
  const me = (line.now = begin(x.hand, x.key, x.opt));
  me.solve.behind = true;
  hear?.();
  me.run().then(() => job === me && next());
}
export function forget(keys) {
  if (keys.includes(job?.key)) job.solve.stop(), (job.gone = true), (job = null);
  if (line) (line.list = line.list.filter((x) => !keys.includes(x.key))), !job && next();
  keys.forEach((k) => store.get("meta", idOf(k)) && store.remove("meta", idOf(k)));
}
