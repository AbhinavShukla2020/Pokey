// Where practice spots come from: the popular drills, custom drills, full hands against the solver,
// the adaptive mix, look-alike spots for review, and rebuilding an old answer.
//
// Decision keys (stored in every attempt as `k`), always read together with the hero's cards:
//   "pf|f f r2.5"             a preflop line, 6-max, 100 bb each. "pf|f f r2.5|40" is the same with 40 bb, and
//                             "pf|f f r2.5|100|8" one at a table of eight (seats.js).
//   "btn-bb-Kd8c5h|0.1.Th.0"  a flop from the library and the steps after it: action indices and dealt cards.
//   "f:f-f-f-r2.5-f-c:100:Kd8c5h|0.1"  the same for a flop solved on this device (flop-pool.js): the id says all.
// Actions keep their index in the solved tree, so a key means the same hand for as long as the flop is in the
// library. `replay` turns both kinds back into a full decision.
import { holding } from "./multiway-lib.js";
import { alone } from "./third-man.js";
import { bb, clamp, draw, pct, pick, sum } from "./util.js";
import { RAKE } from "./dealer.js";
import { CLASS, COMBOS, className, classCombos, classOf, classSize, combo, listed, name, parse, prettyAll, rank, read, suit } from "./cards.js";
import { kindOff, agreed, aloneOf, SHUT_SAY, deepSay, fair, GRADES, SEATS, STREETS, actLabel, actSay, counts, doubtful, fineOf, grade, RARE, isAggro, kindOf, margin, preflopDecision, preflopMix, price, readAct, seatsOf, slight, wrongLine, byKind, byRanges, rangesSay, isLate } from "./model.js";
import { because, mainOf as mainPlay, meet, seen } from "./because.js";
import { turnParts } from "./why-parts.js";
import { TELL, meetPre, weigh } from "./preflop-why.js";
import { fitsFacets } from "./flop-kinds.js";
import { engine, equity, preflop, sizeDoubt, sizeNote, stopSolve, untaught, worthWaiting } from "./engine.js";
import { Tree, libraryIndex } from "./tree.js";
import { openerOf, recorded, shutPot, ungraded } from "./menu.js";
import { MATCHUPS, between as suitsOf, bigOpen, byShare, canon, depthOf, flopOf, inLibrary, kept, lineKey, lineOf, onHand, openBook, openOf, libraryId, opened as ownFlops, optAt, plainLine, recolour, tellAt, useLibrary } from "./flop-pool.js";
import { GONE, NEWER, noFlop } from "./menu.js";
import { openLimit } from "./open-limit.js";
import { acting, bigNow, bigOpens, bigTables, linesOf, looseNow, loosely, looseThreeBets, openingChart, preKey, preOpt, readPreKey, seatsFor, wantedSeats } from "./seats.js";
import { parseRange } from "./theory.js";
import { ROUGH, outOfOrder, disorder } from "./tutor-facts.js";
import { drillNames, drillWeights, averaged, flatten, handKind, rated } from "./leaks.js";
import * as store from "./store.js";
import { flopFits, kindOfHand, planBehind, planName, planOf, planSay, seatNo, handsOn, turnFits, uidOf } from "./playbook.js";
import { hunch } from "./patterns.js";
import { hasAgreed, agreeIn } from "./agree.js";
import { CHECKED_RAISES, FOUR, SURE, THREE, admit, SEVERAL_SHUT, agreeDrill, aloneIn, aloneShut, canGrade, tsolverPre, flopChoice, weightOf, PRE_SHUT, FLOPS_SHUT, closedSay, lateGraded, openerShut, openersBy, checkedThree, onlySure, sureLine, threesOn, lateCharts, lateOwn, lateState, lateBack, drillPart, drillShut, drillStored } from "./trust.js";
import { byChart } from "./tsolver.js";
import { recordOf, loadBB, mayDeal } from "./bb-exact.js";
import { LATE_DRILLS } from "./late-drills.js";
import { oneSize } from "./size-mark.js";
import { sizeLine as sizeSay } from "./plain.js";
import { bring, ownTree } from "./late-tree.js";
import { give, nameOf, readyFor, readyIds, readyList, readyStreets, readyTold, turned } from "./late-ready.js";
import { balance, clearHand, eased, isBeginner, leadOf, narrow, splitOf } from "./beginner.js";
import { isException, isRare, lookOf, lureOf, raiserOf, sayings, usualHere } from "./habits.js";
import { sheetOf } from "./pre-sheet.js";
import { nextPre } from "./choose.js";
import { AIMS as BY_HABIT, getsThrough, fairIn, nextType, readType, typeOf, weigh as balanced } from "./choose-flop.js";
import { leanIn } from "./lean.js";
import { bothSides, lineFits, lineOf as studyLine, walkLine } from "./study-line.js";
import { hinted, noLonger, lateGone } from "./guessed-answers.js";
import { json } from "./files.js";
import { MULTI_DRILLS, pots, potsIn, replayMulti, similarMulti, stockMulti } from "./multiway.js";
import { openOf as openHand, turnedSay, withNever } from "./close-opens.js";

const ALL_POS = acting(8); // in the order they act before the flop
export const KIND = kindOf;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Is this drill, or a question about ranges or a whole hand, to be kept to what the solver is sure of (trust.js)? One asked for by name that has nothing of that kind is not. */
const held = (id) => onlySure() && (SURE.has(id) || id === "ranges" || id === "full-hand");
/** The same for whatever deals: a drill may decide for itself (`only()`), as custom ones and look-alikes do. */
const keeps = (d) => (d.only ? d.only() : held(d.id));
const given = (v) => v !== undefined && v !== null && v !== "";

/**
 * The solved flops. Nothing that loads this module waits for their list: until it is here Practice deals before the flop, and a drill that
 * needs a flop waits by itself. A list that takes more than 8 seconds counts as missing, and is still taken when it comes after all.
 */
let FLOPS = [];
let known = false; // is it known which flops there are?
const list = libraryIndex().then((l) => (useLibrary((FLOPS = l.filter((x) => !ungraded(recorded(x.betting))))), (known = true), offer()));
/** Then the verdicts on 3-bet and 4-bet pots (agree.js): with enough of them the drill on those pots comes to the others. Nothing waits for it but these drills. */
const agreeing = Promise.race([list.then(agreeIn).then(() => { for (const id of [THREE, FOUR]) admit(FLOPS.filter((e) => hasAgreed(e.id) && agreeDrill(e.id) === id).length, id); offer(); }), sleep(8000)]).catch(() => {});
/** Resolves once the list is here, or will not be waited for any longer. */
export const flopsIn = Promise.race([list, sleep(8000)]).catch(() => {}).then(() => known || ((known = true), offer()));
/** The same for the list of pots with three or more players as well. */
export const listsIn = Promise.all([flopsIn, potsIn.then(() => offer())]);
pots.then(() => offer(), () => {}); // also when it comes later than that
/** Resolves once all flops on hand are known. */
const opened = Promise.all([ownFlops, flopsIn]);
readyList().then((l) => void (READY = l)); // hands of turns and rivers solved ahead: a small list, asked for beside that of the flops
/** Is it known that there is no solved flop at all? */
export const noFlops = () => known && !flops().length;
/** Every flop there is to deal from: the library, then those solved on this device where menu.js allows them. Nothing else is dealt, and nothing is solved for it. */
export const flops = () => [...FLOPS, ...kept().filter((e) => !inLibrary(e))];

/* ---------- picking hands ---------- */

/** How much each kind of hand is dealt, [easy, medium, hard], from gentle to demanding. */
const LEVELS = { 1: [0.4, 0.9, 0.7], 2: [0.13, 0.5, 1], 3: [0.04, 0.25, 1] };
const levelOf = (opt) => LEVELS[clamp(Math.round(opt.level || 2), 1, 3)];

/** 0 easy, 1 medium, 2 hard: how near a starting hand is to a change of plan on the chart. */
function preflopHardness(grid) {
  const main = grid.map((q) => (q ? q.indexOf(Math.max(...q)) : -1));
  const near = (k, d) => {
    const [r, c] = [Math.floor(k / 13), k % 13];
    for (let y = -d; y <= d; y++) for (let x = -d; x <= d; x++) {
      if (r + y < 0 || c + x < 0 || r + y > 12 || c + x > 12) continue;
      const m = main[(r + y) * 13 + c + x];
      if (m >= 0 && m !== main[k]) return true;
    }
    return false;
  };
  return grid.map((q, k) => (!q ? 0 : Math.max(...q) < 0.9 || near(k, 1) ? 2 : near(k, 2) ? 1 : 0));
}
/** The same after the flop, from how much the second-best kind of action gives up. */
function postHardness(h, acts, pot) {
  const best = {};
  acts.forEach((a, i) => (best[KIND(a)] = Math.max(best[KIND(a)] ?? -1e9, h.ev[i])));
  const [x, y] = Object.values(best).sort((a, b) => b - a);
  const gap = y === undefined ? 1 : (x - y) / Math.max(pot, 1);
  return gap < 0.003 ? 1 : gap < 0.07 ? 2 : gap < 0.2 ? 1 : 0;
}
/** The same for a decision that is made already. */
export const hardnessOf = (d) => postHardness(d, d.acts, d.pot);
/**
 * How many of the spots after the flop are close ones, by level. Between two players about seven hands in ten are: the two best kinds of play are
 * then nearer to each other than the solution can be off (margin in model.js), and the answer ends "close" or without a grade. Such spots
 * belong to the game and teach that they matter little, but a run of them teaches nothing else. Only what is dealt is chosen here.
 */
const CLOSE = { 1: 0.1, 2: 0.15, 3: 0.25 };
const closeShare = (opt) => CLOSE[clamp(Math.round(opt.level || 2), 1, 3)];
/** Clearly more than the solution can be off: this many times margin(). */
const CLEAR = 1.5;
/** How far the best kind of play is ahead of the next one, in margins. */
function gapOf(h, acts, pot, off) {
  const best = {};
  acts.forEach((a, i) => (best[KIND(a)] = Math.max(best[KIND(a)] ?? -1e9, h.ev[i])));
  const [x, y] = Object.values(best).sort((a, b) => b - a);
  return y === undefined ? 99 : (x - y) / Math.max(pot, 1) / off;
}
/**
 * New weights for the hands of one place, so that the best play is mostly clear. Each play stays the answer about as often as it was: clear bets are
 * commoner than clear checks, and a drill where the answer is always "bet" teaches to bet. A play without clear hands is dealt with the clearest it
 * has, where all of them are close at a third of its share, a rare play at more. No hand counts for more than five times its weight, or the same few would come round.
 * `gaps`: how far the best play is ahead, in margins. null where nothing here is clear.
 */
function clearer(w, gaps, plays, names) {
  const out = w.map(() => 0);
  const rare = 0.25 * sum(w);
  let clear = 0;
  for (const k of new Set(plays)) {
    const mine = w.flatMap((x, i) => (plays[i] === k && x > 0 ? [i] : []));
    const all = sum(mine.map((i) => w[i]));
    if (!all) continue;
    const [least, l] = [CLEAR, 1, 0].map((g) => [g, mine.filter((i) => gaps[i] >= g)]).find(([g, x]) => !g || (new Set(x.map((i) => names[i])).size >= 3 && 5 * sum(x.map((i) => w[i])) >= all / 2));
    const more = Math.min(5, all / sum(l.map((i) => w[i])));
    for (const i of l) out[i] = w[i] * more * (least ? 1 : all < rare ? 0.6 : 0.3);
    clear += least > 0;
  }
  return clear ? out : null;
}
/**
 * How hard the hands are for a person (habits.js), by level: the shares dealt from hands that most of the habits get wrong (`hard`), from hands that look the
 * same in the same spot and where the plain play is right (`twin`), and how often one that no habit gets wrong may come up among the others (`dull`).
 * "hard": the player's own choice. Without the twins the opposite of what a hand looks like would always be the answer. After the flop (`flop`, `late`: turn and river) that goes for the other levels
 * too: there most hands that are not trivial are hard ones. Too few twins and the opposite wins: with a third of them it was right on 67% of the flops and rivers and on 80% of the turns to bet.
 */
const AIMS = {
  1: { hard: 0.1, twin: 0, dull: 1 }, 2: { hard: 0.35, twin: 0, dull: 0.12, flop: { hard: 0.4, twin: 0.2 }, late: { hard: 0.33, twin: 0.27 } }, 3: { hard: 0.55, twin: 0, dull: 0.04, flop: { hard: 0.55, twin: 0.25 }, late: { hard: 0.47, twin: 0.26 } },
  hard: { hard: 0.5, twin: 0.5, dull: 0 },
};
/** Drills where nearly every hand that is not trivial is a hard one: so many more of the look-alikes there, and fewer hard hands. */
const LURING = { draws: 0.12, "vs-raise": 0.1 };
/** The lowest level deals hands as they come. Facing a flop bet more than half of those were ones that no simple player gets wrong: with these shares there are about half as many, as many hard ones as before, and the basic rules are right about as often. */
const FEWER = { "vs-cbet": { hard: 0.05, twin: 0.2, dull: 0.5 } };
/**
 * First in, before the flop. Only about two dozen opens are hard and sure, all of them raises, and with every other hand what looks right is right. So with fewer of them than half,
 * going by looks wins, and with fewer clear folds beside them always raising does.
 */
const OPENS = { 2: { hard: 0.44, twin: 0.42 }, 3: { hard: 0.5, twin: 0.42 }, hard: { hard: 0.5, twin: 0.5 } };
/** A hand of before may come again on Adapts once so many others have come since, where the hard ones are used up. On Hard only if the player asks for it (`opt.back`). Every hand dealt then says that they come round
 * (`d.round`: "all" where not only the hard ones are used up, "some" where others are left as well), and only after the answer which one it was (`d.before`): told sooner, it would give away that the hand is not what it looks like. */
const AGAIN = 60;
/** What the next deal looks for: "hard", "twin", "live" (not one that every habit gets right) or null, as it comes. */
function aimOf(opt, street = 0, id = "", first = false) {
  if (opt.clear || isBeginner()) return null;
  const lv = opt.hard ? "hard" : clamp(Math.round(opt.level || 2), 1, 3);
  const at = { ...AIMS[lv], ...(first && OPENS[lv]) };
  const a = { ...at, ...(street > 1 ? at.late : street > 0 && at.flop), ...(lv === 1 && street === 1 && FEWER[id]) };
  const more = opt.hard ? 0 : Math.min(a.hard, LURING[id] || 0);
  [a.hard, a.twin] = [a.hard - more, a.twin + more];
  const x = Math.random();
  return x < a.hard ? "hard" : x < a.hard + a.twin ? "twin" : Math.random() < a.dull ? null : "live";
}
/** Which of these hands of one spot fit: `looks` from lookOf(), null for a hand that is out. A twin needs a hard hand beside it that looks the same;
 * `all`: the same hands with those the player has had, which still count as the hard one beside it. `turned(i)`: is it hard in another spot, where the answer is the other way round? That is the best look-alike of all.
 * `loose`: where no place has one (flop bets seldom do), a hand that only some of the simple players get wrong and the basic rules get right. */
function fitting(aim, looks, loose, all = looks, turned = null) {
  const lures = aim === "twin" && new Set(all.filter((l) => l?.hard).map((l) => l.look));
  return looks.map((l, i) => !!l && (aim === "hard" ? l.hard : aim === "twin" ? l.plain && !l.hard && (loose ? !l.trivial : lures.has(l.look) || !!turned?.(i)) : !l.trivial));
}
const fitsAim = (aim, l) => (aim === "hard" ? l.hard : aim === "twin" ? l.plain && !l.hard : !l.trivial);
/** How often each kind of play is the answer among hard hands, so that it cannot be guessed by what hard hands mostly want: about as in all others, with fewer raises over a bet. */
/**
 * Acting first after a raise that got called, a check is graded wrong for only 70 different hands on these 39 of 354 stored flops, and a bet for 3,701 (bot/eval/CBET-OOP.md). So a deal whose answer is to be a bet
 * goes to one of them at once. Nearly all such bets look like a check: with them most of the checks have to be what they look like (`LURE`), or the opposite of the look would win.
 * test/practice/cbet-oop.test.mjs holds the list against the stored flops.
 */
const BETS = { id: "cbet-oop", share: 0.42, LURE: 0.8, on: new Set(Object.entries({ "co-btn": "As6d2h AcQd2d", "hj-btn": "Kh9s9c", "utg-btn": "As6d2h", "hj-co": "AcJsTs As6d2h As6d4d", "utg-co": "As6d2h", "utg-hj": "AcJsTs", "hj-btn5": "Kh9s9c", "utg-btn5": "Kh9s9c", "hj-co5": "Qs7h4h", "sb-bb": "8c5s3h As6d2h AcQd2d AhQs8d As8c4c Ad8c5c AdJc2c AdJh7s AdKdKc AhJs5s AsKh8h KcJc6c QdJh9s Kh8d4c Kh8s4s Qs8h4s Tc7c4d Td7c3c Td7c3d Td7c5c Td7h2s Th7h3s Th7s4h Ts6c3d Ts7h4h", "iso-sb-btn": "AcJsTs 7s3h3d" }).flatMap(([pot, l]) => l.split(" ").map((b) => `${pot}-${b}`))) };
export const betFlops = () => BETS.on;
const EVEN = { own: { check: 0.5, raise: 0.5 }, first: { fold: 0.5, raise: 0.5, call: 0.3 }, facing: { fold: 0.45, call: 0.33, raise: 0.22 } };
const evenOf = (acts, first) => EVEN[acts.some((a) => a.t === "x") ? "own" : first ? "first" : "facing"];
/**
 * Looks for hard hands with a certain answer, drawn anew for each deal, so that EVEN holds over many hands and not only within one spot.
 * (ok, best, acts, first) -> the hands of `ok` with that answer, or null where there are none and other places should be looked at. After `tries` of those any answer will do.
 */
function answerFor(aim, tries, even) {
  const goal = aim && new Map(Object.entries(EVEN).map(([k, m]) => [m, ((x) => Object.keys(x)[draw(Object.values(x))])((even || EVEN)[k])]));
  const pickOut = (ok, best, acts, first) => {
    if (aim === "live" || tries <= 0) return ok;
    const l = ok.map((x, i) => x && best[i] === goal.get(evenOf(acts, first)));
    return l.some(Boolean) ? l : null;
  };
  return Object.assign(pickOut, { missed: (n = 1) => void (tries -= n) });
}
/** Before the flop: is there something about a hand, suited, connected or with a high card and no small one? */
const somewhat = (c) => ((x, y) => x === y || suit(c[0]) === suit(c[1]) || (x - y <= 2 && y >= 3) || (x >= 8 && y >= 5))(...[rank(c[0]), rank(c[1])].sort((a, b) => b - a));
/** Shares of these answers as they come. */
const asDealt = (w, best) => w.reduce((m, x, i) => (x > 0 && best[i] && (m[best[i]] = (m[best[i]] || 0) + x), m), {});
const NOTHING_HARD = "You have seen the different hard hands we have here. More come up in other drills, or choose Adapts for every kind of hand.";
/** `n`: how many hard hands the drill had, where that is known; `first`: opens. `again`: can the same ones be dealt once more? */
const spent = (n, first) => Object.assign(new Error(n ? `You have had ${n === 1 ? "the one hard hand" : `all ${n} hard hands`} we have here, and hands that look like ${n === 1 ? "it" : "them"}.${first ? " There are so few because most opens are either plain or too close to grade." : ""}` : NOTHING_HARD), { spent: true, ...(n && { again: true }) });
/** The same for the drills in which a fold is wrong half the time (`half`): the hands to go on with run out first. */
const onlyFolds = () => Object.assign(new Error("You have had the hard hands we have here in which folding is a mistake. Nearly all that are left are folds, and you would soon know the answer without looking. Play them again, switch to Adapts for ordinary hands, or choose another drill."), { spent: true, again: true });
/** The same on graded flops (choose-flop.js): the kinds of hands that fool a habit run out before the others do. */
const onlyHabits = (pre) => Object.assign(new Error(`You have had the rarer hard hands we have here. With what is left, one simple habit would get most of them right. Play them again${pre ? "" : ", most of them in other suits"}, switch to Adapts, or choose another drill.`), { spent: true, again: true });
/** What practice keeps with a decision of how hard it is. */
export const withLook = (d, opt, aim) => Object.assign(d, { look: d.multi ? null : Object.assign(lookOf(d), aim === "twin" && { twin: true }), ...(opt?.hard && { picked: true }) });

/** Deal more hands where a habit (say, folding too much) would be the wrong answer. */
const against = (tend, acts, freq) => (!tend || !acts.some((a) => KIND(a) === tend) ? 1 : 0.5 + 2 * (1 - sum(acts.map((a, i) => (KIND(a) === tend ? freq[i] : 0)))));

/** How much a hand is wanted, for who asks by the answer it would leave behind (`opt.tells`, see retest.js). `x.place`: {entry, p, view}, after the flop, for who has to grade it (skill-deal.js). */
const wanted = (tells, x, h) => (tells ? tells({ ...x, c: [...h.cards], x: x.acts, f: h.freq.map((q) => 100 * q), e: h.ev, hd: h.hard }) : 1);

const cardsText = (cs) => [...cs].sort((a, b) => b - a).map(name).join("");
const sigOf = (key, cards) => `${key}:${className(classOf(...cards))}`;
/** The same name for a stored answer, or null where it cannot be told any more. */
export function sigOfAnswer(a) {
  const [id, path = ""] = String(a?.k || "").split("|");
  if (a?.c?.length !== 2 || id === "mw") return null;
  if (id === "pf") return sigOf(a.k, a.c);
  const e = lineOf(id) || (a.b?.length >= 3 && named(id) && { ...named(id), board: a.b.slice(0, 3).map(name).join("") });
  return e ? sigOf(placeOf(e, path.split(".").filter(Boolean).map((s) => (/^\d+$/.test(s) ? +s : s))), a.c) : null;
}
/** Names a decision after the flop whatever suits it is dealt in, so it does not come round again in other colours. */
const placeOf = (entry, steps) => `${lineKey(entry)}|${canon(entry.board)}|${steps.filter((x) => typeof x === "number").join(".")}`;

/* ---------- before the flop ---------- */

const R = "R"; // a raise, sized when the line is built
/** Every situation at a table of six; seats.js has them for any table. */
const LINES = linesOf(6);
const SPOT_WORDS = { rfi: "opening the pot", vs_open: "facing an open", vs_3bet: "facing a 3-bet", vs_4bet: "facing a 4-bet", squeeze: "squeezing", vs_limp: "playing against limpers", vs_iso: "facing a raise over limpers", bvb: "blind against blind" };

/** Give the raises in a line real sizes, near the ones the solver was trained on but not always the same. `live`: the sizes of live tables. */
async function sizeLine(plan, stack, n = 6, live = false) {
  const three = checkedThree(plan, n, stack);
  if (three) return three; // measured, and graded, at these sizes only
  const line = [];
  const opens = store.get("meta", "settings")?.opens; // the size usual at the player's table
  for (const t of plan) {
    if (t !== R) {
      line.push(t);
      continue;
    }
    // Live players raise limpers big, and the charts have such a raise as a line of its own.
    const pf = await preflop([...line], { ...preOpt(stack, n), ...(live && line.includes("c") && { big: true }) });
    const a = pf.acts?.find((x) => x.t === "r" && !x.allin);
    if (!a) {
      if (!pf.acts?.some((x) => x.allin)) return null;
      line.push("a");
      continue;
    }
    let to;
    if (pf.raises === 0 && !line.includes("c")) {
      // Charts that borrow their answers for seven and eight seats are steady against big opens only when nobody has called them.
      const one = plan.filter((x) => x !== "f").length === 1 && plan.length === n - 1 && plan.at(-1) === "f"; // the big blind's answer to one raise has grades for the sizes that were checked, and for no others
      const big = !one && stack >= 100 && (live || (opens && !onlySure())) && (bigNow() || !plan.includes("c"));
      const most = plan.filter((x) => x === R).length > 1 ? await openLimit() : Infinity; // no size there that the answers to a 3-bet do not hold for
      to = one || (!big && sureLine(plan, { n, stack })) ? pick(tsolverPre() ? [2.5] : [...CHECKED_RAISES, 2.5]) : big ? pick(most < 5 ? [4] : opens === 5 ? [5] : live ? [4] : [4, 4, 5]) : stack < 60 ? pick([2, 2, 2.2, 2.5]) : line.length === n - 2 ? pick([2.5, 3, 3, 3.5]) : pick([2, 2.2, 2.5, 2.5, 2.5, 3]);
    } else to = Math.round(a.to * pick([0.9, 1, 1, 1, 1.12]) * 2) / 2;
    line.push(to < pf.minTo || to > pf.maxTo * 0.6 ? "r" + a.to : "r" + to);
  }
  return line;
}

/** "BB vs BTN open", worked out from what happened so an old hand gets the same name. */
function preflopTitle(pf, stack) {
  const nm = SEATS[pf.seats.length];
  const me = nm[pf.seat];
  const up = pf.log.findIndex((l) => l.a.t === "r");
  const ups = pf.log.filter((l) => l.a.t === "r");
  const limps = (up < 0 ? pf.log : pf.log.slice(0, up)).filter((l) => l.a.t === "c");
  const last = ups[ups.length - 1];
  const callers = last ? pf.log.slice(pf.log.lastIndexOf(last) + 1).filter((l) => l.a.t === "c") : [];
  let t;
  if (!last) t = !limps.length ? `${me} first in` : limps.length === 1 ? `${me} vs ${nm[limps[0].seat]} limp` : `${me} vs ${limps.length} limpers`;
  else {
    const who = nm[last.seat];
    if (ups.length === 1) t = limps.some((l) => l.seat === pf.seat) ? `${me} vs ${who} raise after limping` : limps.length ? `${me} vs ${who} raise over ${limps.length > 1 ? `${limps.length} limps` : "a limp"}` : `${me} vs ${who} open`;
    else if (ups.length === 2) t = limps.some((l) => l.seat === last.seat) ? `${me} vs ${who} limp and reraise` : `${me} vs ${who} 3-bet`;
    else t = `${me} vs ${who} ${ups.length + 1}-bet`;
    if (callers.length) t += callers.length > 1 ? ` and ${callers.length} calls` : ` and ${nm[callers[0].seat]} call`;
  }
  return t + (stack === 100 ? "" : `, ${bb(stack)} bb`);
}

/** Frequencies for a class, exactly summing to one, or null when the solver knows nothing here. */
function gridFreq(pf, k) {
  const q = pf.grid?.[k];
  const t = q ? sum(q) : 0;
  // An even split over everything means the hand was never trained here.
  if (t < 0.97 || q.length < 2 || untaught(q)) return null;
  return q.words ? q : q.map((x) => x / t);
}
/** `stacks`: what every seat began with, where they differ. */
export async function preflopSpot(pf, line, stack, cards, drill, stacks) {
  const freq = gridFreq(pf, classOf(...cards));
  if (!freq || !pf.known) return null;
  const n = pf.seats.length;
  const key = preKey(line, stacks || stack, n);
  const opt = stacks ? { stacks } : preOpt(stack, n);
  const doubt = await sizeDoubt(line, opt).catch(() => null);
  const own = pf.measured?.[classOf(...cards)];
  const settled = own?.three && own.how === "clear"; // measured by itself: no rough guide
  return weigh(preflopDecision(pf, line, cards, { key, title: preflopTitle(pf, stack), drill, freq, stackSize: stack, wide: (loosely(line, n) && !settled && !pf.standard?.graded) || undefined, sig: sigOf(key, cards), ...(doubt && { doubt: doubt.text, lean: doubt.lean }) }), opt);
}

/** The lines of a drill at a table of n: its own list for six, or all that fit its rule. */
const linesAt = (d, n) => (n === 6 && d.lines ? d.lines : linesOf(n).filter(d.keep).map((l) => (d.share ? { ...l, w: l.w * d.share(l) } : l)));
/** How many seats a drill is dealt at. Fixed by the drill, or the player's table as far as the charts are trained for it. */
async function tableOf(d, opt) {
  if (d.seats === 6 || (d.lines && !d.keep)) return 6;
  // A reliable spot needs no charts for the extra seats: they have folded, and what is left has the six-handed ones (trust.js).
  if (keeps(d) || d.safe) return d.seats || opt.seats || wantedSeats();
  const n = d.seats || opt.seats || (await seatsFor());
  const least = d.least || 6;
  if (Math.max(n, least) > 6 && !(await bigTables())) {
    if (d.seats || least > 6) throw new Error(UNTRAINED);
    return 6;
  }
  return n < least ? 8 : n;
}
export const UNTRAINED = "The charts have no answers of their own for seven and eight seats yet. What can be dealt there: opening from the lojack to the button, the big blind against one of those opens, and pots after such a raise and one call.";
/** Can only the reliable spots of a description be dealt, because the charts are not trained for its table? */
const onlyFolded = (s) => s.seats > 6 && bigNow() === false;

/** How much more a look-alike counts that is one because the same hand is the other way round from another seat or against another raise, or that some simple player gets wrong. */
const TURNED = 5;
const fitsLine = (plan, line) => plan.length === line.length && plan.every((t, i) => (t === R ? line[i][0] === "r" : t === line[i]));
/** Does our own measured value have another play ahead of the one the chart makes most? Then there is no play to learn, and the hand is not asked. */
const overtaken = (d) => !!grade(d, mainPlay(d), { simple: true }).behind;
/** Every question of the sure spots at a table of n (pre-sheet.js). */
export const bookOfPre = (n) => sheetOf(n, linesOf(n).filter((l) => sureLine(l.line, { n })), async (line, k) => {
  const pf = await openingChart(line, preOpt(100, n));
  if (pf.over || !pf.known || !pf.grid || disorder(pf) > ROUGH || pf.seats[pf.seat].reach[k] < 0.03 || outOfOrder(pf, k) !== null) return null;
  const d = await preflopSpot(pf, line, 100, COMBOS[classCombos(k)[0]]);
  return d && !doubtful(d) && !overtaken(d) && mayDeal(d) ? d : null;
}, `${store.get("meta", "settings")?.opens || ""}`);
/** Deals fewer hands that came up lately with the same answer, from another seat or against another raise: there is nothing new in them. More of those where it turns: the pair is
 * what teaches that seat and price decide. (page, k) -> a weight. */
