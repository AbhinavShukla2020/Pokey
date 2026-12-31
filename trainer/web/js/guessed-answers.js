// Stored answers from the bot table that were graded by no answer at all. Until the end of 2026 the app took the even split the
// engine sends for lines nobody trained (somebody limped, somebody raised) for the solver's play, so that every choice counted as
// right; and turns and rivers after it were graded on ranges built from it. They stay stored, but count for nothing.
// The same goes for answers from Practice on streets that were graded once and are not any more (DOUBT in multiway-lib.js).
// And for turns and rivers of the bot table whose flop was not stored (HINT_SAY in model.js), and for turns and rivers graded before LATE_LINE.
import { otherSize, usualRaise } from "./trust.js";
import { recordOf, threeBetOf } from "./bb-exact.js";
import { GRADES, LEVEL, RIVER_RIGHT, SEATS, counts, kindOf, lateLine, readAct, readPreKey, tooFine } from "./model.js";
import { leadFromKey, wrongFromKey } from "./menu.js";
import { gradeStored, sizeOpen } from "./size-mark.js";
import { doubtOf, faced, potOf } from "./multiway-lib.js";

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
const early = (a) => a?.s === 1 && !(a.np > 2) && GRADES[a.g]?.score < 100 && a.l > 0 && a.pot > 0 && Array.isArray(a.f) && Array.isArray(a.acts) && a.l / a.pot < Math.max(wrongFromKey(a.k), /^b/.test(a.acts[a.a]) ? leadFromKey(a.k) : 0)
  && a.f.filter((_, j) => a.acts[j]?.[0] === a.acts[a.a]?.[0]).reduce((x, y) => x + y, 0) < 15;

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
 * An answer or a card from a stored pot in a spot that is not graded, by the table DOUBT as it is now, or one after the flop that was called
 * wrong for less than its solution can have been off. How many saw a turn or river that was solved on the device is not kept with every
 * answer. Where it could have been a number that is not graded, the answer is left out.
 */
export const noLonger = (a) => hinted(a) || ((underLine(a) || sizeOpen(a)) && !gradeStored(a)) || thin(a) || led(a) || untold(a) || early(a) || otherRaise(a) || before(a); // in Practice play and size have a grade each (gradeStored)
/** The rules by which the totals of a table were cleaned before (playbot.js): with the lines for turns and rivers of 30 December 2026, before sizes and rivers had rules of their own, and those before `otherRaise`. */
const late = (street) => (street === 2 ? 0.04 : 0.06);
const third = (a) => sized(a) || otherRaise(a);
const sized = (a) => hinted(a) || underLine(a, late) || early(a) || before(a);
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

/** Which of the answers in these sessions were graded that way, or on a street that is not graded any more: a test for one answer. `rules`: 1 for those from before `hinted`, 2 for those from before `otherRaise`, 3 for those from before river answers and sizes had rules of their own. */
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
  const gone = rules === 1 ? before : rules === 2 ? sized : rules === 3 ? third : noLonger;
  return (a) => gone(a) || a?.d === "play" && (a.s ? a.s > 1 && !!a.x?.hand && (out.has(a.x.hand) || caller(a)) : own(a));
}
