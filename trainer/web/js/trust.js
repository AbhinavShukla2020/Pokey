// Which spots the solver is sure of today. Practice deals only these unless the player asks for all.
//
// Left out, with what was measured:
//   3-bet and 4-bet pots, and facing a 3-bet   callers may go on with too many hands, not settled (trainer/threebets.mjs). But the button that opened to 2.5 bb and is
//                                              3-bet by a blind to 10 bb was measured hand by hand (bot/eval/VS-THREEBET.md): only the clear hands of it are dealt (mayDeal in bb-exact.js)
//                                              after the flop see AGREED below
//   the small blind first in, and limped pots  it limps far more than other solvers do
//   a raise faced outside the big blind        what most calls are worth cannot be told yet, and some lose (bot/eval)
//   a raise called outside the big blind       with three other sources of ranges 5 to 6% of the grades on the flop turn around, 2 to 3% at a
//                                              large cost; with the big blind's call it is 0.7 to 1.2% (27 December, bot/eval/pot-trust.md; the button's raise by the usual
//                                              rule, the three earlier seats' by EARLY in menu.js)
//   limpers, a raise and a call                not graded at all (severalIn below): trainings of our own solver disagree too often there (bot/eval/PREFLOP-AGREE.md)
//   the small blind first in, blind against   not graded at all (aloneIn below), for the same reason (bot/eval/PREFLOP-ALONE.md)
//   blind, other 3-bets, 4-bets, a table of two
//   big opens                                  rare in training, single hands out of order
//   three or more players after the flop       2 to 8% of the pot off
//     three-way flops solved for a few minutes are about 2 to 3% of the pot off in flop play alone, measured on three flops
//     on the flops that passed a test of their own big mistakes are marked all the same (trainer/three-flops.mjs): a drill of its own, only with every kind of spot, and not in any score
//     the stored three-player rivers: with other starting ranges 3% of the grades turn, twice what is allowed below (bot/eval/THREE-SURE.md)
//   turns and rivers                           by parts, see LATE_PARTS below
//   flops after a raise by UTG, HJ or CO       that the big blind called: by opener, see FLOP_OPENERS below
//   stacks other than 100 bb                   before the flop not graded (aloneIn below), after it not measured
// What stays: opens before the small blind, the big blind's answer to one raise, flops after the button's raise and the big blind's call, and the button against a blind's 3-bet.
//
// At seven and eight seats the same spots count once the extra first seats have folded: what is left has the very same charts and
// ranges as at six, for all 169 hands (test/eight/same.test.mjs fails when that is no longer so). Pots an extra seat plays stay out.
//
// What a drill must show to be on SURE (put together from bot/eval/pot-trust-plan.md, RIVER-RIGHT.md and SIZE-LATE.md; all three points):
//   1. the solve is close: it is exact, or its marks were held against an exact one
//   2. the starting ranges do not decide it: solved again with those of three other sources, at most 1.5% of the grades turn and at most 0.3% turn at a cost of 2.5% of the
//      pot or more (both also with one standard error added), and at most 10% of the "wrong" are false
//   3. enough is said: at least 40% of the plays have a grade, and the solver's own play can be called right, so that a right answer does not go without one
// A check by another solver that was given our ranges shows 1 only. Drills with three players, point by point: bot/eval/THREE-SURE.md.
import * as store from "./store.js";

/**
 * Turns and rivers of pots with two players, part by part. Solved again with other starting ranges, all three missed the limits of point 2 (bot/eval/LATE-RANGES.md: 3.5, 4.1 and 4.0% of the grades turn, 0.8, 1.1 and 1.7% at a large
 * cost). So since 1 January 2027 each is one of
 *   "off"     nothing there has a grade, whoever deals it, and its drills are not on SURE. Older answers count for nothing (noLonger in guessed-answers.js)
 *   "agreed"  a play has a grade only where several sources of ranges agree, kept with the street that was solved ahead (`a` in late-ready.js)
 * "on", for tests only: graded by our own solution alone, as before.
 */