function metLately(book, avoid) {
  const last = new Map();
  for (const sig of [...(avoid || [])].slice(-60)) {
    const i = sig.lastIndexOf(":");
    const [s, k] = [book.find((x) => x.key === sig.slice(0, i)), sig.slice(i + 1)];
    if (s) last.set(k, [...(last.get(k) || []), s]);
  }
  return (page, k) => {
    const l = last.get(className(k));
    const me = page.hands[k]?.best;
    if (!l || !me) return 1;
    return l.some((s) => s.hands[k] && (s.hands[k].best === "fold") === (me === "fold")) ? 0.2 : 5;
  };
}

/**
 * Of the hands that came on the days before (`before`: names, the longest ago first) those that still rest. `all`: the names of every hand that would do now. So many stay free that nobody can guess
 * what comes; where a handful is all there is, they rest and another kind is dealt. Without this the one hard hand against a 3-bet came on every day of a week (test/practice/week.mjs).
 */
export function rested(before, all) {
  const rest = new Set(before);
  let free = all.filter((x) => !rest.has(x)).length;
  const least = Math.min(8, Math.floor(all.length / 4));
  const may = new Set(all);
  for (const x of before) {
    if (free >= least) break;
    if (may.has(x) && rest.delete(x)) free++;
  }
  return rest;
}

/** The drills whose next hand choose.js looks for once TSolver's charts are the standard: first in, and the big blind. The beginner's steps, a missed habit and hands of the player's own choice are looked for as before. */
const CHOSEN = ["open", "bb-defend", "vs-open", "vs-3bet"];
/** These two share their room in Endless. */
const BOTH = ["open", "bb-defend"];
/** How many of these questions are first in, where both drills are dealt: most of the hard hands are the big blind's (bot/eval/CHOOSING.md). */
const FIRST_IN = 1 / 3;
async function chosenPre({ id }, n, lines, opt) {
  const pages = (await bookOfPre(n)).filter((s) => lines.some((l) => l.hero === s.hero && fitsLine(l.line, s.line)));
  const first = pages.every((s) => !s.to);
  const met = metLately(pages, opt.avoid);
  const q = nextPre(pages, {
    level: opt.strong ? 3 : opt.level, hard: !!opt.hard, once: !!opt.hard && !opt.back, tend: opt.tend, like: met, ...(first && { pos: opt.pos }),
    past: [...(opt.hard ? [] : opt.before || []), ...(opt.avoid || [])], // the days before count like this one; Hard has a memory of its own
    name: (s, k) => `${s.key}:${className(k)}`,
  });
  if (!q) {
    if (opt.hard) throw spent(opt.avoid?.size ? pages.flatMap((s) => s.hands.filter((l) => l?.hard && !l.slip)).length : 0, first);
    return null;
  }
  if (q.through) throw onlyHabits(true);
  const line = [...q.page.line];
  const d = await preflopSpot(await openingChart(line, preOpt(100, n)), line, 100, [...COMBOS[pick(classCombos(q.k))]].reverse(), id);
  if (!d) return null;
  withLook(d, opt);
  return Object.assign(d, { turn: q.page.turns[q.k], hard: { trap: 2, edge: 1, plain: 0 }[q.kind] }, (opt.hard ? opt.back : q.ago.some((s) => opt.avoid?.has(s))) && { round: opt.hard || "some", before: !!opt.avoid?.has(d.sig) });
}

/** Deal a preflop decision from some lines. `hands(cards, board)` can restrict the hand. `opt.clear`: only hands clear enough for that step (beginner.js). */
async function preflopDeal(what, opt) {
  const { id, stacks, hands } = what;
  const only = keeps(what);
  const n = await tableOf(what, opt);
  await looseThreeBets();
  await loadBB();
  const names = acting(n);
  const lines = linesAt(what, n);
  let reached = false;
  const { clear } = opt;
  if (tsolverPre() && only && CHOSEN.includes(id) && !clear && !opt.tells && !hands) {
    const d = await chosenPre(what, n, lines, opt);
    if (d) return d;
  }
  // Before the flop the hard hands are nearly all ones to play: the good-looking folds are too close to grade. So more of their look-alikes go with them.
  const first = lines.every((l) => l.spot === "rfi");
  let aim = opt.tells ? null : aimOf(opt, 0, "", first);
  if (!first && !opt.hard && aim === "hard" && Math.random() < 0.24) aim = "twin";
  // Against 2.5 bb hardly a fold is a hard one, so somebody who always calls would be right on most hands but the plain ones: the look-alikes there are nearly all folds, and come more often.
  const blind = id === "bb-defend";
  if (blind && aim === "live" && Math.random() < 0.4) aim = Math.random() < 0.3 ? "hard" : "twin";
  // All the sure spots of this drill, looked through as a whole: what is left of the hard hands, and where the answer for a hand turns.
  const book = only && aim ? (await bookOfPre(n)).filter((s) => lines.some((l) => l.hero === s.hero && fitsLine(l.line, s.line))) : null;
  // Of a drill with few hands half are enough to wait for, or there would be nothing to play again.
  const over = !book && what.half && opt.hard && opt.back; // once more through a drill that has no such list
  const had = over ? [...(opt.avoid || [])] : book && (opt.back || !opt.hard) ? [...(opt.avoid || [])].filter((sig) => !opt.back || book.some((s) => sig.startsWith(`${s.key}:`))) : [];
  const old = new Set(had.slice(0, Math.max(0, had.length - (opt.back ? Math.min(AGAIN, Math.floor(had.length / 2)) : AGAIN))));
  let round = !!over; // are hands of before let in?
  let rest = new Set(); // hands of the days before that are not to come yet
  const gone = (sig) => rest.has(sig) || (!!opt.avoid?.has(sig) && !(round && old.has(sig)));
  const mine = (s, k) => !!s.hands[k] && (!hands || classCombos(k).some((c) => hands(COMBOS[c], [])));
  const sigAt = (s, k) => `${s.key}:${className(k)}`;
  // First in, every seat asks the same question, so the hard hand that a look-alike goes with may be another seat's: the first seat has none of its own, and would hardly come up.
  // Not for plain folds, or it would be nothing but those there.
  const elsewhere = new Set(first && book ? book.flatMap((s) => s.hands.flatMap((l) => (l?.hard ? [l.look] : []))) : []);
  const likes = (s) => (k) => s.turns[k] || (!s.hands[k].trivial && elsewhere.has(s.hands[k].look));
  const leftAt = (kind, s) => fitting(kind, s.hands, false, s.hands, likes(s)).flatMap((x, k) => (x && mine(s, k) && !gone(sigAt(s, k)) ? [sigAt(s, k)] : []));
  const leftOf = (kind) => new Map(book.map((s) => [s, leftAt(kind, s).length > 0]));
  const settle = () => {
    if (!book || opt.hard || !opt.before?.length) return; // Hard has a memory of its own
    rest = new Set();
    rest = rested(opt.before, book.flatMap((s) => leftAt(aim, s)));
  };
  settle();
  if (book && aim !== "live") {
    const all = sum(book.map((s) => s.hands.filter((l, k) => l?.hard && mine(s, k)).length));
    const any = (kind = "hard") => [...leftOf(kind).values()].some(Boolean);
    const now = any(aim);
    const kept = rest;
    rest = new Set(); // whether they are used up is asked of this run alone
    if (!any()) round = true;
    if (!any()) {
      if (opt.hard && !all) throw Object.assign(new Error("None of the hands we are sure of here is a hard one: each of them fools some players, none fools most. Choose Adapts to play them, or another drill."), { spent: true });
      if (opt.hard) throw spent(all, first);
      aim = "live";
    } else if (kept.size && !now) aim = "live"; // the few there are came not long ago
    rest = kept;
    if (aim === "live") settle();
  }
  const met = book && metLately(book, opt.avoid);
  const last = clear ? 60 : opt.hard ? 80 : aim ? 40 : 20;
  const wish = answerFor(aim, 14, blind && (aim === "twin" || only) && { ...EVEN, facing: aim === "twin" ? { fold: 0.9, call: 0.07, raise: 0.03 } : { fold: 0.12, call: 0.6, raise: 0.28 } });
  // `half`: on Hard a fold is right in about half of the hands and wrong in the others, drawn before the spot is. Asking for a certain play (EVEN) was not enough there: hands to go on with are rare
  // in most spots, so the search gave up on them, and always folding was right in 68% of these hands against an open and in 75% against a big one (test/practice/tells.mjs).
  const stay = what.half && opt.hard && aim ? Math.random() < 0.5 : null;
  let tries = 0;
  for (let go = 0; go < last; go++) {
    // Where it is known which spots have such a hand, one of those; otherwise any of the drill.
    const left = book && aim && leftOf(aim);
    const from = left && book.filter((s) => left.get(s));
    const often = (s) => (s.to === 2.5 ? 2 : 1) * (opt.pos?.[names[s.hero]] ?? 1) * sum(lines.map((l) => (l.hero === s.hero && fitsLine(l.line, s.line) ? l.w : 0)));
    const spot = from?.length ? from[draw(from.map(often))] : null;
    const plan = spot || lines[draw(lines.map((l) => ((only ? !sureLine(l.line, { n }) : opt.wide === false && loosely(l.line, n)) ? 0 : l.w * (opt.pos?.[names[l.hero]] ?? 1))))];
    const stack = only ? 100 : pick(stacks || [100]);
    const line = spot ? [...spot.line] : await sizeLine(plan.line, stack, n, what.live);
    const pf = line && (await openingChart(line, preOpt(stack, n)));
    if (!pf || pf.over || !pf.known || !pf.grid || pf.seat !== (plan.hero + 2) % n || disorder(pf) > ROUGH) continue;
    const reach = pf.seats[pf.seat].reach;
    const hard = preflopHardness(pf.grid);
    const at = { s: 0, k: preKey(line, stack, n), p: names[plan.hero], acts: pf.acts, b: [] };
    const lv = levelOf(opt);
    const page = book?.find((s) => s.key === at.k);
    const w = pf.grid.map((q, k) => {
      const fr = reach[k] >= 0.03 && gridFreq(pf, k);
      // Hands where the chart contradicts itself are noise, and nobody should be graded by that.
      if (!fr || outOfOrder(pf, k) !== null || aloneOf({ key: at.k, line, acts: pf.acts, c: COMBOS[classCombos(k)[0]] }) || ((only || recordOf({ key: at.k, line, acts: pf.acts, c: COMBOS[classCombos(k)[0]] })?.three) && !mayDeal({ key: at.k, line, acts: pf.acts, c: COMBOS[classCombos(k)[0]] })) || (hands && !classCombos(k).some((c) => hands(COMBOS[c], [])))) return 0;
      reached = true;
      if (gone(`${preKey(line, stack, n)}:${className(k)}`)) return 0;
      const want = wanted(opt.tells, at, { cards: COMBOS[classCombos(k)[0]], freq: fr, ev: null, hard: hard[k] });
      return reach[k] * classSize(k) * (hands ? 1 : lv[hard[k]]) * against(opt.tend, pf.acts, fr) * want * (page ? met(page, k) : 1);
    });
    if (!sum(w)) continue;
    // Hands of the kind that is wanted, as long as there are any; the last tries take what comes, but not where the player asked for hard ones.
    if (go === last / 2) rest = new Set();
    if (go === last / 2 && (aim === "twin" || (aim && !opt.hard))) aim = opt.hard ? "hard" : "live"; // no look-alikes left
    const seek = aim && (opt.hard || go < last - 5);
    if (seek) {
      const looks = page ? page.hands.map((l, k) => (w[k] > 0 ? l : null)) : pf.grid.map((_, k) => (w[k] > 0 ? lookOf(preflopDecision(pf, line, COMBOS[classCombos(k)[0]], { freq: gridFreq(pf, k) })) : null));
      const best = looks.map((l) => l?.best);
      const fit = fitting(aim, looks, false, page?.hands, page && likes(page));
      if (aim === "twin" && page) fit.forEach((x, k) => x && (page.turns[k] || !looks[k].trivial) && (w[k] *= opt.hard || opt.strong ? 3 * TURNED : TURNED));
      // A look-alike to fold should be one somebody might play: J7 offsuit, not 72.
      const near = aim === "twin" && fit.map((x, k) => x && (best[k] !== "fold" || somewhat(COMBOS[classCombos(k)[0]])));
      const side = stay !== null && tries < 36 && fit.map((x, k) => x && looks[k].marks.fold === !stay);
      const ok = side ? side.some(Boolean) && side : (near && wish(near, best, pf.acts, !pf.raises)) || wish(fit, best, pf.acts, !pf.raises);
      if (!ok) {
        if (!side) wish.missed();
        // Rather a hand of the other kind, a hard one or a look-alike, than the other answer.
        else if (++tries % 12 === 0) aim = aim === "hard" ? "twin" : "hard";
        // Against a big open there are some seventy hands to go on with: once they are used up only folds would come, and that is said instead.
        if (stay && tries === 36 && opt.avoid?.size >= 60) throw onlyFolds();
        continue;
      }
      const even = balance(w, ok, best, aim === "live" ? asDealt(w, looks.map((l) => l?.best)) : evenOf(pf.acts, !pf.raises));
      if (!even) continue;
      even.forEach((x, k) => (w[k] = x));
    }
    // Clear hands only are looked for, as long as it takes; a spot without any is dealt as usual rather than not at all.
    const easy = clear && go < 50 && balance(w, w.map((x) => x > 0), pf.grid.map((_, k) => (w[k] > 0 ? KIND(pf.acts[mainOf(gridFreq(pf, k))]) : "")), splitOf(pf.acts, !pf.raises));
    const k = draw(easy || w);
    const cs = classCombos(k).filter((c) => !hands || hands(COMBOS[c], []));
    const d = await preflopSpot(pf, line, stack, [...COMBOS[pick(cs)]].reverse(), id);
    // What the answers are worth is known only now: a habit cannot go wrong where it is as good as anything else.
    if (d?.worth && opt.tells && !wanted(opt.tells, { ...at, fi: fineOf(d) }, { cards: d.hero.cards, freq: d.freq, ev: null, hard: hard[k] })) continue;
    if (easy && !(d && clearHand(d, clear))) continue;
    if (easy) d.step = clear.n;
    if (seek && d && !fitsAim(aim, lookOf(d))) continue; // what the answers are worth is known only now
    if (d) withLook(d, opt, aim);
    if (d && (page || over)) Object.assign(d, page && { turn: page.turns[k] }, round && { round, before: !!opt.avoid?.has(d.sig) });
    if (d && !overtaken(d) && ((go > 12 && !only) || !doubtful(d))) return Object.assign(d, { hard: hard[k] }); // nobody learns from an uncertain answer
  }
  if (opt.hard && reached) throw spent();
  // A drill may have fewer hands than are kept apart (against a 3-bet there are 34): then those that are longest ago come again, or a run would end there for good.
  if (reached && opt.avoid?.size) {
    const d = await preflopDeal(what, { ...opt, avoid: new Set([...opt.avoid].slice(Math.ceil(opt.avoid.size / 2))) });
    return d && Object.assign(d, { round: d.round || "all" }, opt.avoid.has(d.sig) && { before: true });
  }
  throw new Error(hands && !reached ? "None of those hands reach this spot in the solver's strategy. Try other hands." : "No spot came up. Try again.");
}

/* ---------- after the flop: one queue for the live solver ---------- */

// Only one spot fits in the solver. Background work steps aside whenever the player is waiting for something.
let urgent = 0;
let lane = Promise.resolve();
/** `look`: only how often the plays are made is asked for (Tree.peek). */
async function solved(tree, steps, { now, onProgress, signal, look } = {}) {
  for (let go = 0; ; go++) {
    if (signal?.aborted) throw new Error("cancelled");
    while (!now && urgent > 0) await sleep(60);
    // Whoever gives up on a spot also frees the solver at once.
    const drop = () => stopSolve();
    signal?.addEventListener("abort", drop, { once: true });
    try {
      return await (look ? tree.peek(steps, onProgress) : tree.node(steps, onProgress));
    } catch (e) {
      if (!/stopped/.test(e.message) || go > 8 || signal?.aborted) throw e;
      await sleep(now ? 30 : 250);
    } finally {
      signal?.removeEventListener("abort", drop);
    }
  }
}
/** Run something the player waits for ahead of any background solving. */
async function first(fn) {
  urgent++;
  try {
    return await fn();
  } finally {
    urgent--;
  }
}
const inLane = (fn) => {
  const p = lane.then(fn);
  lane = p.catch(() => {});
  return p;
};
/** Solved streets are large; keep only the latest ones of each flop. */
function trim(tree) {
  const live = [...tree.cache].filter(([, v]) => v.source === "live").map(([k]) => k);
  live.slice(0, -70).forEach((k) => tree.cache.delete(k));
}

/** Said where flops are stored but none of them can be had just now. */
const OFFLINE = "The solved flops could not be loaded. Check your connection. Spots before the flop still work.";
/** The tree of a flop on hand. One that is not, or whose file cannot be had (`lost`), is never solved here instead. */
/** A flop on whose turns and rivers other charts are played (late-tree.js): `c` as an answer or a hand of the list says it. */
const withCharts = (entry, c) => (typeof c === "string" ? { ...entry, lateCharts: c } : entry);
async function bookOf(entry) {
  await opened;
  if (!onHand(entry)) throw noFlop(GONE);
  return openBook(entry).then((t) => ownTree(t, entry.lateCharts), (e) => {
    throw e.lost ? Object.assign(noFlop(e.newer ? NEWER : OFFLINE), { lost: true, newer: e.newer, away: e.away }) : e.message === "unsolved" ? noFlop(GONE) : e;
  });
}

const seatName = (e, p) => seatsOf(e)[e.seats[p]];
/** The table pots after the flop are dealt at: the player's. With every kind of spot only where the charts are known to cover it, as before the flop. */
export const tableNow = () => (onlySure() || bigNow() ? wantedSeats() : 6);
const tableKnown = async () => wantedSeats() > 6 && (await bigTables().catch(() => false));
/**
 * A flop as it is dealt at a table of `n`, or null: told with the first seats folding, which is the same hand with the same ranges
 * (test/eight/same.test.mjs). Pots of a seat that a table does not have are not dealt there.
 */
const dealtAt = (e, n) => tellAt(e, n);
/** Its name in what was dealt lately (`opt.flops`), the same at every table. */
const flopName = (e) => e.base || e.id;
/**
 * Which of these flops may be dealt now. `flops`: names of those dealt in this sitting, the latest last. A board counts as dealt in any suits and any pot.
 * It rests until a third of all boards have been dealt since. Kept away until every other one has been, the common kinds would run out, and the end of
 * a long sitting would be all pairs and one suit, which real cards seldom bring (test/practice/shares.test.mjs). `part`: another share than a third, for the few flops of big pots.
 */
export function unseen(entries, flops = [], part = 1 / 3) {
  const all = new Set(entries.map((e) => canon(e.board)));
  const rests = new Set();
  for (let i = flops.length - 1; i >= 0 && rests.size < Math.floor(all.size * part); i--) {
    const b = canon(flops[i].slice(-6));
    if (all.has(b)) rests.add(b);
  }
  return (e) => !rests.has(canon(e.board));
}
/** A flop with its turn, as `opt.turns` names those that were dealt before: the same in all suits, whatever came on the river. `board`: names of the cards. */
export const turnName = (board) => canon(board.slice(0, 6)) + canon(board.slice(0, 8));
/** Is the way to this flop one the solver is sure of? Told at six seats where that can be done, since the rule is about those. */
const sureFlop = (e) => ((x) => sureLine(x.line, { n: x.players, flop: true, stack: depthOf(x) }))(tellAt({ who: "", seats: [], ...e }, 6) || e);
/** Is it one whose verdicts several solutions agree on (agree.js)? */
const agreedName = (e) => e.base || (e.live && libraryId(e)) || e.id;
export const agreedFlop = (e) => hasAgreed(agreedName(e)); // one read back from a stored answer has no name of the library with it
/** Has the flop of its pot no grades (menu.js)? */
const shutFlop = (e) => shutPot(e.match, agreedFlop(e));
/** A flop after a 3-bet that may be called with too many hands. Where the verdicts come from several solutions, that is settled. */
const looseFlop = (e) => loosely(e.line, e.players) && !agreedFlop(e);
/** The same for a drill: those on 3-bet and 4-bet pots go by those, all others by the way to the flop. */
const sureFor = (d, e) => sureFlop(e) || (byVotes(d.id) && SURE.has(d.id) && agreedFlop(e) && agreeDrill(agreedName(e)) === d.id);
/** Is it one of the two drills that are graded by such verdicts? */
const byVotes = (id) => id === THREE || id === FOUR;
/** May this hand be asked about? Where several solutions have to agree, they have to on the play the solver makes most: else there would be no right answer. */
const askable = (v, h) => !v.agree || h.agree?.[KIND(v.acts[mainPlay({ acts: v.acts, freq: h.freq })])] === 1;
/** Has this hand a right answer there? */
const rightAt = (v, c) => ((h) => !!h && askable(v, h))(v.at(c));
/** Which side raised last before the flop: 0 out of position, 1 in position, null in a limped pot. */
function aggressor(e) {
  const p = e.seats.indexOf(raiserOf(e));
  return p < 0 ? null : p;
}

/**
 * The solver hardly studies replies to bets it almost never makes, so answers there can be badly off. Nothing is
 * dealt after an action taken less often than RARE (model.js), or when the opponent gets there with under THIN of their range.
 */
const THIN = 0.02;
const total = (r) => r.reduce((x, y) => x + y, 0);

const subTrees = new Map();
/**
 * Walk to `steps` on a library flop for a player `p` holding `hc`. If that hand would never have come this far
 * in the solver's strategy, the next street is solved again with the hand put into the range, so play can go on.
 */
async function walk(entry, steps, p, hc, how) {
  const look = { ...how, look: true };
  let tree = await bookOf(entry);
  let local = [];
  let n = await solved(tree, local, look);
  const trail = [];
  const lost = () => new Error("This hand no longer matches the solved flop.");
  for (let k = 0; k < steps.length; k++) {
    const i = steps[k];
    if (typeof i !== "number" || !n.acts[i]) throw lost();
    trail.push({ street: n.street, p: n.player, a: n.acts[i], pot: n.pot, i, mix: n.mix[i] });
    if (typeof steps[k + 1] !== "string") {
      local = [...local, i];
      n = await solved(tree, local, look);
      continue;
    }
    const c = steps[++k];
    const card = parse(c)?.[0];
    if (card === undefined || n.board.includes(card)) throw lost();
    const r = n.reachAfter(i);
    const top = Math.max(...r[p]);
    const own = tree.given?.get([...local, i, c].join("."))?.reach?.[p]; // a street solved ahead with ranges of its own says itself who is there
    if (hc === null || (own ? own[hc] > Math.max(...own) * 0.0105 : top > 1e-4 && r[p][hc] > top * 0.0105)) local = [...local, i, c];
    else {
      const id = [entry.id, entry.lateCharts || "", steps.slice(0, k + 1).join("."), hc, p].join("|");
      if (!subTrees.has(id)) {
        const m = n.after(i);
        const back = m.bets.map((b, q) => Math.max(0, b - m.bets[1 - q]));
        const mine = Float32Array.from(top > 1e-4 ? r[p] : n.reach[p]);
        mine[hc] = Math.max(...mine) || 1;
        const theirs = Float32Array.from(sum(Array.from(r[1 - p])) > 0.01 ? r[1 - p] : n.reach[1 - p]);
        const gone = (x) => x.map((w, q) => (COMBOS[q].includes(card) ? 0 : w));
        const ranges = p === 0 ? [gone(mine), gone(theirs)] : [gone(theirs), gone(mine)];
        subTrees.set(id, new Tree({ ranges, board: [...n.board, card], pot: m.pot - sum(back), stacks: m.stacks.map((x, q) => x + back[q]), rake: tree.rake, agreed: tree.agreed, ...(tree.lateCharts && { lateCharts: tree.lateCharts }) }));
        if (subTrees.size > 6) subTrees.delete(subTrees.keys().next().value);
      }
      tree = subTrees.get(id);
      local = [];
    }
    trail.push({ street: n.street + 1, card });
    n = await solved(tree, local, look);
  }
  // What the plays are worth is asked only where the player `p` acts: the way there, and the other player's turn, need no more than how often.
  if (n.bare && n.player === p) n = await solved(tree, local, how);
  return { tree, local, node: n, trail };
}

/** The hand in this node closest to one that never gets here: same kind of holding, nearest ranks. */
function nearest(n, hc) {
  const me = read(COMBOS[hc], n.board);
  const far = (c) => {
    const x = read(COMBOS[c], n.board);
    return 20 * Math.abs(x.group - me.group) + (x.cat === me.cat ? 0 : 8) + 6 * Math.abs(x.draws.length - me.draws.length)
      + Math.abs(rank(COMBOS[c][0]) - rank(COMBOS[hc][0])) + Math.abs(rank(COMBOS[c][1]) - rank(COMBOS[hc][1])) - (CLASS[c] === CLASS[hc] ? 4 : 0);
  };
  let best = null;
  let at = Infinity;
  for (const c of n.hands.keys()) {
    const x = far(c);
    if (x < at) [best, at] = [c, x];
  }
  return best;
}

const streetLine = (street, cards) => `${STREETS[street]} ${prettyAll(cards)}`;
/**
 * A decision (model.js) from a place in a solved hand. `tree` and `steps` let the tutor look around. `proxy` is
 * set when the hand never gets here in the solver's play: the numbers then belong to that nearest hand. `rough`
 * is set after an action the solver almost never takes, where its answers are not good enough to grade by.
 */
const titleOf = (entry, p) => `${seatName(entry, p)} vs ${seatName(entry, 1 - p)}, ${entry.pot_type}${depthOf(entry) === 100 ? "" : `, ${bb(depthOf(entry))} bb`}`;
async function postDecision(entry, steps, cards, w, extra = {}) {
  const { node: n, trail, tree, local } = w;
  const p = n.player;
  let h = n.at(combo(...cards));
  let proxy = null;
  if (!h) {
    const c = nearest(n, combo(...cards));
    if (c === null) throw Object.assign(new Error("The solver never plays a hand this way, so it cannot judge the rest of this one."), { offLine: true });
    h = n.at(c);
    proxy = [...COMBOS[c]].reverse();
  }
  const own = plainLine(entry);
  if (!own) engine().hold(false); // this one does need a chart
  const pf = own || (await preflop(entry.line.map(String), optAt(entry)));
  const names = seatsOf(entry);
  const seats = names.map((nm, i) => {
    const q = entry.seats.indexOf(i);
    return { name: nm, stack: q < 0 ? pf.seats[i].stack : n.stacks[q], bet: q < 0 ? 0 : n.bets[q], folded: q < 0, button: i === names.length - 1, hero: q === p };
  });
  const history = pf.log.map((l) => actSay(names[l.seat], l.a));
  history.push(streetLine(1, parse(entry.board)));
  for (const t of trail) history.push(t.card !== undefined ? streetLine(t.street, [t.card]) : actSay(seatName(entry, t.p), t.a));
  const t = sum(h.freq) || 1;
  const key = `${entry.id}|${steps.join(".")}`;
  return {
    kind: "postflop", key, street: n.street, board: n.board, pot: n.pot, toCall: Math.min(n.toCall, n.stacks[p]),
    title: titleOf(entry, p), seats, hero: { seat: entry.seats[p], cards }, history,
    acts: n.acts, freq: h.freq.map((x) => x / t), ev: h.ev, view: n, tree, steps: local, trail, proxy, doubt: own ? "" : await sizeNote(entry.line.map(String), optAt(entry)).catch(() => ""), rough: trail.some((x) => x.a && x.mix < RARE), flop: entry.base || entry.id, sig: sigOf(placeOf(entry, steps), cards),
    entry, path: steps, exploit: n.exploit, wide: (n.street > 1 ? loosely(entry.line, entry.players) : looseFlop(entry)) || undefined, ...extra,
  };
}

/** What has been bet on a street, and who bet last on the one before. */
function scan(trail, street) {
  const ups = (s) => trail.filter((x) => x.a && x.street === s && isAggro(x.a));
  return { ups: ups(street), before: ups(street - 1).pop()?.p ?? null };
}
/** Is this the kind of decision the plan is after? */
function fits(plan, n, trail, hero) {
  if (n.player !== hero) return false;
  const { ups, before } = scan(trail, n.street);
  if (plan.barrel && before !== hero) return false;
  if (plan.quiet && before !== null) return false;
  if (plan.facing === "bet") return ups.length === 1 && ups[0].p !== hero;
  if (plan.facing === "check") return ups.length === 0;
  if (plan.facing === "raise") return ups.length >= 2 && ups[ups.length - 1].p !== hero;
  return true;
}
/** May this action be taken on the way to the decision we want? */
function leads(plan, n, a, trail, hero, street) {
  const me = n.player === hero;
  const up = isAggro(a);
  if (a.t === "f" || (a.allin && (me || n.street !== street))) return false;
  const { ups } = scan(trail, n.street);
  if (n.street < street) {
    if (n.street !== street - 1) return true;
    if (street === 3 && up && !plan.barrel && (n.player === 0 || ups.length)) return false; // no grade on the river after that (turnDoubt)
    if (plan.quiet) return !up;
    if (plan.barrel) return ups.length ? !up : me === up;
    return true;
  }
  if (plan.facing === "bet") return me ? !up : up && !ups.length;
  if (plan.facing === "check") return !up;
  if (plan.facing === "raise") return me ? up && !ups.length : ups.length ? up : !up;
  return true;
}

