// Stored answers from the bot table that were graded by no answer at all. Until the end of 2026 the app took the even split the
// engine sends for lines nobody trained (somebody limped, somebody raised) for the solver's play, so that every choice counted as
// right; and turns and rivers after it were graded on ranges built from it. They stay stored, but count for nothing.
// The same goes for answers from Practice on streets that were graded once and are not any more (DOUBT in multiway-lib.js).
// And for turns and rivers of the bot table whose flop was not stored (HINT_SAY in model.js), and for turns and rivers graded before LATE_LINE.
import { lateCharts, lateShut, lateVotes, partOf, otherSize, severalIn, usualRaise, tsolverPre, sureLine } from "./trust.js";
import { mayDeal, recordOf, threeBetOf } from "./bb-exact.js";
import { chartHere } from "./tsolver.js";
import { outrun, unplayed } from "./close-opens.js";
import { isSeveral, GRADES, aloneOf, LEVEL, RIVERS, RIVER_RIGHT, SEATS, counts, grade, kindOf, lateLine, readAct, readPreKey, tooFine } from "./model.js";
import { leadFromKey, openerKey, openerOf, shutKey, wrongFromKey } from "./menu.js";
import { gradeStored, sizeOpen } from "./size-mark.js";
import { doubtOf, faced, openPot, potOf } from "./multiway-lib.js";
import { combo } from "./cards.js";

/**
 * A turn or river from the bot table whose ranges were only an estimate. Answers from stored flops say so (`rg`); from before that, nobody can tell
 * from the answer, and only a few of them had one: they are all left out.
 */
export const hinted = (a) => !!a?.hint || (a?.s > 1 && /^play\|/.test(a.k || "") && !a.x?.rg);
/** A turn or river answer with two players from before LATE_LINE that has no grade by it. Newer ones have a margin (`ac`) at least as wide, and kept what grade() said. */
const underLine = (a, line = lateLine) => a?.s > 1 && !(a.ac >= line(a.s) - 1e-9) && !(a.np > 2) && !/^mw/.test(a.k) && a.l > LEVEL && a.pot > 0 && Array.isArray(a.f)
  && a.f[a.a] < 15 && a.f[a.a] < Math.max(...a.f) && a.l / a.pot < line(a.s);

/** A river answer with two players called right for a kind of play the solver makes too seldom for that (RIVER_RIGHT). Since then such a one has no grade to begin with. */
const thin = (a) => a?.s === 3 && !(a.np > 2) && !/^mw/.test(a.k) && GRADES[a.g]?.score === 100 && counts(a.g) && Array.isArray(a.f) && Array.isArray(a.acts) && a.f.length === a.acts.length
  && a.f.reduce((n, x, j) => (kindOf(readAct(a.acts[j])) === kindOf(readAct(a.acts[a.a])) ? n + x : n), 0) < 100 * RIVER_RIGHT;

/**
 * A river answer after a turn that leaves it open who holds what (turnDoubt), told from the way kept in the key: "flop|0.1.1.Th.0.2.1.2c.0". Among the actions of the solver a check or a fold comes
 * first, then a call, then bets and raises.
 */
export function ledKey(k) {
  const way = /^[^|]*\|([\w.]+)$/.exec(k || "")?.[1].split(".");
  const cards = way?.flatMap((x, i) => (/^[2-9TJQKA][cdhs]$/.test(x) ? [i] : []));
  if (cards?.length !== 2) return false;
  let bet = false;
  for (const [n, i] of way.slice(cards[0] + 1, cards[1]).map(Number).entries()) {
    if (bet ? i >= 2 : i >= 1 && n === 0) return true;
    bet ||= i >= 1;
  }
  return false;
}
const led = (a) => a?.s === 3 && !(a.np > 2) && !/^(mw|play|hand|study)/.test(a.k) && (counts(a.g) || !!a.sz) && ledKey(a.k);
/** A river of the bot table that does not say how its turn went (`tq`: one that leaves no doubt, toAttempt in playbot.js). Nobody can tell from it whether it would have a grade today, so it counts for nothing. */
const untold = (a) => a?.s === 3 && /^play\|/.test(a.k || "") && !(a.np > 2) && (counts(a.g) || !!a.sz) && !a.x?.tq;

