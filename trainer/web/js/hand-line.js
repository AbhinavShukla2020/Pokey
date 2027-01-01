// A hand played from the flop to the river, and what can be learnt from the whole of it. No page.
//
//   goesOn(d, i)      how the hand goes on after the answer i: {i} as played; {i, instead: true} with another play, because nothing after the player's own
//                     could be graded; or null when it ends there, or when nothing that follows could be graded
//   storyOf(answers)  what each decision of the hand was about, from the solutions (async)
//   lessonOf(story)   one lesson about the whole hand: {id, head, text, rule, low, cost}, from graded decisions only
//   lessonFacts(l)    the same for the tutor chat
//
// The solver hardly studies what follows a play it almost never makes (RARE in model.js), so every later street of such a hand used to end "Uncertain": of 27 turns
// and rivers played by somebody who answers at random, 14 had no grade. The answer itself keeps its grade. Only what comes after it is dealt from a play that
// the solver does make, and the button says which.
import { counts, grade, isAggro, kindOf, mainOf, RARE, STREETS } from "./model.js";
import { COMBOS, read } from "./cards.js";
import { because, meet } from "./because.js";
import { own, plain } from "./plain.js";

/** Plays that keep a hand going. */
const stays = (d, j) => !["fold", "show"].includes(d.view.next(j));
const amount = (d, j) => d.acts[j].to || 0;