/** How often a matchup comes up, for flops of the library and our own alike. */
const shareOf = (e) => ((x) => (x && MATCHUPS.find((m) => m.pot_type === x.pot_type && String(m.seats) === String(x.seats))?.w) ?? 0.5)(tellAt(e, 6));
/** What others open to at the player's table, for pots after the flop: 0 for the usual size, and where only sure spots are dealt. */
const liveTo = async (d) => (keeps(d) || !(await bigOpens()).has(6) ? 0 : store.get("meta", "settings")?.opens || 0);
/** Flops after the other size of open come up seldom; without an open there is nothing to choose. */
const sizeFits = (e, to) => !openOf(e.line) || bigOpen(e.line) === to > 0;
/** The matchups a drill is about, whether flops of them are stored or not: [{m, p}]. */
function matchupsFor(d, opt = {}) {
  const { plan, extra = () => true } = d;
  const out = [];
  const only = keeps(d);
  const n = d.table || 6;
  for (const m of MATCHUPS) {
    if ((plan.pots && !plan.pots.includes(m.pot_type)) || (opt.wide === false && loosely(m.plan)) || (only && !sureLine(m.plan, { flop: true }))) continue;
    for (const p of [0, 1]) if (suits(plan, m, m.plan.map((t) => t.toLowerCase()), p) && extra(n === 6 ? m : { ...m, players: n, seats: m.seats.map((s) => (s < 2 ? s : s + n - 6)) }, p)) out.push({ m, p });
  }
  return out;
}
function suits(plan, e, line, p) {
  const agg = aggressor({ seats: e.seats, players: e.players, line });
  return !(plan.side && plan.side !== (p ? "ip" : "oop")) && !(plan.role && (agg === null || (plan.role === "agg") !== (agg === p)));
}
/** Flops on hand that a drill can deal from: [{entry, p}]. */
const sidesNow = (d, opt = {}) => (d.sides || sidesFor(d.plan, d.table, (e, p) => (d.extra?.(e, p) ?? true) && (!d.board || d.board(e.board)) && (d.plan.stacks || [100]).includes(depthOf(e))))
  .filter((x) => (opt.wide !== false || !looseFlop(x.entry)) && (!keeps(d) || sureFor(d, x.entry)));
/** Work ahead while nothing else is going on: only streets of stored pots with several players. Resolves to false when there is nothing to do. */
export async function stock(d, opt = {}) {
  return d?.multi ? stockMulti(d, opt) : false;
}

/**
 * Play a solved flop from its start to a decision of player `p` that the plan is after, each action about as often as the solver takes it.
 * {steps, n}, or null when this try led elsewhere. `what.turn(flop, card)`: the only turn cards wanted. `pace`: "hurry" gives up rather than
 * have a turn solved, "fast" takes turns that are solved. `how.turns`: names (turnName) of flops with a turn that the player has had; another card comes
 * while there is one.
 */
async function playTo(what, tree, p, street, how, pace = "") {
  const { plan } = what;
  let steps = [];
  const trail = [];
  let n = await solved(tree, steps, how);
  let found = null;
  for (let guard = 0; guard < 24; guard++) {
    if (n.street === street && fits(plan, n, trail, p)) {
      found = { steps, n, trail: [...trail] };
      if (plan.facing !== "any" || Math.random() < 0.6) break;
    }
    const w = n.acts.map((a, i) => {
      if (n.mix[i] < RARE || !leads(plan, n, a, trail, p, street)) return 0;
      const next = n.next(i);
      if (next === "show" || next === "fold" || (next === "card" && n.street >= street)) return 0;
      if (n.street === 1 && next === "node" && !tree.has([...steps, i])) return 0;
      return n.mix[i] ** 0.8;
    });
    if (!sum(w)) break;
    const i = draw(w);
    trail.push({ street: n.street, p: n.player, a: n.acts[i] });
    steps = [...steps, i];
    if (n.next(i) === "card") {
      const all = tree.deck(n.board).filter((c) => !what.turn || n.street !== 1 || what.turn(n.board, c)).map(name);
      if (!all.length) break;
      const news = how.turns?.size && n.street === 1 ? all.filter((c) => !how.turns.has(turnName(n.board.map(name).join("") + c))) : all;
      const deck = news.length ? news : all;
      const ready = deck.filter((c) => tree.has([...steps, c]));
      // In a hurry, stay with lines that need no turn solving for as long as there are some.
      if (pace === "hurry" && n.street === 1 && !ready.length) break;
      steps = [...steps, ready.length && (pace || Math.random() < 0.3) ? pick(ready) : pick(deck)];
    }
    n = await solved(tree, steps, how);
  }
  return found;
}

/** Every decision of the plan on the street of `found` that can be had without solving: a street is solved as a whole. [{steps, n, w: how often it is reached}] */
async function around(plan, tree, found, p) {
  const from = found.n.street === 1 ? [] : found.n.frameSteps;
  if (!from || !found.trail) return [{ ...found, w: 1 }];
  const out = [];
  const look = async (steps, trail, w) => {
    if (!tree.has(steps)) return;
    const n = await tree.peek(steps);
    if (n.street > 1 && n.frameSteps?.join() !== from.join()) return;
    if (!n.bare && fits(plan, n, trail, p)) out.push({ steps, n, w });
    for (let i = 0; i < n.acts.length; i++) if (n.mix[i] >= RARE && n.next(i) === "node") await look([...steps, i], [...trail, { street: n.street, p: n.player, a: n.acts[i] }], w * n.mix[i]);
  };
  await look(from, found.trail.filter((x) => x.street < found.n.street), 1);
  return out.length ? out : [{ ...found, w: 1 }];
}
/** The share of the simple players (habits.js) whose play has no grade here. */
const untold = (l) => l.say.filter((x) => l.marks[x.kind] === null).length / l.say.length;
/** No answer is graded wrong: in a pot where several solutions have to agree that is most hands of whoever acts first, and some that face a bet. Such a hand asks nothing. */
const idle = (l) => !Object.values(l.marks).includes(false);
/** On the flop of a pot with one raise such a hand comes as often as this: now and then it is worth knowing that both are fine, but without this up to two in five of the first bets were like that (test/practice/week.mjs). */
const FINE = 0.2;
/** How often a hand is looked for that is first to act and that some simple player gets wrong, and on how many flops at most. */
const FIRST = { on: new Set(["3bet-pots"]), share: 0.07, flops: 20 };
/** How often a hand comes that could be dealt there: seldom where the usual wrong play has no grade (untold) or no play is wrong (idle). Counted in test/practice/no-grade.mjs. */
const telling = (l, worth) => (1 - Math.min(1, worth * untold(l))) * (idle(l) ? 0.15 : 1);
/** What the habits make of these hands of one decision: [lookOf()]. `list`: [combo, {freq, ev}]. */
function looksAt(entry, v, list, whole = false) {
  const p = v.player;
  const seat = entry.seats[p];
  const base = {
    street: v.street, board: v.board, pot: v.pot, toCall: Math.min(v.toCall, v.stacks[p]), acts: v.acts, view: v, exploit: v.exploit, raiser: raiserOf(entry) === seat,
    seats: seatsOf(entry).map((_, i) => ((q) => ({ stack: q < 0 ? 0 : v.stacks[q], bet: q < 0 ? 0 : v.bets[q] }))(entry.seats.indexOf(i))),
  };
  return list.map(([c, h]) => ((t) => ((d) => (whole ? [lookOf(d), d] : lookOf(d)))({ ...base, hero: { seat, cards: [...COMBOS[c]].reverse() }, freq: h.freq.map((x) => x / t), ev: h.ev }))(sum(h.freq) || 1));
}

/**
 * What a stored flop asks of every hand at the first real decision of player `p`, for who picks hands before they are dealt (whole-hand.js): [{c, w: how often it is there, bad: {check, bet, call,
 * fold, raise}: points lost by the best play of that kind, where it is graded, best: the right kind, hard, trivial (as in habits.js), check: how surely the first check comes, steps: the way there}]. The one out of position checks first, the other one checks or bets a
 * size the solver uses at least 15% of the time. Read from the stored flop: nothing is solved. `lead`: the one out of position reraised, so whether it bets is a question too, and the other one mostly faces a bet: both are in the list.
 */
export async function flopAsks(entry, p, lead = false) {
  const tree = await bookOf(entry);
  const root = await solved(tree, [], {});
  const x = root.acts.findIndex((a) => a.t === "x");
  if (x < 0 || root.next(x) !== "node") return [];
  const second = await solved(tree, [x], {});
  const bets = (v, steps) => Promise.all(v.acts.flatMap((a, i) => (isAggro(a) && v.mix[i] >= 0.15 && v.next(i) === "node" ? [solved(tree, [...steps, i], {}).then((y) => [[...steps, i], y])] : [])));
  const at = p !== root.player ? [[[x], second], ...(lead ? await bets(root, []) : [])] : [...(lead ? [[[], root]] : []), ...(await bets(second, [x]))];
  const out = [];
  for (const [steps, v] of at) {
    const top = Math.max(...v.reach[p]);
    for (const [c, h] of v.hands) {
      if (!(v.reach[p][c] > top * 0.05)) continue;
      // The one out of position: how surely the first check is no question, for the whole range and for this hand.
      const check = p === root.player && steps.length ? Math.min(root.mix[x], root.at(c)?.freq[x] ?? 0) : 1;
      if (lead && p === root.player && steps.length && !rightAt(root, c)) continue;
      const [look, d] = looksAt(entry, v, [[c, h]], true)[0];
      const bad = {};
      for (const g of byKind(d)) {
        const y = grade(d, g.i, { simple: true, raw: true });
        if (counts(y)) bad[g.kind === "raise" && !v.toCall ? "bet" : g.kind] = 100 - y.score;
      }
      out.push({ c, w: v.reach[p][c] / top, bad, trivial: look.trivial, best: ((k) => (k === "raise" && !v.toCall ? "bet" : k))(kindOf(d.acts[mainPlay(d)])), hard: look.hard, check, steps });
    }
  }
  return out;
}

/** Can the app say why the best play is best here, in one clear reason? */
const hasReason = async (d) => !!(await meet(d)) && (isLate(d) || !["none", "noise", "lean", "same", undefined].includes(because(d, mainPlay(d))?.code));

/* What late-pack.mjs works with to solve turns and rivers ahead, by the very rules of a deal here. */
/** The flops and seats a drill deals. */
export const sidesOf = (d) => sidesNow(d);
/** Every decision on a stored flop that a drill may ask player `p`, with every hand it may ask about: [{steps, n, list: [[combo, {freq, ev}]], looks: [[lookOf(), the decision as far as grade() needs it]]}]. Nothing is solved. */
export async function asksOn(d, entry, p) {
  const tree = await bookOf(entry);
  const all = (await around(d.plan, tree, { n: await tree.node([]), trail: [] }, p)).filter((x) => x.steps && total(x.n.reach[1 - p]) >= THIN * total(tree.start.reach[1 - p]) && x.n.reach[p].reduce((y, w) => y + (w > 0), 0) >= 8);
  return all.map(({ steps, n, w }) => {
    const top = Math.max(...n.reach[p]);
    const list = [...n.hands].filter(([c, h]) => askable(n, h) && n.reach[p][c] > top * 0.06 && (!d.hands || d.hands(COMBOS[c], n.board)));
    return { steps, n, w, list, looks: looksAt(entry, n, list, true) };
  });
}
/**
 * One turn or river of a flop, reached as the solver plays it, with every hand there that one of `drills` may ask about: {found, places: [{steps, n, hands: [{c, look, ids}]}]}, or null when the try led elsewhere.
 * `d`: the drill that chooses the way there.
 */
export async function lateHands(d, drills, entry, p) {
  const tree = await bookOf(entry);
  const [street] = d.plan.street;
  const found = await playTo(d, tree, p, street, {});
  if (!found) return null;
  const all = new Map();
  for (const q of drills.filter((x) => x.plan.street.includes(street))) for (const x of await around(q.plan, tree, found, p)) all.set(x.steps.join("."), x);
  return { found, places: await latePlaces(drills, entry, p, [...all.values()].map((x) => x.steps)) };
}
/** The hands that these drills may ask about at each of these decisions. `easy`: also those that every simple player gets right. */
export async function latePlaces(drills, entry, p, list, { easy = false } = {}) {
  const tree = await bookOf(entry);
  const places = [];
  const full = total(tree.start.reach[1 - p]);
  for (const steps of list) for (const q of drills) {
    const x = { steps, n: await tree.node(steps) };
    if (!q.plan.street.includes(x.n.street)) continue;
    if (!fits(q.plan, x.n, await walkTrail(tree, x.steps), p)) continue;
    const reach = x.n.reach[p];
    if (total(x.n.reach[1 - p]) < THIN * full || reach.reduce((y, w) => y + (w > 0), 0) < 8) continue;
    const key = x.steps.join(".");
    let at = places.find((y) => y.key === key);
    if (!at) places.push((at = { key, steps: x.steps, n: x.n, hands: new Map() }));
    const top = Math.max(...reach);
    const l = [...x.n.hands].filter(([c]) => reach[c] > top * 0.06 && (!q.hands || q.hands(COMBOS[c], x.n.board)));
    const looks = looksAt(entry, x.n, l);
    const ok = q.picks?.(x.n, l, looks) || looks.map(() => true);
    l.forEach(([c], i) => {
      if (!ok[i] || !looks[i].clear || (looks[i].trivial && !easy)) return;
      if (!at.hands.has(c)) at.hands.set(c, { c, look: looks[i], ids: [] });
      at.hands.get(c).ids.push(q.id);
    });
  }
  return places.map((x) => ({ ...x, hands: [...x.hands.values()] })).filter((x) => x.hands.length);
}
/** Which of these drills ask about a decision like this one? By the line alone, nothing is solved. `trail`: [{street, p, a: {t}}] before it, `p`: who acts. */
export const lineAsks = (drills, trail, street, p) => drills.filter((q) => q.plan.street.includes(street) && fits(q.plan, { player: p, street }, trail, p)).map((q) => q.id);
/**
 * Every rule that keeps one hand of a decision from being dealt, for whoever chooses what to solve: {ids: drills that would ask it, accuracy: [rule], theme: [rule]}. Dealt where both are empty. The rules are those of latePlaces() and
 * lateDeal(), and `way`: how usual each play on the way has to be, by our flop and by the ranges the street was solved from. `theme`: only what the drills are about; `accuracy`: never to be widened.
 */
export async function lateRules(entry, steps, c, drills, way = 0) {
  const tree = await bookOf(entry);
  const n = await tree.node(steps);
  const p = n.player;
  const trail = await walkTrail(tree, steps);
  const reach = n.reach[p];
  const [accuracy, theme] = [[], []];
  const line = lineAsks(drills, trail, n.street, p);
  if (!line.length) theme.push(`no drill for this line (${n.toCall > 0 ? (scan(trail, n.street).ups.length > 1 ? "facing a raise" : "facing a bet") : "no bet yet"})`);
  if (total(n.reach[1 - p]) < THIN * total(tree.start.reach[1 - p])) accuracy.push("the other player gets here with under 2% of their range");
  if (reach.reduce((y, w) => y + (w > 0), 0) < 8) accuracy.push("fewer than 8 hands here");
  const h = n.at(c);
  if (!h || !(reach[c] > Math.max(...reach) * 0.06)) return { ids: [], accuracy: [...accuracy, "the hand is hardly ever here"], theme };
  const [look] = looksAt(entry, n, [[c, h]]);
  if (!look.clear) accuracy.push("no clear right and wrong");
  const rare = Math.min(n.rare ?? 1, ...(await Promise.all(steps.map(async (s, k) => (typeof s === "number" ? (await tree.peek(steps.slice(0, k))).mix[s] : 1)))));
  if (rare < way) accuracy.push("behind a rare play");
  const ids = drills.filter((q) => line.includes(q.id) && (q.picks?.(n, [[c, h]], [look]) || [true])[0]).map((q) => q.id);
  if (line.length && !ids.length) theme.push("no drill for this hand");
  if (ids.length && !accuracy.length && !(await lateDeal(entry, steps, c, ids[0]))) accuracy.push("not dealt: the solution contradicts itself or there is no clear reason to give");
  return { ids, accuracy, theme };
}
async function walkTrail(tree, steps) {
  const trail = [];
  for (let k = 0; k < steps.length; k++) if (typeof steps[k] === "number") {
    const n = await tree.peek(steps.slice(0, k));
    trail.push({ street: n.street, p: n.player, a: n.acts[steps[k]] });
  }
  return trail;
}
/** For "How much?": can the app say of every other size what the right one does better, from the hands that call and fold? */
const saysSize = (d) => ((s) => !!s && s.of.every((i) => i === s.best || sizeSay(fair(d, s.best), s.best, i)))(oneSize(d));
/** The decision for one hand there, or null where Practice would not deal it: played too seldom, a solution that contradicts itself, or no clear reason to give (`why`). */
export async function lateDeal(entry, steps, c, drill, { why = true, how = {} } = {}) {
  const tree = await bookOf(entry);
  const p = (await solved(tree, steps, how)).player;
  const d = await postDecision(entry, steps, [...COMBOS[c]].reverse(), await walk(entry, steps, p, c, how), { drill });
  if (d.proxy || d.rough || d.acts.some((_, i) => doubtful(d, i, true)) || (why && !(await hasReason(d))) || (why && drill === "how-much" && !saysSize(d))) return null;
  d.hard = hardnessOf(d);
  return d;
}

const NO_FLOPS = "There is no solved flop for these spots yet. More are being solved. Spots before the flop work.";
/**
 * Which hands the raiser's flop bet has on each stored flop, by letters, so that Practice need not open flop after flop to look for one (a phone loaded up to half the library for a single hand):
 * h a hard hand, t a look-alike of one, p such a look-alike that no simple player gets wrong, l a hand only some of them get wrong, x any other that is not easy for all of them; large where the answer is a bet. Behind the first | how many in a thousand of the
 * hands that sharpDeal() draws from are wrong to give up, then how many of those are not easy for everybody; behind the second | the same for hands that are wrong to bet. It only saves looking in vain: what is dealt is chosen as before.
 * Written by trainer/bet-kinds.mjs. A flop that is not in it is opened.
 */
const KINDS_OF = { id: "cbet-ip", data: {}, asked: null };
const betKindsIn = () => (KINDS_OF.asked ??= Promise.race([json(new URL("../data/bet-kinds.json", import.meta.url)).then((j) => void (KINDS_OF.data = j.flops)), sleep(4000)]).catch(() => void (KINDS_OF.asked = null)));
/** Those letters for one stored flop. `on`, `off`: sharpBoards() for the two sides of sharpBets() in hands.js. */
export async function betKinds(entry, p, { on, off }) {
  const tree = await bookOf(entry);
  const n = await tree.node([(await tree.node([])).acts.findIndex((a) => a.t === "x")]);
  const top = Math.max(...n.reach[p]);
  if (total(n.reach[1 - p]) < THIN * total(tree.start.reach[1 - p]) || n.reach[p].reduce((y, w) => y + (w > 0), 0) < 8) return "|0,0|0,0";
  const all = looksAt(entry, n, [...n.hands].filter(([c, h]) => askable(n, h) && n.reach[p][c] > top * 0.06), true);
  const looks = all.map(([l]) => l);
  const lures = fitting("twin", looks, false);
  const own = looks.map((l, i) => ((x) => (l.best === "raise" ? x.toUpperCase() : x))(l.hard ? "h" : lures[i] ? (l.trivial ? "p" : "t") : l.trivial ? "" : l.plain ? "l" : "x"));
  const { kindOn } = await import("./range-score.js");
  const side = (has, k) => {
    const l = all.filter(([, d]) => has(d.board)?.has(kindOn(d.hero.cards, d.board)) && gives(d.acts[mainPlay(d)]) === (k === "off"));
    const w = ([, d]) => n.reach[p][combo(...d.hero.cards)];
    return [false, true].map((live) => Math.ceil((1000 * sum(l.filter(([, d]) => sharpHand(d, k, live)).map(w))) / (sum(l.map(w)) || 1))).join();
  };
  return [[...new Set(own)].sort().join(""), side(on, "on"), side(off, "off")].join("|");
}

/**
 * The same question by question, for the flops that are graded: how often which should come, and what each flop has of them (data/flop-choice.json, written by trainer/flop-choice.mjs).
 * Not for the lowest level, the beginner's steps, a missed habit, hands or boards of the player's own choice, nor for a flop that a caller has picked: those are looked for as before, and so is a hand where the list cannot be had.
 */
const CHOICE = { data: null, asked: null, had: {}, hard: {} };
/** What is known of the pot of a flop: may it be dealt, and is one kind of question left out there (fairIn in choose-flop.js)? */
const potAt = (book, entry) => (book.pots ??= fairIn(book))[potOf(flopName(entry))];
const leavesOut = (book, entry, facing) => potAt(book, entry)?.without === (facing ? "facing" : "own");
/** Of `sides` those in pots where no habit gets nearly everything right. All of them where that is not known, or where none would be left. */
const fairPots = (id, sides) => {
  const book = CHOICE.data?.[id];
  if (!book) return sides;
  const l = sides.filter((s) => !potAt(book, s.entry)?.out);
  return l.length ? l : sides;
};
/** Is this a graded flop of a pot that Practice leaves out for that (fairPots)? Study says so beside it. */
export async function potRests(entry) {
  const id = { "3-bet pot": THREE, "4-bet pot": FOUR }[entry.pot_type];
  if (!id || !flopChoice() || !SURE.has(id)) return false;
  await choiceIn();
  const book = CHOICE.data?.[id];
  return !!book && !!potAt(book, entry)?.out;
}
/** What Hard has asked on graded flops is kept on this device, or a drill that has run dry would start again with easy ones after a reload: for a week after its last question, and until other flops are graded. */
const HARD_KEY = "pokey-hard-flops";
const WEEK = 7 * 864e5;
const hardKept = () => { try { return JSON.parse(localStorage.getItem(HARD_KEY)) || {}; } catch { return {}; } };
const bookSize = (book) => `${book.types.length}/${Object.keys(book.flops).length}`;
function hardMemory(id, book) {
  const x = hardKept()[id];
  const ok = x && x.of === bookSize(book) && x.t > Date.now() - WEEK && Array.isArray(x.past) && Array.isArray(x.tries);
  return ok ? { past: x.past, tries: x.tries } : { past: [], tries: [] };
}
const keepHard = (id, book, { past, tries }) => { try { localStorage.setItem(HARD_KEY, JSON.stringify({ ...hardKept(), [id]: { of: bookSize(book), t: Date.now(), past, tries } })); } catch { /* after a reload it starts again */ } };
const potOf = (flop) => flop.replace(/-[^-]*$/, "");
const choiceIn = () => (CHOICE.asked ??= Promise.race([json(new URL("../data/flop-choice.json", import.meta.url)).then((j) => void (CHOICE.data = j.drills)), sleep(4000)]).catch(() => void (CHOICE.asked = null)));
/** On Hard a flop with nothing but easy hands of the wanted kind is taken this often. */
const EASY = 0.2;
/** There a hand that the plain play gets right counts this much beside one that fools most players: with too few of them the opposite of what a hand looks like would be right too often. */
const PLAIN = 2;
async function chosenFlop(what, opt) {
  const lv = opt.hard ? 3 : Math.round(opt.strong ? 3 : opt.level || 2) - 1;
  if (lv < 1 || what !== DRILLS.find((d) => d.id === what.id) || opt.clear || isBeginner() || opt.tells || (opt.street || 1) > 1 || (!opt.street && lateGraded() && pick(what.plan.street) > 1)) return null;
  await opened;
  await choiceIn();
  const book = CHOICE.data?.[what.id];
  if (!book) return null;
  const letter = new Map(book.types.map(([t], i) => [t, String.fromCharCode(i + (i < 57 ? 35 : 36))]));
  const has = (x, t) => book.flops[flopName(x.entry) + x.p]?.includes(letter.get(t));
  let sides = sidesNow(what, opt).filter((x) => book.flops[flopName(x.entry) + x.p] && !shutFlop(x.entry));
  sides = fairPots(what.id, sides);
  const fresh = unseen(sides.map((s) => s.entry), opt.flops, byVotes(what.id) ? 3 / 4 : undefined);
  const had = opt.hard ? (CHOICE.hard[what.id] ??= hardMemory(what.id, book)) : (CHOICE.had[what.id] ??= { past: [], tries: [] }); // each has a memory of its own
  const { past, tries } = had;
  const { most } = BY_HABIT[Math.min(lv, 3) - 1];
  const tried = (t, x) => void (looked.has(t) || (looked.add(t), tries.push(x), tries.length > 40 && tries.shift()));
  const looked = new Set(); // each kind counts once a question
  if (opt.hard && !opt.back && getsThrough(past, tries, most)) throw onlyHabits();
  const avoid = opt.hard && opt.back ? new Set([...(opt.avoid || [])].slice(-AGAIN)) : opt.avoid; // the player goes through them once more, most of them in other suits
  let list = book.types.map((x) => ({ t: x[0], w: x[Math.min(lv, 3)] })).filter((x) => x.w > 0);
  const missed = new Map();
  for (let go = 0; go < (opt.hard ? 60 : 24) && list.length; go++) {
    if (opt.signal?.aborted) throw new Error("cancelled");
    const t = nextType(list, { past, tend: opt.tend, most });
    const on = sides.filter((x) => has(x, t) && !leavesOut(book, x.entry, readType(t).facing));
    const some = on.filter((x) => fresh(x.entry));
    // In pots with few graded flops those that came lately rest (unseen), and a rare kind of hand waits with them. Hard is about the rare ones and takes them.
    if (!on.length || (!some.length && !opt.hard && byVotes(what.id))) {
      list = list.filter((x) => x.t !== t);
      continue;
    }
    // Few flops have the rare ones: after some tries that kind of hand is used up for now.
    const it = byShare(some.length ? some : on, { of: (s) => s.entry, fresh: (s) => fresh(s.entry) });
    const entry = recolour(it.entry);
    let places;
    try {
      places = await asksOn(what, entry, it.p);
    } catch (e) {
      if (!e.lost) throw e;
      sides = sides.filter((x) => x.entry !== it.entry);
      continue;
    }
    const all = places.flatMap((x) => x.list.flatMap(([c], i) => (typeOf(x.looks[i][0], COMBOS[c], x.n.board) === t && (!opt.hard || x.looks[i][0].hard || x.looks[i][0].plain) && !avoid?.has(sigOf(placeOf(entry, x.steps), COMBOS[c])) ? [{ x, c, d: x.looks[i][1], easy: x.looks[i][0].trivial, plain: !x.looks[i][0].hard }] : [])));
    // Hard has room for few hands that nobody gets wrong: some, or whoever always goes against the looks would win.
    if (opt.hard && all.length && all.every((a) => a.easy) && Math.random() > EASY) continue;
    for (let k = 0; k < 3 && all.length; k++) {
      const [{ x, c, d: y }] = all.splice(draw(all.map((a) => Math.sqrt(a.x.w * a.x.n.reach[it.p][a.c]) * (!opt.hard ? 1 : (a.easy ? EASY / 2 : 1) * (a.plain ? PLAIN : 1)))), 1);
      const d = await postDecision(entry, x.steps, [...COMBOS[c]].reverse(), await walk(entry, x.steps, it.p, c, { signal: opt.signal, now: opt.now }), { drill: what.id, hard: hardnessOf(y) });
      if (d.proxy || d.rough || (d.view.agree ? doubtful(d) : d.acts.some((_, i) => doubtful(d, i, true)))) continue;
      past.push(t);
      if (past.length > 60) past.shift();
      tried(t, 1);
      if (opt.hard) keepHard(what.id, book, had);
      const looks = withLook(d, opt);
      if (opt.hard && d.look.plain && !d.look.hard) d.look.twin = true;
      return Object.assign(looks, opt.hard && opt.back && { round: true, before: !!opt.avoid?.has(d.sig) });
    }
    missed.set(t, (missed.get(t) || 0) + 1);
    if (missed.get(t) < 3) continue;
    tried(t, 0);
    list = list.filter((z) => z.t !== t);
  }
  if (opt.hard) keepHard(what.id, book, had);
  if (opt.hard && !opt.back) throw onlyHabits(); // the search as before would fill up with easy ones
  return null;
}