/** A flop answer called wrong before its pot, or the first player's first bet, had a line of its own (EARLY and LEAD in menu.js). Since then such a one gets no grade to begin with. All bets of a hand are one play. */
const early = (a, first = true) => a?.s === 1 && !(a.np > 2) && GRADES[a.g]?.score < 100 && a.l > 0 && a.pot > 0 && Array.isArray(a.f) && Array.isArray(a.acts) && a.l / a.pot < Math.max(wrongFromKey(a.k), first && /^b/.test(a.acts[a.a]) ? leadFromKey(a.k) : 0)
  && a.f.filter((_, j) => a.acts[j]?.[0] === a.acts[a.a]?.[0]).reduce((x, y) => x + y, 0) < 15;

/** A flop answer from a pot whose flop has no grades any more (SHUT in menu.js). */
export const shut = (a) => a?.s === 1 && !(a.np > 2) && !/^mw/.test(a.k || "") && shutKey(a.k);

/**
 * The big blind's answer to a raise that was graded by the answers to 2.5 bb: one of a size that was never checked (otherSize() in trust.js), or one to
 * 2 or 3 bb from before those had lists of their own. Of the second kind those count again whose grade the list bears out. Since then such an
 * answer keeps what else was fine (`fi`, from attempt()), and before the list is there none of the old ones counts.
 */
export const otherRaise = (a) => {
  const x = a?.s ? null : readPreKey(a?.k);
  const to = x && !x.stacks ? usualRaise(x.line, x.players, x.stack) : null;
  return to !== null && (otherSize(x.line, x.players, x.stack) !== null || (Math.abs(to - 2.5) > 0.1 && !a.fi && !stands(a)));
};
function stands(a) {
  const o = recordOf(a);
  if (!o || !GRADES[a.g] || !a.acts?.[a.a]) return false;
  const right = GRADES[a.g].score === 100;
  const did = kindOf(readAct(a.acts[a.a]));
  if (did === "raise") { const t = threeBetOf(a, a.a); return t ? (right ? t.good : t.wrong) : right; }
  if (o.side === "raise") return !right && did === "fold" && o.mark === "call"; // what a call is worth beside a 3-bet that is to be made, only a new answer knows
  return right ? did === o.side : did !== o.side && o.how === "clear";
}
/**
 * Answers and cards from stored rivers with three or more players, from before longer solves took marks away (RIVERS in model.js; bot/eval/RIVER-STEADY.md). Such a one keeps its grade only if
 * the file of today still has one for the play. riversToday() looks that up; until then, or without the file, it has none. A grade is never added.
 */
const ofRiver = (a) => a?.s === 3 && a.rv !== RIVERS && /^mw\|[^~]*$/.test(a.k || "") && potOf(a.k).saw > 2;
const graded = new Map(); // by decision and hand: the plays with a grade in today's file, [by size, by kind]
const handOf = (a) => `${a.k}:${[...(a.c || [])].sort((x, y) => x - y)}`;
export const lostRiver = (a, i = a?.a) => Number.isInteger(i) && ofRiver(a) && !graded.get(handOf(a))?.[a.sm ? 1 : 0].has(a.acts?.[i]?.replace("!", ""));
/** To be waited for before old answers or cards are judged or drawn; `list` may hold anything. Never fails. Gives whether something was looked up. */
export async function riversToday(list) {
  let news = false;
  for (const a of list) {
    if (!ofRiver(a) || graded.has(handOf(a))) continue;
    const plays = [new Set(), new Set()];
    try {
      const [, id, key] = a.k.split("|");
      const v = (await openPot(id)).place(key);
      const x = v?.at(combo(...a.c));
      if (x && v.doubt !== null) {
        const d = { street: v.street, pot: v.pot, toCall: v.toCall, acts: v.acts, freq: x.freq, ev: x.ev, limits: x.ev.map((_, i) => v.margin(x, i)), ...((v.ownDoubt || x.wide) && { usual: v.usual(x) }), open: v.open, again: x.wide }; // as decision() in multiway.js
        v.acts.forEach((y, i) => plays.forEach((l, simple) => counts(grade(d, i, { simple: !!simple })) && l.add(y.t + (y.to ?? ""))));
      }
    } catch (e) {
      console.warn("rivers", e);
      continue; // asked again the next time
    }
    graded.set(handOf(a), plays);
    news = true;
  }
  return news;
}
/** The same for everything kept on this device: answers of all sessions and the hands to come again. */
export const riversKept = (store) => riversToday([...store.all("sessions").flatMap((s) => s.hands || []), ...store.all("cards").map((c) => c.attempt)]);
/**
 * An answer or a card from a stored pot in a spot that is not graded, by the table DOUBT as it is now, or one after the flop that was called
 * wrong for less than its solution can have been off. How many saw a turn or river that was solved on the device is not kept with every
 * answer. Where it could have been a number that is not graded, the answer is left out.
 */
