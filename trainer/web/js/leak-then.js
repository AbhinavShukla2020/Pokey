// Leaks then and now: is a proven leak larger, smaller or the same in the last weeks, and is that sure or too early to say.
//
//   thenNow(id, all, now)  -> {say: "smaller" | "larger" | "same" | "early", why: "now" | "before" | "unlike" | null, now: {n, o}, before: {n, o}, need}, or null
//   thenSay(leak, x)       -> {head, text, next}: in plain words, with one thing to do
//   thenLine(leak, all)    the paragraph for Progress and My hands, or null
//
// The test and its limits are those of gains() in tutor-plan.js, both ways round: the latest chances to go wrong this way against those before, like spots
// against like (compareSets in patterns.js). There are no others here. `all` comes from flatten() in leaks.js, so old answers count by the rules of today only.
import { h } from "./util.js";
import { chancesOf, gainOf } from "./patterns.js";
import { FAIR, GAIN } from "./tutor-plan.js";
import { OWN } from "./hand.js";

/** What "lately" means, in days. */
export const LATELY = 21;
const DAY = 864e5;

/**
 * Somebody who has played for two or three weeks has nothing from before the last three, and would be told "too early" for six weeks. Theirs is the later half of their chances
 * against the earlier half (at most 60, as everywhere), once there are enough for both sides. One cut by a fixed rule, so there is no picking of a lucky one.
 */
function halves(id, all, at) {
  const t = chancesOf(id, all);
  if (t.length < 2 * FAIR.n || t.filter((x) => x <= at).length >= FAIR.n) return null;
  return t[t.length - Math.min(60, Math.floor(t.length / 2)) - 1];
}

export function thenNow(id, all, now = Date.now()) {
  const at = now - LATELY * DAY;
  const half = halves(id, all, at);
  const g = gainOf(id, all, half ?? at);
  if (!g) return null;
  const out = (say, why = null) => ({ say, why, ...(half && { half: true }), now: g.now, before: g.before, z: g.z, need: Math.max(0, FAIR.n - g.now.n) });
  if (g.before.n < FAIR.n) return out("early", "before");
  if (g.now.n < FAIR.n) return out("early", "now");
  if (!(g.share >= FAIR.share)) return out("early", "unlike");
  return out(g.z >= GAIN ? "smaller" : g.z <= -GAIN ? "larger" : "same");
}

/**
 * On 48 simulated players who changed nothing, looked at every week from the fourth to the tenth: 42 had a proven leak, none of them was told of a change in 278 looks.
 */
/**
 * The player's own hands to compare with each other. One without a date belongs to neither side. Hands typed in from memory are the ones where something happened, imported
 * ones are all of them, so the two are never held against each other: the kind there is more of counts.
 */
export function comparable(all) {
  const dated = all.filter((h) => h.t > 1e11);
  const told = dated.filter((h) => String(h.own).startsWith(OWN));
  const read = dated.filter((h) => !String(h.own).startsWith(OWN));
  return told.length > read.length ? told : read;
}

const WEEKS = "the last three weeks";
const times = (x) => `${x.o} of ${x.n} times`;
/** `own`: about hands from the table, not from practice. */
export function thenSay(leak, x, { own = false } = {}) {
  const more = own ? "hands" : "answers";
  // Plain counts are shown only where they point the way the fair comparison does.
  const rate = (y) => y.o / Math.max(1, y.n);
  const agree = x.say === "same" || (x.say === "smaller" ? rate(x.now) < rate(x.before) : rate(x.now) > rate(x.before));
  const counts = x.half ? (agree ? `In your latest ${x.now.n} chances you went wrong this way ${x.now.o} times, in the ${x.before.n} before ${x.before.o} times.` : "This compares your latest spots of this kind with your first ones, on spots just as hard.") : agree ? `In ${WEEKS} you went wrong this way ${times(x.now)} when you could have${x.now.n >= 60 ? " (your latest 60 chances)" : ""}, before that ${times(x.before)}.` : `This compares ${WEEKS} with the time before, on spots just as hard.`;
  if (x.say === "smaller") return { head: "Smaller than before, and that is sure.", text: `${counts} That is more than luck explains. It is still a leak.`, next: "Keep the rule that got you here, and do not drop it when a hand looks like an exception." };
  if (x.say === "larger") return { head: "Larger than before, and that is sure.", text: `${counts} That is more than bad luck explains.`, next: own ? "Work on this one before the others." : "Work on this one before the others, a few spots a day." };
  if (x.say === "same") return { head: "No clear change.", text: `${counts} A gap like that can be luck, so call it neither better nor worse.`, next: "Say the rule to yourself every time this decision comes up." };
  if (x.why === "before") return { head: "Too early to say if it changes.", text: `Your ${more} hold ${x.before.n + x.now.n} of these decisions so far. A comparison takes ${2 * FAIR.n}, half of them early and half late.`, next: "Work on it now. With time the comparison comes by itself." };
  if (x.why === "now") return { head: "Too early to say if it changes.", text: `In ${WEEKS} you could go wrong this way only ${x.now.n === 1 ? "once" : `${x.now.n} times`}. It takes ${FAIR.n}.`, next: own ? `Bring more hands: ${x.need} more decisions of this kind are needed.` : `Practise this kind of spot: ${x.need} more are needed.` };
  return { head: "Too early to say if it changes.", text: `Your latest spots of this kind are too unlike the earlier ones to compare them fairly.`, next: "Keep practising it. More spots make the two times alike." };
}

export function thenLine(leak, all, o = {}) {
  const x = thenNow(leak.id, o.own ? comparable(all) : all, o.now);
  if (!x) return null;
  const s = thenSay(leak, x, o);
  return h("div.lt", { "data-say": x.say }, h("p", h("b", s.head), " ", s.text), h("p", h("b", "Next: "), s.next));
}