/** Deal a postflop decision for `d`: {id, plan, extra?, board?, hands?}, or with fixed `sides`: [{entry, p}]. `steps(entry)`: the very decision there; `ok(d)`: has the last word. */
async function postflopDeal(what, opt) {
  const chosen = flopChoice() && (await chosenFlop(what, opt));
  if (chosen) return chosen;
  const { id, plan, hands } = what;
  let why = "";
  const how = { signal: opt.signal, now: opt.now, onProgress: opt.onProgress, turns: { size: 1, has: (k) => streetsNow().has(k) || !!opt.turns?.has(k) } };
  await opened;
  await looseThreeBets();
  await tableKnown();
  let sides = sidesNow(what, opt);
  let fair = null; // the list of what its flops can ask
  if (flopChoice() && !what.sides && what === DRILLS.find((d) => d.id === id) && !isBeginner()) {
    await choiceIn();
    sides = fairPots(id, sides);
    fair = CHOICE.data?.[id] || null;
  }
  const to = what.sides ? 0 : await liveTo(what);
  const last = what.last || (what.walk ? 60 : hands ? 30 : 18); // most flops that a line does not go to are left before anything is solved
  // A few close spots on purpose, the rest clear ones. Who asks for certain answers (`opt.tells`) or for spots like one (`sides`) chooses by that, unless it wants them `clear` all the same.
  let aim = opt.tells || what.sides || what.walk ? null : aimOf(opt, Math.min(...plan.street), id);
  // A few close ones belong to every level, and are drawn before what a hand looks like: the search for hard hands and look-alikes finds none.
  const { picks } = what; // a drill about certain hands (late-drills.js): only those, and none that every simple player gets right
  // Where several solutions have to agree, most hands of whoever acts first ask nothing and are left out (idle): those that do ask something are looked for now and then, or that place would hardly come up.
  let first = aim && !picks && !opt.hard && FIRST.on.has(id) && Math.random() < FIRST.share ? FIRST.flops : 0;
  let want = first ? true : opt.tells || (what.sides && !what.clear) ? null : picks || opt.hard || Math.random() >= (aim ? Math.min(closeShare(opt), opt.level > 2.5 ? 0.1 : 0.15) : closeShare(opt));
  // A few close ones are dealt on purpose, and on a flop nearly all of those ask nothing: there more than half of them make room for others.
  const asks = !opt.tells && !what.sides && !picks && !opt.clear && (!hands || id === "draws");
  if (want === false && asks && !byVotes(id) && Math.max(...plan.street) === 1 && Math.random() > 2 * FINE) want = true;
  if (aim && (!want || first)) aim = "live";
  let [barren, lone] = [0, 0]; // places without any such hand, as shares of how many it takes to give up: a flop costs little to look at, a turn a solve
  let loose = false;
  let other = false; // were there such hands with another answer?
  const plainToo = Math.random() < (opt.hard ? 0.3 : 0.4); // may the look-alike be one that no simple player gets wrong? Not too often: these are the hands that Adapts has few of
  let even = what.even && { ...EVEN, ...what.even };
  if (id === BETS.id && aim && aim !== "live") {
    const bet = sides.filter((x) => BETS.on.has(flopName(x.entry)));
    const now = bet.length > 0 && Math.random() < BETS.share;
    even = { ...EVEN, own: { check: +!now, raise: +now } };
    if (now) [aim, sides] = ["hard", bet];
    else [aim, loose] = Math.random() < BETS.LURE ? ["twin", true] : ["hard", false];
  }
  const wish = answerFor(aim, 12, even);
  let sighted = 0; // places without a hand of the kind that is wanted
  let looked = 0;
  const { clear } = opt;
  let asked = false; // what is on this device, once there is no connection
  let passed = 0; // hands that ask nothing, left for others (idle)
  const atFirst = [aim, loose];
  if (id === KINDS_OF.id && (aim || what.side)) await betKindsIn();
  let sought = 0; // places without a hand clear enough for the step (beginner.js)
  for (let go = 0; go < last; go++) {
    if (opt.signal?.aborted) throw new Error("cancelled");
    if (!sides.length) throw noFlop(why === "lost" ? OFFLINE : why === "shut" ? SHUT_SAY : NO_FLOPS);
    // First a matchup, then one of its flops, so a matchup with many flops does not crowd out the rest.
    const isNew = unseen(sides.map((s) => s.entry), opt.flops, byVotes(id) ? 3 / 4 : undefined);
    const isFresh = (s) => isNew(s.entry);
    const fresh = sides.filter(isFresh);
    const from = fresh.length ? fresh : sides;
    const groups = [...new Set(from.map((s) => s.entry.match + s.p))].map((g) => sides.filter((s) => s.entry.match + s.p === g));
    const it = byShare(groups[draw(groups.map((g) => Math.sqrt(shareOf(g[0].entry)) * (what.sides || sizeFits(g[0].entry, to) ? 1 : 0.1) * (opt.pos?.[seatName(g[0].entry, g[0].p)] ?? 1)))], { of: (s) => s.entry, fresh: isFresh });
    const p = it.p;
    // Dealt in new suits each time: the same problem, so the same solution, but not the same picture.
    const entry = what.exact ? it.entry : recolour(it.entry); // the very cards that stood in Study
    let street = opt.street || pick(plan.street); // `opt.street`: only that one of the drill (two-flop.js)
    // Of a drill on flops and turns: where only one of the two is left, that one.
    if (!opt.street && plan.street.some((s) => s > 1)) {
      if (street === 1 && sides.every((s) => shutFlop(s.entry))) street = 2;
      else if (street > 1 && plan.street.includes(1) && sides.every((s) => agreedFlop(s.entry))) street = 1;
    }
    if (street === 1 && shutFlop(it.entry)) {
      // The flop of this pot has no grades, so nothing is asked about it (SHUT in menu.js); its turns still are.
      why = "shut";
      sides = sides.filter((s) => !shutFlop(s.entry));
      go--;
      continue;
    }
    if (street > 1 && agreedFlop(it.entry)) {
      // Nothing after such a flop has a grade.
      sides = sides.filter((s) => !agreedFlop(s.entry));
      go--;
      continue;
    }
    /** The search found none on this flop. `any`: hands of the kind, but with another answer. */
    const none = (any) => {
      if (any) {
        other = true;
        wish.missed(street === 1 ? 1 : 5);
      } else {
        sighted++;
        barren += street === 1 ? 1 / 160 : 1 / 5;
        lone += street === 1 ? 1 / 20 : 1 / 2.5;
        if (opt.hard && barren >= 0.999) {
          if (!other) throw spent();
          [other, barren] = [false, 0]; // there are some, only not with the answer that was wanted: then any will do
          wish.missed(Infinity);
        }
        if (opt.hard && aim === "twin" && lone > 1) [aim, loose, barren, lone] = loose ? ["hard", false, 0, 0] : ["twin", true, 0, 0]; // no look-alikes left: rather that than nothing, and never "no more hard hands"
      }
      if (!picks) go--;
    };
    const most = picks ? Infinity : street > 1 ? 3 : opt.fast ? 8 : 100; // places to look at: a flop takes no solving
    const seek = aim && want && (opt.hard || sighted < most);
    // Not on Hard: a place that is known is used, rather than another one solved. Better a looser look-alike, and at the last place any hand that is not trivial.
    const end = sighted + 1 >= Math.min(most, 3 + 97 * (street === 1)) && !opt.hard;
    const instead = opt.hard ? [] : [...(aim === "twin" && !loose && (street > 1 || sighted >= 4 || end) ? [["twin", true]] : []), ...(end && aim !== "live" ? [["live", false]] : [])];
    const told = id === KINDS_OF.id && street === 1 && !picks && KINDS_OF.data[flopName(it.entry)]?.split("|");
    if (told && what.side && Math.random() * 1000 >= told[what.side === "on" ? 1 : 2].split(",")[+what.live]) continue; // as often as the hand drawn there would not be one of those
    if (told && seek && !hands && !what.steps) {
      const fit = (kind, free) => [...told[0]].filter((x) => (kind === "live" ? /[^p]/i : kind === "hard" ? /h/i : free ? /[tl]/i : plainToo ? /[tp]/i : /t/i).test(x));
      const l = fit(aim, loose);
      if (l.length ? !wish(l.map(() => true), l.map((x) => (x < "a" ? "raise" : "check")), [{ t: "x" }]) : !instead.some((x) => fit(...x).length)) {
        none(l.length > 0);
        continue;
      }
    }
    try {
      const tree = await bookOf(entry);
      const found = what.walk ? await what.walk(tree, how) : what.steps ? { steps: what.steps(it.entry), n: await solved(tree, what.steps(it.entry), how) } : await playTo(what, tree, p, street, how, opt.fast && go < 8 ? "hurry" : opt.fast ? "fast" : "");
      if (!found) continue;
      if (seek && !what.steps) {
        // The street is known as a whole now, so all its decisions are looked through for such a hand, not only the one the hand was played to.
        const all = await around(plan, tree, found, p);
        const good = all.filter((x) => total(x.n.reach[1 - p]) >= THIN * total(tree.start.reach[1 - p]) && x.n.reach[p].reduce((y, w) => y + (w > 0), 0) >= 8);
        for (const x of good) {
          const top = Math.max(...x.n.reach[p]);
          x.l = [...x.n.hands].filter(([c, h]) => askable(x.n, h) && x.n.reach[p][c] > top * 0.06 && (!hands || hands(COMBOS[c], x.n.board)) && !opt.avoid?.has(sigOf(placeOf(entry, x.steps), COMBOS[c])));
          x.looks = looksAt(entry, x.n, x.l);
          if (x.n.agree) { // as below, and before a place is chosen: at some of them nearly every hand is like that
            const keep = x.looks.map((l) => (first ? !(x.n.toCall > 0) && !l.trivial : Math.random() < telling(l, 1.8)));
            [x.l, x.looks] = [x.l, x.looks].map((l) => l.filter((_, i) => keep[i]));
          }
          if (picks) {
            const mine = picks(x.n, x.l, x.looks);
            [x.l, x.looks] = [x.l, x.looks].map((l) => l.filter((_, i) => mine[i]));
          }
        }
        const having = (kind, free) => good.map((x) => {
          const { l, looks } = x;
          const fit = fitting(kind, looks, free).map((ok, i) => ok && (plainToo || kind !== "twin" || !looks[i].trivial));
          x.any = fit.some(Boolean);
          const ok = kind === "live" ? fit : wish(fit, looks.map((y) => y.best), x.n.acts) || [];
          x.shares = asDealt(l.map(([c]) => x.n.reach[p][c]), looks.map((y) => y.best));
          x.fit = new Map(l.flatMap(([c], i) => (ok[i] ? [[c, true]] : [])));
          return x.fit.size ? Math.sqrt(x.w) : 0;
        });
        let w = having(aim, loose);
        if (first && !sum(w)) {
          first--; // none on this flop: another one, and after a few any hand
          go--;
          continue;
        }
        for (const [kind, free] of instead) {
          if (sum(w) || good.some((x) => x.any)) break;
          w = having(kind, free);
          if (sum(w)) [aim, loose] = [kind, free];
        }
        if (!sum(w)) {
          none(good.some((x) => x.any));
          continue;
        }
        Object.assign(found, good[draw(w)]);
      }
      const v = found.n;
      if (total(v.reach[1 - p]) < THIN * total(tree.start.reach[1 - p])) continue;
      const reach = v.reach[p];
      if (reach.reduce((x, w) => x + (w > 0), 0) < 8) continue; // a handful of combos is a freak line, not a lesson
      const top = Math.max(...reach);
      const lv = levelOf(opt);
      const place = placeOf(entry, found.steps);
      const list = [...v.hands].filter(([c, h]) => askable(v, h) && (!found.fit || found.fit.has(c)) && reach[c] > top * 0.06 && (!hands || hands(COMBOS[c], v.board)) && !opt.avoid?.has(sigOf(place, COMBOS[c])));
      if (picks && !found.fit) for (const [i, ok] of [...picks(v, list, looksAt(entry, v, list)).entries()].reverse()) if (!ok) list.splice(i, 1);
      if (!list.length) {
        why = "hands";
        continue;
      }
      const hard = list.map(([, h]) => postHardness(h, v.acts, v.pot));
      const at = { s: v.street, k: entry.id, n: titleOf(entry, p), p: seatName(entry, p), b: v.board, acts: v.acts, pot: v.pot, ac: margin({ street: v.street, view: v }), tc: Math.min(v.toCall || 0, v.stacks?.[p] ?? Infinity), place: { entry, p, view: v } };
      const w = list.map(([c, h], x) => reach[c] * (hands ? 1 : lv[hard[x]]) * against(opt.tend, v.acts, h.freq) * wanted(opt.tells, at, { cards: COMBOS[c], freq: h.freq, ev: h.ev }));
      // Where several solutions have to agree, a hand whose usual wrong play has no grade comes less often, and so does one that asks nothing.
      if (v.agree) looksAt(entry, v, list).forEach((l, x) => (w[x] *= telling(l, 0.9)));
      else if (asks && want !== false && v.street === 1) looksAt(entry, v, list).forEach((l, x) => idle(l) && (w[x] *= FINE));
      if (told && what.side) looksAt(entry, v, list, true).forEach(([, x], i) => sharpHand(x, what.side, what.live) || (w[i] = 0)); // that was drawn for above, so one of them it is
      if (!sum(w)) continue;
      const mine = what.both?.pick(looksAt(entry, v, list));
      if (mine) mine.forEach((x, i) => x || (w[i] = 0));
      if (!sum(w)) continue;
      const near = clear && list.map(([, h]) => leadOf({ acts: v.acts, freq: h.freq, ev: h.ev, pot: v.pot }) >= Math.max(clear.lead, 2 * at.ac));
      const easy = clear && balance(w, near, list.map(([, h]) => KIND(v.acts[mainPlay({ acts: v.acts, freq: h.freq })])), splitOf(v.acts));
      if ((opt.hard || opt.strong) && found.fit && aim !== "live" && !picks) {
        const here = usualHere(v); // for the flop alone: on turns and rivers such hands miss the limit for large errors by a little (bot/eval/HARDER.md)
        looksAt(entry, v, list).forEach((look, i) => (w[i] *= lureOf({ street: v.street, facing: v.toCall > 0, cards: COMBOS[list[i][0]], board: v.board, best: look.best, raiser: aggressor(entry) === p, rare: v.street === 1 && isRare(here, look, COMBOS[list[i][0]], v.board) })));
      }
      if (easy) easy.forEach((x, i) => (w[i] = x));
      else if (clear && sought++ < (v.street === 1 ? 12 : 2)) {
        go--; // looking costs little on a flop, and only a few looks on later streets, which may need solving
        continue;
      } else if (found.fit) {
        const best = list.map(([, h]) => KIND(v.acts[mainPlay({ acts: v.acts, freq: h.freq })]));
        balance(w, w.map((x) => x > 0), best, what.even ? what.even[v.toCall > 0 ? "facing" : "own"] : aim === "live" ? found.shares : evenOf(v.acts))?.forEach((x, i) => (w[i] = x));
      } else if (want !== null) {
        const gaps = list.map(([, h]) => gapOf(h, v.acts, v.pot, at.ac));
        const better = want ? clearer(w, gaps, list.map(([, h]) => KIND(v.acts[mainPlay({ acts: v.acts, freq: h.freq })])), list.map(([c]) => CLASS[c])) : w.map((x, i) => (gaps[i] < 1 ? x : 0));
        if (better && sum(better)) better.forEach((x, i) => (w[i] = x));
        else if (looked++ < (v.street === 1 ? 6 : 3)) continue; // each other place may cost a solve, so only a few are looked at
      }
      const make = async (k) => postDecision(entry, found.steps, [...COMBOS[list[k][0]]].reverse(), await walk(entry, found.steps, p, list[k][0], how), { drill: id, hard: hard[k] });
      const k = draw(w);
      // At some places every hand is like that, so the choice among them changes nothing: then another place is looked for, which costs little on a flop.
      const other = v.agree ? (v.toCall > 0 ? 0.85 : 0.95) : asks && want !== false && v.street === 1 ? 1 - FINE : 0;
      if (passed < (v.agree ? 12 : 4) && Math.random() < other && idle(looksAt(entry, v, [list[k]])[0])) {
        passed++;
        sighted = 0;
        [aim, loose] = atFirst; // what was wanted at first, not what it had come down to at that place
        go--;
        continue;
      }
      let d = await make(k);
      // A drill about one decision is there for its reasons: a hand for which the app has no clear one is passed over for another one here.
      for (let k = 0; picks && !d.proxy && !d.rough && !(await hasReason(d)); k++) {
        w[list.findIndex(([c]) => COMBOS[c].every((x) => d.hero.cards.includes(x)))] = 0;
        d = k < 5 && sum(w) ? await make(draw(w)) : { rough: true };
      }
      if (d.proxy || d.rough) continue;
      if (what.ok && !what.ok(d)) continue;
      if (fair && d.street === 1 && leavesOut(fair, d.entry, d.acts.some((a) => a.t === "f"))) continue;
      if (keeps(what) && (d.view.agree ? doubtful(d) : d.acts.some((_, i) => doubtful(d, i, true)))) continue; // the solution contradicts itself for this hand
      if (easy && !clearHand(d, clear) && sought++ < (v.street === 1 ? 12 : 2)) {
        go--;
        continue;
      }
      if (easy && clearHand(d, clear)) d.step = clear.n;
      trim(tree);
      what.both?.saw(lookOf(d));
      return withLook(d, opt, aim);
    } catch (e) {
      if (e.spent) throw e;
      if (opt.signal?.aborted) throw new Error("cancelled");
      if (e.newer) throw e; // the others are gone too
      if (e.lost) {
        // Another stored flop instead. Trying one costs nothing, so it does not count.
        why = "lost";
        sides = sides.filter((s) => s.entry.id !== it.entry.id);
        // Without a connection only those kept on this device are left, and trying thousands of others would take long.
        const here = e.away && !asked && (await (await import("./keep-all.js")).onDevice());
        asked ||= !!e.away;
        if (here) sides = sides.filter((s) => here.has(s.entry.base || s.entry.id));
        go--;
        continue;
      }
      if (go > 5) throw e;
    }
  }
  if (opt.hard) throw spent();
  // Too many hands are kept apart for what this player gets: then only the latest are.
  if (why !== "hands" && !what.walk && !what.sides && opt.avoid?.size > 20) return postflopDeal(what, { ...opt, avoid: new Set([...opt.avoid].slice(-20)) });
  // About one search in 800 on stored flops ends without a hand, by bad luck alone. It costs next to nothing there, so it is made once more before the player is told.
  if (!why && !what.walk && !what.sides && !opt.second && Math.max(...plan.street) === 1) return postflopDeal(what, { ...opt, second: true });
  throw new Error(why === "hands" ? "None of those hands reach this spot in the solver's strategy. Try other hands." : "No spot came up. Try again.");
}

/* ---------- the drills ---------- */

/** After whose raise the flops have a grade, where that is not every seat: a player would else wonder why it is always the same pot. */
const openersSay = () => (([yes, no]) => (onlySure() && yes.length && no.length ? ` For now only after a raise from ${yes.join(" or ")} and a call from the big blind. The other flops have no grade yet.` : ""))(openersBy());

// `weight` is a rough guide to how often a spot comes up times the size of the pot. The order of the list is the
// order worth learning them in.
// Nothing is graded before the flop once somebody limped or called (severalIn in trust.js), so a drill of such hands alone would teach nothing. It stays for its name and its old answers.
// The same where grades rested on our chart alone (aloneIn).
const pre = (id, nm, weight, blurb, fits, extra = {}) => { const keep = PRE_SHUT[id] ? fits : (l) => canGrade(l.line, l.n) && fits(l); return { id, name: nm, group: "Preflop", street: 0, blurb, weight, keep, lines: LINES.filter(keep), ...extra }; };
const post = (id, nm, weight, group, street, blurb, plan) => ({ id, name: nm, group, street, blurb, weight, plan });

/** See below, where the drill on 4-bet pots gets it. */
const RARE_FOUR = 0.1;
const ALL = [
  pre("open", "Opening the pot", 1.4, "Everyone folds to you, from the first seat to the button. Raise or fold.", (l) => l.spot === "rfi"),
  pre("bb-defend", "Big blind defence", 1.3, "Someone opens and it folds to you in the big blind.", (l) => l.hero === l.n - 1 && (l.spot === "vs_open" || (l.spot === "bvb" && l.line.length === l.n - 1 && l.line.at(-1) === R))),
  pre("vs-3bet", "Facing a 3-bet", 1.1, "You opened and got reraised.", (l) => l.spot === "vs_3bet"),
  pre("vs-open", "Facing an open", 0.9, "Somebody raised in front of you, and you are not the big blind. Re-raise (a 3-bet), call or fold." + (tsolverPre() ? " On the button the chart nearly always raises again or folds, so one rule gets most of it right, and there is no Hard." : ""), (l) => l.spot === "vs_open" && l.hero < l.n - 1, { half: true }),
  post("cbet-ip", "Flop bet, acting last", 1.3, "Flop", 1, "You raised, they called and checked. Bet (a c-bet) or check back." + openersSay(), { street: [1], side: "ip", role: "agg", facing: "check", pots: ["raised pot"] }),
  post("vs-cbet", "Facing a flop bet", 1.3, "Flop", 1, "You called before the flop and the raiser bets (a c-bet)." + openersSay(), { street: [1], role: "def", facing: "bet", pots: ["raised pot"] }),
  post("cbet-oop", "Flop bet, acting first", 0.9, "Flop", 1, "You raised, got called, and act first on the flop. Bet (a c-bet) or check.", { street: [1], side: "oop", role: "agg", facing: "check", pots: ["raised pot"] }),
  post("turn-barrel", "Betting again on the turn", 1.1, "Turn and river", 2, "Your flop bet got called. Bet again (a second barrel) or slow down.", { street: [2], facing: "check", barrel: true }),
  post("turn-defence", "Facing a turn bet", 1, "Turn and river", 2, "They bet the turn. Call, raise or fold. Many of these hands are picked because habits fail: at the table, top pair is a call more often than here.", { street: [2], facing: "bet" }),
  post("river-call", "Calling a river bet", 1.1, "Turn and river", 3, "They bet the river. Do they bluff often enough to call (bluff-catching)? Many of these hands are picked because habits fail: at the table, top pair is a call more often than here.", { street: [3], facing: "bet" }),
  post("3bet-pots", "3-bet pots", 1, "Big pots", 1, `The pot is bigger and the stacks are short against it${lateGraded() ? "" : ". The flop only"}.${flopChoice() ? " A pot comes up once enough of its flops are checked. The others are in Study, under Solved flops." : ""}`, { street: [1, 1, 2], facing: "any", pots: ["3-bet pot"] }),
  pre("limpers", "Playing against limpers", 0.8, "Players in front just called the big blind. Raise, call behind or fold.", (l) => l.spot === "vs_limp"),
  post("river-bet", "River value and bluffs", 1, "Turn and river", 3, "No bet yet on the river. Bet for value, bluff or give up.", { street: [3], facing: "check" }),
  post("turn-probe", "Turn after a checked flop", 0.7, "Turn and river", 2, "Nobody bet the flop. Choose between betting now and checking again.", { street: [2], facing: "check", quiet: true }),
  pre("squeeze", "Squeezing", 0.6, "An open and a call in front of you, or several calls at a bigger table.", (l) => l.spot === "squeeze", { half: true }),
  // Only where the charts are trained for it, which is known once they have loaded: see `available` below.
  pre("live-pots", "Limpers and big opens", 0.8, "Live tables: two to five limpers, raises over them, and opens of 4 bb with callers. The solver takes limpers to be loose, passive players.",
    (l) => l.n > 6 && (l.spot === "vs_limp" ? l.limpers > 1 : l.spot === "vs_iso" || l.spot === "squeeze"),
    { least: 7, live: true, stacks: [100], share: (l) => (l.spot === "vs_limp" ? [0, 0, 1, 1.2, 1.4, 1.6][l.limpers] : l.spot === "squeeze" ? [0, 0.5, 0.8, 1, 1][l.callers] : 0.6) }),
  // The larger opens the charts were trained on, a little over 4 bb: what live tables open to.
  pre("big-opens", "Facing a big open", 0.5, "An open of about four big blinds, as at live tables. Call, 3-bet or fold.", (l) => l.spot === "vs_open", { live: true, stacks: [100], half: true }),
  { ...post("draws", "Playing draws", 0.5, "Flop", 1, `You have a flush or straight draw on the flop${lateGraded() ? " or turn" : ""}. Bet, call, raise or fold.${openersSay()}`, { street: [1, 1, 2], facing: "any", pots: ["raised pot"] }), hands: (c, b) => read(c, b).group < 2 && read(c, b).draws.some((x) => x.k !== "backdoor") },
  pre("blinds", "Blind against blind", 0.9, "Both sides once it folds to the small blind: limps, raises and reraises.", (l) => l.spot === "bvb"),
  post("vs-raise", "Facing a check-raise", 0.7, "Flop", 1, "You bet and got raised." + openersSay(), { street: [1, 1, 2], facing: "raise", pots: ["raised pot", "3-bet pot", "limped pot"] }),
  pre("vs-4bet", "Facing a 4-bet", 0.5, "Your 3-bet got raised. Continue or let it go.", (l) => l.spot === "vs_4bet"),
  post("4bet-pots", "4-bet pots", 0.35, "Big pots", 1, `Close to all-in already${lateGraded() ? "" : ". The flop only"}.`, { street: [1, 1, 2, 3], facing: "any", pots: ["4-bet pot"] }),
  pre("short", "Short stacks", 0.4, "40 and 20 bb deep: opens, defences and shoves.", (l) => !["squeeze", "vs_4bet", "vs_limp", "vs_iso"].includes(l.spot), { stacks: [40, 20] }),
  ...MULTI_DRILLS,
];
/** Turn and river drills about one decision each. They are not in DRILLS: chosen by the player, never mixed into Endless or the day by themselves. */
const LATE = LATE_DRILLS.map(({ id, name: nm, weight, street, blurb, plan, picks, even, sizes, packed, onHard }) => ({ ...post(id, nm, weight, "Turn and river", street, blurb, plan), picks, even, ...(sizes && { sizes }), ...(packed && { packed }), ...(onHard && { onHard }) }));
/** A drill of hands solved ahead only, while it is not known yet which of those there are: it waits for their list by itself, and says so if there is none. */
export const coming = (d) => !!d.packed && !readyTold();
/** May this drill have hands solved ahead for the next question? They are fetched and not solved here. */
export const fetched = (d) => d.street > 1 && (coming(d) || d.ready);
export const lateDrills = () => LATE.filter((d) => d.available);
/** Drills that are easy to confuse; the mix likes to put them next to each other. */
export const ALIKE = [["open", "limpers", "blinds"], ["bb-defend", "vs-open", "big-opens", "squeeze", "live-pots"], ["vs-3bet", "vs-4bet"], ["cbet-ip", "cbet-oop", "3bet-pots"], ["vs-cbet", "vs-raise", "turn-defence"], ["turn-barrel", "turn-probe"], ["river-call", "river-bet"], ["cbet-ip", "mw-bet"], ["vs-cbet", "mw-face"]];

/** Does the solver take this flop the way the plan needs often enough? Judged from the overview in the index. */
function played(plan, e, p) {
  const [root, reply] = [e.root?.mix, e.reply?.mix];
  if (!root || !reply) return true;
  if (plan.quiet) return root[0] >= RARE && reply[0] >= RARE;
  if (plan.barrel) return p ? root[0] >= RARE && Math.max(...reply.slice(1)) >= RARE : Math.max(...root.slice(1)) >= RARE;
  return true;
}
/** Seats a postflop plan can use, from the flops in the library. */
function sidesFor(plan, table, extra = () => true) {
  const out = [];
  for (const x of flops()) {
    // A description that names its table has every pot told at that one.
    const e = table ? tellAt(x, table) : dealtAt(x, tableNow());
    if (!e) continue;
    if (plan.pots && !plan.pots.includes(e.pot_type)) continue;
    for (const p of [0, 1]) if (suits(plan, e, e.line, p) && played(plan, e, p) && extra(e, p)) out.push({ entry: e, p });
  }
  return out;
}
/** Is there a solved flop for this drill? Its turns and rivers may still need solving. */
/** The stored flops a drill can deal at the player's table. */
export const stored = (id) => sidesNow(drill(id)).map((x) => x.entry);
export const onHandFor = (d, opt) => sidesNow(d, opt).length > 0;
/** Can a spot be dealt without solving anything first? */
export const atOnce = (d, opt) => d.plan.street.every((s) => s === 1) && sidesNow(d, opt).length > 0;
/** Names of the turn and river hands this player has had, so that a ready one comes again only after all others. Read once, then kept up by readyDeal. */
let hadLate;
const usedUp = new Set(); // drills whose ready hands this player has all had
const hadNow = () => (hadLate ??= new Set(store.all("sessions").flatMap((s) => s.hands || []).filter((a) => a.s > 1 && a.b?.length > 3 && a.c?.length === 2).map((a) => {
  const [id, path] = String(a.k).split("|");
  const e = lineOf(id) || named(id);
  return e && path ? nameOf(lineKey(e), a.b, path.split(".").filter((x) => /^\d+$/.test(x)), a.c) : "";
})));
/**
 * The flops with a turn, and the five cards, that this player has had, in any suits. The list has several hands on one turn: another hand there is another question, but the same two streets again.
 * So a turn comes again only when none is left that is new, and five cards likewise (`newBoards`). Kept here as well as in `opt.turns`, since what comes back after a miss and a re-test have none.
 */
let hadStreets;
const streetsOf = (b) => ((t) => [...(b.length > 3 ? [turnName(t)] : []), ...(b.length > 4 ? [canon(t)] : [])])(b.map(name).join(""));
const streetsNow = () => (hadStreets ??= new Set(store.all("sessions").flatMap((s) => s.hands || []).filter((a) => a.s > 1 && a.b?.length > 3 && !/^mw/.test(a.k)).flatMap((a) => streetsOf(a.b))));
const sawStreets = (d) => (d?.street > 1 && !d.multi && streetsOf(d.board).forEach((k) => streetsNow().add(k)), d);
/** Of these hands solved ahead those with a turn that is new, else those on a river that is new, else none. `boardOf(y)`: their cards. */
function newBoards(l, boardOf, opt) {
  const had = (k) => streetsNow().has(k) || !!opt.turns?.has(k);
  const names = new Map(l.map((y) => [y, streetsOf(boardOf(y))]));
  const turns = l.filter((y) => !had(names.get(y)[0]));
  return turns.length ? turns : l.filter((y) => names.get(y)[1] && !had(names.get(y)[1]));
}
/** A hand solved ahead, with its streets put into the tree of its flop, dealt in new suits. `wait`: see readyDeal. */
async function fromReady(lib, x, id, opt, why, wait = (p) => p) {
  const entry = withCharts(recolour(dealtAt(lib, tableNow())), x.charts);
  // Both files are asked for at once: on a slow line each trip counts.
  const book = wait(bookOf(entry));
  book.catch(() => {});
  const streets = await wait(readyStreets(x));
  const p = suitsOf(parse(lib.board), parse(entry.board));
  give(await book, streets, p);
  const t = turned(p, x);
  const how = opt.now ? { now: true, signal: opt.signal } : { signal: opt.signal };
  // Every hand of the list had a clear reason when it was made. That is looked at again where the engine is here; the first hand on a slow line does not wait for it.
  const d = await lateDeal(entry, t.steps, t.c, id, { why: why ?? able, how });
  if (d && !able && why === undefined) meet(d); // for the words after the answer, as soon as it can be worked out
  return d;
}
/** One of the places solved ahead for this drill, for who wants the whole decision and no certain hand (two-flop.js), or null. Counts for nothing that was dealt. */
export async function readyPlace(d, opt = {}, ids = [d.id]) {
  await flopsIn;
  const by = new Map(flops().map((e) => [e.id, e]));
  const l = (await readyList()).filter((x) => x.ids.some((id) => ids.includes(id) && mayReady(id)(x)) && by.has(x.f) && dealtAt(by.get(x.f), tableNow()));
  const isNew = unseen(l.map((x) => by.get(x.f)), opt.flops);
  const fresh = l.filter((x) => isNew(by.get(x.f)));
  const places = [...new Map((fresh.length ? fresh : l).map((x) => [`${x.f}|${x.steps.join(".")}`, x])).values()];
  if (!places.length) return null;
  const x = pick(places);
  return fromReady(by.get(x.f), x, d.id, opt, false).catch((e) => (e.missing ? null : Promise.reject(e))); // no connection: no question
}
/**
 * May a hand solved ahead be dealt by this drill? Where a part is graded after some raisers alone (LATE_OPENERS in trust.js) only hands of their pots, on streets solved from the charts that were tested: any other has no grade. `x`: one of readyList().
 * Who asks for every kind of spot gets all of them.
 */