export const noLonger = (a) => (a && !a.s && tsolverPre() ? turned(a) : a?.g === "slip" || ourRules(a));
/**
 * May Practice deal the spot of a stored answer, or of an example, once more? This goes by the hand and not by the play that was made: a play too close to grade is no reason to hide a hand in which another one is graded.
 * Before the flop only; on the flop and later an answer and its spot lose their grades together.
 */
export function dealsAgain(a) {
  if (!a) return false;
  if (a.s || !/^pf\|/.test(String(a.k)) || a.c?.length !== 2) return !noLonger(a);
  if (tsolverPre()) return mayDeal(a);
  const top = a.f?.length ? a.f.indexOf(Math.max(...a.f)) : -1; // where our own count has another play ahead of the chart's there is none to learn
  return !(alone(a) || lateGone(a) || shut(a) || sixth(a)) && mayDeal(a) && !(top >= 0 && outrun(a, top));
}
const ourRules = (a) => alone(a) || lateGone(a) || shut(a) || sixth(a) || !!behind(a) || never(a);
/**
 * While another chart is the standard before the flop (tsolver.js): an answer there counts on where that chart says the same of it. One whose mark turns round is not judged anew, the player was told something else at the time:
 * it drops out of the count and stays in the history, as does one in a spot without grades.
 */
function turned(a) {
  // Which spots have grades at all is known without the chart: for a spot without an answer, and until the chart has arrived, or where it cannot.
  if (!GRADES[a.g] || (!chartHere() && counts(a.g))) return ((x) => !!x && !x.stacks && !sureLine(x.line, { n: x.players, stack: x.stack }))(readPreKey(a.k));
  if (!counts(a.g) || !Number.isInteger(a.a) || !a.acts?.[a.a]) return false;
  const g = grade({ ...a, street: 0, hero: { cards: a.c }, acts: a.acts.map(readAct) }, a.a);
  return !counts(g) || (g.score === 100) !== (GRADES[a.g].score === 100) || (!!g.slip !== (a.g === "slip") && GRADES[a.g].score < 100);
}
/** Before the flop: an answer that was called right, and our own measured value has another play ahead of it. Gives that play. Known once closeOpens() has loaded the values. */
const behind = (a) => (a && !a.s && GRADES[a.g]?.score === 100 && Number.isInteger(a.a) ? outrun(a, a.a) : "");
/** Before the flop: an answer that was called right although our own chart does not make that play. */
const never = (a) => !!a && !a.s && GRADES[a.g]?.score === 100 && counts(a.g) && Number.isInteger(a.a) && unplayed(a, a.a);
/** An answer on a turn or river with two players, in a part without grades (LATE_PARTS in trust.js), or given before the verdicts that grade it now (`av`, attempt() in model.js). */
export const lateGone = (a) => a?.s > 1 && !(a.np > 2) && !/^mw/.test(a.k || "") && ((facing, who) => lateShut(a.s, facing, who) || (lateVotes(a.s, facing, who) && !(a.av && (!lateCharts(partOf(a.s, facing), who) || a.sa === "tsolver"))))(faced(a.acts || []), openerOf(a.k));
/** An answer before the flop of a kind that rests on our chart alone, from before those had no grade (bot/eval/PREFLOP-ALONE.md). */
export const alone = (a) => !!aloneOf(a);
const sixth = (a) => several(a) || fifth(a);
/** An answer before the flop with a limper or a caller in the pot, from before those had no grade (bot/eval/PREFLOP-AGREE.md). */
export const several = (a) => { const x = a?.s ? null : readPreKey(a?.k); return !!x && severalIn(x.line, x.players); };
const fifth = (a) => (shut(a) && !openerKey(a.k)) || open(a, true);
const fourth = (a) => open(a, false); // totals cleaned by these rules kept the first player's first bets
const open = (a, first) => hinted(a) || ((underLine(a) || sizeOpen(a)) && !gradeStored(a)) || thin(a) || led(a) || untold(a) || early(a, first) || otherRaise(a) || lostRiver(a) || before(a); // in Practice play and size have a grade each (gradeStored)
/** The rules by which the totals of a table were cleaned before (playbot.js): with the lines for turns and rivers of 30 December 2026, before sizes and rivers had rules of their own, and those before `otherRaise`. */
const late = (street) => (street === 2 ? 0.04 : 0.06);
const third = (a) => sized(a) || otherRaise(a);
const sized = (a) => hinted(a) || underLine(a, late) || early(a, false) || before(a);
/** The same by the rules from before `hinted` and `underLine`: totals that were cleaned by them (playbot.js) are not cleaned of these again. */
function before(a) {
  if (tooFine(a)) return true;
  if (!(a?.s > 0)) return false;
  const { kind, saw, here } = potOf(a.k);
  if (!kind && !saw) return false;
  const many = a.np ? [a.np] : here && saw > 3 ? [3, saw] : [saw || 3]; // on a stored street everybody who saw the flop is still in when it begins
  return many.some((n) => doubtOf(a.s, n, here, kind, faced(a.acts)) === null);
}
/** The grade such an answer has now, in the form grade() gives. */
/** The grade of an answer that noLonger() takes out, with the reason where a whole kind has none, for unsureSay() in model.js. */
export const goneGrade = (a) => (a && !a.s && tsolverPre() ? { ...UNGRADED, turned: true } : { ...UNGRADED, ...(lateGone(a) ? { late: true } : isSeveral(a) ? { several: true } : aloneOf(a) ? { alone: aloneOf(a) } : behind(a) ? { behind: behind(a) } : never(a) && { unplayed: true }) });
export const UNGRADED = Object.freeze({ grade: "unsure", loss: null, share: null, score: GRADES.unsure.score });