export const LATE_PARTS = Object.freeze({ turn: "off", open: "off", facing: "off" });
/**
 * The same parts by who raised before the flop and was called by the big blind alone (a raise to 2.5 bb, 100 bb deep), so that one opener can come back without the others. "stored": a play has a grade only by the verdict kept with a street
 * that was solved ahead from TSolver's charts (`charts` of a decision, `a` and `t` in late-ready.js): only these were tested. A street of ours, or one solved on the device, has none.
 * Turns are two parts here, without a bet to answer (`turn`) and facing one (`turnFacing`), since each had a test of its own; everywhere else `turnFacing` goes with `turn`.
 * Rivers facing a bet stay off whatever is written here (ONLY_OFF): they need a further test. Tests set `pokeyLateOpeners`.
 */
export const LATE_OPENERS = Object.freeze(Object.fromEntries(["btn", "co", "hj", "utg"].map((who) => [who, Object.freeze({ turn: "off", turnFacing: "off", open: "off", facing: "off" })])));
const ONLY_OFF = "facing";
const openers = () => globalThis.pokeyLateOpeners ?? LATE_OPENERS;
const byOpener = (part, who) => part !== ONLY_OFF && (who === undefined ? Object.values(openers()).some((x) => x[part] === "stored") : openers()[who]?.[part] === "stored");
const wholePart = (x) => { const [t, part] = [globalThis.pokeyLate, x === "turnFacing" ? "turn" : x]; return (typeof t === "string" ? t : t?.[x] ?? t?.[part]) ?? LATE_PARTS[part]; };
/**
 * The state of a part: of turns, of rivers with no bet to answer (`open`), of rivers facing a bet. `who`: after whose raise ("btn", or any other word for a pot that is none of these); without it the best that any pot has, for what speaks of the
 * part as a whole. Tests set `pokeyLate` to look at the others: one word for all, or the parts as above.
 */
export const lateState = (part, who) => ((x) => (x === "off" && byOpener(part, who) ? "agreed" : x))(wholePart(part));
/** Does only a street solved from TSolver's charts have such grades there? */
export const lateCharts = (part, who) => wholePart(part) === "off" && byOpener(part, who);
export const partOf = (street, facing) => (street === 2 ? (facing ? "turnFacing" : "turn") : street === 3 ? (facing ? "facing" : "open") : null);
/** Is a part graded by our own solution alone, as before? What needs turns or rivers of every kind (the skill test, whole ranges, the starting check) waits for that. */
export const lateOwn = (part) => lateState(part) === "on";
/** Has a play on this street a grade only by the verdicts stored with it? */
export const lateVotes = (street, facing, who) => street > 1 && lateState(partOf(street, facing), who) === "agreed";
/** Has nothing a grade on this street, with two players? */
export const lateShut = (street, facing, who) => street > 1 && lateState(partOf(street, facing), who) === "off";
const LATE_NAMES = { turn: "turns", turnFacing: "turns facing a bet", open: "rivers with no bet to answer", facing: "rivers facing a bet" };
const PART_DRILLS = { turnFacing: ["turn-defence"], turn: ["turn-barrel", "turn-probe", "turn-again", "how-much"], open: ["river-bet", "river-bluff", "river-thin"], facing: ["river-call", "river-catch"] };
/** The part a drill is about, or null. */
export const drillPart = (id) => Object.keys(PART_DRILLS).find((p) => PART_DRILLS[p].includes(id)) || null;
/** Is a drill closed for that reason? The one about sizes needs grades of its own: a verdict says nothing about the size. */
export const drillShut = (id) => lateState(drillPart(id)) === "off" || (id === "how-much" && !lateOwn("turn"));
/** Are its hands only those solved ahead, since any other has no verdict? */
export const drillStored = (id) => lateState(drillPart(id)) === "agreed";
const offNames = () => { const l = Object.keys(LATE_NAMES).filter((p) => lateState(p) === "off" && !(p === "turnFacing" && lateState("turn") === "off")); return !l.length ? "" : l.includes("turn") && l.length === 3 ? "turns and rivers" : l.join() === "open,facing" ? "rivers" : l.map((p) => LATE_NAMES[p]).join(" and "); };
/** Why such a decision has no grade. */
export const lateSay = (street, facing, who) => lateVotes(street, facing, who) ? lateCharts(partOf(street, facing), who) ? "We grade turns and rivers only in some hands that were solved ahead of time. This is not one of them, so nothing is graded here." : "We grade a turn or river only where solves with several sets of starting ranges agree. This one has only been solved with ours, so nothing is graded here." : `Our grades for ${LATE_NAMES[partOf(street, facing)]} are being checked again, so nothing is graded here.`;
/** Said once where a player looks for such drills, "" when none is closed. */
export const lateBack = () => ((t) => t && `We are checking ${t} again. They come back when their grades hold.`)(offNames());