const mayReady = (id) => {
  const part = drillPart(id);
  if (!part || !onlySure() || !lateCharts(part)) return () => true;
  const on = {};
  return (x) => x.charts === "tsolver" && (on[x.f] ??= lateCharts(part, openerOf(x.f)));
};
const readyOf = (l, id) => readyFor(l, id).filter(mayReady(id));
let READY = []; // the list, once it is here
const hasReady = (id) => readyIds().has(id) && (!lateCharts(drillPart(id)) || READY.some((x) => x.ids.includes(id) && mayReady(id)(x)));
/** The board of a hand solved ahead: the flop `entry` and the cards on the way. */
const readyBoard = (x, entry) => parse(entry.board + x.steps.filter((s) => typeof s === "string").join(""));
/** What can be dealt now of the hands solved ahead for this drill, never one the player has had: [{x, entry: its flop, board}]. Those on a flop that was not dealt lately, if there are any.
 * On streets that are new; where there are none, on any, or with `strict` none at all. */
async function readyLeft(id, opt, ok, wait = (p) => p, strict = false) {
  const by = new Map(flops().map((e) => [e.id, e]));
  const l = readyOf(await wait(readyList()), id).flatMap((x) => {
    const entry = by.get(x.f);
    if (x.off || !entry || hadNow().has(x.name) || !dealtAt(entry, tableNow())) return [];
    const y = { x, entry, board: readyBoard(x, entry) };
    return ok(y) ? [y] : [];
  });
  const news = newBoards(l, (y) => y.board, opt);
  const some = news.length || strict ? news : l;
  const isNew = unseen(some.map((y) => y.entry), opt.flops);
  const fresh = some.filter((y) => isNew(y.entry));
  return fresh.length ? fresh : some;
}
/** One of these, dealt as readyDeal does, or null. `ok(decision)` has the last word. */
async function readyOne(l, id, opt, ok, wait = (p) => p, mine = () => true) {
  const were = newBoards(l, (y) => y.board, opt).length > 0;
  for (const { x, entry, board } of shuffled(l).slice(0, 8)) {
    if (opt.signal?.aborted) throw new Error("cancelled");
    try {
      const q = await fromReady(entry, x, id, opt, undefined, wait);
      const look = q && lookOf(q);
      if (!q || look.best !== x.best || !look.clear) x.off = true;
      else if (ok(q)) {
        if (were && !newBoards([board], (b) => b, opt).length) continue; // another hand was being fetched meanwhile, and took these streets
        if (!mine()) return null;
        hadNow().add(x.name);
        sawStreets(q);
        return withLook(Object.assign(q, { ready: true, pack: x, ...(isException(q) && { odd: true }) }), opt, null);
      }
    } catch (e) {
      if (opt.signal?.aborted) throw new Error("cancelled");
      if (e.missing || e.lost) return null;
      x.off = true;
    }
  }
  return null;
}
const shuffled = (l) => l.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
/**
 * For a re-test (`opt.tells`, retest.js): a hand solved ahead that says something about the habit. Searching for one here takes a solve for each place, and few rivers have a check that costs enough to be called wrong.
 * What its plays cost is only known with its file, so the list is first looked through as if every wrong play cost a lot, and then the hand itself has to do.
 */
async function readyTelling(d, opt, wait, mine) {
  const acts = (d.plan.facing === "check" ? ["x", "b5"] : ["f", "c", "r15"]).map(readAct);
  const ask = (at, h) => wanted(opt.tells, at, h) > 0;
  const might = ({ x, board }) => ask({ s: d.street, k: x.f, n: "", b: board, acts, pot: 10, ac: 0, tc: acts.length > 2 ? 5 : 0 }, { cards: COMBOS[x.c], freq: acts.map((a) => +(KIND(a) === x.best)), ev: acts.map((a) => (KIND(a) === x.best ? 0 : -3)) });
  const does = (q) => !isException(q) && ask({ s: q.street, k: q.entry.id, n: q.title, p: q.seats[q.hero.seat].name, b: q.board, acts: q.acts, pot: q.pot, ac: margin(q), tc: q.toCall }, { cards: q.hero.cards, freq: q.freq, ev: q.ev, hard: q.hard });
  return readyOne(await readyLeft(d.id, opt, might, wait), d.id, opt, does, wait, mine);
}
/** 1: a kind of hand with nothing but dull ones comes up as seldom as they do; 0: as often as any other. Between the two, so that its answer is not given away (kind-tell.mjs). */
const DULLER = 0.5;
/**
 * With no bet yet: a weight for each of `l`, so that what kind of hand it is does not give the answer away. Rivers once had nothing but bets among the hands that missed and nothing but checks among the strong ones
 * (bot/eval/FIRST-TO-ACT.md). Within a kind both answers are as likely, and a kind counts by the answer it has fewer of among all that are left (`here`). One with a single answer left still comes now and then.
 */
function bothAnswers(here, l, by, pull) {
  const kind = (x) => (x.kind ??= handKind({ s: 2, c: COMBOS[x.c], b: readyBoard(x, by.get(x.f)) }));
  const tally = (list) => list.reduce((m, x) => ((m[`${kind(x)} ${x.best}`] = (m[`${kind(x)} ${x.best}`] || 0) + 1), m), {});
  const [all, some] = [tally(here), tally(l)];
  // `pull`: which of them, within a kind and answer. Where a kind has hardly any but dull ones, it comes up less itself.
  const most = {};
  if (pull) for (const x of l) ((k) => (most[k] = (most[k] || 0) + pull(x)))(`${kind(x)} ${x.best}`);
  return (x) => ((k) => (Math.max(1, Math.min(all[`${kind(x)} check`] || 0, all[`${kind(x)} raise`] || 0)) ** 0.5 / some[k]) * (pull ? pull(x) * (some[k] / most[k]) ** (1 - DULLER) : 1))(`${kind(x)} ${x.best}`);
}
/**
 * For the hands whose grades are stored (LATE_OPENERS): a weight for each of `l`, so that no way of playing by the cards alone gets through (HABITS in choose-flop.js). `here`: all that are left. What is right is taken from the list, the best play alone:
 * the verdicts come with the file.
 */
function byHabits(here, l, by, d, opt) {
  const kinds = d.plan.facing === "check" ? ["check", "raise"] : ["fold", "call", "raise"];
  const type = (x) => (x.type ??= typeOf({ clear: true, marks: Object.fromEntries(kinds.map((k) => [k, k === x.best])) }, COMBOS[x.c], readyBoard(x, by.get(x.f))));
  const count = (list) => list.reduce((m, x) => ((m[type(x)] = (m[type(x)] || 0) + 1), m), {});
  const [all, some] = [count(here), count(l)];
  const asked = Math.max(1, here.length / 4); // few hands: a kind that fools a habit may come well above its share, or nothing is balanced
  const share = balanced(all, { asked, least: 1, ...(opt.hard ? { most: 0.46, lure: 1.25, easy: 0.15 } : opt.strong || opt.level > 2.5 ? { most: 0.49, lure: 1.1, easy: 0.25 } : { most: 0.52, ...(opt.level < 1.5 && { easy: 1 }) }) });
  return (x) => (share[type(x)] || 1e-6) / some[type(x)];
}
/** Is the play the solver makes most graded right, and some other one wrong? Without that a hand asks nothing. */
const asksHere = (q) => ((l) => l.some((g) => g.score < 100) && ((g) => counts(g) && g.score === 100)(grade(q, mainPlay(q))))(q.acts.map((_, i) => grade(q, i)).filter(counts));
/** The next of the hands solved ahead (late-ready.js) for this drill, or null where there is none for what is asked: then one is looked for and solved here, as ever.
 *  `wait(promise)` goes round whatever comes over the connection; `mine()` says once whether this hand is still wanted, and only then does it count as had (eitherDeal below). */
async function readyDeal(d, opt, wait = (p) => p, mine = () => true) {
  if (opt.tells?.stock && d.street > 1 && !d.sides && !d.packed && !opt.clear && !isBeginner()) return readyTelling(d, opt, wait, mine);
  if (!(d.street > 1) || d.sides || (!d.packed && (opt.tells || opt.clear || isBeginner()))) return null;
  const some = opt.hard && d.onHard;
  const all = (some || ((l) => l))(readyOf(await wait(readyList()), d.id));
  if (!all.length) return null;
  const had = hadNow();
  let again = false;
  for (let go = 0; go < (d.packed ? 30 : 12) && !opt.signal?.aborted; go++) {
    const by = new Map(flops().map((e) => [e.id, e]));
    let here = all.filter((x) => !x.off && by.has(x.f) && !had.has(x.name) && dealtAt(by.get(x.f), tableNow()));
    if (!here.length && d.packed) {
      // All had: they come again, for nothing is looked for here.
      const l = all.filter((x) => !x.off && by.has(x.f));
      if (!l.length) break;
      l.forEach((x) => had.delete(x.name));
      again = true;
      continue;
    }
    if (!here.length) {
      usedUp.add(d.id);
      return null;
    }
    // The same starting hand in other suits at the same decision is the same question: some places of the list have two.
    const other = here.filter((x) => !opt.avoid?.has(sigOf(placeOf(by.get(x.f), x.steps), COMBOS[x.c])));
    if (other.length) here = other;
    const news = newBoards(here, (x) => readyBoard(x, by.get(x.f)), opt);
    if (news.length) here = news;
    else if (!d.packed && !opt.stored && !opt.anyBoard) return null; // others can be solved here
    const habits = onlySure() && lateCharts(drillPart(d.id)) && !d.picks && !d.sizes && !some;
    let aim = habits ? "live" : aimOf(opt, d.plan.street[0], d.id);
    let l = here.filter((x) => aim === "hard" ? x.hard : aim === "twin" ? x.plain && !x.hard : true);
    if (!l.length && opt.hard) [aim, l] = [aim === "hard" ? "twin" : "hard", here.filter((x) => aim === "hard" ? x.plain && !x.hard : x.hard)];
    if (!l.length) [aim, l] = ["live", here];
    if (d.sizes) {
      const slot = pick([...new Set(here.map((x) => x.slot))]);
      [aim, l] = [null, here.filter((x) => x.slot === slot)];
    }
    if (some) l = here; // these were chosen as a whole: hard hands first would bring the balance of them only at the end
    // Another flop than lately, where there is one.
    const isNew = unseen(l.map((x) => by.get(x.f)), opt.flops);
    const fresh = l.filter((x) => isNew(by.get(x.f)));
    if (fresh.length) l = fresh;
    const seat = (x) => seatName(dealtAt(by.get(x.f), tableNow()), x.p);
    const pull = (opt.hard || opt.strong) && !d.picks && !d.sizes && !some && ((x) => (x.lure ??= lureOf({ street: d.street, facing: d.plan.facing !== "check", cards: COMBOS[x.c], board: readyBoard(x, by.get(x.f)), best: x.best, easy: x.easy, rare: x.rare })));
    const even = habits ? byHabits(here, l, by, d, opt) : d.plan.facing === "check" && !d.picks && !d.sizes ? bothAnswers(here, l, by, pull) : pull || (() => 1);
    const x = l[draw(l.map((y) => even(y) * (opt.tend ? (y.best === opt.tend ? 0.5 : 2) : 1) * (opt.pos?.[seat(y)] ?? 1)))];
    if (some) aim = x.hard ? "hard" : "twin";
    try {
      const q = await fromReady(by.get(x.f), x, d.id, opt, undefined, wait);
      const l = q && lookOf(q);
      if (!q || (!d.sizes && (l.best !== x.best || !l.clear || (l.trivial && !x.easy) || (d.picks && Object.keys(d.even[q.toCall > 0 ? "facing" : "own"]).some((k) => k !== l.best && l.marks[k] !== false))))) {
        x.off = true; // it no longer is what it was when it was solved: the flop or the rules are newer
        continue;
      }
      if (drillStored(d.id) && !asksHere(q)) {
        x.off = true;
        continue;
      }
      if (d.sizes) {
        const s = oneSize(q);
        if (s?.slot !== x.slot) {
          x.off = true;
          continue;
        }
        q.howMuch = s.of;
      }
      const out = withLook(Object.assign(q, { ready: true, pack: x, ...(isException(q) && { odd: true }), ...(again && { allHad: true }) }), opt, aim);
      if (news.length && !newBoards([x], () => readyBoard(x, by.get(x.f)), opt).length) continue; // another hand was being fetched meanwhile, and took these streets
      if (!mine()) return null;
      had.add(x.name);
      sawStreets(q);
      return out;
    } catch (e) {
      if (opt.signal?.aborted) throw new Error("cancelled");
      if (e.missing || e.lost) return null; // no connection: the search here goes on
      x.off = true;
    }
  }
  return null;
}
/** The solution of a decision that was let go of in a long run (`Run.lighten` in practice.js), put back: a hand solved ahead from its file, any other solved again. */
export async function relive(d, a) {
  if (d.pack) {
    const tree = await bookOf(d.entry);
    give(tree, await readyStreets(d.pack), suitsOf(parse(flops().find((e) => e.id === d.pack.f).board), parse(d.entry.board)));
    for (let i = 0; i <= d.steps.length; i++) if (typeof d.steps[i] !== "string") await tree.peek(d.steps.slice(0, i));
    return Object.assign(d, { tree });
  }
  const x = await replay(a);
  return Object.assign(d, { tree: x.tree, steps: x.steps }); // what was on screen, view and grade, stays
}
/** One solved here. Two may be looked for at once, a new one and one that comes back: the later of two on the same turn is looked for again. */
async function solveDeal(d, opt, tries = 2) {
  const before = new Set(streetsNow());
  const x = await solveOne(d, opt);
  const taken = x?.street > 1 && !x.multi && ((k) => streetsNow().has(k) && !before.has(k))(streetsOf(x.board)[0]);
  return taken && tries > 0 && !opt.stored ? solveDeal(d, opt, tries - 1) : sawStreets(x);
}
// What the player waits for goes ahead of the queue; everything else takes its turn.
const solveOne = (d, opt) => (atOnce(d, opt) ? postflopDeal(d, opt) : opt.now ? first(() => postflopDeal(d, opt)) : inLane(() => postflopDeal(d, opt)));
/** How long a hand solved ahead may be on its way before one is looked for here as well. */
export const PATIENCE = { ms: 4000 };
/** A hand solved ahead, or one solved here: when the file is slow both are tried, and the first is dealt. The other is let go of: a search stops, and a hand solved ahead does not count as had. */
function eitherDeal(d, opt) {
  const stop = new AbortController();
  let won = false;
  const mine = () => !won && (won = true);
  return new Promise((res, rej) => {
    const quit = () => (stop.abort(), rej(new Error("cancelled")));
    if (opt.signal?.aborted) return quit();
    opt.signal?.addEventListener("abort", quit, { once: true });
    const end = (f) => (x) => (opt.signal?.removeEventListener("abort", quit), f(x));
    let own = null;
    const search = () => (own ??= solveDeal(d, { ...opt, signal: stop.signal }).then((x) => mine() && end(res)(x)));
    const wait = async (p) => {
      const t = setTimeout(() => won || stop.signal.aborted || search().catch(() => {}), PATIENCE.ms); // where the search finds none, the file is still waited for
      try {
        return await p;
      } finally {
        clearTimeout(t);
      }
    };
    readyDeal(d, opt, wait, mine).then((x) => (x ? (stop.abort(), end(res)(x)) : won || search().catch(async (e) => {
      // None could be solved here: then one on a turn of before, rather than none.
      const y = stop.signal.aborted ? null : await readyDeal(d, { ...opt, anyBoard: true }, (p) => p, mine).catch(() => null);
      y ? end(res)(y) : end(rej)(e);
    })), end(rej));
  });
}
let able = false; // has the engine answered in this visit?
const engineHere = () => engine().call({ op: "names" }).then(() => (able = true), () => {});
let begun = false; // has such a hand been dealt?
/** The first hand of a drill whose hands are all solved ahead needs neither the engine nor a chart, so on a slow line it comes before them. The next ones leave the line to the engine first, which the words after an answer need. */
async function beforeCharts(make, signal) {
  const here = able || engineHere();
  if (begun) {
    await Promise.race([here, sleep(6000)]);
    return make();
  }
  const go = () => engine().hold(false);
  if (signal?.aborted) return make();
  engine().hold(true);
  signal?.addEventListener("abort", go, { once: true }); // the player went elsewhere, where the charts may be waited for
  try {
    const d = await make();
    begun = true;
    return d;
  } finally {
    signal?.removeEventListener("abort", go);
    go();
  }
}
const deal = (d, opt) => d.packed ? beforeCharts(() => dealing(d, opt), opt.signal) : dealing(d, opt);
const dealing = (d, opt) => flopsIn.then(() => byVotes(d.id) && agreeing).then(() => !(d.street > 1) ? solveDeal(d, opt) : !d.packed ? eitherDeal(d, opt) : readyDeal(d, opt).then((x) => x || Promise.reject(new Error("These hands could not be loaded. Check the connection and try again."))));
for (const d of [...ALL, ...LATE]) {
  if (d.multi) continue; // these bring their own make()
  d.make = d.lines ? (opt = {}) => preflopDeal(d, opt) : (opt = {}) => deal(d, opt);
  if (d.street > 1) Object.defineProperty(d, "ready", { get: () => hasReady(d.id) && !usedUp.has(d.id), enumerable: true });
  Object.defineProperty(d, "quick", { get: () => !!d.lines || atOnce(d), enumerable: true });
  if (PRE_SHUT[d.id]) Object.assign(d, { available: false, error: PRE_SHUT[d.id] });
  else if (d.least) Object.defineProperty(d, "available", { get: () => bigNow() !== false, enumerable: true }); // unknown until the charts have loaded; make() waits for them
  else if (d.lines) d.available = d.lines.length > 0;
  else if (drillPart(d.id)) {
    // Graded only by stored verdicts ("agreed"): then all its hands are those solved ahead, as in the drills that never had others.
    const own = !!d.packed;
    Object.defineProperty(d, "packed", { get: () => own || (onlySure() && drillStored(d.id)), enumerable: true });
    // Closed by LATE_PARTS in trust.js, but for who asks for every kind of spot: who does gets these without a grade. But which size is right can only be asked where a size has a grade.
    const shut = () => (onlySure() || d.sizes) && drillShut(d.id);
    Object.defineProperties(d, { available: { get: () => !shut() && (d.packed ? hasReady(d.id) : !known || sidesNow(d).length > 0), enumerable: true }, error: { get: () => (shut() ? lateBack() : undefined), enumerable: true } });
  }
  else if (d.packed) Object.defineProperty(d, "available", { get: () => hasReady(d.id), enumerable: true });
  else {
    // The same: unknown until the list is here. One about flops alone is closed while none of its pots has grades.
    const shut = () => known && d.plan.street.every((s) => s === 1) && ((l) => l.length > 0 && l.every((s) => shutFlop(s.entry)))(sidesNow(d));
    Object.defineProperties(d, { available: { get: () => !known || (sidesNow(d).length > 0 && !shut()), enumerable: true }, error: { get: () => (shut() ? FLOPS_SHUT : undefined), enumerable: true } });
  }
}
{
  // Where these drills are kept to the flops that several solutions agree on, they have no turns: nothing after those flops is graded.
  for (const id of [THREE, FOUR]) {
    const d = ALL.find((x) => x.id === id);
    const { plan } = d;
    const flop = { ...plan, street: [1] };
    Object.defineProperty(d, "plan", { get: () => (held(id) ? flop : plan), enumerable: true });
  }
  // These have turns among their flops. While turns have no grades (LATE_PARTS in trust.js) they are dealt only to who asks for every kind of spot.
  for (const id of ["draws", "vs-raise"]) {
    const d = ALL.find((x) => x.id === id);
    const { plan } = d;
    const flop = { ...plan, street: [1] };
    Object.defineProperty(d, "plan", { get: () => (onlySure() && !lateOwn("turn") ? flop : plan), enumerable: true });
  }
  // One kind of 4-bet pot is graded, CO against BTN. By the charts it comes up in 0.10% of hands, the graded 3-bet pots together in 1.76%; times the pot that is a tenth of their weight (bot/eval/FOURBET-AGREE.md).
  const four = ALL.find((x) => x.id === FOUR);
  const { weight } = four;
  Object.defineProperty(four, "weight", { get: () => (held(FOUR) ? RARE_FOUR : weight), enumerable: true });
}
/** What to deal while the first flops of a drill are being solved: how the hand gets to such a flop. */
export function leadUp(d) {
  const s = d.spec || {};
  const pots = d.plan?.pots || ["raised pot"];
  const mine = (l) => (d.book ? !d.book.hero || seatNo(d.book.hero, d.book.seats) === seatNo(acting(l.n)[l.hero], l.n) : !s.hero || s.hero.includes(acting(l.n)[l.hero]));
  const big = pots.every((x) => /3|4/.test(x));
  const at = (n) => {
    const l = linesOf(n).filter((x) => mine(x) && (big ? x.spot === "vs_3bet" && !loosely(x.line, n) : x.spot === "rfi" || (x.spot === "vs_open" && x.hero === n - 1)));
    return l.length ? l : linesOf(n).filter((x) => x.spot === "rfi");
  };
  return { make: async (opt = {}) => {
    const n = await tableOf({ id: "open", only: d.only, seats: d.table }, opt);
    const lines = at(n);
    const spot = pick([...new Set(lines.map((x) => x.spot))]);
    const id = { rfi: "open", vs_open: "bb-defend", vs_3bet: "vs-3bet" }[spot];
    return Object.assign(await preflopDeal({ id, only: d.only, seats: n, keep: (x) => x.spot === spot && lines.includes(x), stacks: s.stacks || [100] }, opt), { lead: true });
  } };
}
/** Drills that can be played now. Those for seven and eight seats join as soon as the charts prove to be trained for them. */
let bigToo = false;
const offered = () => ALL.filter((d) => d.available && (!d.least || bigToo) && (!onlySure() || SURE.has(d.id)));
export const DRILLS = offered();
/** Drills that open only when the player asks for one by name: the solver is less sure of their spots (trust.js). */
export const byName = () => ALL.filter((d) => d.available && !d.marked && (!d.least || bigToo) && !DRILLS.includes(d) && !held(d.id));
/** Ids of the drills that are closed because their grades did not pass a check. Others can be missing for a moment, until their list is here. */
export const closed = () => new Set(ALL.filter((d) => !d.available && d.error).map((d) => d.id));
/** After the player has chosen all spots or only sure ones: the list everybody holds is filled again. */
export const offer = () => void DRILLS.splice(0, DRILLS.length, ...offered());
/** Drills that are closed for everybody: their `error` says why (trust.js). */
export const closedDrills = () => [...ALL, ...LATE].filter((d) => closedSay(d.id));
/** Resolves to whether seven and eight seats can be practised, once DRILLS is complete. */
export const bigReady = () => bigTables().then(async (ok) => {
  await looseThreeBets();
  bigToo = !!ok;
  offer();
  return ok;
}, () => false);
for (const d of [...ALL, ...LATE]) drillNames.set(d.id, d.name), drillWeights.set(d.id, d.weight || 0.5);

/** Saved custom drills, newest first. */
export const customDrills = () => store.all("meta").filter((m) => m.kind === "drill" && m.spec && m.id.startsWith("drill-"))
  .sort((a, b) => (b.created || 0) - (a.created || 0)).map((m) => ({ ...customDrill(m.spec, m.id.slice(6)), by: m.by, uid: m.id.slice(6) }));

/** A drill by id, also "custom-<uid>" for saved ones. Undefined when there is none. */
export function drill(id) {
  const d = ALL.find((x) => x.id === id) || LATE.find((x) => x.id === id);
  if (!d && /^book-/.test(id)) return ((p) => (p ? planDrill(p) : undefined))(planOf(String(id).slice(5)));
  if (d || !String(id).startsWith("custom-")) return d;
  const m = store.get("meta", "drill-" + id.slice(7));
  return m?.spec ? customDrill(m.spec, id.slice(7)) : undefined;
}

/* ---------- custom drills ---------- */

export const SPEC_HELP = `${lateGraded() ? "" : "Turns and rivers have no grades for now: make no drill with street turn or river, and say so if the player asks for one.\n"}${openersBy()[1].length ? `Flops of raised pots that ${openersBy()[1].join(", ")} opened and the big blind called have no grades for now: make no drill of them, and say so if the player asks for one.\n` : ""}A drill spec is JSON. Only name is required; omit what does not matter.
name, blurb: short text.
street: preflop, flop, turn or river.
hero, villain: lists of seats UTG HJ CO BTN SB BB. hero is the player.
seats: 6 unless given; 7 (UTG LJ HJ CO BTN SB BB) or 8 (UTG UTG1 LJ HJ CO BTN SB BB) where the charts cover it. After the flop the first seat of 8 has no pots.
Preflop only: spots: rfi (not the small blind), vs_open, vs_3bet. Nothing with limpers or a caller already in, blind against blind, facing a 4-bet, or with other stacks than 100 bb: those are not graded.
stacks: only after the flop, 20 to 200 bb, like [40,20]; before the flop leave it out.
After the flop only: pot: raised, 3bet, 4bet, limped. texture: paired, monotone, two_tone, rainbow, ace_high, low, connected. facing: bet, check (no bet yet), raise, any.
hands: ranges like "77-22", "A5s-A2s", "KQo", or groups: big pairs, middle pairs, small pairs, suited aces, offsuit aces, suited broadways, offsuit broadways, suited connectors; after the flop also strong made hands, top pairs, middle and small pairs, draws, hands that missed.
difficulty: 1 easy, 2 normal, 3 close decisions.
Example: {"name":"BB vs steals","street":"preflop","hero":["BB"],"villain":["CO","BTN"],"spots":["vs_open"]}`;

const listOf = (v) => (given(v) ? (Array.isArray(v) ? v : String(v).split(",")).map((x) => (typeof x === "string" ? x.trim() : x)).filter(given) : []);
const POTS = { raised: "raised pot", srp: "raised pot", single: "raised pot", singleraised: "raised pot", "3bet": "3-bet pot", "4bet": "4-bet pot", limped: "limped pot", limp: "limped pot" };
const TEXTURES = {
  paired: (r) => new Set(r).size < 3, monotone: (r, s) => s === 1, two_tone: (r, s) => s === 2, rainbow: (r, s) => s === 3,
  ace_high: (r) => r[0] === 12, low: (r) => r[0] <= 7, connected: (r) => new Set(r).size === 3 && r[0] - r[2] <= 4,
};
const boardIs = (board, t) => {
  const b = parse(board);
  return TEXTURES[t](b.map(rank).sort((x, y) => y - x), new Set(b.map(suit)).size);
};
const PRE_GROUPS = ["big pairs", "middle pairs", "small pairs", "suited aces", "offsuit aces", "suited broadways", "offsuit broadways", "suited connectors", "offsuit connectors", "suited kings", "offsuit kings", "other suited hands", "other offsuit hands"];
const POST_GROUPS = ["strong made hands", "top pairs and overpairs", "draws", "middle and small pairs", "hands that missed"];
const [STRONG, TOP, DRAW, WEAK, MISS] = POST_GROUPS;
const ALIAS = {
  pairs: PRE_GROUPS.slice(0, 3), "pocket pairs": PRE_GROUPS.slice(0, 3), broadways: ["suited broadways", "offsuit broadways"], aces: ["suited aces", "offsuit aces"],
  "top pairs": [TOP], "top pair": [TOP], overpairs: [TOP], "strong hands": [STRONG], "made hands": [STRONG, TOP], "middle pair": [WEAK], "weak pairs": [WEAK],
  "flush draws": [DRAW], draw: [DRAW], bluffs: [MISS, DRAW], air: [MISS], "no pair": [MISS],
};
/** Hand words to a test on cards, or an error in words. */
function handFilter(list) {
  const groups = new Set();
  const classes = new Set();
  for (const raw of list) {
    const t = String(raw).toLowerCase().replace(/_/g, " ").trim();
    const g = Object.hasOwn(ALIAS, t) ? ALIAS[t] : [...PRE_GROUPS, ...POST_GROUPS].filter((x) => x === t);
    if (g.length) g.forEach((x) => groups.add(x));
    else try {
      parseRange(String(raw)).forEach((w, k) => w > 0 && classes.add(k));
    } catch {
      return { error: `I do not know the hands "${raw}". Use hands like AKs, 77-22 or A5s-A2s, or a group: ${[...PRE_GROUPS.slice(0, 8), ...POST_GROUPS].join(", ")}.` };
    }
  }
  const byStart = classes.size > 0 || PRE_GROUPS.some((g) => groups.has(g));
  const byMade = POST_GROUPS.some((g) => groups.has(g));
  const test = (c, board) => (!byStart || classes.has(classOf(...c)) || groups.has(handKind({ s: 0, c }))) && (!byMade || (board.length > 0 && groups.has(handKind({ s: 1, c, b: board }))));
  return { test, byMade };
}

const specLines = (s) => {
  const names = acting(s.seats || 6);
  return linesOf(s.seats || 6).filter((l) => canGrade(l.line, l.n) && (!s.spots || s.spots.includes(l.spot)) && (!s.hero || s.hero.includes(names[l.hero])) && (!s.villain || (l.villain !== null && s.villain.includes(names[l.villain]))));
};
const specPlan = (s) => ({
  table: s.seats || 6,
  plan: { street: [STREETS.findIndex((x) => x.toLowerCase() === s.street)], facing: s.facing || "any", pots: s.pot?.map((x) => POTS[x]), stacks: s.stacks, ...(s.study?.flops && { role: s.study.role }) },
  extra: (e, p) => (!s.study?.line || !e.id || lineFits(s.study, e)) && (!s.study?.seat || [0, 1].some((i) => seatName(e, i) === s.study.seat)) && (!s.hero || s.hero.includes(seatName(e, p))) && (!s.villain || s.villain.includes(seatName(e, 1 - p))),
  board: s.study?.flops ? (b) => fitsFacets(parse(b), s.study.flops) : s.texture && ((b) => s.texture.some((t) => boardIs(b, t))),
});
/** The stored flops a description could be dealt from today by what is sure enough to be graded, whatever the player has chosen. */
export const gradable = (input) => flopsIn.then(() => { const { spec } = validateSpec(input); return spec ? [...new Map(sidesNow({ ...specPlan(spec), only: () => true }).map((x) => [x.entry.id, x.entry])).values()] : []; });
const specHas = (s) => !known || sidesNow(specPlan(s)).length > 0;

/**
 * How much of a checked description lies among the spots the solver is sure of (trust.js): "all", "some" or "none". While
 * practice keeps to those, a custom drill deals its sure part, and one that has none is dealt only when the player says so.
 */