export function goesOn(d, i) {
  const v = d.view;
  if (v?.agree) return null; // nothing after such a flop has a grade (agree.js)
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

/** What the next best other kind of play is worth less than the best one, in bb: how much hangs on the decision. Null without values. */
export function hangs(d) {
  if (!d.ev?.every(Number.isFinite)) return null;
  const kinds = new Map();
  d.acts.forEach((a, j) => kinds.set(kindOf(a), Math.max(kinds.get(kindOf(a)) ?? -Infinity, d.ev[j])));
  const l = [...kinds.values()].sort((x, y) => y - x);
  return l.length > 1 ? l[0] - l[1] : null;
}
/** What a decision is about beyond its answer, from the whole solution. Plain data that can be kept: {beats, made, group, me, foe, aim}. */
export async function gist(d, i) {
  const m = d.proxy || !d.street || d.multi || !d.view ? null : await meet(d);
  const b = m && isAggro(d.acts[i]) ? m.bets[i] : null;
  return { beats: m?.beats ?? null, made: m && d.view.reach ? paired(d.view.reach[1 - d.view.player], d.board) : null, group: d.street ? read(d.hero.cards, d.board).group : 0, me: d.street ? own(d) : null, foe: m?.foe || "", aim: b?.aim || "" };
}
/** The answer `i` with its grade `g`, for the story. `sure`: does the grade count? Nothing that hangs on a verdict is filled in where it does not. */
export function entry({ street, did, bet, d = null, i, g, sure, facing = false, near = false, rough = false, gist: about = {}, said = null, low = null }) {
  const ok = !!sure && !!d;
  const top = ok ? mainOf(d) : -1;
  const size = ok && (g.wrongSize || g.size?.mark === "wrong"); // the play was right, only its size was wrong: then the better play is the same one
  return {
    street, did, bet, facing, sure: ok, near: !ok && near, best: size ? did : ok ? kindOf(d.acts[top]) : "", wants: size ? bet : ok && d.acts[top].t === "b", wrong: ok && g.score < 100, score: ok ? g.score : null, pot: ok ? d.pot : 0, loss: ok ? g.loss || 0 : 0, known: ok && g.loss !== null && g.loss !== undefined,
    rough: !ok && rough, small: ok && g.score < 100 && g.share !== null && g.share !== undefined && g.share < SAY.small, hangs: ok ? hangs(d) : null, beats: null, made: null, group: 0, me: null, foe: "", aim: "", ...about, why: ok ? said?.text || "" : "", tip: ok ? said?.tip || "" : "", low: ok ? low : null,
  };
}
/**
 * What each answer of a hand was about, oldest first. `answers`: [{d, i, g}] as Practice keeps them; `sure(e)`: does its grade count?
 * [entry()]. `low`: whether the player sits in a live 1/2 or 2/5 game, where the note on such players applies.
 */
export async function storyOf(answers, sure = (e) => counts(e.g) && !e.d.rough && !e.d.proxy, { low = false } = {}) {
  const out = [];
  for (const e of answers) {
    const { d, i, g } = e;
    const about = await gist(d, i);
    const ok = !!sure(e);
    const said = ok && about.beats !== null ? plain(d, i) || because(d, i) : null;
    out.push(entry({ street: d.street, did: kindOf(d.acts[i]), bet: d.acts[i].t === "b", d, i, g, sure: ok, near: !!g?.tied, facing: d.toCall > 0, gist: about, said: said && { text: said.text || "", tip: said.tip || "" }, low: ok && low ? await noteFor(d, i) : null }));
  }
  return out;
}
/** What changes with this hand against low-stakes players, where anything does: {text}. A judgement, never part of a grade. */
export async function noteFor(d, i) {
  const m = await import("./low-stakes.js");
  if (m.isOff()) return null;
  await m.meetLow(d);
  const x = m.lowStakes(d, i);
  return x && !x.same ? { text: x.text } : null;
}
/** Live games at $1/$2 and $2/$5: where the assumptions about low-stakes players are meant to hold. */
export const lowGame = ({ live, cur = "$", bb }) => !!live && cur === "$" && (bb === 2 || bb === 5);

const on = (s) => (s ? `on the ${STREETS[s].toLowerCase()}` : "before the flop");
const and = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
const cap = (t) => t[0].toUpperCase() + t.slice(1);
const NOUN = { fold: "fold", check: "check", call: "call" };
const noun = (k, bet) => (k === "raise" ? (bet ? "bet" : "raise") : NOUN[k]);
/** How the hand's worth moved between two decisions, in words, or "". Only where the change is too big to be an accident of the figures. */
export function moved(a, b) {
  if (!a?.me || !b?.me || a.beats === null || b.beats === null || a.street === b.street) return "";
  const by = b.beats - a.beats;
  if (Math.abs(by) < SAY.turn || part(a.beats) === part(b.beats)) return "";
  const same = a.group === b.group;
  const first = `${cap(on(a.street))} ${a.me[0]} beat ${part(a.beats)} of what ${a.foe} could hold, ${on(b.street)} ${b.group > a.group ? `${b.me[0]} beat ` : ""}${part(b.beats)}.`;
  if (by < 0 && same && b.made - a.made >= SAY.made) return `${first} Your hand stayed the same, theirs got better: weak hands drop out along the way.`;
  if (by > 0 && b.group > a.group) return `${first} The new card made the difference.`;
  return first;
}

/** From this share of the pot on something hangs on a decision. Below it both plays are fine, and nothing "matters most". */
const WEIGHS = 0.04;
/** The reason without a verdict in front: that was said already, about the whole hand. */
const bare = (t) => t.replace(/^(?:Folding|Checking|Calling|Raising|Betting) is (?:(?:very likely |probably )?a (?:small |big )?mistake here|wrong here most of the time)\. (?=\S)/, "");
/** Decisions without a verdict, said plainly and nothing more: never which way they lean. */
export function unjudged(story) {
  const l = story.filter((x) => !x.sure);
  if (!l.length) return "";
  const part = (list, say) => {
    if (!list.length) return "";
    const by = [...new Set(list.map((x) => x.street))].map((s) => {
      const [n, all] = [list.filter((x) => x.street === s).length, story.filter((x) => x.street === s).length];
      return n === all ? `your play ${on(s)}` : `${["", "one", "two", "three", "four"][n] || n} of your ${["", "one", "two", "three", "four"][all] || all} decisions ${on(s)}`;
    });
    const whole = by.every((t) => /^your/.test(t));
    if (whole) return ` Your play ${and([...new Set(list.map((x) => x.street))].map(on))} was ${say}`;
    return ` ${cap(and(by))} ${list.length === 1 ? "was" : "were"} ${say}`;
  };
  return `${part(l.filter((x) => x.rough), "graded by a guess only, so nothing here is about that.")}${part(l.filter((x) => !x.near && !x.rough), "not judged, so nothing here is about that.")}${part(l.filter((x) => x.near), "too close to grade.")}`;
}
/** Which of its street a decision is, where there was more than one: "It was your second decision on the turn. " */
function place(story, x) {
  const l = story.filter((y) => y.street === x.street);
  return l.length < 2 ? "" : `The mistake was your ${["first", "second", "third", "fourth"][l.indexOf(x)] || "last"} decision ${on(x.street)}. `;
}
/** Is `a` clearly the bigger mistake? By the grade first, then by what it cost, where both costs are known. */
const dearer = (a, b) => (a.score !== b.score && a.score !== undefined ? a.score < b.score : a.known !== false && b.known !== false && a.loss > 1.2 * b.loss);
const bySize = (a, b) => (a.score ?? 0) - (b.score ?? 0) || b.loss - a.loss;

/**
 * One lesson from the whole hand: where it was won or lost by a decision, the decision that mattered most and why, and the rule for the next time.
 * {id, head, text, rule, low, cost}. `won`: how the pot ended for the player, in bb. `low`: {where, text}, a judgement about low-stakes players.
 * `cost`: {worst, all} in bb, only where the price of every mistake is known. null where the hand had only one decision: then the answer has said it all.
 */
export function lessonOf(story, { won = 0 } = {}) {
  if (story.length < 2) return null;
  const sure = story.filter((x) => x.sure);
  const bad = sure.filter((x) => x.wrong);
  const all = sure.length === story.length;
  const open = unjudged(story);
  const noted = (x) => (x?.low?.text ? { where: cap(on(x.street)), text: x.low.text } : null);
  const out = (id, head, text, rule = "", about = null) => ({
    id, head, text: `${text}${open}`.replace(/ {2,}/g, " ").trim(), rule, low: noted(about) || (bad.length ? null : noted([...sure].reverse().find((x) => x.low?.text))),
    cost: bad.length && bad.every((x) => x.known !== false) ? { worst: Math.max(...bad.map((x) => x.loss)), all: bad.reduce((n, x) => n + x.loss, 0) } : null,
  });
  if (!sure.length) return { id: "none", head: "No verdict on this hand", text: `None of your decisions here got a ${story.some((x) => x.rough) ? "sure " : ""}grade.${story.every((x) => x.near) ? " Each of them was too close to call." : ""} So do not read anything into how it ended.`, rule: "", low: null, cost: null };
  // After too little money went in, or at a wrong size, it is only that the better play wins more.
  const loose = bad.some((x) => RANK[x.did] > RANK[x.best]);
  const luck = (wrong) => (wrong && won > 0.5 ? (loose ? " You won the pot, but one result is mostly luck: over many hands this play costs money." : " You won the pot, but on average the better play wins more.") : !wrong && won < -0.5 ? (all ? " You lost the pot, and there was nothing to do better." : " Losing the pot does not change that.") : "");
  const does = (x) => noun(x.did, x.bet);

  if (bad.length) {
    const dir = (x) => Math.sign(RANK[x.did] - RANK[x.best]);
    const [worst, next] = [...bad].sort(bySize);
    const where = and([...new Set(bad.map((x) => x.street))].map(on));
    const every = (k) => bad.every((x) => x.best === k);
    const big = bad.filter((x) => !x.small);
    const why = worst.why ? ` ${bare(worst.why)}` : "";
    const most = next && dearer(worst, next) ? ` The ${does(worst)} ${on(worst.street)} was the worst of them.${why}` : "";
    if (bad.length > 1 && big.length && bad.every((x) => dir(x) > 0)) return out("loose", "The same mistake more than once", `${cap(where)} you put money in where ${every("fold") ? "a fold" : every("check") ? "a check" : "less"} was better.${most}${luck(true)}`, "Before money goes in, name what it does: which worse hands call, or which better ones fold. If you can name none, stop.", worst);
    if (bad.length > 1 && big.length && bad.every((x) => dir(x) < 0)) return out("timid", "Too careful more than once", `${cap(where)} you held back where the solver puts money in.${most}${luck(true)}`, "A good hand that never bets wins small pots. Ask who would pay you, or whether the price is good, before you hold back.", worst);
    const k = story.indexOf(worst);
    const before = story.slice(0, k);
    if (worst.small && !big.length) return out("slip", `${bad.length > 1 ? "Small slips, the biggest" : "One small slip"} ${on(worst.street)}`, `${worst.did === worst.best ? `The ${does(worst)} ${on(worst.street)} was right. Its size was not the best, but that` : `The ${does(worst)} ${on(worst.street)} was not the best play, but it`} cost little.${why}`, worst.tip, worst);
    const size = worst.did === worst.best;
    // Where only the size is wrong, the reason says so itself.
    const idea = size && /^ The right idea, but too (big|small)\./.exec(why);
    const what = idea ? `The ${does(worst)} was the right idea, but too ${idea[1]}.` : size && why ? "" : size ? `The ${does(worst)} was right, its size was not.` : `The solver would ${worst.best === "raise" ? noun("raise", worst.wants) : worst.best}, you chose the ${does(worst)}.`;
    const reason = (idea ? why.slice(idea[0].length) : why) || (before.length ? ` ${moved(before.at(-1), worst)}` : "");
    const others = bad.length > 1 ? ` ${bad.length === 2 ? "Another mistake" : "Others"} came ${and([...new Set(bad.filter((x) => x !== worst).map((x) => x.street))].map(on))}.` : "";
    const head = next ? (dearer(worst, next) ? `The biggest mistake came ${on(worst.street)}` : `More than one mistake, and one of the big ones ${on(worst.street)}`) : `The mistake came ${on(worst.street)}`;
    const lead = next ? "" : place(story, worst);
    if (!before.length) return out("early", head, `${what}${reason}${others}${story.length > 1 && worst.best === "fold" && !size ? " Everything after it was about a pot you should have left." : ""}${luck(true)}`, worst.tip, worst);
    const good = before.every((x) => x.sure && !x.wrong);
    return out("late", good && worst.street > before.at(-1).street ? `Right until the ${STREETS[worst.street].toLowerCase()}` : head, `${lead}${what}${reason}${others}${luck(true)}`, worst.tip, worst);
  }

  const last = sure.at(-1);
  const first = sure[0];
  const put = sure.filter((x) => RANK[x.did] > 0);
  const start = put[0];
  // The decision on which most hung: where the wrong play would have cost clearly more than anywhere else.
  const priced = sure.filter((x) => Number.isFinite(x.hangs)).sort((a, b) => b.hangs - a.hangs);
  const key = priced.length > 1 && priced[0].hangs > 1.2 * priced[1].hangs && priced[0].hangs > WEIGHS * (priced[0].pot || 0) && sure.every((x) => !x.street || Number.isFinite(x.hangs)) ? priced[0] : null;
  const only = sure.length === 1;
  const heavy = priced.filter((x) => x.hangs > WEIGHS * (x.pot || 0));
  const one = !key && heavy.find((x) => x.why); // several that weigh about the same: one of them, and it is not called more than that
  const flat = !only && !heavy.length && priced.length === sure.length; // nothing hung on any of them
  const reason = key?.why ? ` ${sure.some((x) => !Number.isFinite(x.hangs)) ? "After the flop, what" : "What"} mattered most was the ${does(key)} ${on(key.street)}. ${bare(key.why)}` : only && first.why ? ` ${bare(first.why)}` : one ? ` One decision that counted was the ${does(one)} ${on(one.street)}. ${bare(one.why)}` : "";
  const change = (a, b) => (reason ? reason : a && b && a !== b ? ` ${moved(a, b)}` : "");
  if (last.did === "fold" && start && start !== last) return out("letgo", "You paid, and then let go in time", `The ${does(start)} ${on(start.street)} was right, and so was the fold ${on(last.street)}.${change(start, last)}${luck(false)}`, "A good call or bet on one street does not oblige you to pay on the next. Every bet is a new question.", key);
  const paid = put.filter((x) => x.did === "raise" && x.aim === "value");
  if (paid.length > 1) return out("value", "You kept betting for value", `You put money in ${and([...new Set(paid.map((x) => on(x.street)))])}, each time with worse hands left to call.${change(first, last)}${luck(false)}`, "As long as worse hands call, keep betting. Stop when you can no longer name one.", key);
  if (last.did === "raise" && last.aim === "bluff") return out("bluff", "You found the bluff", `The ${does(last)} ${on(last.street)} was there to make better hands fold, and that was right.${change(first, last)}${luck(false)}`, "When a hand can hardly win by being shown, ask whether a bet makes better hands fold. If it does not, give up.", key);
  // These two speak of the whole hand, so a play without a verdict must not say the opposite: "you stopped in time" is untrue of a hand that called twice after it.
  const quiet = (l) => l.every((x) => RANK[x.did] <= 0);
  if (put.some((x) => x.street) && last.did === "check" && put.every((x) => x.did === "raise") && quiet(story.slice(story.indexOf(last)))) return out("brake", "You bet, and stopped in time", `The ${does(put.at(-1))} ${on(put.at(-1).street)} was right, and so was the check ${on(last.street)}.${change(put.at(-1), last)}${luck(false)}`, "A bet on one street is no promise to bet the next. Ask again who calls.", key);
  if (put.length > 1 && put.every((x) => x.did === "call")) return out("calls", "You paid when the price was right", `You called ${and([...new Set(put.map((x) => on(x.street)))])}, and each call was good enough for its price.${change(first, last)}${luck(false)}`, "You need not be sure to win to call. You have to win often enough for the price.", key);
  if (sure.length > 1 && sure.every((x) => x.did === "check") && quiet(story)) return out("quiet", "A hand for a small pot", `Checking was right each time.${change(first, last)}${luck(false)}`, "A hand that is not good enough to be paid and too good to throw away wants to see the end cheaply.", key);
  return out("fine", all ? "Played like the solver" : "No mistake in what was graded", `${only ? `The ${does(first)} ${on(first.street)} was right.` : all ? "Nothing here was a mistake." : "No graded decision was a mistake."}${flat ? " And little hung on any of them: each time another play was worth about as much." : change(first, last)}${luck(false)}`, (key || one)?.tip || last.tip, key || one || null);
}

/** The same as facts for the tutor chat. */
export const lessonFacts = (l) => (!l ? [] : [
  `What the app says about the whole hand, from the graded decisions only: ${l.head}. ${l.text}${l.rule ? ` For the next time: ${l.rule}` : ""} Decisions named there as not judged have no verdict: say so when they come up, and never hint at right or wrong there.`,
  ...(l.low ? [`At low stakes (a judgement about how such players usually play, not a solver result, and no part of any grade): ${l.low.where}: ${l.low.text}`] : []),
]);
