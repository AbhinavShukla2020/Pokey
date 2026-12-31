// A hand played from the flop to the river, and what can be learnt from the whole of it. No page.
//
//   goesOn(d, i)      how the hand goes on after the answer i: {i} as played; {i, instead: true} with another play, because nothing after the player's own
//                     could be graded; or null when it ends there
//   storyOf(answers)  what each decision of the hand was about, from the solutions (async)
//   lessonOf(story)   one lesson about the whole hand: {id, head, text, rule}
//
// The solver hardly studies what follows a play it almost never makes (RARE in model.js), so every later street of such a hand used to end "Uncertain": of 27 turns
// and rivers played by somebody who answers at random, 14 had no grade. The answer itself keeps its grade. Only what comes after it is dealt from a play that
// the solver does make, and the button says which.
import { counts, grade, isAggro, kindOf, mainOf, RARE, STREETS } from "./model.js";
import { COMBOS, read } from "./cards.js";
import { because, meet } from "./because.js";
import { own } from "./plain.js";

/** Plays that keep a hand going. */
const stays = (d, j) => !["fold", "show"].includes(d.view.next(j));
const amount = (d, j) => d.acts[j].to || 0;

export function goesOn(d, i) {
  const v = d.view;
  if (!v?.next || !v.mix || !(d.street > 0)) return { i };
  if (v.next(i) === "fold") return null;
  if (v.mix[i] >= RARE || v.next(i) === "show") return { i };
  const usual = d.acts.map((_, j) => j).filter((j) => j !== i && v.mix[j] >= RARE);
  // The same play in another size comes first, the nearest one.
  const near = usual.filter((j) => isAggro(d.acts[j]) && isAggro(d.acts[i]) && stays(d, j)).sort((a, b) => Math.abs(Math.log(amount(d, a) / amount(d, i))) - Math.abs(Math.log(amount(d, b) / amount(d, i))));
  if (near.length) return { i: near[0], instead: true };
  // On the river nothing much comes after it any more: the hand is played out as it was meant.
  if (d.street === 3) return { i };
  // Else the quiet play, or a bet where the solver nearly always bets. A hand that should have been folded goes on with the call.
  const quiet = usual.filter((j) => stays(d, j)).sort((a, b) => isAggro(d.acts[a]) - isAggro(d.acts[b]) || v.mix[b] - v.mix[a]);
  return quiet.length ? { i: quiet[0], instead: true } : null;
}

/* ---------- the whole hand ---------- */

/** From these on something is said. `turn`: how much the share of hands beaten has to change to be a story; `made`: the same for what the other player holds; `small`: a loss under this share of the pot is a slip. */
export const SAY = { turn: 0.15, made: 0.08, small: 0.025 };
const PART = [[0.85, "almost all"], [0.62, "most"], [0.44, "about half"], [0.29, "about a third"], [0.2, "about a quarter"], [0.12, "few"], [0, "almost none"]];
export const part = (x) => PART.find(([v]) => x >= v)[1];
const RANK = { fold: 0, check: 0, call: 1, raise: 2 };
const paired = (reach, board) => {
  let [t, m] = [0, 0];
  reach.forEach((w, c) => {
    if (!(w > 0)) return;
    t += w;
    if (read(COMBOS[c], board).group >= 2) m += w;
  });
  return t ? m / t : 0;
};

/**
 * What each answer of a hand was about, oldest first. `answers`: [{d, i, g}] as Practice keeps them; `sure(e)`: does its grade count?
 * [{street, did, best, bet, sure, wrong, small, beats, group, text, me, foe, made, aim, tip}]
 */
export async function storyOf(answers, sure = (e) => counts(e.g) && !e.d.rough && !e.d.proxy) {
  const out = [];
  for (const e of answers) {
    const { d, i, g } = e;
    const m = d.proxy ? null : await meet(d);
    const top = mainOf(d);
    const r = read(d.hero.cards, d.board);
    const ok = sure(e);
    const b = m && isAggro(d.acts[i]) ? m.bets[i] : null;
    out.push({
      street: d.street, did: kindOf(d.acts[i]), best: kindOf(d.acts[top]), bet: d.acts[i].t === "b", wants: d.acts[top].t === "b", facing: d.toCall > 0, sure: ok, wrong: ok && g.score < 100, loss: ok ? g.loss || 0 : 0,
      small: ok && g.score < 100 && (g.share ?? 1) < SAY.small, beats: m?.beats ?? null, group: r.group, text: r.text, me: own(d), foe: m?.foe || "", made: paired(d.view.reach[1 - d.view.player], d.board), aim: b?.aim || "",
      tip: ok && m ? because(d, i)?.tip || "" : "",
    });
  }
  return out;
}

const on = (s) => `on the ${STREETS[s].toLowerCase()}`;
const and = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const NOUN = { fold: "fold", check: "check", call: "call" };
const noun = (k, bet) => (k === "raise" ? (bet ? "bet" : "raise") : NOUN[k]);
/** How the hand's worth moved between two decisions, in words, or "". Only where the change is too big to be an accident of the figures. */
export function moved(a, b) {
  if (!a || !b || a.beats === null || b.beats === null || a.street === b.street) return "";
  const by = b.beats - a.beats;
  if (Math.abs(by) < SAY.turn || part(a.beats) === part(b.beats)) return "";
  const same = a.group === b.group;
  const first = `${cap(on(a.street))} ${a.me[0]} beat ${part(a.beats)} of what ${a.foe} could hold, ${on(b.street)} ${b.group > a.group ? `${b.me[0]} beat ` : ""}${part(b.beats)}.`;
  if (by < 0 && same && b.made - a.made >= SAY.made) return `${first} Your hand stayed the same, theirs got better: weak hands drop out along the way.`;
  if (by > 0 && b.group > a.group) return `${first} The new card made the difference.`;
  return first;
}