export function sureOf(s) {
  const stacks = s.stacks || [100];
  const deep = stacks.includes(100);
  let [all, sure] = [0, 0];
  if (specShut(s)) return "none";
  if (s.street === "preflop") {
    const l = specLines(s);
    [all, sure] = [l.length, l.filter((x) => sureLine(x.line, { n: x.n })).length];
  } else [all, sure] = [false, true].map((only) => matchupsFor({ ...specPlan(s), only: () => only }).length);
  return !deep || !sure ? "none" : sure === all && stacks.length === 1 ? "all" : "some";
}
/** What a player is told about that before the drill begins, "" when there is nothing to say. */
/** Does a description ask for nothing but a street without grades (LATE_PARTS in trust.js)? */
const specShut = (s) => ({ turn: ["turn"], river: { check: ["open"], bet: ["facing"], raise: ["facing"] }[s?.facing] || ["open", "facing"] })[s?.street]?.every((p) => !lateOwn(p)) || false;
/** Is a drill only about flops without a grade, after the big blind called one of the seats in FLOP_OPENERS (trust.js)? */
const openShut = (s) => {
  if (s?.street !== "flop" || (s.pot?.length && s.pot.join() !== "raised")) return false;
  const [me, they] = [s.hero || [], s.villain || []].map((l) => l.map((x) => x.toLowerCase()));
  const from = me.join() === "bb" ? they : they.join() === "bb" ? me : [];
  return from.length > 0 && from.every(openerShut);
};
export const sureSays = (sure, spec) => (openShut(spec) ? "Flops after this raise have no grade for now: with other good starting ranges slightly too many grades change. You see the solver's play after your answer." : specShut(spec) ? `${lateBack() || "We grade a turn or river only where we have solved it with several sets of starting ranges, and these are not."} Until then you see the solver's play after your answer, without a grade.` : !onlySure() || sure === "all" ? "" : sure === "none" ? "These spots are not among those we checked most. Our answers there are rougher." : "Only the spots of this drill that we checked most are dealt.");

/** Check a drill description and fill in what follows from it. `error` says in words what is wrong. */
export function validateSpec(input) {
  try {
    return { ok: true, error: null, spec: checkSpec(input) };
  } catch (e) {
    return { ok: false, error: e.message, spec: null };
  }
}
/** The part of a description that only Study writes ("Practise this" in hands.js), so it is not in SPEC_HELP: {match, job, kind, tex}, {seats, tex}, or {flops: kinds of flops, role, seat} ("Practise this pattern", flop-why.js), which is dealt like any other drill. null when it is none. */
function studyOf(x) {
  const words = (l) => Array.isArray(l) && l.length > 0 && l.every((w) => typeof w === "string" && /^[a-z0-9-]+$/.test(w));
  const tex = words(x.tex) ? { tex: [...x.tex] } : {};
  if (words(x.flops)) return { flops: [...x.flops], role: x.role === "def" ? "def" : "agg", ...(/^[A-Z]{2,3}$/.test(x.seat) && { seat: x.seat }) };
  if (words(x.seats)) return x.seats.length > 1 ? { seats: [...x.seats], ...tex } : null;
  return words([x.match, x.job, x.kind]) ? { match: x.match, job: x.job, kind: x.kind, ...tex } : null;
}
function checkSpec(input) {
  const no = (t) => {
    throw new Error(t);
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) no("The drill must be an object with at least a name.");
  const s = { name: String(input.name ?? "").trim().slice(0, 60) };
  if (!s.name) no("Give the drill a name.");
  if (given(input.blurb)) s.blurb = String(input.blurb).trim().slice(0, 200);
  /** A list where every entry must be in `table` (or a list of allowed words). */
  const words = (k, allowed, tidy, say) => {
    const l = [...new Set(listOf(input[k]).map((x) => tidy(String(x))))];
    const bad = l.find((x) => !allowed.includes(x));
    if (bad !== undefined) no(`"${bad}" is not ${say}. Use ${allowed.join(", ")}.`);
    return l;
  };
  const low = (x) => x.toLowerCase().replace(/[\s-]+/g, "_");
  const seats = given(input.seats) ? +input.seats : 6;
  if (![6, 7, 8].includes(seats)) no("seats must be 6, 7 or 8.");
  for (const k of ["hero", "villain"]) {
    const l = words(k, acting(seats), (x) => {
      const t = x.toUpperCase().replace(/^(BU|BUTTON)$/, "BTN").replace(/^UTG ?\+ ?1$/, "UTG1");
      return seats > 6 ? t.replace(/^MP$/, "LJ") : t.replace(/^(MP|LJ)$/, "HJ");
    }, "a seat");
    if (l.length) s[k] = l;
  }
  const spots = words("spots", Object.keys(SPOT_WORDS), low, "a preflop spot");
  const pots = words("pot", ["raised", "3bet", "4bet", "limped"], (x) => {
    const t = x.toLowerCase().replace(/[\s_-]+/g, "").replace(/pots?$/, "");
    return Object.hasOwn(POTS, t) ? POTS[t].replace(" pot", "").replace("-", "") : x;
  }, "a kind of pot");
  const texture = words("texture", Object.keys(TEXTURES), low, "a board type");
  const facing = given(input.facing) ? String(input.facing).toLowerCase() : null;
  if (facing && !["bet", "check", "raise", "any"].includes(facing)) no("facing must be bet, check, raise or any.");
  const hands = listOf(input.hands).map(String);
  const hf = handFilter(hands);
  if (hf.error) no(hf.error);
  const street = given(input.street) ? String(input.street).toLowerCase() : spots.length ? "preflop" : pots.length || texture.length || facing || hf.byMade ? "flop" : "preflop";
  if (!STREETS.some((x) => x.toLowerCase() === street)) no("The street must be preflop, flop, turn or river.");
  s.street = street;
  if (input.study && !(s.study = street === "flop" ? studyOf(input.study) : studyLine(input.study, street, facing))) no("This drill came from Study, and its spots are not there any more.");
  if (hands.length) s.hands = hands;
  if (given(input.difficulty)) {
    s.difficulty = Math.round(+input.difficulty);
    if (!(s.difficulty >= 1 && s.difficulty <= 3)) no("The difficulty must be 1, 2 or 3.");
  }
  const stacks = [...new Set(listOf(input.stacks).map(Number))];
  if (seats > 6) s.seats = seats;
  if (street === "preflop") {
    if (hf.byMade) no("Draws and made hands only exist after the flop. Pick starting hands, or choose the flop, turn or river.");
    if (pots.length || texture.length) no("Pot types and boards only apply after the flop. Choose the flop, turn or river, or leave them out.");
    if (spots.length) s.spots = spots;
    if (stacks.some((x) => !(x >= 10 && x <= 200))) no("Stacks must be between 10 and 200 bb.");
    const fair = stacks.filter((x) => aloneIn([], 6, x) !== "depth"); // of several depths the ones with grades are dealt
    if (stacks.length && !fair.length) no(aloneShut("depth"));
    if (fair.length) s.stacks = fair;
    if (!specLines(s).length) {
      if (s.spots?.every((x) => ["squeeze", "vs_limp", "vs_iso"].includes(x))) no(SEVERAL_SHUT);
      const shut = { rfi: s.hero?.includes("SB") ? "small" : "early", vs_open: "one", vs_3bet: "three", vs_4bet: "four", bvb: "blinds" };
      const of = (s.spots || Object.keys(shut)).filter((x) => shut[x] && linesOf(seats).some((l) => l.spot === x && (!s.hero || s.hero.includes(acting(seats)[l.hero])) && (!s.villain || (l.villain !== null && s.villain.includes(acting(seats)[l.villain])))));
      if (of.length) no(aloneShut(shut[of[0]]));
      if (s.hero?.every((x) => acting(seats).indexOf(x) < seats - 6)) no(aloneShut("early")); // a seat that only big tables have
      const what = (s.spots || Object.keys(SPOT_WORDS)).map((x) => SPOT_WORDS[x]).join(" or ");
      no(`No hand has ${s.hero ? s.hero.join(" or ") : "anyone"} ${what}${s.villain ? ` against ${s.villain.join(" or ")}` : ""}. Before the flop the seats act in the order ${acting(seats).join(", ")}.`);
    }
    if (onlyFolded(s) && sureOf(s) === "none") no(UNTRAINED);
    return s;
  }
  if (spots.length) no("Preflop spots cannot be combined with a later street. Use pot, texture and facing instead.");
  if (stacks.some((x) => !(x >= 20 && x <= 200))) no("After the flop, stacks must be between 20 and 200 bb.");
  if (stacks.length && String(stacks) !== "100") s.stacks = stacks;
  if (pots.length) s.pot = pots;
  if (texture.length) s.texture = texture;
  if (facing) s.facing = facing;
  if (!specHas(s)) no(`${matchupsFor(specPlan(s)).length ? "No flop like that is solved yet" : "The solver has no pot like that with two players"}. Available: ${[...new Set(sidesFor({}, seats).map((x) => x.entry).map((m) => `${(m.players ? m.seats : m.seats.map((x) => (x < 2 ? x : x + seats - 6))).map((x) => SEATS[seats][x]).join(" and ")} (${m.pot_type})`))].join(", ") || "nothing after the flop so far"}.`);
  // Flops that are all closed are never dealt, so such a drill says so and does not begin.
  if (s.street === "flop") {
    const pots = known ? sidesNow(specPlan(s)) : [];
    if (pots.length && pots.every((x) => shutFlop(x.entry))) no(FLOPS_SHUT);
  }
  if (onlyFolded(s) && sureOf(s) === "none") no(UNTRAINED);
  return s;
}

/** A drill from a description (see SPEC_HELP). Throws the reason when it cannot work. `everything`: also its spots the solver is less sure of. */
export function customDrill(input, uid, { everything = false } = {}) {
  const v = validateSpec(input);
  const id = "custom-" + (uid || "new");
  const base = { id, group: "Your drills", custom: true, weight: 0, name: String(input?.name || "Custom drill"), blurb: String(input?.blurb || "") };
  if (!v.ok) {
    if (!uid) throw new Error(v.error);
    // A saved drill stays listed even when its flops are gone; playing it says why it cannot start.
    return { ...base, spec: input, street: 0, available: false, error: v.error, make: () => Promise.reject(new Error(v.error)) };
  }
  const s = v.spec;
  const hands = s.hands && handFilter(s.hands).test;
  const street = STREETS.findIndex((x) => x.toLowerCase() === s.street);
  const lv = (opt) => ({ ...opt, level: s.difficulty || opt.level });
  const sure = sureOf(s);
  // May the player ask for the rest of it? Not with a pattern: it was found to hold in the pots that gradable() counts.
  // Nor where the rest are flops without any grade: those are dealt to nobody.
  const more = s.street !== "flop" || !known || sidesNow(specPlan(s)).some((x) => !shutFlop(x.entry) && !sureFlop(x.entry));
  const whole = more && !onlyFolded(s) && !s.study?.flops && !s.study?.line; // a drill of one line keeps to what Practice is sure of
  const only = () => !whole || (onlySure() && !everything && sure !== "none");
  const all = { ...base, name: s.name, spec: s, street, blurb: s.blurb || describe(s), available: true, sure, everything, whole, only };
  if (!street) {
    const d = { id, only, safe: sure === "all", seats: s.seats || 6, keep: s.seats && ((l) => own.has(l)), lines: specLines(s), stacks: s.stacks || [100], hands };
    const own = new Set(d.lines);
    return { ...all, make: (opt = {}) => preflopDeal(d, lv(opt)) };
  }
  const d = { id, only, ...specPlan(s), hands, ...(s.study?.line && { exact: !!s.study.flop, both: bothSides(), walk: (tree, how) => walkLine({ study: s.study, street, facing: s.facing, node: (steps) => solved(tree, steps, how), enough: (n, p, more = 1) => total(n.reach[p]) >= more * THIN * total(tree.start.reach[p]) }) }) };
  let next;
  if (s.study && !s.study.flops && !s.study.line) return Object.defineProperty({ ...all, ...specPlan(s), make: async (opt = {}) => studyDeal(d, s.study, await (next ??= flopsIn.then(() => import("./hands.js")).then((m) => m.dealFrom(s.study, flops())).catch((e) => ((next = undefined), Promise.reject(e)))), lv(opt)) }, "quick", { get: () => atOnce(d) });
  const seen = (e, opt) => (s.study?.line && opt.avoid?.size && /^None of those hands|^No spot came up/.test(e.message) ? new Error("You have seen the hands we have for this. Take another card or another line in Study, or come back later.") : e);
  return Object.defineProperty({ ...all, ...specPlan(s), make: (opt = {}) => (s.study?.line ? deal(d, lv(opt)).catch((e) => Promise.reject(seen(e, opt))) : deal(d, lv(opt))) }, "quick", { get: () => atOnce(d) });
}
/** Is every play wrong that gives the hand up, by a fold or a check ("on"), or every one that goes on with it ("off")? */
const gives = (a) => KIND(a) === "fold" || KIND(a) === "check";
const settled = (d, side) => d.acts.every((a, i) => gives(a) !== (side === "on") || ((g) => counts(g) && g.score < 100)(grade(d, i)));
/** A hand for sharpDeal(). `live`: not one that every simple player gets right. */
const sharpHand = (d, side, live) => settled(d, side) && !(live && lookOf(d).trivial);
/** One spot of a drill that Study asked for. `from`: dealFrom() in hands.js, which chooses the kind of hand, the flops and the decision. */
async function studyDeal(d, { seats }, from, opt) {
  const { kindOn } = await import("./range-score.js");
  for (let go = 0; ; go++) {
    const { kind, cells, other } = from.next();
    // Where a flop asks the question against several sizes, each of them has the same chance.
    const at = new Map(cells.map((c) => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => [c.x.id, c.steps]));
    const sides = sidesNow(d, opt).filter((x) => at.has(flopName(x.entry)));
    const what = { ...d, sides, clear: true, steps: (e) => at.get(flopName(e)), hands: (c, b) => kindOn(c, b) === kind, ...(other && { ok: (x) => settled(x, other) }) };
    try {
      const x = await deal(what, { ...opt, tend: undefined, ...(other && !opt.tells && { tells: (h) => +(gives(h.x[mainOf(h.f)]) === (other === "off")) }) });
      from.saw(["on", "off"].find((s) => settled(x, s)));
      return x;
    } catch (e) {
      if (opt.signal?.aborted || e.newer) throw e;
      // The hands asked for have all come up: say so, rather than go on with the ones between them. Of the others there are more kinds to try.
      if ((other || seats) && go < 6) continue;
      throw e.unsolved || !opt.avoid?.size ? e : new Error("You have seen the different hands we have for this. Widen the choice in Study, or come back later.");
    }
  }
}
/** How many of the raiser's flop bets are dealt from the hands where one of the two plays is graded wrong, half of them of each kind. There are about 140 different ones where the bet is, all on the button's flops. */
const SHARP = 0.3;
let sharp;
/** Which kinds of hand there are on a board, out of sharpBets(). Asked of every hand of a flop, so that is put together once: gone through anew for each hand, this took longer than all the rest of the deal. */
export function sharpBoards(cells, sides) {
  const by = new Map();
  for (const c of cells) by.set(c.x.id, (by.get(c.x.id) || new Set()).add(c.kind));
  const has = new Map();
  for (const { entry } of sides) ((k) => by.get(flopName(entry))?.forEach((x) => has.set(k, (has.get(k) || new Set()).add(x))))(canon(entry.board));
  let last = []; // the board asked about before, and its kinds
  return (b) => (last[0] === b ? last : (last = [b, has.get(canon(b.map(name).join("")))]))[1];
}
/** The raiser's flop bet: mostly as it comes, and now and then one of those. null when that found none. */
async function sharpDeal(d, opt) {
  try {
    const cells = await (sharp ??= flopsIn.then(() => import("./hands.js")).then((m) => m.sharpBets(flops())).catch((e) => ((sharp = undefined), Promise.reject(e))));
    const { kindOn } = await import("./range-score.js");
    const side = pick(["on", "off"].filter((s) => cells[s].length));
    if (!side) return null;
    const held = new Set(cells[side].map((c) => c.x.id));
    const sides = sidesNow(d, opt).filter((x) => held.has(flopName(x.entry)));
    if (!sides.length) return null;
    const live = Math.random() >= AIMS[clamp(Math.round(opt.level || 2), 1, 3)].dull; // from level 2 on hardly ever one that every simple player gets right
    const on = sharpBoards(cells[side], sides);
    return await postflopDeal({ ...d, sides, side, live, hands: (c, b) => !!on(b)?.has(kindOn(c, b)), ok: (x) => sharpHand(x, side, live) }, { ...opt, tend: undefined, tells: (h) => +(gives(h.x[mainOf(h.f)]) === (side === "off")) });
  } catch (e) {
    if (opt.signal?.aborted || e.newer) throw e;
    return null; // the usual deal
  }
}
{
  const d = ALL.find((x) => x.id === "cbet-ip");
  const usual = d.make;
  d.make = async (opt = {}) => (!opt.clear && !opt.tells && !opt.hard && !flopChoice() && Math.random() < SHARP && (await sharpDeal(d, opt))) || usual(opt);
}
function describe(s) {
  const who = `${s.hero ? s.hero.join(", ") : "Any seat"}${s.villain ? " against " + s.villain.join(", ") : ""}`;
  const what = s.street === "preflop" ? (s.spots ? s.spots.map((x) => SPOT_WORDS[x]).join(", ") : "any preflop spot")
    : `${s.street}${s.facing === "bet" ? " facing a bet" : s.facing === "raise" ? " facing a raise" : ""}${s.pot ? ", " + s.pot.map((x) => x.replace("bet", "-bet")).join(" or ") + " pots" : ""}${s.texture ? ", " + s.texture.join(" or ").replace(/_/g, " ") + " boards" : ""}`;
  return `${s.seats ? `${s.seats} seats. ` : ""}${who}: ${what}${s.stacks ? `, ${s.stacks.join(" and ")} bb` : ""}${s.hands ? ", with " + s.hands.join(", ") : ""}.`;
}

/* ---------- the player's own plans (playbook.js) ---------- */

const PLAN_POT = { raised: "raised pot", "3bet": "3-bet pot", "4bet": "4-bet pot", limped: "limped pot" };
/** The spots a plan is about, in the terms of a drill. `only`: just those the solver is sure of. */
function planSpots(p, only) {
  const seat = (name, e, i) => !name || seatNo(name, p.seats) === seatNo(seatName(e, i), e.players || 6);
  const deck = Array.from({ length: 52 }, (_, c) => c);
  return {
    id: "book-" + (uidOf(p) || "new"), only: () => only,
    plan: { street: [STREETS.findIndex((x) => x.toLowerCase() === p.street)], facing: p.facing, pots: [PLAN_POT[p.pot]], side: p.side, role: p.role && (p.role === "raiser" ? "agg" : "def"), barrel: p.before === "bet", quiet: p.before === "checked" },
    extra: (e, i) => seat(p.hero, e, i) && seat(p.foe, e, 1 - i),
    // A flop that no such turn card can follow is not wanted either.
    board: (b) => ((c) => flopFits(p, c) && (!p.turn || deck.some((x) => !c.includes(x) && turnFits(p, c, x))))(parse(b)),
    turn: p.turn ? (flop, card) => turnFits(p, flop, card) : undefined,
  };
}
/** How much of a plan's spots our answers are good enough for: "sure", "rough" (they exist, and nobody should be judged by them) or "none". */
export const planReach = (p) => (p.players > 2 ? "none" : matchupsFor(planSpots(p, true)).length ? "sure" : matchupsFor(planSpots(p, false)).length ? "rough" : "none");
/** A drill that deals the hands a plan speaks about. `everything`: also where the solver is less sure. */
export function planDrill(p, { everything = false } = {}) {
  const reach = planReach(p);
  const what = planSpots(p, reach === "sure" && !everything);
  const some = handsOn(p.street).some(([k]) => !p.does[k]);
  const d = { ...what, ...(some && { hands: (c, b) => !!p.does[kindOfHand(c, b)] }) };
  const none = reach === "none" ? "There is nothing to deal for this plan: the solver has no two-player pot like that." : !Object.keys(p.does).length ? "This plan does not say what to do yet." : "";
  return Object.defineProperty({
    ...d, name: planName(p), blurb: planSay(p), group: "Your playbook", weight: 0, street: what.plan.street[0], book: p, everything, available: !none && (!known || sidesNow(d).length > 0), ...(none && { error: none }), sure: reach === "sure" ? "all" : "none",
    wider: () => planDrill(p, { everything: true }), make: (opt = {}) => (none ? Promise.reject(new Error(none)) : deal(d, opt)),
  }, "quick", { get: () => atOnce(d) });
}
/**
 * The stored flops a plan can be tested on: [{entry, p, from}], one for each board, the likelier pots and flops first in the draw. `from` is the flop as the
 * library lists it; `keep(list)` says which of those may be graded by (usable() in range-spots.js). Never one solved on this device.
 */
export async function planFlops(p, keep = (l) => l) {
  await opened;
  await looseThreeBets();
  await tableKnown();
  const listed = new Map(keep(FLOPS).map((e) => [e.id, e]));
  // At a table of eight an entry is retold with other seats; its base is the file.
  let left = sidesNow(planSpots(p, true)).map((x) => ({ ...x, from: listed.get(flopName(x.entry)) })).filter((x) => x.from);
  const out = [];
  while (left.length) {
    const x = left[draw(left.map((s) => shareOf(s.entry) * (s.from.w || 1e-9)))];
    out.push(x);
    left = left.filter((s) => canon(s.entry.board) !== canon(x.entry.board));
  }
  return out;
}
/**
 * One of those flops, whole: every hand the player can hold in such a decision there, as decisions to be graded, `w` how often
 * each is held. Nothing is picked for being easy or hard, unlike in practice, so that shares taken from it are honest ones.
 * {board, title, all: [{d, w}]} with all w adding up to 1, or null when this flop did not lead there.
 */
export async function wholeFlop(p, { entry, p: i }, { signal, onProgress } = {}) {
  const what = planSpots(p, true);
  const how = { signal, now: true, onProgress };
  return first(async () => {
    const street = what.plan.street[0];
    const tree = await bookOf(entry);
    const places = new Map();
    // One place is all there is before a bet on the flop; elsewhere sizes and turn cards differ.
    const tries = street === 1 ? (p.facing === "check" ? 1 : 6) : 2;
    for (let go = 0, hits = 0; go < tries + 6 && hits < tries; go++) {
      if (signal?.aborted) throw new Error("cancelled");
      const f = await playTo(what, tree, i, street, how);
      if (!f || total(f.n.reach[1 - i]) < THIN * total(tree.start.reach[1 - i])) continue;
      hits++;
      const k = f.steps.join(".");
      places.set(k, { ...f, n2: (places.get(k)?.n2 || 0) + 1 });
    }
    const all = [];
    for (const { steps, n2 } of places.values()) {
      const w = await walk(entry, steps, i, null, how);
      const v = w.node;
      const reach = v.reach[i];
      const top = Math.max(...reach);
      const list = [...v.hands].filter(([c]) => reach[c] > top * 0.01);
      if (list.length < 8) continue;
      const d = await postDecision(entry, steps, [...COMBOS[list[0][0]]].reverse(), w, { drill: what.id });
      if (d.proxy || d.rough) continue; // Practice does not deal these either
      const t = sum(list.map(([c]) => reach[c]));
      for (const [c, x] of list) all.push({ w: (n2 * reach[c]) / t, d: { ...d, hero: { ...d.hero, cards: [...COMBOS[c]].reverse() }, freq: ((s) => x.freq.map((y) => y / s))(sum(x.freq) || 1), ev: x.ev, sig: undefined } });
    }
    trim(tree);
    const t = sum(all.map((x) => x.w));
    return t ? { board: entry.board, title: titleOf(entry, i), all: all.map((x) => ({ ...x, w: x.w / t })) } : null;
  });
}

/* ---------- old hands and look-alikes ---------- */

/**
 * Rebuild the decision behind a stored answer from its key and cards. New solutions may offer more choices there than the stored answer had (a third bet
 * size, all-in on every river): withAnswer() finds the player's own among them, and to be dealt again none is needed. But the key names the way there by the
 * places of the actions, so where one of them has another size now it leads to another spot. The pot tells. `how.exact`: only with the very same choices, for whoever goes by their places.
 */
export async function replay(a, how) {
  const d = await replayed(a, how);
  const s = d && a.d === "how-much" ? oneSize(d) : null; // the drill "How much?": with its question
  return s ? Object.assign(d, { howMuch: s.of }) : d;
}
async function replayed(a, how = {}) {
  const [id, path] = String(a?.k || "").split("|");
  const cards = a?.c;
  if (!Array.isArray(cards) || cards.length !== 2) throw new Error("This hand was saved without its cards.");
  if (id === "mw") return replayMulti(a, how);
  if (id === "pf") {
    const { line, stack, players, stacks } = readPreKey(a.k);
    const did = Array.isArray(a.acts) && a.acts[a.a] ? readAct(a.acts[a.a]) : null;
    // Of the two charts for the first raise, the one it was graded by: the raise it offered says which, also after a fold.
    const up = did?.t === "r" && !did.allin ? did : (Array.isArray(a.acts) ? a.acts : []).map(readAct).find((x) => x?.t === "r" && !x.allin);
    const opt = stacks ? { stacks } : preOpt(stack, players);
    const pf = await (up ? openingChart(line, opt, up.to) : preflop(line, opt));
    const d = pf.over ? null : await preflopSpot(pf, line, stack, cards, a.d, stacks);
    if (!d) throw new Error("The solver has no answer for this hand any more.");
    return d;
  }
  await opened;
  const entry = withCharts(await flopOf(id), a.sa);
  const steps = (path || "").split(".").filter(Boolean).map((s) => (/^\d+$/.test(s) ? +s : s));
  const p = entry.seats.findIndex((s) => seatsOf(entry)[s] === a.p);
  // A turn or river that was graded with a street solved ahead gets that street again, before anything is read: solved here it would come out a little otherwise, and some grades with it. `a.sa` tells it (attempt in model.js).
  // Answers of before had no such mark: theirs is the stored street where the list has the very decision. A hand played to its end was solved on the way.
  if (a.sa || a.d !== "full-hand") await bring(entry, await bookOf(entry), steps, { sure: !!a.sa });
  const run = async (now) => {
    const w = { ...how, now };
    // Who acts is known from the stored seat, or failing that from the walk itself.
    const side = p >= 0 ? p : (await walk(entry, steps, 0, null, w)).node.player;
    const d = await postDecision(entry, steps, cards, await walk(entry, steps, side, combo(...cards), w), { drill: a.d });
    if ((a.pot > 0 && Math.abs(d.pot - a.pot) > 0.03 * a.pot) || (how.exact && Array.isArray(a.acts) && a.acts.length !== d.acts.length)) throw new Error("The solver uses other bet sizes in this spot now, so the old answer does not fit any more.");
    return d;
  };
  return how.background ? inLane(() => run(false)) : first(() => run(true));
}
/**
 * A rebuilt decision with the stored answer's own action in it: `did` is its place. The stored index alone is not enough:
 * charts change, and a limp at the table is stored beside the actions the solver knows. An action the solver does not
 * have here is added with a frequency of 0, so that it is never taken for another one. For looking back, not for dealing.
 *
 * Before the flop the solver has one size for a raise, and new charts may bring another: a 3-bet from a blind went from 4 to
 * 5 times the open. The answer was "raise" all the same, so it goes to the new size, and `d.note` says so. `d.then` is the
 * grade it was given, where today's would be another. Not on a street that is not graded any more: nothing is left of the grade there.
 */
export function withAnswer(d, a) {
  const word = Array.isArray(a?.acts) && a.acts[a.a];
  if (!d || !word) return d;
  const x = readAct(word);
  const off = (y) => (x.to === undefined || y.to === undefined ? 0 : Math.abs(Math.log(x.to / y.to)));
  let did = -1;
  d.acts.forEach((y, i) => {
    if (y.t === x.t && off(y) < 0.12 && (did < 0 || off(y) < off(d.acts[did]))) did = i;
  });
  if (did < 0 && !d.street && x.t === "r" && !x.allin) {
    did = d.acts.findIndex((y) => y.t === "r" && !y.allin && off(y) < 0.25);
    if (did >= 0) d.note = `You raised to ${bb(x.to)} bb. ${byChart(d) ? "The chart's" : "The solver's"} size here is ${bb(d.acts[did].to)} bb now.`;
  }
  if (did >= 0) d.did = did;
  else Object.assign(d, { acts: [...d.acts, x], freq: withNever(d.freq), ev: null, did: d.acts.length });
  if (hinted(a)) d.hint = true;
  if (GRADES[a.g] && !noLonger(a) && grade(d, d.did, { simple: a.sm }).grade !== a.g) d.then = a.g;
  return d;
}
/**
 * The hand that led to a flop of the library, from the flop's name alone ("btn-bb-Kd8c5h"), or null for one that Practice does not know. What
 * counts as reliable goes by this and not by the list, or it would depend on whether that has come. test/practice/stall.test.mjs compares them.
 */
