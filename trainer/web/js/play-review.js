// What a hand or a session against bots teaches: which decisions could be judged, what was right, and the one thing to take along. Words and
// choices only, no page. A decision that has no reliable answer (playbot.js, trust.js) is said to be not judged and never makes a lesson.
//
//   countOf(notes)     {n, judged, right, wrong, open, wait, lost}
//   verdictOf(c)       the sentence over a hand; luckOf(net, c) keeps the result apart from it
//   pickOf(notes)      the decision to learn from, or null
//   lessonOf(x)        its reason, what to remember, and what is different against low-stakes players (a judgement)
//   drillOf(x)         the drill for such a decision: {id, name} or null
//   sessionOf(s)       [title, text]: money and play apart
//   toKeep(hands)      hands of a session worth keeping; keepHands(hands) puts them into My hands
import { bb, sum } from "./util.js";
import { GRADES, counts, order } from "./model.js";
import { bigNow } from "./seats.js";
import { sizedFor } from "./size-mark.js";
import { lateBack, tsolverPre } from "./trust.js";
import { alive, inBB, token } from "./dealer.js";

const judged = (x) => x.state === "graded" && !x.hint && counts(x.grade);
const wrong = (x) => judged(x) && GRADES[x.grade].score < 100;
const s = (n, one, more = one + "s") => `${n} ${n === 1 ? one : more}`;

export function countOf(notes) {
  const j = notes.filter(judged);
  const bad = j.filter(wrong);
  const wait = notes.filter((x) => x.state === "wait").length;
  return { n: notes.length, judged: j.length, right: j.length - bad.length, wrong: bad.length, wait, open: notes.length - j.length - wait, lost: sum(j.map((x) => x.loss || 0)), unpriced: bad.some((x) => typeof x.loss !== "number") };
}

/** `cost` writes an amount in the player's unit. */
export function verdictOf(c, cost = (x) => `${x.toFixed(2)} bb`) {
  if (!c.n) return "You had no decision to make in this hand.";
  const more = c.wait ? ` The solver is still working on ${c.wait === 1 ? "one more" : `${c.wait} more`}.` : "";
  if (!c.judged) return c.wait ? "The solver is still working on this hand." : `${c.n === 1 ? "Your one decision" : `None of your ${c.n} decisions`} could ${c.n === 1 ? "not " : ""}be judged, so this hand says nothing about your play.`;
  const of = c.judged === c.n ? (c.n === 1 ? "Your one decision" : `All ${c.n} decisions could be judged.`) : `${c.judged} of your ${c.n} decisions could be judged.`;
  const said = c.judged === c.n && c.n === 1 ? (c.wrong ? `${of} was wrong` : `${of} was right`) : `${of} ${!c.wrong ? (c.judged === 1 ? "It was right" : `${c.judged === 2 ? "Both" : "All of them"} were right`) : c.wrong === c.judged ? (c.judged === 1 ? "It was wrong" : `${c.judged === 2 ? "Both" : "All of them"} were wrong`) : `${c.right} ${c.right === 1 ? "was" : "were"} right, ${c.wrong} wrong`}`;
  const price = !c.wrong ? "" : c.lost >= 0.005 ? ` and gave up about ${cost(c.lost)}${c.unpriced ? ", as far as the cost is known" : ""}` : "";
  return `${said}${price}.${more}`;
}
/** The result beside it: a pot won with a mistake, a pot lost without one. Empty where the two agree or nothing is judged. */
export function luckOf(net, c) {
  if (!c.judged || c.wait) return "";
  if (net > 0 && c.wrong) return "You won the pot anyway. That does not make it right.";
  if (net < -1.5 && !c.wrong) return c.open ? "You lost the pot, and nothing that could be judged was wrong." : "You lost the pot and played it well. Do the same next time.";
  return "";
}

/** The dearest mistake, or else the right decision that was hardest: the one where the solver's own choice was least one-sided, later streets first. */
export function pickOf(notes) {
  const bad = notes.filter(wrong).sort((a, b) => (b.loss || 0) - (a.loss || 0) || GRADES[a.grade].score - GRADES[b.grade].score)[0];
  return bad || notes.filter(judged).sort((a, b) => b.street - a.street || Math.max(...a.d.freq) - Math.max(...b.d.freq))[0] || null;
}

const lessons = new WeakMap();
/** {text, tip, low} or null when no reason could be worked out. Worked out once for each decision. */
export function lessonOf(x) {
  if (!judged(x)) return Promise.resolve(null);
  if (!lessons.has(x)) lessons.set(x, work(x).catch((e) => (console.warn("play", e), lessons.delete(x), null)));
  return lessons.get(x);
}
async function work(x) {
  const [{ why }, D, L] = await Promise.all([import("./why.js"), import("./drills.js"), import("./low-stakes.js")]);
  await D.rangeEquity(x.d);
  const w = why(x.d, x.i, sizedFor(x.d, x));
  const low = await L.meetLow(x.d).then(() => L.lowStakes(x.d, x.i)?.text || "", () => "");
  const text = w.plain?.text || w.lines?.[0] || "";
  return text ? { text, tip: w.plain?.tip ?? w.tip ?? "", low } : null;
}

/** The drills that fit such a decision, best first. */
export async function drillsFor(x) {
  const T = await import("./tutor-topics.js");
  // Behind a limper is another question than opening or defending, though nobody may have raised.
  const limped = !x.street && /^pf\|(?:f )*c\b/.test(x.d.key || "");
  return (limped ? T.topic("limpers") : T.topicOfSpot({ ...x.d, drill: null }))?.drills || [];
}
/** Practice for such a decision. Only drills that Practice offers now, so with the reliable spots alone there is none for pots of three. */
export async function drillOf(x) {
  const [l, L] = await Promise.all([drillsFor(x), import("./learn.js")]);
  const d = await L.drillFor(l);
  return d ? { id: d.id, name: d.name } : null;
}