/** Is any turn or river of two players graded? Then lists and buttons speak of all streets, else of the flop. */
export const lateGraded = () => [...Object.keys(LATE_PARTS), "turnFacing"].some((p) => lateState(p) !== "off");
/**
 * Flops of pots with one raise, by who raised, that only the big blind called. Each opener has a switch, so that one can come back alone: "on" graded and dealt, "off" shown without a grade, dealt by nothing, older answers count for nothing.
 * UTG, HJ and CO are off since 1 January 2027: their pass (1.21% of the marks turned, limit 1.5) leaned on one source that is mostly our own chart and turned 0.04%. The two others alone give about 1.8% (bot/eval/pot-trust/six.txt).
 * `other`: every other pot of two players whose flop has no verdicts that several solutions agree on. A raise called outside the big blind missed the limits (5 to 6% turned, bot/eval/pot-trust.md); blind against blind, limped pots, big opens and the other 3-bet pots were never measured.
 * Each needs a new test, written down before it is counted. The button passes without that source (582 flops). The pots are told by name, line and key in menu.js (shutPot, shutLine, shutKey).
 */
export const FLOP_OPENERS = Object.freeze({ utg: "off", hj: "off", co: "off", btn: "on", other: "off" });
/** Tests set `pokeyOpeners` to look at the others: one word for all, or some by name. */
export const openerShut = (who) => who in FLOP_OPENERS && ((t) => (typeof t === "string" ? t : t?.[who]) ?? FLOP_OPENERS[who])(globalThis.pokeyOpeners) === "off";

const SEAT_NAMES = { utg: "UTG", hj: "HJ", co: "CO", btn: "the button" };
/** Who raised in the pots whose flops are graded, and in those that are not, after the big blind's call: [names, names]. */
export const openersBy = () => [false, true].map((shut) => Object.keys(FLOP_OPENERS).filter((w) => SEAT_NAMES[w] && openerShut(w) === shut).map((w) => SEAT_NAMES[w]));
/**
 * The size of a bet on a stored flop (sizeMark in menu.js), by who raised before the big blind called, and each of its two verdicts by itself. Off: whether to bet is graded as before, and of the size the app says only what
 * the solution mostly uses. Older verdicts on it count for nothing then. Since 1 January 2027, without the source of ranges that is mostly our own chart (bot/eval/SIZE-FLOP.md, last part):
 *   fine    passes for the button alone (at most 0.84% turned, limit 1.5)
 *   wrong   "too big": off everywhere. Nothing false for the button, but on two flops only; over all pots it misses the limit for large mistakes
 * For the other three both stay off even when their flops come back (FLOP_OPENERS). Pots with a 3-bet or a 4-bet never had a verdict on a size.
 */
const NO_SIZES = Object.freeze({ fine: "off", wrong: "off" });
export const FLOP_SIZES = Object.freeze({ btn: Object.freeze({ fine: "on", wrong: "off" }), co: NO_SIZES, hj: NO_SIZES, utg: NO_SIZES });
/** Tests set `pokeyFlopSizes`, {fine: "on", wrong: "on"} for every one of these pots. `mark`: "fine" or "wrong". */
export const sizeOn = (who, mark) => who in FLOP_SIZES && (globalThis.pokeyFlopSizes ?? FLOP_SIZES[who])[mark] === "on";

/**
 * The button's answers to a blind's 3-bet before the flop, hand by hand. Off since 1 January 2027: held against six other solutions 5 to 6% of the marks turned (limit 1.5), also counted the kinder way (bot/eval/ONE-RAISE-SOURCES.md).
 * The flops after them keep their grades, which have a test of their own (agree.js). Tests whose subject it is set `pokeyThrees` to "on".
 */