/**
 * One lesson from the whole hand: what went wrong first or, with nothing wrong, what carried it. `won`: how the pot ended for the player, in bb.
 * null where the hand had only one decision: then the answer has said it all.
 */
export function lessonOf(story, { won = 0 } = {}) {
  if (story.length < 2) return null;
  const sure = story.filter((x) => x.sure);
  const bad = sure.filter((x) => x.wrong);
  const rest = story.length - sure.length;
  const open = rest ? ` ${rest === 1 ? "One decision" : `${rest} decisions`} had no sure answer, so this is about the ${sure.length === 1 ? "other one" : "others"}.` : "";
  const out = (id, head, text, rule = "") => ({ id, head, text: text.replace(/ {2,}/g, " ").trim() + (id === "none" ? "" : open), rule });
  if (!sure.length) return out("none", "No sure answer in this hand", "Every decision was too close or too uncertain to grade. So do not read anything into how it ended.");
  const luck = (wrong) => (wrong && won > 0.5 ? " You won the pot all the same. That was luck, not a reason to do it again." : !wrong && won < -0.5 ? " You lost the pot, and there was nothing to do better." : "");

  if (bad.length) {
    const dir = (x) => Math.sign(RANK[x.did] - RANK[x.best]);
    const worst = [...bad].sort((a, b) => b.loss - a.loss)[0];
    const where = and([...new Set(bad.map((x) => x.street))].map(on));
    const all = (k) => bad.every((x) => x.best === k);
    const big = bad.filter((x) => !x.small);
    if (bad.length > 1 && big.length && bad.every((x) => dir(x) > 0)) return out("loose", "The same mistake more than once", `${cap(where)} you put money in where ${all("fold") ? "a fold" : all("check") ? "a check" : "less"} was better.${luck(true)}`, "Before money goes in, name what it does: which worse hands call, or which better ones fold. If you can name none, stop.");
    if (bad.length > 1 && big.length && bad.every((x) => dir(x) < 0)) return out("timid", "Too careful more than once", `${cap(where)} you held back where the solver puts money in.${luck(true)}`, "A good hand that never bets wins small pots. Ask who would pay you, or whether the price is good, before you hold back.");
    const k = story.indexOf(worst);
    const before = story.slice(0, k);
    const did = noun(worst.did, worst.bet);
    if (worst.small) return out("slip", `One small slip ${on(worst.street)}`, `The ${did} was not the best play, but it cost little. The rest matters more than this.${luck(true)}`, worst.tip);
    const size = worst.did === worst.best;
    const what = size ? `The ${did} was right, its size was not.` : `The solver would ${worst.best === "raise" ? noun("raise", worst.wants) : worst.best}, you chose the ${did}.`;
    if (!before.length) {
      const next = story.length > 1 && worst.best === "fold" && !size ? " Everything after it was about a pot you should have left." : story.length > 1 && dir(worst) < 0 && worst.best === "raise" ? " What is not bet early cannot be made up for later." : "";
      return out("early", `It was decided ${on(worst.street)}`, `${what}${next}${luck(true)}`, worst.tip);
    }
    const good = before.every((x) => x.sure && !x.wrong);
    return out("late", good ? `Right until the ${STREETS[worst.street].toLowerCase()}` : `Most was lost ${on(worst.street)}`, `${what} ${moved(before.at(-1), worst)}${luck(true)}`, worst.tip);
  }

  const last = sure.at(-1);
  const first = sure[0];
  const put = sure.filter((x) => RANK[x.did] > 0);
  const change = first === last ? "" : moved(first, last);
  const start = put[0];
  if (last.did === "fold" && start && start !== last) return out("letgo", "You paid, and then let go in time", `The ${noun(start.did, start.bet)} ${on(start.street)} was right, and so was the fold ${on(last.street)}. ${moved(start, last)}${luck(false)}`, "A good call or bet on one street does not oblige you to pay on the next. Every bet is a new question.");
  const paid = put.filter((x) => x.did === "raise" && x.aim === "value");
  if (paid.length > 1) return out("value", "You kept on getting paid", `You put money in ${and(paid.map((x) => on(x.street)))}, each time with worse hands left to call. ${change}${luck(false)}`, "As long as worse hands call, keep betting. Stop when you can no longer name one.");
  if (last.did === "raise" && last.aim === "bluff") return out("bluff", "You found the bluff", `${change} So the ${noun("raise", last.bet)} ${on(last.street)} was there to make better hands fold, and that was right.${luck(false)}`.replace(/^ So the/, "The"), "When a hand can hardly win by being shown, ask whether a bet makes better hands fold. If it does not, give up.");
  if (put.length && last.did === "check" && put.every((x) => x.did === "raise")) return out("brake", "You bet, and stopped in time", `The bet ${on(put.at(-1).street)} was right, and so was the check ${on(last.street)}. ${moved(put.at(-1), last)}${luck(false)}`, "A bet on one street is no promise to bet the next. Ask again who calls.");
  if (put.length > 1 && put.every((x) => x.did === "call")) return out("calls", "You paid when the price was right", `You called ${and(put.map((x) => on(x.street)))}, and each call was good enough for its price. ${change}${luck(false)}`, "You need not be sure to win to call. You have to win often enough for the price.");
  if (sure.length > 1 && sure.every((x) => x.did === "check")) return out("quiet", "A hand for a small pot", `Checking was right each time. ${change}${luck(false)}`, "A hand that is not good enough to be paid and too good to throw away wants to see the end cheaply.");
  return out("fine", "Played like the solver", `${sure.length > 1 ? "Nothing here was a mistake." : `The decision ${on(sure[0].street)} was right.`} ${change}${luck(false)}`);
}