/* ---------- eight seats ---------- */

/**
 * The charts are trained for six seats. With seven or eight the extra first seats play by a six-player chart, which is too loose for them: no decision
 * is judged in a hand where one of them came in, or where the player sits there. Once they have folded, what is left is a table of six (trust.js).
 */
export function earlySeat(h, hero, at) {
  if (h.n <= 6 || bigNow()) return false;
  const first = order(h.n).slice(0, h.n - 6);
  return first.includes(hero) || h.log.slice(0, at).some((e) => e.street === 0 && e.t !== "f" && first.includes(e.p));
}
export const EARLY = "Not judged: one of the first two seats is in this hand, and our charts know tables of six.";

/* ---------- the session ---------- */

/** How a session went, the money apart from the play. `t` are the totals of the table (play.js), k the luck of so many hands (playbot.luck). */
export function sessionOf(t, k, { gain = (x) => `${bb(x)} bb`, cost = gain } = {}) {
  const by = t.by || {};
  const off = (by.slip || 0) + (by.inaccuracy || 0) + (by.mistake || 0) + (by.blunder || 0);
  const right = t.graded - off;
  const money = [t.won > 0 ? "You won" : t.won < 0 ? "You lost" : "You broke even", t.won ? ` ${gain(Math.abs(t.won))}` : "", ` over ${s(t.hands, "hand")}. `,
    t.hands < 100 ? "Over so few hands that is nearly all luck, good or bad." : k && Math.abs(k.rate) <= k.swing ? "Luck alone moves a sample this size by more than that, so it proves nothing yet." : "That is more than luck alone usually explains."].join("");
  if (!t.graded) return { money, play: "None of your decisions could be judged, so this says nothing about how well you played." };
  const share = right / t.graded;
  const gave = t.evLost >= 0.05 ? ` The wrong ones gave up about ${cost(t.evLost)} where the cost is known.` : "";
  const few = t.graded < 20;
  const sum_ = few ? "Too few to say how well you play."
    : share >= 0.9 ? (t.won < 0 ? "You played well and lost. The result is no reason to change anything." : "That is good play.")
      : share >= 0.75 ? (t.won > 0 ? "Decent, and the win hides some mistakes." : "Decent, with mistakes worth working on.")
        : t.won > 0 ? "You won in spite of how you played. Do not take the result as proof." : "That is a lot of mistakes. Work on them before you play for more.";
  return { money, play: `${right} of ${s(t.graded, "judged decision")} ${right === 1 ? "was" : "were"} right.${gave} ${sum_}` };
}

/** Once for the whole session, and not on every hand: why some decisions have no grade. */
export const leftSay = (t) => `${s(t.ungraded, "decision")} got no grade. ${[t.rough && (tsolverPre() ? "Before the flop we grade opening raises from any seat but the small blind, the button and the big blind against one raise to 2.5 big blinds, and the raiser against a usual 3-bet from these two, with six or more players and 100 big blinds each. Elsewhere our charts are only a rough guide." : `Before the flop we grade opening raises from any seat but the small blind, and the big blind against one usual raise, with six or more players and about 100 big blinds each. Elsewhere our charts are only a rough guide.`), !(t.rough >= t.ungraded) && (lateBack() ? `${t.rough ? "After it, turns" : "Turns"}, rivers and many flops get no grade while we check those again.` : t.rough ? "For the rest we have no exact answer." : "We have no exact answer there.")].filter(Boolean).join(" ")}`;

/* ---------- My hands ---------- */

export const BOTS = "Against bots";
/** Hands with a mistake, the dearest first. [{no, g, net}] as in play.js. */
export const toKeep = (hands, most = 10) => hands.map((r) => ({ r, bad: r.g.notes.filter(wrong) })).filter((x) => x.bad.length)
  .sort((a, b) => sum(b.bad.map((x) => x.loss || 0)) - sum(a.bad.map((x) => x.loss || 0))).slice(0, most).map((x) => x.r);

/** A finished hand of the table in the form of My hands (toHistory in hand.js), in big blinds. */
export async function historyOf(g, when = Date.now()) {
  const { toHistory } = await import("./hand.js");
  const h = g.h;
  const show = h.result?.showdown ? Object.fromEntries(alive(h).filter((p) => p !== g.hero).map((p) => [p, h.holes[p]])) : {};
  const x = toHistory({ n: h.n, hero: g.hero, cards: h.holes[g.hero], stacks: h.start.map(inBB), sb: 0.5, bb: 1, cur: "", live: false, board: h.board, shown: show, notes: [], acts: h.log.map((e) => (e.allin && (e.t === "b" || e.t === "r") ? "a" : token(e))) }, { id: g.id, when });
  return { ...x, site: BOTS, net: Math.round(h.result.net[g.hero]) / 100 };
}
/** Keeps them, each once. {n: how many are in My hands now, keys} or {full} when there is no room. */
export async function keepHands(hands) {
  const [M, O] = await Promise.all([import("./handhistory.js"), import("./own-hands.js")]);
  const l = await Promise.all(hands.map((r) => historyOf(r.g)));
  const k = M.keepAll(l);
  const have = new Set(O.kept().map(O.keyOf));
  const keys = l.map(O.keyOf).filter((x) => have.has(x));
  return { n: keys.length, keys, full: k.full || k.lost };
}