export const BLIND_THREES = "off";
export const threesOn = () => (globalThis.pokeyThrees ?? BLIND_THREES) === "on";

/**
 * TSolver's chart as the standard before the flop (tsolver.js, bot/eval/TSOLVER-STANDARD.md), decided by the player this app is made for, and not by a test. Off: our own chart has the say again.
 * On: first in before the small blind, the button and the big blind against one raise to 2.5 bb, and the opener against a 3-bet of these two, are graded by that chart; everything else before the flop has no grade. Tests set `pokeyTsolver`.
 */
export const TSOLVER_PRE = "on";
export const tsolverPre = () => (globalThis.pokeyTsolver ?? TSOLVER_PRE) === "on";
/** Is it a decision that this chart grades? `line` as in sureLine(). */
export function standardLine(line, n = 6, stack = 100) {
  const l = tsolverPre() && (Array.isArray(stack) ? stack : [stack]).every((x) => Math.abs((x ?? 100) - 100) <= 0.5) ? asSix(line.map(String), n) : null;
  if (!l || n < 6) return false;
  const up = l.findIndex((t) => t !== "f");
  if (up < 0) return l.length < 4;
  if (l.length === 6) return !!standardThree(l); // the opener against a 3-bet
  return up < 4 && (l[up] === "R" || (/^r[\d.]+$/.test(l[up]) && Math.abs(l[up].slice(1) - 2.5) < 0.01)) && l.slice(up + 1).every((t) => t === "f") && (l.length === 3 || l.length === 5);
}
/** The 3-bets its opener is asked about, at its own sizes: from the big blind after any open, and from the button. Those of the other seats come from a game without calls. */
const STANDARD_THREES = [0, 1, 2, 3].flatMap((i) => [[...Array(i).fill("f"), "r2.5", ...Array(4 - i).fill("f"), "r11"], i < 3 && [...Array(i).fill("f"), "r2.5", ...Array(2 - i).fill("f"), "r8.5", "f", "f"]]).filter(Boolean);
const standardThree = (l) => STANDARD_THREES.find((x) => sameLine(x, l));
const sameLine = (x, l) => x.length === l.length && x.every((y, i) => l[i] === y || (y[0] === "r" && (l[i] === "R" || (/^r[\d.]+$/.test(l[i]) && Math.abs(l[i].slice(1) - y.slice(1)) < 0.01))));
/** How often a drill comes. By those charts most of the hard hands are the big blind's, and the button against a raise has next to none (bot/eval/CHOOSING.md). */
const BY_TSOLVER = { open: 0.65, "vs-open": 0.1 };
export const weightOf = (d) => (tsolverPre() && BY_TSOLVER[d.id]) || d.weight || 0.5;

/** Are the questions on flops chosen by what habits get wrong (choose-flop.js)? Tests set `pokeyFlopChoice` to "on". */
export const FLOP_CHOICE = "on";
export const flopChoice = () => (globalThis.pokeyFlopChoice ?? FLOP_CHOICE) === "on";

/** Drills with such spots in them. They leave out the rest themselves (drills.js). */
export const SURE = new Set(["open", "bb-defend", ...(tsolverPre() ? ["vs-open"] : []), ...(threesOn() || tsolverPre() ? ["vs-3bet"] : []), "cbet-ip", "vs-cbet", "turn-barrel", "turn-defence", "river-call", "river-bet", "turn-probe", "draws", "vs-raise", "river-catch", "river-bluff", "turn-again", "river-thin", "how-much"].filter((id) => !drillShut(id)));
/**
 * 3-bet and 4-bet pots: the one drill on each counts as sure only on flops that were solved with several sets of starting ranges, graded where all of those agree (agree.js, bot/eval/THREEBET-AGREE.md and
 * FOURBET-AGREE.md: of the 4-bet pots only the cutoff against the button passed), and only once there are AGREED such flops of that kind. Until then it is not on the list. drills.js counts them and says so here. Everything else about these pots stays out, custom drills too. "Play the hand out" goes on to the flops of 3-bet pots, and ends there.
 */