function named(id) {
  const m = MATCHUPS.find((x) => x.match === id.slice(0, id.lastIndexOf("-")));
  return m ? { line: m.plan } : null;
}
/** Is an entry of the library's list one the solver is sure of? */
export const sureEntry = (e) => sureFlop(e);
/** Is a stored answer from a pot with a 3-bet from a blind, while the ranges there are not trusted? */
export function isWide(a) {
  const [id] = String(a?.k || "").split("|");
  if (id === "pf") return loosely(readPreKey(a.k).line, readPreKey(a.k).players);
  const e = lineOf(id);
  if (a.s === 1 && hasAgreed(e ? libraryId(e) : id)) return false; // settled there (agree.js)
  // Flops of the library go by their names here too: a 3-bet or 4-bet pot ("btn-bb3", "btn-bb34" after a big open, "btn-bb4") with a blind in it.
  return e ? loosely(e.line, e.players) : looseNow() && /^(\w+-[sb]b|[sb]b-\w+)(3|4|34)-\w+$/.test(id);
}
/** Is a stored answer from a spot the solver is sure of (trust.js)? */
export function isSure(a) {
  const k = String(a?.k || "");
  const [id] = k.split("|");
  if (id === "mw") return false;
  if (id === "pf") {
    const x = readPreKey(k);
    return !x.stacks && sureLine(x.line, { n: x.players, stack: x.stack }) && mayDeal(a);
  }
  if (a.s > 1 && lateGone(a)) return false;
  const live = lineOf(id);
  const voted = live ? libraryId(live) : id;
  if (a.s === 1 && hasAgreed(voted) && SURE.has(agreeDrill(voted))) return true;
  const e = live || named(id);
  return !!e && sureFlop(e);
}
/** A spot to ask about whole ranges: any decision with a solved flop on hand, or before the flop without one. */
export async function rangeSpot(opt = {}) {
  await Promise.race([opened, sleep(400)]); // there is always a question about hands before the flop
  const d = { id: "ranges", plan: { street: [1], facing: pick(["check", "check", "bet"]), pots: ["raised pot", "3-bet pot", "limped pot"] } };
  if (sidesNow(d, opt).length && !(Math.random() < 0.2)) return deal(d, opt);
  return preflopDeal({ id: "ranges", keep: (l) => (l.spot === "rfi" || l.spot === "vs_open") && canGrade(l.line, l.n), stacks: [100] }, opt);
}
/** The document id under `cards` for a missed spot. Suits do not matter before the flop. */
export const cardId = (a) => `${a.k}-${a.s ? cardsText(a.c) : className(classOf(...a.c))}`.replace(/\./g, "p").replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 120);

/**
 * A new spot built on the same idea as a stored answer: the same line with new suits or a neighbouring hand,
 * or the same matchup and kind of hand on another board. Falls back to the very same hand.
 */
export async function similar(a, opt = {}) {
  if (!opt.week) return likeIt(a, opt);
  const had = flopsOfWeek();
  for (let go = 0; go < 3; go++) {
    const d = await likeIt(a, opt);
    if (d?.street !== 1 || !(had.get(canon(d.board.slice(0, 3).map(name).join(""))) >= WEEKLY)) return d;
  }
  return null;
}
const WEEKLY = 3;
/** How often each flop was answered in the last seven days, all suits as one. With `opt.week` a missed hand does not bring back one that came WEEKLY times: null then, and the miss waits for another day. */
const flopsOfWeek = () => store.all("sessions").flatMap((s) => s.hands || []).reduce((m, a) => {
  if (a.s === 1 && a.b?.length > 2 && a.t > Date.now() - 7 * 864e5) ((b) => m.set(b, (m.get(b) || 0) + 1))(canon(a.b.slice(0, 3).map(name).join("")));
  return m;
}, new Map());
async function likeIt(a, opt) {
  const step = narrow();
  if (!step || String(a.k).startsWith("mw|")) return alike(a, opt);
  // In beginner mode a look-alike has to be as clear as the step asks. Where none turns up, the same hand is asked again.
  for (let left = a.s > 1 ? 1 : 4; left > 0; left--) {
    const d = await alike(a, opt);
    if (clearHand(d, step)) return d;
  }
  return replay(a, { background: !opt.now, signal: opt.signal });
}
/**
 * A hand that was missed, in another spot: from another seat or against another raise. As often one where the answer is the other way round as one where it is the same, so that coming back tells
 * nothing. Where the same hand turns nowhere, it is a neighbour of it in the very spot whose answer is the other one (`near`). Only spots Practice may deal (trust.js) and clear answers.
 * null: the usual look-alike with the same answer (alike) is to come, or `a` is no such spot.
 */
async function moved(a, was, opt) {
  const turn = Math.random() < 0.5;
  const { line, stack, players: n = 6, stacks } = readPreKey(a.k);
  const k = classOf(...a.c);
  const at = stacks || !sureLine(line, { n, stack }) ? null : (await bookOfPre(n)).find((s) => s.key === was.key);
  const me = at?.hands[k];
  if (me && !at.three) {
    const l = (await bookOfPre(n)).filter((s) => s !== at && !s.three && !s.to === !at.to && s.hands[k]?.clear && (s.hands[k].best === "fold") !== turn === (me.best === "fold") && !opt.avoid?.has(`${s.key}:${className(k)}`));
    // An answer that every simple player finds is still no gift here: whoever has just learned to play this hand has to see where it goes.
    const hard = l.filter((s) => !s.hands[k].trivial);
    const from = hard.length || !turn ? hard : l;
    if (from.length) {
      const s = pick(from);
      const c = pick(classCombos(k).filter((x) => x !== combo(...a.c)));
      const d = c === undefined ? null : await preflopSpot(await openingChart(s.line, preOpt(100, n)), s.line, 100, [...COMBOS[c]].reverse(), a.d);
      if (d) return Object.assign(d, { moved: true, turn: s.turns[k] });
    }
  }
  return turn ? neighbour(a, was, opt) : null;
}
/** The stock to take from where a hand was missed in a drill that has none of its own (draws, say). */
const LATE_OF = { check: { 2: "turn-barrel", 3: "river-bet" }, bet: { 2: "turn-defence", 3: "river-call" } };
/**
 * The same for a turn or river: another of the hands solved ahead, as often with the other answer as with the same one. First that kind of hand (`paired`), then any hand of the decision (`wider`).
 * Before, such a hand always came back with the answer that had just been shown. null: there is none left.
 */
async function movedLate(a, facing, opt) {
  await readyList();
  const id = hasReady(a.d) ? a.d : LATE_OF[facing]?.[a.s];
  if (!id) return null;
  const quiet = (k) => k === "check" || k === "fold";
  const was = quiet(KIND(readAct(a.acts[mainPlay({ acts: a.acts.map(readAct), freq: a.f })])));
  const kind = handKind(a);
  // On Hard the hand has to belong there: a hard one, or one where the plain play is right.
  const left = await readyLeft(id, opt, ({ x }) => !opt.hard || x.hard || x.plain, undefined, true); // on old streets only: then another is solved here
  const turn = Math.random() < 0.5;
  for (const other of [turn, !turn]) for (const alike of [true, false]) {
    const l = left.filter(({ x, board }) => (quiet(x.best) !== was) === other && (other || !x.easy) && (!alike || handKind({ s: a.s, c: COMBOS[x.c], b: board }) === kind));
    const d = l.length && (await readyOne(l, id, opt, () => true));
    if (d) return Object.assign(d, { [alike ? "paired" : "wider"]: true });
  }
  return null;
}
const FAR = 5; // steps in the chart
/**
 * The same for a hand missed on the flop. First that kind of hand on a flop that feels alike, then a neighbour of it in the very same spot (`near`), then a neighbour on such a flop (`paired`: both on other flops).
 * Only hands with a clear answer, where some play is graded wrong: with most flop bets both plays are right, and such a hand asks nothing. `opt.hard`: a hard one if there is one. As often the other answer
 * as the same one. null: there is none.
 */
async function movedFlop(a, { from, best, p, plan, kind }, opt) {
  const me = lookOf(await replay(a, { background: !opt.now, signal: opt.signal }));
  const { hard, ...rest } = opt;
  const only = () => onlySure() && isSure(a); // as in alike(): a hand of a drill chosen by name that is not among the sure ones comes back too
  const quiet = (l) => l.best === (plan.facing === "check" ? "check" : "fold");
  const at = [...a.c].map(rank).sort((x, y) => y - x);
  const suited = suit(a.c[0]) === suit(a.c[1]);
  const off = (c) => ((r) => Math.abs(r[0] - at[0]) + Math.abs(r[1] - at[1]) + ((suit(c[0]) === suit(c[1])) !== suited))([...c].map(rank).sort((x, y) => y - x));
  const steps = String(a.k.split("|")[1] || "").split(".").filter(Boolean).map((x) => (/^\d+$/.test(x) ? +x : x));
  // The same few flops for every look below: each is a file of some 200 kB that a phone has to fetch.
  const isNew = unseen(best, opt.flops);
  const may = byVotes(a.d) && held(a.d) ? best.filter(agreedFlop) : best; // the others have no grades
  const there = may.map((entry) => ({ entry, p, at: Math.random() + (isNew(entry) ? 0 : 1) })).sort((x, y) => x.at - y.at).slice(0, 4);
  const same = ([c]) => combo(...COMBOS[c]) === combo(...a.c); // the very same two cards would look like the same question
  const turn = Math.random() < 0.5;
  for (const other of [turn, !turn]) for (const need of hard ? ["hard", "clear"] : other ? ["sharp", "clear"] : ["clear"]) { // "sharp": with the other answer, too, first a hand that somebody misses
    const fits = (l) => l.clear && (need === "sharp" ? !l.trivial : l[need]) && (quiet(l) !== quiet(me)) === other && (other || !l.trivial);
    const nearest = (v, list, looks) => {
      const far = list.map(([c], i) => (fits(looks[i]) && !same(list[i]) ? off(COMBOS[c]) : Infinity));
      const least = Math.min(...far);
      return far.map((x) => x <= FAR && x <= least + 1);
    };
    const ways = [
      there.length && { sides: there, hands: (c, b) => handKind({ s: 1, c, b }) === kind, picks: (v, list, looks) => looks.map((l, i) => fits(l) && !same(list[i])), last: 6, mark: "paired" },
      onHand(from) && { sides: [{ entry: from, p }], steps: () => steps, exact: true, picks: nearest, last: 3, mark: "near" },
      there.length && { sides: there, picks: nearest, last: 6, mark: "paired" },
    ];
    // Few flops have a hand here that has to bet: neither a neighbour nor a flop that feels alike, but any other hand of the drill with that answer, first of the same pot.
    if (a.d === BETS.id && quiet(me) === other) {
      const on = sidesNow({ id: a.d, plan: drill(a.d).plan, only }).filter((x) => BETS.on.has(flopName(x.entry)) && flopName(x.entry) !== flopName(from));
      const same = on.filter((x) => lineKey(x.entry) === lineKey(from));
      ways.splice(0, 3, ...[same, on].map((l) => l.length && { sides: l, picks: (v, list, looks) => looks.map(fits), last: 8, mark: "wider" }));
    }
    // So few 3-bet and 4-bet pots are graded that hardly one has another like it: any hand of the same kind of decision, first in the same pot.
    if (byVotes(a.d)) {
      const all = sidesNow({ id: a.d, plan: { ...drill(a.d).plan, street: [1] }, only }).filter((x) => flopName(x.entry) !== (from.base || libraryId(from) || from.id));
      const same = all.filter((x) => lineKey(x.entry) === lineKey(from) && x.p === p);
      ways.push(...[same, all].map((l) => l.length && { sides: l, picks: (v, list, looks) => looks.map(fits), last: 8, mark: "wider" }));
    }
    for (const { mark, ...way } of ways.filter(Boolean)) {
      try {
        const d = await deal({ id: a.d, only, plan, ...way }, { ...rest, flops: mark === "near" ? undefined : opt.flops });
        if (d && fits(lookOf(d))) return Object.assign(d, { [mark]: true });
      } catch (e) {
        if (opt.signal?.aborted) throw e; // else there is none that way
      }
    }
  }
  return null;
}
/** The hand nearest to a missed one that is played the other way in the same spot: a pair of them shows where the line runs. null where every hand around it goes the same way or is too close. */
async function neighbour(a, was, opt) {
  const pf = was.view;
  const k = classOf(...a.c);
  const [r, c] = [Math.floor(k / 13), k % 13];
  const mine = lookOf(was);
  if (!mine.clear) return null;
  // The same two ranks offsuit instead of suited are a neighbour too, one step away.
  const off = (r1, c1) => Math.abs(r - r1) + Math.abs(c - c1);
  const near = pf.grid.map((_, x) => ((r2, c2) => [x, (r - c) * (r2 - c2) < 0 ? 1 + off(c2, r2) : off(r2, c2)])(Math.floor(x / 13), x % 13))
    .filter(([x, far]) => far > 0 && far <= FAR && (r === c) === (Math.floor(x / 13) === x % 13) && pf.seats[pf.seat].reach[x] >= 0.03 && gridFreq(pf, x) && !opt.avoid?.has(`${was.key}:${className(x)}`) && outOfOrder(pf, x) === null);
  for (let far = 1; far <= FAR; far++) {
    const fit = [];
    for (const [x] of near.filter((y) => y[1] === far)) {
      const d = await preflopSpot(pf, was.line, was.stackSize, [...COMBOS[pick(classCombos(x))]].reverse(), a.d, readPreKey(a.k).stacks);
      if (!d || doubtful(d) || (onlySure() && !mayDeal(d))) continue;
      const l = lookOf(d);
      if (l.clear && (l.best === "fold") !== (mine.best === "fold")) fit.push(d);
    }
    if (fit.length) return Object.assign(pick(fit), { near: true });
  }
  return null;
}
async function alike(a, opt) {
  try {
    // Drills of which every hand is solved ahead: another of those. A missed size comes back as a question of size, whatever the player answers with.
    if (LATE.some((d) => d.id === a.d && d.packed)) {
      if (!drill(a.d).available) throw new Error("gone");
      return await drill(a.d).make({ signal: opt.signal, now: opt.now, avoid: opt.avoid, flops: opt.flops });
    }
    if (String(a.k).startsWith("mw|")) return await similarMulti(a, opt);
    if (String(a.k).startsWith("pf|")) {
      const was = await replay(a);
      const other = opt.other && !narrow() && (await moved(a, was, opt));
      if (other) return other;
      const pf = was.view;
      const reach = pf.seats[pf.seat].reach;
      const k = classOf(...a.c);
      const want = KIND(was.acts[was.freq.indexOf(Math.max(...was.freq))]);
      const [r, c] = [Math.floor(k / 13), k % 13];
      const w = pf.grid.map((q, x) => {
        const [r2, c2] = [Math.floor(x / 13), x % 13];
        const far = Math.abs(r - r2) + Math.abs(c - c2);
        const fr = far <= 2 && Math.sign(r - c) === Math.sign(r2 - c2) && reach[x] >= 0.03 && gridFreq(pf, x);
        if (fr && !mayDeal({ key: was.key, line: was.line, acts: was.acts, c: COMBOS[classCombos(x)[0]] })) return 0;
        if (!fr || KIND(was.acts[fr.indexOf(Math.max(...fr))]) !== want || opt.avoid?.has(`${was.key}:${className(x)}`)) return 0;
        return x === k ? 1.2 : 1 / far;
      });
      if (!sum(w)) return was;
      const seen = combo(...a.c);
      const cs = classCombos(draw(w)).filter((x) => x !== seen);
      return (await preflopSpot(pf, was.line, was.stackSize, [...COMBOS[pick(cs)]].reverse(), a.d, readPreKey(a.k).stacks)) || was;
    }
    await opened;
    const from = await flopOf(a.k.split("|")[0]);
    const p = from.seats.findIndex((s) => seatsOf(from)[s] === a.p);
    if (p < 0) throw new Error("gone");
    const look = Object.keys(TEXTURES).filter((t) => boardIs(from.board, t));
    const alike = (e) => look.filter((t) => boardIs(e.board, t)).length;
    // Other flops of the same hand that feel alike, or this very flop in new suits.
    const others = flops().flatMap((e) => tellAt(e, from.players || 6) || []).filter((e) => lineKey(e) === lineKey(from) && canon(e.board) !== canon(from.board) && alike(e) >= Math.max(1, look.length - 1));
    const best = others.filter((e) => alike(e) === Math.max(...others.map(alike)));
    const kind = handKind(a);
    const facing = a.d === "vs-raise" || planBehind({ drill: a.d })?.facing === "raise" ? "raise" : a.acts.some((x) => x[0] === "f") ? "bet" : "check";
    if (!best.length && !onHand(from)) throw noFlop(GONE);
    if (opt.other && a.s === 1 && !narrow()) {
      const x = await movedFlop(a, { from, best, p, plan: { street: [1], facing, stacks: [depthOf(from)] }, kind }, opt);
      if (x) return x;
      throw noFlop(GONE); // rather the same hand again, or none, than one that asks nothing
    }
    // The hands solved ahead are all from pots with one raise: nothing there is like a turn in a 3-bet pot that was played on.
    if (opt.other && a.s > 1 && !narrow() && from.pot_type === "raised pot") {
      const x = await movedLate(a, facing, opt);
      if (x) return x;
    }
    const sides = (best.length && (opt.other || Math.random() < 0.6 || !onHand(from)) ? best : [from]).map((entry) => ({ entry, p }));
    // Asked for by its own hand: a spot the solver is less sure of has look-alikes too, whatever its drill deals by itself.
    return await deal({ id: a.d, only: () => onlySure() && isSure(a), plan: { street: [a.s], facing, stacks: [depthOf(from)] }, sides, hands: (c, b) => handKind({ s: 1, c, b }) === kind }, { ...opt, flops: opt.other && opt.flops });
  } catch (e) {
    if (opt.signal?.aborted || e.ungraded) throw e; // not the very same hand either: it could not be graded
    return replay(a, { background: !opt.now, signal: opt.signal });
  }
}

/* ---------- a whole hand against the solver ---------- */

/**
 * Start a hand on a random solved flop. Returns {entry, hero (0 or 1), state, act(i, onProgress), stop()}.
 *   state while the player is to act: {decision}
 *   state at the end: {over: "fold"|"showdown", won 0..1, pot, rake, net (after rake), villain: [cards], seat, board, stacks, trail}
 */
/** `cards`: the player's own two, with `entry` and `hero`; it fails with `out` where they never get to this flop. `fair`: the next card and the opponent's play come as they fall, none picked for a harder decision.
 * `ends`: the hand ends on the flop (agree.js): {over: "card"} where a turn would come, with `why` where it ends before that: "thin" after a play the solver hardly makes with all its hands, "split" where the player's next decision has no right answer. */
export async function fullHand(opt = {}) {
  await opened;
  await tableKnown();
  const how = { now: true, onProgress: opt.onProgress };
  const pool = flops().flatMap((e) => dealtAt(e, tableNow()) || []).filter((e) => depthOf(e) === 100 && (opt.entry || ((!onlySure() || sureFlop(e)) && !shutFlop(e))));
  const isFresh = unseen(pool, opt.flops);
  let from = pool;
  if (!opt.entry && !from.length) throw noFlop(NO_FLOPS);
  let entry = opt.entry;
  let tree = entry && (await bookOf(entry));
  while (!tree) {
    const match = pick([...new Set((from.some(isFresh) ? from.filter(isFresh) : from).map((e) => e.match))]);
    const base = byShare(from.filter((e) => e.match === match), { fresh: isFresh });
    entry = recolour(base);
    tree = await bookOf(entry).catch((e) => {
      from = from.filter((x) => x !== base); // its file cannot be had: another one
      if (!e.lost || e.newer || !from.length) throw e;
    });
  }
  const p = opt.hero ?? Math.round(Math.random());
  const root = await solved(tree, [], how);
  const given = opt.cards ? combo(...opt.cards) : -1;
  if (given >= 0 && !(root.reach[p][given] > 0.0105 * Math.max(...root.reach[p]))) throw Object.assign(new Error("This hand never gets to this flop."), { out: true });
  const hc = given >= 0 ? given : draw(Array.from(root.reach[p], (w, c) => (COMBOS[c].some((x) => root.board.includes(x)) ? 0 : w)));
  // `via`: the other player holds a hand that plays this way, as often as each of them does, and does play so: {steps, i: their play at the end of them}.
  const from2 = opt.via && (await solved(tree, opt.via.steps, how));
  const hand = playFrom(entry, p, hc, root, opt.fair, opt.via && { ...opt.via, node: from2, keen: 1 }, opt.late, opt.ends);
  await hand.begin(opt.onProgress);
  return hand;
}
/**
 * Go on with the hand of a decision: act(i) with the answer comes next. While the player still thinks about it, `think()` works out what
 * follows the solver's own play, as between the later streets. A turn, a river or a flop more than half done that is being solved for later
 * is finished first. Any other flop begins again afterwards: the answer would have stopped it anyway.
 * `near`: also where the solver never gets here with this hand, so that the numbers are those of the closest one. A whole hand goes through such spots, ungraded.
 */
export function playOn(d, fair = false, late = false, ends = false, near = false) {
  if (!d.entry || (d.proxy && !near) || d.street < 1) return null;
  const hand = playFrom(d.entry, d.view.player, combo(...d.hero.cards), d.view, fair, null, late, ends);
  hand.state = { decision: d, steps: d.path, w: { node: d.view, trail: d.trail, tree: d.tree, local: d.steps } };
  return hand;
}

/** How often the next card of a hand played on is chosen to leave a hard decision, as long as nobody is waiting for it. */
const KEEN = 0.4;
/**
 * `late`, for whole hands on Hard (whole-hand.js): turn and river cards and the other player's plays are looked for that leave a decision the solver is sure about and one kind of play gets wrong.
 * Which kind of play has to be right is drawn first, before any card is looked at, so no card means that a bet, or a fold, is right more often than it does anyway (test/practice/late-tells.mjs).
 * tries: other cards on the turn and the river. ms: with the player waiting no further card is begun after so long. `slow`: nor when the last one took longer than that.
 * folds: how often a hand of theirs that would fold is changed for one that goes on, so that more hands get to a turn; mixed: how often a play is chosen that suits, among those their whole range makes at least `share` of the time.
 */
const LATE_PLAY = { tries: [0, 3, 10], ms: 500, slow: 400, folds: 0.5, mixed: 0.8, share: 0.15 };
/** What a decision of turn or river asks: {sure: the solver's play has a grade, right: its kind, trap: another kind of play is surely wrong}. */
function askOf(d) {
  const top = grade(d, mainPlay(d), { simple: true, raw: true });
  const sure = counts(top) && top.score === 100;
  return { sure, right: kindOf(d.acts[mainPlay(d)]), trap: sure && byKind(d).some((g) => ((x) => counts(x) && x.score < 100)(grade(d, g.i, { simple: true, raw: true }))) };
}
/** A hand in progress. `at` is the node the opponent's cards are dealt from. */
function playFrom(entry, p, hc, at, fair = false, via = null, late = false, ends = false) {
  const mine = [...COMBOS[hc]].reverse();
  const dead = [...at.board, ...mine];
  /** A hand of theirs that gets to `n` and, with `k`, plays that way there. None of `not` in it. */
  const foeAt = (n, not, k = -1) => {
    const w = Array.from(n.reach[1 - p], (x, c) => (x > 0 && !COMBOS[c].some((y) => not.includes(y)) ? x * (k < 0 ? 1 : n.at(c)?.freq[k] || 0) : 0));
    return sum(w) > 0 ? draw(w) : null;
  };
  let vc = (via && foeAt({ reach: at.reach, at: (c) => via.node.at(c) }, dead, via.i)) ?? foeAt(at, dead);
  const deckFor = (c) => Array.from({ length: 52 }, (_, x) => x).filter((x) => !dead.includes(x) && !COMBOS[c].includes(x));
  const run = at.board.slice(3); // the turn and river, as far as they are known
  while (run.length < 2) run.push(pick(deckFor(vc).filter((c) => !run.includes(c))));
  const rolls = Array.from({ length: 40 }, () => Math.random());
  const abort = new AbortController();
  // The next card and, where the opponent's own hand mixes, their play are chosen so that there is something to decide. Not for somebody new.
  const lively = !fair && !isBeginner();
  const hunts = late && lively;
  let want = null; // {free, facing}: the kind of play to look for on this street
  const newWant = () => (want = { free: pick(["check", "raise"]), facing: pick(["fold", "call", "raise"]) });
  if (hunts) newWant();
  /** How well a decision suits: 3 what is looked for, 2 another trap against a bet, 1 it has a grade at least, 0 neither. With no bet yet another trap is worth no more than any graded decision: on a river nearly all of them want a bet, so preferred they would make "bet" the answer to everything. */
  const worth = (d) => {
    if (d.proxy || d.rough) return 0;
    const a = askOf(d);
    return !a.sure ? 0 : !a.trap ? 1 : a.right === want[d.toCall > 0 ? "facing" : "free"] ? 3 : d.toCall > 0 ? 2 : 1;
  };
  let hurried = true; // is the player waiting for it?
  let hurry = () => {};
  /** Is there a decision here that not every habit gets right? */
  const live = (n) => {
    const h = n.player === p && !n.bare && n.at(hc);
    return !!h && !looksAt(entry, n, [[hc, h]])[0].trivial;
  };
  /** The same for `late`: how well does it suit? */
  const fitting = (n) => {
    const h = n.player === p && !n.bare && n.at(hc);
    return h ? worth(looksAt(entry, n, [[hc, h]], true)[0][1]) : 0;
  };

  const finish = async (n, i, trail, foe) => {
    const m = n.after(i);
    const back = m.bets.map((b, q) => Math.max(0, b - m.bets[1 - q]));
    const pot = m.pot - sum(back);
    const folded = n.acts[i].t === "f";
    const board = folded ? n.board : [...n.board, ...run.slice(n.board.length - 3)];
    const won = folded ? +(n.player !== p) : (await equity({ a: [[hc, 1]], b: [[foe, 1]], board: board.map(name).join("") })).equity;
    const stacks = m.stacks.map((x, q) => x + back[q]);
    const rake = Math.min(RAKE.cap / 100, RAKE.pct * pot); // what the solver took, also from a pot won by a fold
    return { over: folded ? "fold" : "showdown", won, pot, rake, net: won * (pot - rake) - (depthOf(entry) - stacks[p]), villain: [...COMBOS[foe]].reverse(), seat: entry.seats[1 - p], board, stacks, foe, trail: [...trail, { street: n.street, p: n.player, a: n.acts[i], pot: n.pot, i }] };
  };
  /** Play on from an action until it is the hero's turn or the hand ends. `foe` in the result: their hand, which `late` may have changed for another one that plays this way. */
  const goOn = async (steps, i, w, how) => {
    let foe = vc;
    for (;;) {
      if (i !== null) {
        const next = w.node.next(i);
        if (next === "fold" || next === "show") return finish(w.node, i, w.trail, foe);
        if (ends && next === "card") return { over: "card" };
        if (ends && (w.node.mix[i] < RARE || !w.tree.has([...w.local, i]))) return { over: "card", why: "thin" };
        steps = [...steps, i, ...(next === "card" ? [name(run[w.node.street - 1])] : [])];
      }
      w = await walk(entry, steps, p, hc, how);
      if (ends && w.node.player === p && !rightAt(w.node, hc)) return { over: "card", why: "split" };
      if (w.node.player === p) return { decision: withLook(await postDecision(entry, steps, mine, w, { drill: "full-hand" })), steps, w, foe };
      // The opponent leaves out lines the solver almost never takes, since its answers to them are poor.
      const all = w.node.at(foe)?.freq || w.node.mix;
      const kept = all.map((x, k) => (w.node.mix[k] < RARE ? 0 : x));
      const q = sum(kept) > 0 ? kept : w.node.mix;
      let t = rolls[steps.length % 40] * sum(q);
      i = q.findIndex((x) => (t -= x) < 0);
      if (i < 0) i = q.indexOf(Math.max(...q));
      if (via && steps.join() === via.steps.join()) i = via.i;
      else if (hunts) {
        const [n, roll] = [w.node, rolls[(steps.length + 20) % 40]];
        const leads = (k) => n.next(k) === "node" && w.tree.has([...w.local, k]);
        const often = n.acts.map((_, k) => k).filter((k) => n.mix[k] >= LATE_PLAY.share);
        let to = i;
        if (n.street > 1 && roll < LATE_PLAY.mixed) {
          // What is looked for first, then any other sure trap. Most of them come when the other player bets.
          const all = [];
          for (const k of often) all.push([k, leads(k) ? fitting(await w.tree.peek([...w.local, k])) : 0]);
          const most = Math.max(...all.map((x) => x[1]));
          const good = most > 1 ? all.filter((x) => x[1] === most).map((x) => x[0]) : [];
          if (good.length && !good.includes(i)) to = good[draw(good.map((k) => n.mix[k]))];
        }
        if (to === i && n.acts[i].t === "f" && n.street < 3 && rolls[(steps.length + 10) % 40] < LATE_PLAY.folds) {
          const on = often.filter((k) => n.acts[k].t !== "f" && n.next(k) !== "show");
          if (on.length) to = on[draw(on.map((k) => n.mix[k]))];
        }
        const other = to === i ? null : foeAt(n, [...dead, ...run], to);
        if (other !== null) [i, foe] = [to, other];
      } else if (lively) {
        // Plays the solver mixes with this very hand are worth the same to the opponent, so either is its way. One it seldom makes is never chosen here.
        const leads = (k) => w.node.next(k) === "node" && w.tree.has([...w.local, k]);
        const good = [];
        for (let k = 0; k < q.length; k++) if (q[k] >= 0.2 * sum(q) && leads(k) && live(await w.tree.peek([...w.local, k]))) good.push(k);
        if (good.length && !good.includes(i) && q[i] < 0.8 * sum(q) && rolls[(steps.length + 20) % 40] < 0.6) i = good[draw(good.map((k) => q[k]))];
      }
    }
  };
  /** Another card for the street that `run[at]` opens, tried until `ok`. Null when it was given up. */
  const tryCard = async (steps, i, w, how, at, card) => {
    run[at] = card;
    const stop = new AbortController();
    const end = () => stop.abort();
    how.signal?.addEventListener("abort", end, { once: true });
    const waits = new Promise((res) => (hurry = () => res(null)));
    const job = goOn(steps, i, w, { ...how, onProgress: undefined, signal: stop.signal }).catch(() => null);
    // A river takes a moment and is waited for; a turn is not once the player waits.
    const next = await (hunts && at === 1 ? job : Promise.race([job, waits]));
    how.signal?.removeEventListener("abort", end);
    if (!next) end();
    return next;
  };
  /** The same, and where a new card leaves nothing to decide, up to two other cards are tried, as long as nobody is waiting. */
  const onward = async (steps, i, w, how) => {
    const began = performance.now();
    const got = await goOn(steps, i, w, how);
    const at = i === null || w.node.next(i) !== "card" ? -1 : w.node.street - 1;
    if (hunts && at >= 0) {
      newWant();
      const value = (x) => (x.over ? (at === 1 || x.over === "showdown" ? 0 : -1) : x.decision.street < at + 2 ? 0 : worth(x.decision));
      let best = { got, run: [...run], v: value(got) };
      const others = deckFor(vc).filter((c) => !run.includes(c) && !w.node.board.includes(c));
      let took = performance.now() - began;
      for (let k = 0; k < LATE_PLAY.tries[at + 1] && best.v < 3 && others.length && !how.signal?.aborted; k++) {
        const t = performance.now();
        if (hurried && (t - began > LATE_PLAY.ms || took > LATE_PLAY.slow)) break;
        const next = await tryCard(steps, i, w, how, at, others.splice(Math.floor(Math.random() * others.length), 1)[0]);
        took = performance.now() - t;
        if (next && value(next) > best.v) best = { got: next, run: [...run], v: value(next) };
      }
      run.splice(0, 2, ...best.run);
      if (best.v > 1) best.got.decision.picked = true;
      return best.got;
    }
    const dull = (x) => x.over || x.decision.proxy || x.decision.rough || x.decision.look.trivial;
    // Now and then a card is looked for after which most simple rules go wrong. Left to chance the later streets are too often what they look like.
    const keen = lively && Math.random() < (via?.keen ?? KEEN);
    const fine = (x) => !dull(x) && (!keen || x.decision.look.hard);
    if (!lively || at < 0 || got.over || fine(got)) return got;
    let spare = dull(got) ? null : { got, run: [...run] }; // one with something to decide, where no harder one turns up
    const [was, look] = [[...run], (c) => sayings({ ...got.decision, board: [...w.node.board, c], acts: got.decision.acts }).map((x) => x.kind).join()];
    for (let k = 0; k < 2 && !hurried && !how.signal?.aborted; k++) {
      const others = deckFor(vc).filter((c) => !was.includes(c) && !run.includes(c));
      const news = others.filter((c) => look(c) !== got.decision.look.look);
      const next = await tryCard(steps, i, w, how, at, pick(news.length ? news : others));
      if (next && fine(next)) return next;
      if (next && !spare && !dull(next)) spare = { got: next, run: [...run] };
    }
    run.splice(0, 2, ...(spare?.run || was));
    return spare?.got || got;
  };
  const hand = { entry, hero: p, state: null };
  let ahead = null;
  let think = null;
  let hear = null; // told how a solve goes that the player has begun to wait for
  const prepare = (polite) => {
    ahead = null;
    const at = hand.state;
    if (!at.decision || abort.signal.aborted) return;
    // While the player thinks, work out what follows their most likely choice.
    const top = at.decision.freq.indexOf(Math.max(...at.decision.freq));
    think = new AbortController();
    // Flops for later wait meanwhile: with one solver, two background jobs would only keep stopping each other.
    const { signal } = think;
    const mine = (ahead = { i: top, asked: !polite });
    mine.job = first(async () => {
      while (!mine.asked && worthWaiting() && !signal.aborted) await sleep(50);
      if (signal.aborted) throw new Error("cancelled");
      return onward(at.steps, top, at.w, { now: true, signal, onProgress: (x) => hear?.(x) });
    });
    mine.job.catch(() => {});
  };
  hand.think = () => ahead || prepare(true);
  /** The player waits for what comes next: no better card is looked for any more. */
  hand.hurry = () => ((hurried = true), hurry());
  /** `reading`: the player still looks at the last answer and says with hurry() when they want to go on. Otherwise they wait from now on, and no other card is solved. */
  hand.act = async (i, onProgress, { reading = false } = {}) => {
    const at = hand.state;
    if (reading) hurried = false;
    else hand.hurry();
    const fresh = () => first(() => onward(at.steps, i, at.w, { now: true, onProgress, signal: abort.signal }));
    if (ahead && ahead.i !== i) think.abort();
    if (ahead) ahead.asked = true;
    hear = onProgress;
    hand.state = await (ahead?.i === i ? ahead.job.catch((e) => { if (abort.signal.aborted) throw e; return fresh(); }) : fresh());
    hear = null;
    hurried = false;
    vc = hand.state.foe ?? vc;
    prepare();
    return hand.state;
  };
  hand.stop = () => {
    abort.abort();
    think?.abort();
  };
  hand.begin = async (onProgress) => {
    hand.state = await first(() => onward([], null, null, { now: true, onProgress }));
    hurried = false;
    vc = hand.state.foe ?? vc;
    prepare();
  };
  return hand;
}