const list = (s) => (s?.hands || []).filter((a) => a?.d === "play");
/** The seats that limped before the first raise of a stored line, and whether there was one. The small blind's limp was trained. */
function limpers(a) {
  const { line = [], players = 6 } = readPreKey(a.k) || {};
  const up = line.findIndex((t) => /^[ra]/i.test(t));
  const first = line.slice(0, up < 0 ? line.length : up).slice(0, players);
  return { up: up >= 0, names: players < 3 ? [] : first.map((t, i) => /^c/i.test(t) && (i + 2) % players !== 0 && SEATS[players]?.[(i + 2) % players]).filter(Boolean) };
}
/**
 * An answer before the flop whose shares are the even split. With three choices or more no trained hand comes out exactly even (none
 * in half a million looked at); with two a real coin toss does, so there somebody must also have limped before the raise.
 */
function own(a) {
  if (a.s || !Array.isArray(a.f) || a.f.length < 2 || a.f.some((x) => x !== a.f[0])) return false;
  const l = limpers(a);
  return a.f.length > 2 || (l.up && l.names.length > 0);
}

/** Which of the answers in these sessions were graded that way, or on a street that is not graded any more: a test for one answer. `rules`: 1 for those from before `hinted`, 2 for those from before `otherRaise`, 3 for those from before river answers and sizes had rules of their own, 4 for those from before `shut`, 5 for those from before `several`, 6 for those from before `alone`, `lateGone` and FLOP_OPENERS in trust.js. */
export function guessedIn(sessions, rules) {
  const out = new Set(); // hands with such an answer before the flop
  const limped = new Map(); // hand to who limped in it
  for (const s of sessions || []) for (const a of list(s)) {
    const id = a.x?.hand;
    if (!id || a.s) continue;
    if (own(a)) out.add(id);
    const { names } = limpers(a);
    if (names.length) limped.set(id, new Set([...(limped.get(id) || []), ...names]));
  }
  // Somebody who limped and is still in after a raise called it, and nobody trained that call either.
  const caller = (a) => {
    const m = /^\S+ vs (\S+), (?!limped)/.exec(a.n || "");
    return !!m && !!limped.get(a.x.hand)?.has(m[1]);
  };
  const gone = rules === 1 ? before : rules === 2 ? sized : rules === 3 ? third : rules === 4 ? fourth : rules === 5 ? fifth : rules === 6 ? sixth : noLonger;
  return (a) => gone(a) || a?.d === "play" && (a.s ? a.s > 1 && !!a.x?.hand && (out.has(a.x.hand) || caller(a)) : own(a));
}