export const THREE = "3bet-pots";
export const FOUR = "4bet-pots";
export const AGREED = 12;
export const admit = (flops, id = THREE) => void (flops >= AGREED ? SURE.add(id) : SURE.delete(id));
/** Which of the two a flop with such verdicts belongs to, by its name ("btn-bb3-Kd8c5h", "co-btn4-Kd8c5h"; "btn-bb34" is a 3-bet after a big open). */
export const agreeDrill = (id) => (/[a-z]4-\w+$/.test(id) ? FOUR : THREE);
/** Is practice kept to them? Browser and node tests of the other drills set `pokeyAllSpots`. */
export const onlySure = () => !globalThis.pokeyAllSpots && store.get("meta", "settings")?.allSpots !== true;

/** The raises the big blind's answers were checked for, hand by hand and each by itself (data/bb-exact.json). The charts answer every raise up to 3 bb in the very same way, which cannot be right: for any other size no grade counts. */
export const CHECKED_RAISES = [2, 2.5, 3];
/** The size in bb, if the big blind answers one raise to at most 3.5 bb, with everybody else out and 100 bb each; else null. */
export function usualRaise(line, n = 6, stack = 100) {
  const l = Array.isArray(line) && Math.abs(stack - 100) <= 0.5 ? asSix(line.map(String), n) : null;
  const up = l?.length === 5 ? l.findIndex((t) => t !== "f") : -1;
  const to = up >= 0 && up < 4 && /^r[\d.]+$/.test(l[up]) && l.slice(up + 1).every((t) => t === "f") ? +l[up].slice(1) : 0;
  return to > 0 && to <= 3.5 ? to : null;
}
/** The same where it is a size that was not checked. Bigger ones are known by charts of their own. */
export function otherSize(line, n = 6, stack = 100) {
  const to = usualRaise(line, n, stack);
  return to !== null && CHECKED_RAISES.every((x) => Math.abs(to - x) > 0.1 + 1e-9) ? to : null;
}
/**
 * Before the flop: did somebody limp, or call a raise, before this decision? Such a decision has no grade, whoever makes it. Our chart was held against other trainings of the same solver: where the others agreed, one more still turned
 * 8.7% of the grades against limpers and 3.9% with a raise and a call, hands that everybody folds left out (allowed: 1.5%, bot/eval/PREFLOP-AGREE.md). Not meant: the small blind's own limp, with only the big blind left. `line` as in sureLine().
 */
export const severalIn = (line, n = 6) => Array.isArray(line) && n > 2 && line.some((t) => /^c/i.test(t)) && line.findIndex((t) => t !== "f") !== n - 2;
export const SEVERAL_SAY = "With a limper or a caller in the pot before the flop, our charts are only a rough guide. Trained again, our solver often answers differently. So nothing is graded here.";
export const SEVERAL_SHUT = "Closed for now. With a limper or a caller in the pot, we do not know the right play well enough before the flop to grade yours.";
/**
 * Before the flop: does a grade rest on our chart alone where other trainings answer too differently (bot/eval/PREFLOP-ALONE.md: 4 to 7% of the grades that the others agreed on turned with one more, allowed is 1.5%)? Gives the kind, or null:
 *   depth   the chart for 20, 40 or 200 bb is read, which the engine does below 66 and above 140 bb. What counts is what the player to act can win or lose
 *   two     a table of two
 *   small   folded to the small blind
 *   blinds  folded to the small blind, who limped, raised or went all-in
 *   three   the raiser against a 3-bet, but for the two lines of checkedThree(). Hands measured by themselves keep their grade (aloneOf in model.js)
 *   cold    a raise and a 3-bet, and the player is not in the pot yet
 *   four    raised three times or more
 *   one     one raise, and the player is not in the big blind (4.6% turned, bot/eval/PREFLOP-AGREE.md)
 *   big     the big blind against a raise to more than 3.5 bb (6.6% turned, the same)
 *   few     first in, or the big blind against one raise, at three to five seats: never measured there
 *   uneven  by TSolver's chart: a line that has grades, and somebody has more or less than 100 bb
 *   early   the same with one of the seats that only tables of seven and eight have: never measured
 * A single hand in a spot with grades can be left out as well: "apart" (apart.js, by aloneOf in model.js).
 * What is left, and has grades: first in from the last six seats but the small blind, and the big blind against one usual raise from them. Both are kept and not passed: solved hand by hand with our own ranges, not yet tested with other ranges (bot/eval/ONE-RAISE-SOURCES.md).
 * `stack`: one for all, or a list by seat. Limpers and callers are for severalIn(), which is asked first.
 */