/* ---------- the adaptive mix ---------- */

/** What the player needs, from the stored sessions and, when it is there, leaks.analyse(). */
export function profile(sessions, found) {
  const all = flatten(sessions).slice(-600);
  const fair = averaged(all); // a drill with more hard hands in it does not ask for more of itself
  const group = (key) => {
    const m = {};
    const all = fair;
    all.forEach((h, i) => {
      const k = key(h);
      if (k === undefined || k === null) return;
      const w = 0.5 ** ((all.length - 1 - i) / 200); // the latest answers count most
      const e = (m[k] ??= { n: 0, lost: 0 });
      e.n += w;
      e.lost += w * h.lost;
    });
    // A few imagined average answers keep small samples from swinging the mix.
    for (const k in m) m[k].need = (m[k].lost + 4 * 0.18) / (m[k].n + 4);
    return m;
  };
  // The level goes by the plain hands: harder ones come with doing well, and to lose the level over them would only swing it back and forth.
  const of = (l) => (l.length ? 100 * (1 - sum(l.map((h) => h.lost)) / l.length) : null);
  const [plain, tough] = [all.filter(rated).slice(-60), all.filter((h) => !rated(h)).slice(-30)];
  // With too few of them the level is not known yet. Who has only played Hard is not a beginner, and got the easiest hands for it when they went back to Adapts.
  const last = plain;
  const score = of(plain.length >= 15 ? plain : averaged(all).slice(-60));
  // Who bets nearly every hand is hardly ever marked wrong for it (lean.js), so the score alone would say that they are ready for the hardest hands. Not so for who checks too much:
  // that costs score by itself, and held at level 2 they met too few chances to bluff to show that a habit had gone (19 of 48 simulated players were told, not 29).
  const leans = score >= 88 && leanIn(flatten(sessions, { all: true }).slice(-600))?.act === "bet";
  const lost = tough.length >= 15 && of(tough) < 40; // hardly any of them right: fewer again
  const tend = {};
  // Clear weaknesses first; an early sign is enough to deal more such spots, which is how it gets proven or cleared.
  const known = [...(found?.leaks || []), ...(found?.signs || [])];
  for (const l of known) if (l.focus?.act && l.focus.place) tend[l.focus.place] ??= l.focus.act;
  const boost = {};
  const scores = {};
  for (const id of new Set(all.map((h) => h.d))) {
    const l = averaged(all.filter((h) => h.d === id)).slice(-150);
    scores[id] = Math.round(100 * (1 - sum(l.map((h) => h.lost)) / l.length));
  }
  // Until there are answers enough, the starting check (check.js) says how hard to begin and what to lean on.
  const began = store.get("meta", "check");
  if (all.length < 40) for (const id of began?.missed || []) boost[id] = 0.5;
  known.forEach((l, i) => {
    const much = (l.sure === "early" ? 0.5 : 1) * (i ? 0.7 : 1);
    for (const id of l.drills?.length ? l.drills : [l.drill]) if (id) boost[id] = Math.max(boost[id] || 0, much);
  });
  // Findings after the flop, clear ones first: what needs() below sets aside spots for.
  const after = known.filter((l) => l.focus?.street !== 0).map((l) => l.drills?.length ? l.drills : [l.drill]).map((l) => l.filter((id) => id && !(id === FOUR && held(FOUR)))).filter((l) => l.length); // no spots are set aside for pots as rare as those: a sign there counts in `boost` alone
  const wanted = after.slice(0, 2);
  // 3-bet pots come up in one drill only, so a sign there would never be settled behind two others.
  const own = after.slice(2).find((l) => l.length === 1 && l[0] === "3bet-pots");
  if (own) wanted.push(own);
  // What nobody is told yet, and only deals more such spots (hunch() in patterns.js).
  const guess = hunch(all);
  if (guess && wanted.length < 2 && !wanted.some((l) => guess.drills.some((id) => l.includes(id)))) wanted.push(guess.drills);
  if (guess) for (const id of guess.drills) boost[id] = Math.max(boost[id] || 0, 0.5);
  // Most of the latest hard hands right: harder still, by which of the hands come (lureOf() in habits.js). The shares of hard hands and look-alikes stay.
  const strong = tough.length >= 20 && of(tough) >= 65 && !(score < 88);
  return { hands: all.length, score, ...(guess && { hunch: guess.id }), ...(strong && { strong }), wanted, online: store.get("meta", "settings")?.game === "online", level: last.length < 15 ? Math.min(began?.level || 1.6, lost ? 2 : 3) : score < 72 ? 1 : score < 88 || lost || leans ? 2 : 3, drills: group((h) => h.d), pos: group((h) => h.p), street: group((h) => h.s), tend, boost, scores };
}
/** Is a turn or river of two players dealt at all? */
export const lateOn = () => DRILLS.some((d) => d.street > 1 && !d.multi);
/**
 * Shares that new spots after the flop should have at the least, most pressing first: [{ok(drill), share}]. What the
 * results point to, proven or not, since more such spots are how a sign gets proven or cleared; then rivers, where the
 * pots are biggest and habits take longest to show, bets faced there most of all; then pots with three or more players,
 * except for who plays online. A share is always of a kind of spot, never of a right answer: who only learned "never fold
 * a river" from being dealt the exceptions would have learned something wrong.
 */
export function needs(pr) {
  return [
    // With flops alone nearly every spot is the big blind facing a bet. To bet or not is the other side of the same pot, and goes before what the results ask for: that comes back as missed hands too.
    ...(lateOn() ? [] : [{ ok: (d) => d.id === "cbet-ip", share: 0.45, floor: true }]),
    ...(pr.wanted || []).map((ids, i) => ({ ok: (d) => ids.includes(d.id), share: i ? 0.15 : ids.includes("river-call") ? 0.4 : 0.3 })),
    { ok: (d) => d.id === "river-call", share: 0.22, floor: true },
    { ok: (d) => d.street === 3, share: 0.35, floor: true },
    { ok: (d) => d.id === "turn-defence", share: 0.12, floor: true },
    ...(pr.online ? [] : [{ ok: (d) => d.id === "mw-bet", share: 0.12 }, { ok: (d) => !!d.multi, share: 0.2 }]),
  ];
}
/** The drills to choose the next spot after the flop from: those of a need that is behind its share, or all. `past`: the drills of such spots so far. */
export function owed(pr, past, from, random = Math.random) {
  const l = past.slice(-20);
  for (const { ok, share, floor } of needs(pr)) {
    const some = from.filter(ok);
    const have = l.length ? l.filter(ok).length / l.length : 0;
    // A floor only fills up what is missing: asked for at its share as well, rivers came to half of all spots after the flop, and a bet on the turn was hardly ever faced.
    if (some.length && (!floor || have < share) && random() < share + (floor ? 3 : 1.5) * (share - have)) return some;
  }
  return from;
}
/** Pick the next drill: how often it comes up and how big the pot is, times how much the player gets wrong. */
export function choose(pr, recent = [], from = DRILLS) {
  const need = (g, k) => g[k]?.need ?? 0.18;
  const last = recent[recent.length - 1];
  const alike = ALIKE.filter((g) => g.includes(last)).flat();
  const got = from[draw(from.map((d) => {
    const again = last === d.id ? 0.15 : recent.slice(-3).includes(d.id) ? 0.5 : alike.includes(d.id) ? 1.8 : 1;
    const unseen = (pr.drills[d.id]?.n || 0) > 8 ? 1 : 1.35;
    // Even a drill with no mistakes keeps a small share, for variety.
    return weightOf(d) * (0.06 + need(pr.drills, d.id)) * (0.6 + 2.2 * need(pr.street, d.street)) * (1 + 1.5 * (pr.boost[d.id] || 0)) * unseen * again;
  }))];
  const two = tsolverPre() && BOTH.includes(got?.id) ? BOTH.map((id) => from.find((d) => d.id === id)) : [];
  return two[0] && two[1] ? two[Math.random() < FIRST_IN ? 0 : 1] : got;
}
/** The options for make() that fit this player. */
export function tuned(pr, d) {
  const pos = Object.fromEntries(ALL_POS.map((s) => [s, 0.5 + 2.8 * (pr.pos[s]?.need ?? 0.18)]));
  const place = !d.street ? "pre" : d.plan?.facing === "check" ? "first" : "facing";
  // Rivers to a player who folds too much: any hand, not mostly those that should call. They get many of these, and would learn to call them all.
  const plain = d.id === "river-call" && pr.tend[place] === "fold";
  // With several players in and no bet yet, most deals are a hand that missed or a draw: that is where bluffing too much shows.
  return eased(d, { pos, level: pr.level, ...(pr.strong && { strong: true }), tend: !plain && Math.random() < 0.6 ? pr.tend[place] : undefined, ...(d.id === "mw-bet" && Math.random() < 0.6 && { weak: true }) });
}

/* ---------- facts in words ---------- */

const isNode = (v) => !!v && typeof v.at === "function";
const pairs = (r) => listed(r);
/** Shares of a range: two pair or better, good top pair or overpair, draws, smaller pair or weaker top pair, nothing. */
export function makeup(reach, board) {
  const m = { strong: 0, top: 0, pair: 0, draw: 0, air: 0 };
  let tot = 0;
  const most = Math.max(...reach);
  reach.forEach((w, c) => {
    if (w < most * 0.002) return;
    const r = read(COMBOS[c], board);
    m[r.group >= 5 ? "strong" : r.group === 4 ? "top" : r.draws.some((x) => x.k !== "backdoor") ? "draw" : r.group >= 2 ? "pair" : "air"] += w;
    tot += w;
  });
  for (const k in m) m[k] /= tot || 1;
  return m;
}
/** Who the hero is up against, with their range: {name, reach (1326 or 169 weights)}, or null. */
export function villainOf(d) {
  const v = d.view;
  if (isNode(v)) return { name: d.seats.find((s, i) => !s.folded && i !== d.hero.seat)?.name || "the opponent", reach: v.reach[1 - v.player] };
  const log = v?.log || [];
  const l = [...log].reverse().find((x) => isAggro(x.a) && x.seat !== d.hero.seat) || log.find((x) => x.a.t === "c" && x.seat !== d.hero.seat);
  return l ? { name: d.seats[l.seat].name, reach: v.seats[l.seat].reach, raised: isAggro(l.a) } : null;
}
/**
 * Equity of the hero's hand and whole range against the villain's range, kept on the decision as `eq`:
 * {hand, range} or null when there is nobody to measure against. Also works out `meet` (because.js) after the flop.
 */
export async function rangeEquity(d, still) {
  const e = await eqOf(d);
  const turn = d.street === 2 && !d.multi && turnParts(d); // asked at once: the solver may go on to another spot
  await (d.multi ? alone(d) : d.street ? meet(d) : meetPre(d, still)); // what why.js needs for its reasons, from the same solution
  if (turn && d.meet) d.meet.parts ??= await turn;
  return e;
}
async function eqOf(d) {
  if (d.eq !== undefined) return d.eq;
  const o = villainOf(d);
  if (!o) return (d.eq = null);
  const hc = combo(...d.hero.cards);
  try {
    if (!isNode(d.view)) return (d.eq = { hand: (await equity({ a: [[hc, 1]], b: Array.from(o.reach) })).equity, range: null });
    const a = pairs(d.view.reach[d.view.player]);
    if (!a.some(([c]) => c === hc)) a.push([hc, 0.003]);
    const r = await equity({ a, b: pairs(o.reach), board: d.board.map(name).join(""), combos: true });
    return (d.eq = { hand: r.combos.find(([c]) => c === hc)?.[1] ?? null, range: r.equity });
  } catch {
    return (d.eq = null);
  }
}

const and = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
const label = (d, a) => actLabel(a, { pot: d.street ? d.pot : undefined });
const mainOf = (q) => q.indexOf(Math.max(...q));
/** Is action m worth more than the best one of another kind, by more than the solution can be off? */
const apart = (d, m, ev, other) => {
  const rest = ev.filter((e, i) => KIND(d.acts[i]) === other && Number.isFinite(e));
  return !rest.length || !Number.isFinite(ev[m]) || ev[m] - Math.max(...rest) > wrongLine(d) * Math.max(1, d.toCall > 0 ? price(d).win : d.pot);
};
/** Hands next to this one on the chart that mostly do something else: [{hand, act, freq}] */
export function neighbours(d, most = 4) {
  const k = classOf(...d.hero.cards);
  // After the flop several sizes add up to one answer, a bet.
  const best = (q) => (d.street ? mainPlay({ acts: d.acts, freq: q }) : mainOf(q));
  const mine = KIND(d.acts[best(d.freq)]);
  const group = d.street ? read(d.hero.cards, d.board).group : 0;
  const [r, c] = [Math.floor(k / 13), k % 13];
  const out = [];
  const byClass = isNode(d.view) ? new Map() : null;
  // Shares of the commonest hand: late in a hand even that one gets here rarely.
  const top = byClass ? Math.max(...d.view.reach[d.view.player]) || 1 : 1;
  if (byClass) for (const [x, h] of d.view.hands) {
    const w = d.view.reach[d.view.player][x] / top;
    if (w < 0.002) continue;
    const e = byClass.get(CLASS[x]) || Object.assign(h.freq.map(() => 0), { w: 0, g: 0, ev: h.freq.map(() => 0), made: new Set() });
    h.freq.forEach((y, i) => ((e[i] += w * y), (e.ev[i] += w * (h.ev?.[i] ?? NaN))));
    e.w += w;
    const has = read(COMBOS[x], d.board);
    e.g += w * has.group;
    e.made.add(has.text);
    byClass.set(CLASS[x], e);
  }
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
    const [r2, c2] = [r + y, c + x];
    // Stay with suited, offsuit or paired hands, whichever this one is.
    if ((!x && !y) || r2 < 0 || c2 < 0 || r2 > 12 || c2 > 12 || Math.sign(r - c) !== Math.sign(r2 - c2)) continue;
    const k2 = r2 * 13 + c2;
    if (!byClass && (d.view.seats[d.view.seat].reach[k2] || 0) < 0.1) continue;
    if (!byClass && d.view.measured?.[k2]?.bb && d.view.measured[k2].how !== "clear") continue; // too close to say what it "would mostly be"
    const q = byClass ? byClass.get(k2) : d.view.grid?.[k2];
    const t = q ? sum(q) : 0;
    if (t < 0.02 || q.words) continue; // a hand that is close, or that the chart plays the other way, is no example
    const m = best(q);
    const often = byClass ? sum(q.filter((_, i) => KIND(d.acts[i]) === KIND(d.acts[m]))) / t : q[m] / t;
    // Next to each other on the chart is not alike after the flop: a full house says nothing about a hand without a pair.
    if (byClass && Math.abs(q.g / q.w - group) > 3) continue;
    // A weaker hand that plays while this one folds is noise in the charts, not a lesson.
    if (!byClass && mine === "fold" && r2 <= r && c2 <= c) continue;
    if (KIND(d.acts[m]) === mine || often <= 0.6) continue;
    // After the flop another answer is only a lesson when it is worth something, more than the solution can tell.
    if (byClass && !apart(d, m, q.ev.map((e) => e / q.w), mine)) continue;
    out.push({ hand: className(k2), made: q.made?.size === 1 ? [...q.made][0] : "", act: d.acts[m], freq: often, far: Math.abs(x) + Math.abs(y) });
  }
  return out.sort((a, b) => a.far - b.far || b.freq - a.freq).slice(0, most);
}

/** Pot odds, and the share of the range that must continue when facing a bet: {need, mdf} or null. */
export function odds(d) {
  if (!(d.toCall > 0) || !d.acts.some((a) => a.t === "c")) return null;
  const { win, need } = price(d);
  const before = win - d.toCall;
  // Only a plain first bet has a simple minimum defence: what is at risk is exactly the amount to call.
  const bet = d.street && d.seats[d.hero.seat].bet < 0.01 && before > 0;
  return { win, need, mdf: bet ? before / (before + d.toCall) : null };
}

/** Short computed facts about both ranges here. Average equity is included once rangeEquity() has run. */
export function rangeSummary(d) {
  if (d?.multi) return d.multi.facts();
  const v = d?.view;
  if (!v) return [];
  const out = [];
  const me = d.seats[d.hero.seat].name;
  const o = villainOf(d);
  const mix = isNode(v) ? v.mix : v.grid ? preflopMix(v).mix : null;
  if (mix) out.push(`${me}'s whole range here: ${and(d.acts.map((a, i) => `${label(d, a).toLowerCase()} ${pct(mix[i], mix[i] > 0 && mix[i] < 0.1 ? 1 : 0)}`))}.`);
  if (isNode(v)) {
    if (d.eq?.range) out.push(`Average equity: ${me} ${pct(d.eq.range)}, ${o.name} ${pct(1 - d.eq.range)}.`);
    const line = (n, m) => `${n}'s range: ${pct(m.strong)} two pair or better, ${pct(m.top)} good top pair or overpair, ${pct(m.pair)} smaller pair or weaker top pair, ${d.street < 3 ? `${pct(m.draw)} draws, ` : ""}${pct(m.air)} nothing${d.street < 3 ? " yet" : ""}.`;
    out.push(line(me, makeup(v.reach[v.player], d.board)), line(o.name, makeup(o.reach, d.board)));
  } else {
    const share = (r) => pct(sum(Array.from(r, (w, k) => w * classSize(k))) / 1326);
    const mine = v.seats[v.seat].reach;
    if (Math.min(...mine) < 0.99) out.push(`${me} gets here with ${share(mine)} of hands.`);
    if (o) out.push(`${o.name} gets here with ${share(o.reach)} of hands.`);
  }
  const near = neighbours(d);
  if (near.length) out.push(`Nearby hands that play differently: ${and(near.map((x) => `${x.hand} (${label(d, x.act).toLowerCase()} ${pct(x.freq)})`))}.`);
  const q = odds(d);
  if (q) out.push(`Calling ${bb(d.toCall)} to win ${bb(q.win)} needs ${pct(q.need)} equity.${q.mdf !== null ? ` Continuing with ${pct(q.mdf)} of the range stops a bet with nothing from making money on its own.` : ""}`);
  return out;
}

const ING = { f: "folding", x: "checking", c: "calling", b: "betting", r: "raising" };
const VERB = { f: "folds", x: "checks", c: "calls", b: "bets", r: "raises" };
/** "raises to 11", "bets 33%", "goes all-in" */
const says = (d, a) => (a.allin ? "goes all-in" : a.t === "r" ? `raises to ${bb(a.to)}` : a.t === "b" ? `bets ${label(d, a).slice(4)}` : VERB[a.t]);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const two = (x) => (Math.abs(x) < 0.005 ? "0" : x.toFixed(2).replace("-", "\u2212"));

/** "ace high and a gutshot": a hand read (cards.js) as words that fit after "you have". */
export { holding };

/** What the solver does and one reason, only from numbers we have. Call rangeEquity(d) first for the equity. */
export function explain(d, i) {
  const big = deepSay(d, i);
  if (big) return [big];
  d = fair(d, i);
  const top = d.street ? mainPlay(d) : mainOf(d.freq);
  const best = d.acts[top];
  const L = (a) => label(d, a).toLowerCase();
  const o = villainOf(d);
  const made = d.board.length ? read(d.hero.cards, d.board) : null;
  const eq = d.eq?.hand ?? null;
  const q = odds(d);
  const out = [];
  if (d.ev && kindOff(d)) { // without a grade for the whole kind: what our solution does, and no gap between two plays
    out.push(`Our solution ${VERB[best.t]} ${pct(sum(d.freq.filter((_, j) => KIND(d.acts[j]) === KIND(best))))} of the time with ${d.proxy ? prettyAll(d.proxy) : "this hand"}.`);
  } else if (d.ev) {
    const other = d.ev.map((e, j) => [e, j]).filter(([, j]) => KIND(d.acts[j]) !== KIND(best)).sort((a, b) => b[0] - a[0])[0];
    const gap = other ? d.ev[top] - other[0] : null;
    const same = ING[d.acts[i].t] === ING[best.t];
    const base = Math.max(1, d.toCall > 0 ? price(d).win : d.pot);
    const tiny = d.street ? (i !== top ? wrongLine(d, i) : margin(d)) * base : TELL; // without end where several solutions have to agree (agree.js) and do not
    const least = (k) => (d.street ? slight(d, k) * base : 0); // from here on a gap is more than nothing, up to `tiny` less than the solution can be off
    const n = other?.[1];
    const calling = d.acts.findIndex((a) => a.t === "c");
    const say = (x) => {
      // When the solver never gets here with the player's cards, the EVs are those of another hand.
      out.push(d.proxy ? `For ${prettyAll(d.proxy)}, the closest hand that gets here: ${x[0].toLowerCase()}${x.slice(1)}` : x);
    };
    const versus = (j) => (best.t === "f" ? `${cap(ING[d.acts[j].t])} loses ${two(-d.ev[j])} bb on average, so folding is better.` : `${cap(ING[best.t])} is worth ${Math.abs(d.ev[j]) < 0.005 ? `${two(d.ev[top] - d.ev[j])} bb` : `${two(d.ev[top])} bb, ${two(d.ev[top] - d.ev[j])}`} more than ${ING[d.acts[j].t]}.`);
    if (i !== top && (d.ev[top] - d.ev[i] > tiny || (d.street && ((g) => counts(g) && g.score < 100)(grade(d, i))))) say(best.t === "f" ? versus(i) : `${same ? cap(L(best)) : cap(ING[best.t])} is worth ${two(d.ev[top])} bb, ${same ? L(d.acts[i]) : ING[d.acts[i].t]} ${two(d.ev[i])}.`);
    else if (i !== top && (d.street > 1 || agreed(d)) && !counts(grade(d, i)) && byRanges(d, (d.ev[top] - d.ev[i]) / base, agreed(d) ? i : undefined)) say(`No grade, because ${rangesSay(d)} this: ${same ? L(best) : ING[best.t]} is worth ${two(d.ev[top])} bb and ${same || d.acts.filter((a) => a.t === d.acts[i].t).length > 1 ? L(d.acts[i]) : ING[d.acts[i].t]} ${two(d.ev[i])}.`);
    else if (i !== top && d.street && d.ev[top] - d.ev[i] >= least(i)) say(`Too close to count: ${same ? L(best) : ING[best.t]} is worth ${two(d.ev[top])} bb and ${same || d.acts.filter((a) => a.t === d.acts[i].t).length > 1 ? L(d.acts[i]) : ING[d.acts[i].t]} ${two(d.ev[i])}.`);
    else if (gap !== null && gap < -2 * tiny) say(`The solver ${VERB[best.t]} most often, yet ${ING[d.acts[n].t]} comes out ${two(-gap)} bb ahead in the same solution. Treat the two as close.`);
    else if (gap !== null && gap < tiny) say(`${d.street && Math.abs(gap) >= least(n) ? "Too close to count" : "This is close"}: ${ING[best.t]} is worth ${two(d.ev[top])} bb and ${ING[d.acts[n].t]} ${two(other[0])}.`);
    // Whoever folds wants to know about the call, even when a raise would have lost less.
    else if (gap !== null) say(versus(best.t === "f" && calling >= 0 ? calling : n));
  } else {
    if (d.freq.words) return [turnedSay(openHand(d))];
    const run = d.freq.map((x, j) => [x, j]).filter(([x, j]) => x >= 0.1 && j !== top).sort((a, b) => b[0] - a[0]);
    const hand = className(classOf(...d.hero.cards));
    out.push(run.length ? `The solver mixes with ${hand}: ${[[d.freq[top], top], ...run].map(([x, j]) => `${L(d.acts[j])} (${pct(x)})`).join(", ")}.` : `The solver ${best.t === "f" ? `folds ${hand}` : `${says(d, best)} with ${hand}`} ${d.freq[top] > 0.985 ? "every time" : pct(d.freq[top]) + " of the time"}.`);
  }
  if (made) {
    const have = `You have ${holding(made)}`;
    if (eq === null) out.push(have + ".");
    else out.push(`${have}, with ${pct(eq)} equity against ${o.name}'s range${q ? `. A call needs ${pct(q.need)}` : ""}.`);
  } else if (q && o?.raised && eq !== null) {
    const extra = d.seats.filter((s, j) => !s.folded && j !== d.hero.seat && s.name !== o.name && d.view?.log?.some((l) => d.seats[l.seat] === s && l.a.t !== "f")).map((s) => s.name);
    out.push(`It has ${pct(eq)} equity against ${o.name}'s range and a call needs ${pct(q.need)}${extra.length ? `. ${and(extra)} ${extra.length > 1 ? "are" : "is"} in as well, so its real chance is lower` : ""}.`);
  }
  return out;
}

/** What would change the answer: another bet size when the solver has one, or else a nearby hand. */
export async function flips(d) {
  if (d.multi) return d.multi.flips();
  const mine = KIND(d.acts[d.street ? mainPlay(d) : mainOf(d.freq)]);
  const last = d.trail?.[d.trail.length - 1];
  const o = villainOf(d);
  if (last?.a && isAggro(last.a) && d.steps?.length && !d.proxy) {
    const up = d.steps.slice(0, -1);
    try {
      const before = d.tree.has(up) && (await seen(d.tree, up));
      for (let i = 0; before && i < before.acts.length; i++) {
        if (i === last.i || !isAggro(before.acts[i]) || !d.tree.has([...up, i])) continue;
        const n = await seen(d.tree, [...up, i]);
        const h = n.at(combo(...d.hero.cards));
        if (!h || n.bare || before.mix[i] < 0.01) continue;
        const m = mainOf(h.freq);
        if (KIND(n.acts[m]) !== mine && h.freq[m] > 0.6 && apart({ ...d, acts: n.acts }, m, h.ev, mine)) return `Against ${o.name} ${last.a.t === "b" ? "betting " + actLabel(before.acts[i], { pot: before.pot }).replace(/^Bet /, "").toLowerCase() : "raising to " + bb(before.acts[i].to)} instead, this hand mostly ${VERB[n.acts[m].t]}.`;
      }
    } catch { /* the neighbours below still say something */ }
  }
  const near = neighbours(d, 2);
  if (!near.length) return null;
  const act = (x) => (x.act.t === "b" ? "bet" : KIND(x.act));
  // What the other hand has here is most of the lesson, when it is one thing.
  const has = (x) => (d.street && x.made ? `${x.hand} (${x.made})` : x.hand);
  return near.length === 2 && near[0].act.t === near[1].act.t ? `${has(near[0])} and ${has(near[1])} would mostly be a ${act(near[0])} here.` : `${has(near[0])} would mostly be a ${act(near[0])} here.`;
}