export function aloneIn(line, n = 6, stack = 100) {
  if (!Array.isArray(line) || standardLine(line, n, stack)) return null;
  const at = (i) => (n === 2 ? 1 - i : (i + 2) % n); // the seat that acts as number i
  const [out, done, acted] = [new Set(), new Set(), new Set()]; // folded, all-in, had a turn
  let queue = Array.from({ length: n }, (_, i) => i);
  let ups = 0;
  for (const t of line.map(String)) {
    const p = queue.shift();
    if (p === undefined) return null;
    acted.add(p);
    if (t === "f") out.add(p);
    if (t === "a") done.add(p);
    if (/^[raR]/.test(t)) {
      ups++;
      queue = Array.from({ length: n - 1 }, (_, i) => (p + 1 + i) % n).filter((q) => !out.has(q) && !done.has(q));
    }
  }
  const me = queue[0];
  if (me === undefined) return null;
  const has = (i) => (Array.isArray(stack) ? stack[at(i)] ?? 100 : stack);
  const deep = Math.min(has(me), Math.max(...Array.from({ length: n }, (_, i) => i).filter((i) => i !== me && !out.has(i)).map(has)));
  if (deep <= 65 || deep > 140) return "depth";
  if (n === 2) return "two";
  if (tsolverPre() && standardLine(line, n, 100)) return "uneven"; // the line has grades, with 100 big blinds in front of everybody
  const first = line.findIndex((t) => t !== "f");
  const early = (i) => i < n - 6; // a seat that a table of six does not have
  if (first < 0) return me === n - 2 ? "small" : n < 6 ? "few" : early(me) ? "early" : null;
  if (first === n - 2) return "blinds";
  if (ups === 1) return me !== n - 1 ? "one" : n < 6 ? "few" : early(first) ? "early" : line[first] !== "R" && !(/^r/.test(line[first]) && +String(line[first]).slice(1) <= 3.5) ? "big" : tsolverPre() ? "size" : null;
  return ups < 1 ? null : ups > 2 ? "four" : !acted.has(me) ? "cold" : threesOn() && checkedThree(line, n, Math.abs(deep - 100) <= 0.5 ? 100 : deep) ? null : "three";
}
const WHERE = {
  depth: "With stacks much shorter or deeper than 100 big blinds", two: "At a table of two before the flop", small: "For the small blind when everybody folds to it", blinds: "Blind against blind before the flop",
  three: "Against this 3-bet before the flop", cold: "With a raise and a 3-bet in front of you", four: "After a 4-bet before the flop",
  one: "Against a raise when you are not in the big blind", big: "Against a raise to more than 3.5 big blinds", few: "At a table of three to five before the flop", early: "With one of the first seats of a big table in the hand", apart: "With this hand in this spot", uneven: "With stacks other than 100 big blinds each", size: "Against a raise to another size than 2.5 big blinds", chart: "In this spot before the flop", nocall: "With this seat against a raise",
};
/** Said where such a decision is shown, before "so this does not count", and on a drill that is closed. */
export const aloneSay = (kind) => kind === "nocall" ? "The chart we grade by has no call for this seat. So it does not say that calling is wrong, and some of its 3-bets may only be there because it cannot call. So nothing is graded here." : kind === "chart" ? "We do not grade this spot before the flop. Take the chart as a guide." : `${WHERE[kind]}, our charts are only a rough guide. ${kind === "few" || kind === "early" ? "They have not been checked there yet" : kind === "apart" ? "Our own checks of it do not agree" : kind === "size" ? "The chart we grade by has no answer for it" : kind === "uneven" ? "The chart we grade by has no answer for them" : "Trained again, our solver often answers differently"}. So nothing is graded here.`;
export const aloneShort = (kind) => kind === "nocall" ? "The chart has no call for this seat, so this" : kind === "chart" ? "We do not grade this spot, so this" : `${WHERE[kind]} our charts are only a rough guide, so this`;
export const aloneShut = (kind) => `Closed for now. ${WHERE[kind]}, we do not know the right play well enough to grade yours.`;
/** Drills before the flop of nothing but such hands. They stay for their names and their old answers; for each, why it is closed. */
export const PRE_SHUT = { limpers: SEVERAL_SHUT, squeeze: SEVERAL_SHUT, "live-pots": SEVERAL_SHUT, blinds: aloneShut("blinds"), "vs-4bet": aloneShut("four"), ...(!tsolverPre() && { "vs-open": aloneShut("one") }), ...(!threesOn() && !tsolverPre() && { "vs-3bet": aloneShut("three") }), "big-opens": aloneShut("big"), short: aloneShut("depth") };
/** Why a drill on flops is closed. */
export const FLOPS_SHUT = "Closed for now. On these flops our answers have not passed our checks, so we cannot grade yours.";
/** Why a drill is closed, whoever asks for it, or "". */
export const closedSay = (id) => PRE_SHUT[id] || (id === "cbet-oop" && openerShut("other") ? FLOPS_SHUT : "") || (drillPart(id) && drillShut(id) ? lateBack() : "");
/** A line of the lists in seats.js that a drill may deal at 100 bb. Left out too: the cutoff against the button's 3-bet, where only single hands were measured and have a grade. */
export const canGrade = (line, n = 6) => {
  const l = asSix(line, n);
  return !severalIn(line, n) && !(l?.length === 5 && /^[rR]/.test(l[4]) && l.slice(0, 4).every((t) => t === "f")) && !aloneIn(line, n);
};
/** A line at a table of `n` as six seats see it, or null when a seat that six do not have is still to act or did more than fold. */
export function asSix(line, n) {
  const extra = n - 6;
  if (!(extra >= 0 && extra <= 2) || line.length < extra || line.slice(0, extra).some((t) => t !== "f")) return null;
  return line.slice(extra);
}
/** The 3-bets the opener's answers were checked for, at these sizes only. */
const THREES = ["f f f r2.5 f r10", "f f f r2.5 r10 f"].map((l) => l.split(" "));
/** The one of them that a line is, with its sizes, or null. The line may leave the sizes open ("R"). With TSolver's chart as the standard: the 3-bets that chart is asked about. */
export function checkedThree(line, n = 6, stack = 100) {
  const l = Math.abs(stack - 100) <= 0.5 ? asSix(line.map(String), n) : null;
  if (tsolverPre()) { const at = l && standardThree(l); return at ? [...Array(n - 6).fill("f"), ...at] : null; }
  const same = (t, x) => t === x || (x[0] === "r" && (t === "R" || (/^r[\d.]+$/.test(t) && Math.abs(t.slice(1) - x.slice(1)) <= 0.1)));
  const at = l && THREES.find((x) => x.length === l.length && x.every((y, i) => same(l[i], y)));
  return at ? [...Array(n - 6).fill("f"), ...at] : null;
}
/**
 * Is a line one the solver is sure of: tokens as in drills.js ("f", "c", "x", "R" or "r2.5", "a")? Before the flop it ends where the player
 * is to act; with `flop` it is a whole round of betting that led to one.
 */
export function sureLine(line, { n = 6, stack = 100, flop = false } = {}) {
  const l = asSix(line.map(String), n);
  if (!l || stack !== 100) return false;
  if (!flop && tsolverPre()) return standardLine(line, n, stack);
  if (!flop && threesOn() && checkedThree(line, n, stack)) return true; // of these only some hands: mayDeal() in bb-exact.js
  const up = l.findIndex((t) => t !== "f");
  if (up < 0) return !flop && l.length < 4; // folded to a seat before the small blind
  if (up > 3 || !/^(R|r[\d.]+)$/.test(l[up]) || +l[up].slice(1) > 3.5) return false; // one raise of the usual size, not from a blind
  const after = l.slice(up + 1);
  if (!flop) return after.every((t) => t === "f") && l.length === 5 && otherSize(line, n, stack) === null; // only the big blind's answer, to a raise it was checked for
  const calls = after.flatMap((t, i) => (t === "c" ? [up + 1 + i] : t === "f" ? [] : [-1]));
  return l.length === 6 && calls.length === 1 && calls[0] === 5 && !openerShut(["utg", "hj", "co", "btn"][up]);
}
