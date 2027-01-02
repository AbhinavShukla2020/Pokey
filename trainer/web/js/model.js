// The shared language of the app: seats, actions, decisions and grades.
import { bb, sum } from "./util.js";
import { UNCHECKED, inWords, openOf, outrun, roleOf, tiedBy, unplayed } from "./close-opens.js";
import { judged } from "./defend.js";
import { isOut, ownValue, recordOf, threeBetOf, unmeasured } from "./bb-exact.js";
import { standing } from "./tsolver.js";
import { openerOf } from "./menu.js";
import { COMBOS, classOf, classSize, combo } from "./cards.js";
import { strength } from "./dealer.js";
import { aloneIn, aloneSay, aloneShort, checkedThree, otherSize, severalIn, threesOn, tsolverPre, SEVERAL_SAY, lateCharts, lateSay, lateShut, lateVotes, partOf } from "./trust.js";

/** Seats are numbered in postflop order, as in the engine. */
export const SEATS = { 2: ["BB", "BTN"], 3: ["SB", "BB", "BTN"], 4: ["SB", "BB", "CO", "BTN"], 5: ["SB", "BB", "HJ", "CO", "BTN"], 6: ["SB", "BB", "UTG", "HJ", "CO", "BTN"],
  7: ["SB", "BB", "UTG", "LJ", "HJ", "CO", "BTN"], 8: ["SB", "BB", "UTG", "UTG1", "LJ", "HJ", "CO", "BTN"] };
/** The seat names of a solved flop's table: six seats, unless it is for a seat that six do not have. */
export const seatsOf = (e) => SEATS[e.players || 6];
/**
 * A line of a table of `n` told as one of `to` seats, which is the same hand once the first seats have folded: those folds
 * are left out, or put in for a bigger table. Null when somebody there did not fold.
 */
export const seatedAt = (line, n, to = 6) => (to >= n ? [...Array(to - n).fill("f"), ...line] : line.slice(0, n - to).every((t) => t === "f") ? line.slice(n - to) : null);
/** Seats in the order they act preflop. */
export const order = (n) => (n === 2 ? [1, 0] : [...Array.from({ length: n - 2 }, (_, i) => i + 2), 0, 1]);
/**
 * The name of a spot before the flop: "pf|f f r2.5", with "|40" for other stacks than 100 bb and "|100|8" for other tables
 * than six seats. Stacks that differ, as in the player's own hands, are listed by seat at the end: "|100|6|100,37.5,...".
 */
export const preKey = (line, stack = 100, n = 6) => "pf|" + line.join(" ") + (Array.isArray(stack) ? (stack.some((x) => x !== stack[0]) ? `|100|${n}|${stack.join()}` : preKey([], stack[0], n).slice(3))
  : n !== 6 ? `|${stack}|${n}` : stack !== 100 ? "|" + stack : "");
/** {line, stack, players} of such a name, with `stacks` where they differ, or null for any other. */
export function readPreKey(k) {
  const [id, line = "", stack, n, each] = String(k || "").split("|");
  const stacks = each?.split(",").map(Number);
  return id === "pf" ? { line: line.split(" ").filter(Boolean), stack: +stack || 100, players: +n || 6, ...(stacks?.length === +n && stacks.every((x) => x > 0) && { stacks }) } : null;
}
export const STREETS = ["Preflop", "Flop", "Turn", "River"];

/**
 * An action: {t, to?, allin?}
 *   t: "f" fold, "x" check, "c" call, "b" bet, "r" raise.  to: total put in on this street, in bb.
 */
export const isAggro = (a) => a.t === "b" || a.t === "r";
export function actLabel(a, { pot, short } = {}) {
  if (a.t === "f") return "Fold";
  if (a.t === "x") return "Check";
  if (a.t === "c") return "Call";
  if (a.any) return a.t === "b" ? "Bet" : "Raise"; // in any size (plain() in range-score.js)
  if (a.allin) return short ? "All-in" : `All-in ${bb(a.to)}`;
  if (a.t === "b") return pot ? `Bet ${Math.round((a.to / pot) * 100)}%` : `Bet ${bb(a.to)}`;
  return `${short ? "" : "Raise "}${short ? "Raise" : "to " + bb(a.to)}`;
}
/** An action after "to" or "would", from its label: "raise to $5", "go all-in $200". */
export const toDo = (label) => label.toLowerCase().replace(/^all-in/, "go all-in");
/** CSS colour for an action; bigger bets are deeper red. */
export function actColor(a, acts = [a]) {
  if (a.t === "f") return "var(--fold)";
  if (a.t === "x" || a.t === "c") return "var(--call)";
  if (a.allin) return "var(--jam)";
  const i = acts.filter(isAggro).findIndex((b) => b.to === a.to);
  return ["var(--bet1)", "var(--bet2)", "var(--bet3)"][Math.min(i, 2)] || "var(--bet1)";
}
/** The past tense used in hand histories: "BTN raises to 2.5". */
export function actSay(who, a) {
  const v = { f: "folds", x: "checks", c: "calls", b: `bets ${bb(a.to || 0)}`, r: `raises to ${bb(a.to || 0)}` }[a.t];
  return `${who} ${v}${a.allin ? ", all-in" : ""}`;
}

/**
 * A decision put to the player. Everything a screen, the grader or the tutor needs:
 *   key      names the situation without the cards, e.g. "pf|f f f" or "btn-bb-Kd8c5h|0.1"
 *   drill    id of the drill it came from
 *   title    "BTN vs BB, raised pot"
 *   street   0..3, board [cards], pot (all money in, bb), toCall (bb)
 *   seats    [{name, stack, bet, folded, button, hero}]
 *   hero     {seat, cards:[a, b]}
 *   history  ["UTG folds", ...]  one line per action, streets marked "Flop K♦ 8♣ 5♥"
 *   acts     [{t, to, allin}], freq [0..1 per act] for this hand, ev [bb per act] or null
 *   view     the range-level picture: a preflop answer from the engine or a NodeView (tree.js)
 */
export function preflopDecision(pf, line, cards, extra = {}) {
  const n = pf.seats.length;
  const names = SEATS[n];
  const k = classOf(...cards);
  return {
    kind: "preflop", key: preKey(line, pf.seats.map((s) => Math.round((s.stack + s.bet) * 100) / 100), n), street: 0, board: [], line,
    pot: pf.pot, toCall: pf.toCall,
    seats: pf.seats.map((s, i) => ({ name: names[i], stack: s.stack, bet: s.bet, folded: s.folded, button: i === n - 1, hero: i === pf.seat })),
    hero: { seat: pf.seat, cards },
    history: pf.log.map((l) => actSay(names[l.seat], l.a)),
    acts: pf.acts, freq: pf.grid[k], ev: pf.worth ? pf.worth.map((a) => a[k] / 100) : null, view: pf, ...extra,
  };
}

/** What a grade for limping in is worth. */
export const OPEN_LIMP = "Our solver can only raise or fold first in from this seat, so a limp counts as never. It has no value for limping, so the label does not say how much it costs.";

const ORDER = ["best", "good", "inaccuracy", "mistake", "blunder"];
export const GRADES = {
  best: { label: "Best", score: 100 },
  good: { label: "Good", score: 100 },
  inaccuracy: { label: "Inaccuracy", score: 60 },
  mistake: { label: "Mistake", score: 25 },
  blunder: { label: "Blunder", score: 0 },
  // The app's own answer is in doubt (see doubtful). It counts neither for nor against the player: leaks.flatten() leaves it out.
  unsure: { label: "Uncertain", score: 100 },
  // Only before the flop by the standard of tsolver.js: wrong, and by our own solved pots worth next to nothing. Half the score, and no mistake to look at again.
  slip: { label: "Small slip", score: 50 },
};
/** What the screen calls a grade. `tied`: ungraded because the hand is too close to call (true) or not measured well enough ("rough"), not because the answer is in doubt. */
export const labelOf = (g) => (g.size?.mark === "wrong" || g.wrongSize ? "Wrong size" : g.under ? "Not graded" : g.anySize ? "Right play, size open" : g.open ? "Not marked" : g.hint ? "Estimate" : g.shut || g.several || g.alone || g.late ? "Not graded" : g.tied === "rough" || g.behind || g.unplayed || g.gap ? "Not sure" : g.tied ? "Close" : GRADES[g.grade].label);
/** Why such a choice has no grade, inside a sentence. */
export const tieSay = (g) => (g.tied === "rough" ? "this hand is not known well enough to call that wrong" : "it is too close to call wrong");
/**
 * A turn or river after a flop that is not stored. Before the flop the ranges are the charts' own; what the flop betting makes of them is then only
 * worked out by a rule of the table engine. On 235 rivers a third of the marks "wrong" given from such ranges were false, against 6% after a stored
 * flop (bot/eval/deep-allin.md). So a decision with `hint` is never graded: by grade() here, whatever else is known. The figures may be shown, with this sentence.
 */
export const HINT_SAY = "This flop is not in our library, so who holds what is only an estimate. Read this as a hint, not a verdict.";
/** A flop of a pot without grades (SHUT in menu.js). `shut`: said by the decision where the solution is no longer there. */
export const SHUT_SAY = "The flop in this pot gets no grades for now: our answers for it have not passed our checks. So take the solution as a guide, not a verdict.";
/** The flop on the way to a turn and river from other charts (late-tree.js): shown, never graded. */
export const WAY_SAY = "No grades on this flop: it only shows the way here. The turn and river come from TSolver's charts, the flop from ours.";
/** `ungraded` of a flop that has no grade at all: "pot" the pot is closed, "way" see WAY_SAY. */
export const shutFlop = (v) => v?.ungraded === "pot" || v?.ungraded === "way";
export const shutSay = (v) => (v?.ungraded === "way" ? WAY_SAY : SHUT_SAY);
export const isShut = (d) => d.street === 1 && (!!d.shut || shutFlop(d.view));
/** Said by the decision itself or by the solution it was read out of (Tree and NodeView in tree.js). */
export const isHint = (d) => !!(d.hint || d.view?.hint);
/** A decision before the flop with a limper or a caller in the pot (severalIn in trust.js), from a decision or from a stored answer. */
export const isSeveral = (d) => {
  if (!d || d.street || d.s) return false;
  const at = Array.isArray(d.line) ? { line: d.line, players: d.seats?.length || readPreKey(d.key || d.k)?.players } : readPreKey(d.key || d.k);
  return !!at && severalIn(at.line, at.players);
};
/** The kind of decision before the flop whose grade would rest on our chart alone (aloneIn in trust.js), or null: also for a hand that was measured by itself. From a decision or from a stored answer. */
/** A spot of the chart in tsolver.js without grades: whether that is for want of a call. null where it is graded. */
export const standardAlone = (at) => (at.graded ? null : at.kinds.includes("call") || !at.line.includes("r") ? "chart" : "nocall");
export const aloneOf = (d) => {
  if (!d || d.street || d.s) return null;
  const at = readPreKey(d.key || d.k);
  const line = Array.isArray(d.line) ? d.line : at?.line;
  const players = d.seats?.length || at?.players;
  const x = standing(d);
  if (x) return standardAlone(x.at);
  const kind = line ? aloneIn(line, players, at?.stacks || at?.stack || (Array.isArray(d.seats) && d.seats.every((s) => s.stack >= 0) ? d.seats.map((s) => s.stack + (s.bet || 0)) : d.stackSize)) : null;
  // Against a 3-bet only hands measured by themselves are graded, on the lines of checkedThree() too.
  if (kind === "three" || (line && !kind && checkedThree(line, players))) return threesOn() && recordOf(d)?.three ? null : "three";
  const cards = d.hero?.cards ?? d.c;
  return kind || (line && cards?.length === 2 && isOut(line, players ?? 6, classOf(...cards), at?.stacks || [at?.stack ?? d.stackSize ?? 100]) ? "apart" : null);
};
/** Is there a bet to answer? A card of the tutor knows only that it is so (`faced`), not always how much. */
const faces = (d) => d.toCall > 0 || !!d.faced;
/** Who raised in the pot (openerOf in menu.js): said by the decision of a tree, else read from the key. */
const openerHere = (d) => d.view?.opener ?? d.opener ?? openerOf(d.stored || d.key || d.k);
/** A turn or river of two players in a part without grades (LATE_PARTS in trust.js). Pots with more players have marks of their own. */
export const isLate = (d) => d.street > 1 && !d.limits && !d.marks && !d.multi && (lateShut(d.street, faces(d), openerHere(d)) || (byVerdict(d) && !verdictHere(d)));
/** One in a part that is graded only by the verdicts of several sources of ranges, stored with the street (`a` in late-ready.js). By kind of play, as on a flop of a 3-bet pot; the size has no grade. */
export const byVerdict = (d) => d.street > 1 && !d.limits && !d.marks && !d.multi && lateVotes(d.street, faces(d), openerHere(d));
/** `av`: a stored answer or a card of such a decision. Its `un` names the plays without a grade. */
const verdictHere = (d) => (!lateCharts(partOf(d.street, faces(d)), openerHere(d)) || (d.sa ?? (d.view ?? d).charts) === "tsolver") && (!!d.av || (d.hero ? d.hero.cards?.length === 2 && !!d.view?.at?.(combo(...d.hero.cards))?.agree : [...(d.hands?.values?.() || [])].some((h) => h.agree)));
/** Does no verdict stand for play `i` there? */
const openVote = (d, i) => byVerdict(d) && !d.av && !voted(d, i);
/** Has nothing on this street a grade, for that reason or because of the flop it follows (agree.js)? For a NodeView. */
export const laterOff = (v) => v.ungraded === "later" || isLate(v);
/** Does a grade say anything about the player? */
export const counts = (g) => !!g && (g.grade || g) !== "unsure";
/** The colour and the mark of a grade or its key: an uncertain one is neither right nor wrong. */
export const toneOf = (g) => {
  if (g?.size?.mark === "wrong" || g?.wrongSize) return "warn"; // the play was right (size-mark.js)
  const k = g?.grade || g;
  return !GRADES[k] ? "" : k === "unsure" ? "soft" : GRADES[k].score === 100 ? "ok" : GRADES[k].score >= 50 ? "warn" : "bad"; // a small slip is no mistake
};
export const markOf = (g) => ({ ok: "check", bad: "cross" })[toneOf(g)] || "near";
export const worse = (a, b) => ORDER.indexOf(a) - ORDER.indexOf(b);

/**
 * After the flop with two players, by street: one action of one hand can be off by this many times the distance of the whole solution
 * from perfect play, which is an average over all hands. Each was fitted on half of the flops and tested once on the other half,
 * against solves far more exact. Of all answers, right ones marked wrong went there from 7.6% to 0.5% on flops (0 to 1.0; 316 questions,
 * 19 flops), and from 7.4% to 0.4% on turns (0 to 0.8; solved to 0.2% instead of 0.5% as well) and from 2.2% to 1.7% on rivers (0.6 to 2.8),
 * these two on 32 flops with 489 and 283 questions. About one answer in eight on a flop and one in eleven on a turn is uncertain now, hardly any on a river.
 * The 3.5 of flops holds only for the small solver stopped at 0.5% (LIMIT in flop-pool.js): solved further it calls right answers wrong.
 * A device that stops sooner has a wider margin: on a turn solved to 0.5% one mistake in nine is called uncertain, at 1% one in three.
 */
export const SPREAD = [1, 3.5, 7, 7];
const reached = (d) => d.exploit ?? d.view?.exploit ?? 0;
/**
 * A flop solved on the device counts as this far off at least, also where it was solved on to 0.14%, as in Study and for brought hands.
 * That distance leaves out turns and rivers, which the small solver plays coarsely, so one answer is hardly surer for it. Flops that ship with the app come from the full solver.
 */
const LIVE_FLOP = 0.005;
/** How finely a decision can be graded, as a share of the pot: half a percent, or as far as its solution can be off if that is more. */
export const margin = (d) => Math.max(reach(d), d.limits ? 0 : d.street === 1 ? d.view?.close || 0 : d.street > 1 ? LATE_LINE : 0); // `close`: a flop whose sizes are not reliable (menu.js)
/**
 * On a turn or river a play that the solver seldom makes has no grade while it loses less than this share of what is at stake. One that comes out level with the best is good, as before.
 * Rivers: measured on 240 with the ranges of other solutions that are as good: without the line 5.6% of the marks turned, with it 1.5% (bot/eval/deep-allin.md).
 * Turns: better with the line, but NOT a pass. On 30 flops with the ranges of another library's flop 3.0% of the marks turned without it and 0.6% with it. The limit (1.5%) was missed all the same:
 * against six bet sizes on the turn 2.8% turn (7.3% without the line), nearly all of them right plays that lose under 2.5% of the pot there; and with the ranges of a player who
 * holds strong hands back on the flop 5.9%, a hard test that no line passes (bot/eval/typed-flops.md on the branch typed-flops).
 * Sizes are graded.
 */
export const LATE_LINE = 0.015;
/**
 * From here on a seldom play is called wrong on a turn or river, as a share of what is at stake (LATE_LINE before 30 December 2026). Turns at 4%: judged on 150 of Practice's own kind that were not
 * used to choose, solved finer and with about twice the bet sizes (bot/eval/SIZE-LATE.md; limits 1.5% of the marks false, 0.3% by a large mistake): 0.6% and 0.2%.
 * Rivers: with ranges from a finer turn 2.0% were false at 8%. So a river has a rule of its own (bot/eval/RIVER-RIGHT.md): wrong from 12% on, right only where the hand makes that play at least RIVER_RIGHT
 * of the time, and no grade at all after some turns (turnDoubt). Judged once on 300 new rivers: 0.95% of the marks false, 0.23% by a large mistake. Open: facing a bet alone has 0.40% large ones. How bad a marked play is still goes by margin().
 */
export const TURN_WRONG = 0.04;
export const RIVER_WRONG = 0.12;
export const RIVER_RIGHT = 0.3;
/**
 * A river of two players after a turn on which the player who acts first bet, or somebody raised. Who then holds what hangs on the bet sizes the turn was solved with: with ranges from a finer turn 3%
 * of the marks there were false, after other turns half as many, and more time or more sizes on the device do not mend it. So nothing is graded there.
 */
export const TURN_SAYS = "After this turn it is not sure enough who holds what on the river. So take this answer as uncertain.";
/** The same from what was really done in a hand: `acts` [{street, p, t}] in order. Whoever acts first on the turn is the first player. */
export const ledTurn = (acts) => {
  const l = acts.filter((x) => x.street === 2);
  const ups = l.filter(isAggro);
  return ups.length > 1 || (ups.length === 1 && ups[0].p === l[0].p);
};
export const turnDoubt = (d) => {
  if (d.street !== 3 || d.limits || d.multi) return false;
  if (d.led || d.view?.led) return true;
  const ups = Array.isArray(d.trail) ? d.trail.filter((x) => x.street === 2 && x.a && isAggro(x.a)) : [];
  return ups.length > 1 || ups[0]?.p === 0;
};
/** On a river: does the hand make this KIND of play too seldom for it to be called right? Then the plays are worth about the same, and which is better changes with the ranges. */
const thinRight = (freq, acts, i) => sum(freq.filter((_, j) => kindOf(acts[j]) === kindOf(acts[i]))) < RIVER_RIGHT;
export const lateLine = (street) => (street === 2 ? TURN_WRONG : street > 2 ? RIVER_WRONG : 0);
/** In big blinds: up to here two plays are level, there is nothing to say of a loss. */
export const LEVEL = 0.009;
/** Is this a play the solver makes seldom, and not its favourite? */
const seldomPlay = (freq, i) => freq[i] < Math.min(0.15, Math.max(...freq) - 1e-6);
/** The grade kept with a turn or river answer from before today's line (lateLine), by the rule of today: `g` itself, or none. */
export const lateGrade = (g, freq, i, street = 3, acts = null) => (counts(g) && g.score === 100 && street === 3 && acts?.[i] && freq?.length === acts.length && thinRight(freq, acts, i) ? { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, thin: true } : counts(g) && typeof g.share === "number" && freq?.[i] !== undefined && seldomPlay(freq, i) && g.share < lateLine(street) && g.loss > LEVEL ? { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, near: g.loss, ...(g.share >= LATE_LINE && { ranges: "late" }) } : g);
const reach = (d) => Math.max(0.005, d.limits ? Math.max(...d.limits) / d.pot
  : Math.max(reached(d), d.street === 1 && d.view?.source === "live" ? LIVE_FLOP : 0) * (SPREAD[d.street] || 1));
/** How often the solver makes this kind of play: on a stored flop all bets are one play. */
const oftenKind = (d, i) => (roughSizes(d) ? sum(d.freq.filter((_, j) => kindOf(d.acts[j]) === kindOf(d.acts[i]))) : d.freq[i]);
/** Is play `i`, or without it any, a first bet of the first player that has a line of its own (LEAD in menu.js)? */
const leads = (d, i) => d.street === 1 && !d.limits && d.view?.lead > 0 && (i === undefined || d.acts[i].t === "b");
/**
 * A flop of a 3-bet pot that is graded only where several solutions with other starting ranges say the same (agree.js, bot/eval/THREEBET-AGREE.md). The verdict comes from there, by kind of play:
 * 1 right, -1 wrong, 0 no grade. What a wrong play costs is still told from our own solution.
 */
export const agreed = (d) => d.street === 1 && !!d.view?.agree;
export const voted = (d, i) => (d.hero?.cards?.length === 2 && d.acts[i] && d.view.at?.(combo(...d.hero.cards))?.agree?.[kindOf(d.acts[i])]) || 0;
/** Right by our own solution alone, or a turn or river after such a flop (unless the betting on the turn is the nearer reason, TURN_SAYS): then nothing is graded, and AGREE_SAY is the reason. A play that is wrong by ours alone has RANGES_SAY instead. */
export const unagreed = (d, i) => isLate(d) || openVote(d, i ?? mainOf(d)) || (d.street > 1 && d.view?.ungraded === "later" && !turnDoubt(d)) || (agreed(d) && voted(d, i) !== 1 && right(graded(d, i)));
export const AGREE_SAY = "Other good preflop ranges could change this answer. So take it as uncertain.";
/** The reason for unagreed(), for a decision or a NodeView. */
/**
 * Why a whole kind of decision has no grade, whatever the hand, or "": limpers and callers, kinds before the flop that only our chart speaks for, flops of pots without grades, turns and rivers. The one place that words, lookups and
 * the tutor ask before they say that a play is right, wrong or dear. For a decision, a stored answer or a NodeView.
 */
export const kindOff = (d) => (!d || d.multi || d.marks ? "" : d.street > 1 || d.s > 1 ? (isLate(d) ? lateSay(d.street, faces(d), openerHere(d)) : "") : d.street || d.s ? (isShut(d) ? shutSay(d.view) : "") : isSeveral(d) ? SEVERAL_SAY : ((k) => (k ? aloneSay(k) : ""))(aloneOf(d)));
export const agreeSay = (d) => (isLate(d) ? lateSay(d.street, faces(d), openerHere(d)) : AGREE_SAY);
const open3 = (d, i) => agreed(d) && i !== undefined && voted(d, i) !== -1;
/** From here on play `i` is called wrong: margin(), but for a seldom play in three pots on the flop (`wrong` in menu.js) and on turns and rivers (lateLine), which has to lose more. Without `i`: for any seldom play. */
export const wrongLine = (d, i) => (open3(d, i) ? Infinity : d.street > 1 && !d.limits && (i === undefined || seldomPlay(d.freq, i)) ? Math.max(margin(d), lateLine(d.street)) : roughSizes(d) && (d.view.wrong > 0 || leads(d, i)) && (i === undefined || oftenKind(d, i) < 0.15) ? Math.max(margin(d), d.view.wrong || 0, leads(d, i) ? d.view.lead : 0) : margin(d));
/** wrongLine() for any seldom play, but where only the first player's bets have a line of their own (LEAD) that of a check is margin(). */
const openLine = (d, i) => (open3(d, i) ? Infinity : d.street === 1 && i !== undefined && d.view?.lead > 0 && !leads(d, i) ? margin(d) : wrongLine(d));
/**
 * Has such a play no grade though it loses more than the solution can be off? On a flop it is the ranges that are not known so well; on a turn or river other ranges or more
 * bet sizes turned some of these marks (TURN_WRONG). `share` is what it loses. Then nothing may be said of a loss that is small or that the solution cannot tell: rangesSay() is the reason.
 */
export const byRanges = (d, share, i) => !d.limits && share >= margin(d) && share < openLine(d, i);
export const RANGES_SAY = "other good preflop ranges could change";
export const LATE_SAY = "other ranges or more bet sizes could change";
export const LEAD_SAY = "a different answer by the other player could change";
/** Is a grade withheld for that reason on a turn or river? */
export const lateOpen = (g) => g?.ranges === "late";
/** The reason inside a sentence, for a decision or for a grade with `ranges`. */
export const rangesSay = (x) => (x.street > 1 || lateOpen(x) ? LATE_SAY : x.ranges === "lead" || x.view?.lead > 0 ? LEAD_SAY : RANGES_SAY);
/** Is this a flop whose bet sizes are not reliable (menu.js)? Then sizes are not graded, and a play the solver seldom makes is never right for losing little. */
export const roughSizes = (d) => d.street === 1 && !d.limits && d.view?.close > 0;
/** What the tutor has to know about such a flop. */
export const SIZES_SAY = "Which size is best on this flop still changes with the sizes the solver may choose from. That a hand bets or raises here is reliable; which size it picks is not. Speak of betting or raising, never of why a small or a big size is better.";
/** Below this a loss is called none. From here to margin() it cannot be told whether the answer loses anything: grade() calls it uncertain. With `i`, for that play: see LATE_LINE. */
export const slight = (d, i) => (roughSizes(d) ? 0 : d.street > 1 && !d.limits && d.freq?.[i] !== undefined && seldomPlay(d.freq, i) ? LEVEL / Math.max(1, d.toCall > 0 && d.seats ? price(d).win : d.pot) : d.limits ? margin(d) : Math.max(0.005, reached(d)));
/**
 * A stored answer after the flop from before the margin above, which cost less than its solution can have been off. How far
 * that one came was kept only (`ac`) where it was over 0.5%; the others reached the goals of that time. Newer answers have `off`.
 */
const WAS = [0, 0.005, 0.005, 0.0015];
export const tooFine = (a) => a?.s > 0 && a.off === undefined && GRADES[a.g]?.score < 100 && a.l > 0 && a.pot > 0 && !(a.np > 2) && !/^mw/.test(a.k)
  && a.l / a.pot < SPREAD[a.s] * Math.max(WAS[a.s], (a.d !== "play" && a.ac) || 0);
/**
 * By which file the marks of stored rivers with three or more players were given. An answer or card without this number is looked up in the file of today (riversToday() in
 * guessed-answers.js). Whoever changes which plays have a mark raises it; test/multiway/steady.test.mjs fails until then.
 */
export const RIVERS = 1;
/** Of a hand with plays whose verdict longer solves of a river did not repeat (`d.again`, from `wide` in multiway-lib.js; bot/eval/RIVER-STEADY.md). How far such a play is behind is then not known, so it is neither close nor wrong. */
export const AGAIN = "Solved again for longer, this hand came out differently";
/** Is the play all that has a grade here, and never its size? Then the better play is named without one. On turns and rivers graded by stored verdicts. */
export const sizeless = (d) => !!byVerdict(d);
/** A play named as the better one: `full` are its words with the size. */
export const betterName = (d, a, full) => (sizeless(d) && isAggro(a) ? (a.t === "b" ? "bet" : "raise") : full);
/** Why a play has no verdict by the chart we grade by (mark() in tsolver.js). */
const gapSay = (why) => (why === "between" ? "The chart makes this play only now and then, so this" : why === "apart" ? "Another good chart answers this differently, so this" : why === "ours" ? "The chart does not play this, but by our own count it is no worse, so this" : "The chart has no answer for this play here, so this");
/** What is said instead of a cost where there is no grade. `say` writes an amount of big blinds. */
export const unsureSay = (g, say = (x) => `${x.toFixed(2)} bb`) => (g.behind ? `Our chart plays this, but our own count puts a ${g.behind} ahead, so this` : g.turned ? "We now grade by another chart before the flop, and it says something else here, so this" : g.gap ? gapSay(g.gap) : g.unplayed ? "Our chart does not play this, and nothing shows that it is as good, so this" : g.split ? "Other good preflop ranges could change this answer, so this" : g.late ? "Our grades for turns and rivers are being checked again, so this" : g.several ? "With a limper or a caller in the pot our charts are only a rough guide before the flop, so this" : g.alone ? aloneShort(g.alone) : g.again ? `${AGAIN}, so this` : g.under ? `A ${g.under} is right here, but this size earns less than ${g.under === "bet" ? "a check" : "not raising"}, and we cannot tell well enough which size is right, so this` : g.anySize ? "Which size is best cannot be told here, so this" : g.open ? "Only big mistakes are marked on this flop, so this" : g.hint ? "Who holds what is only an estimate here, so this" : g.shut ? "The flop in this pot has no grades for now, so this" : g.deep ? "An all-in for more than two and a half pots is not settled, so this" : g.led ? "After this turn it is not sure enough who holds what on the river, so this" : g.thin ? "The solver does this only now and then with this hand: too seldom to call it right, and it loses too little to call it wrong, so this" : g.tied ? `${tieSay(g).replace(/^./, (c) => c.toUpperCase())}, so this` : g.near !== undefined ? `It comes out ${say(g.near)} behind, ${g.ranges ? `which ${rangesSay(g)}` : "less than this solution can be off"}, so this` : "The solver's own answer is in doubt here, so this");
/** fold, check, call or raise (a bet counts as one): what is left of an action without its size. */
export const kindOf = (a) => (a.t === "f" ? "fold" : a.t === "x" ? "check" : a.t === "c" ? "call" : "raise");
/** Actions by kind, for answering without sizes: [{kind, all: [indices], i: the size the solver likes best}] */
export function byKind(d) {
  const out = [];
  d.acts.forEach((a, i) => {
    const k = kindOf(a);
    const g = out.find((x) => x.kind === k);
    g ? g.all.push(i) : out.push({ kind: k, all: [i] });
  });
  for (const g of out) g.i = g.all.reduce((x, y) => (d.freq[y] > d.freq[x] || (d.freq[y] === d.freq[x] && d.ev && d.ev[y] > d.ev[x]) ? y : x));
  return out;
}

/**
 * Does the chart contradict itself at class k? True when this hand mostly folds while one with a worse kicker (or the same
 * ranks offsuit) mostly plays, or the other way round, at least a quarter of the time apart. Aces are let off where the low
 * ones make straights. It is what self-play leaves behind in rare lines, and nothing to teach: such an answer is called
 * uncertain, never explained, and not dealt in practice. Returns the hand it contradicts, or null. Where every hand was measured by itself
 * (`measured`, close-opens.js) neighbours prove nothing.
 */
export function outOfOrder(pf, k, gap = 0.25) {
  if (pf.standard) return null; // it is the standard: neighbours are no reason to doubt it
  if (pf.measured && (pf.measured[k] || !pf.acts.some((a) => a.t === "c"))) return null; // the big blind's list has gaps, that of the opens has none
  const f = pf.acts.findIndex((a) => a.t === "f");
  if (f < 0 || !pf.grid[k]) return null;
  const [r, c] = [Math.floor(k / 13), k % 13];
  const [hi, lo] = [Math.max(r, c), Math.min(r, c)];
  const ok = (j) => pf.grid[j] && (pf.seats[pf.seat].reach[j] || 0) >= 0.1;
  const plays = (j) => 1 - pf.grid[j][f];
  const me = plays(k);
  const wrong = (j, worse) => ok(j) && (worse ? me < 0.5 && plays(j) >= 0.5 && plays(j) - me >= gap : me >= 0.5 && plays(j) < 0.5 && me - plays(j) >= gap);
  if (r !== c && wrong(c * 13 + r, r > c)) return c * 13 + r;
  for (let far = 1; far < 13; far++) for (const x of [lo - far, lo + far]) {
    if (x < 0 || x >= (r === c ? 13 : hi)) continue;
    if (r !== c && hi === 12 && (x <= 3 || lo <= 3)) continue; // an ace with a five or lower makes straights
    const j = r === c ? x * 14 : r > c ? hi * 13 + x : x * 13 + hi;
    if (wrong(j, x < lo)) return j;
  }
  return null;
}

/**
 * How far a whole chart is out of order, 0 to 1: how much more often the solver plays a hand of the same kind with a
 * worse kicker, on average over the range. Charts that were trained well are at 0.01 to 0.05. Lines that training seldom
 * reached, such as an open with four callers, have an answer for every hand and are at 0.15 and more: noise as a whole,
 * though few hands are flatly `outOfOrder`. Above ROUGH nobody is graded by them. Measured on the charts of December 2026.
 */
export const ROUGH = 0.1;
const rough = new WeakMap();
export function disorder(pf) {
  if (!rough.has(pf)) {
    const reach = pf.seats[pf.seat].reach;
    const f = pf.acts.findIndex((a) => a.t === "f");
    const ok = (k) => pf.grid[k] && reach[k] >= 0.1;
    let [all, gaps] = [0, 0];
    if (f >= 0) pf.grid.forEach((q, k) => {
      if (!ok(k)) return;
      const w = reach[k] * classSize(k);
      all += w;
      const [r, c] = [Math.floor(k / 13), k % 13];
      const [hi, lo] = [Math.max(r, c), Math.min(r, c)];
      if (hi === 12 && lo < 12) return; // low aces make straights
      let gap = 0;
      for (let x = 0; x < lo; x++) {
        const j = r === c ? x * 14 : r > c ? hi * 13 + x : x * 13 + hi;
        if (ok(j)) gap = Math.max(gap, q[f] - pf.grid[j][f]);
      }
      gaps += w * gap;
    });
    rough.set(pf, all ? gaps / all : 0);
  }
  return rough.get(pf);
}

/** The kind of action the solver takes most, then its commonest size. */
export function mainOf(d) {
  const share = {};
  d.acts.forEach((a, i) => (share[kindOf(a)] = (share[kindOf(a)] || 0) + d.freq[i]));
  const k = Object.keys(share).reduce((a, b) => (share[b] > share[a] ? b : a));
  return d.acts.reduce((m, a, i) => (kindOf(a) === k && (m < 0 || d.freq[i] > d.freq[m]) ? i : m), -1);
}

/**
 * The plays to name beside a wrong answer `i`: the solver's main one, and the best of any other kind that it makes often and
 * that would have been graded right. "Better: fold" is untrue by half where it raises the hand as often.
 * Where the main play comes from a more exact check than the chart, a 3-bet that this check left out is not named beside it.
 */
export function betterThan(d, i, { simple = false } = {}) {
  const main = mainOf(d);
  const out = [main];
  const words = d.freq.words || (!d.street && inWords(d).words);
  for (const g of byKind(d)) {
    if (g.kind === kindOf(d.acts[main]) || (simple && g.all.includes(i))) continue;
    const j = g.all.filter((x) => x !== i && d.freq[x] >= 0.15 && words?.[x] !== UNCHECKED).sort((a, b) => d.freq[b] - d.freq[a])[0];
    const x = j !== undefined && !d.marks && grade(d, j);
    if (x && x.score === 100 && counts(x)) out.push(j);
  }
  return out;
}

/** Values before the flop come from playing the hand out many times: gaps up to about this many big blinds are not told apart. */
export const TELL = 0.06;
/**
 * After the flop: the solver takes one action most often, and another comes out ahead in the same solution by more than it can
 * be off. `i` is what the player did, which the text under an answer compares with (because.js).
 */
export function noisy(d, i) {
  if (!d.street || !d.ev || !d.acts || d.limits) return false;
  const top = mainOf(d);
  const stake = Math.max(1, d.toCall > 0 && d.seats ? price(d).win : d.pot);
  const tell = reach(d) * stake;
  const kind = kindOf(d.acts[top]);
  let alt = i;
  if (!d.acts[i] || kindOf(d.acts[i]) === kind) {
    if (d.acts[i] && i !== top && d.ev[top] - d.ev[i] > tell) return false; // another size of the right idea
    alt = d.ev.reduce((m, e, j) => (kindOf(d.acts[j]) !== kind && (m < 0 || e > d.ev[m]) ? j : m), -1);
  }
  return alt >= 0 && d.ev[top] - d.ev[alt] < -2 * tell;
}
/**
 * With several players (`limits`): an action of another kind that cannot be told from this answer, or -1. An answer that loses more
 * than its limit is wrong for certain, so it has none. A play whose cost is open (`d.open`, SELDOM in multiway-lib.js) is no rival of another one.
 */
export function rival(d, i) {
  const best = Math.max(...d.ev);
  const near = (j) => best - d.ev[j] <= d.limits[j] + 1e-6; // values are rounded: the line of grade()
  if (!d.acts[i] || !near(i)) return -1;
  return d.ev.reduce((m, e, j) => (kindOf(d.acts[j]) !== kindOf(d.acts[i]) && near(j) && !d.open?.includes(j) && (m < 0 || e > d.ev[m]) ? j : m), -1);
}
/**
 * After the flop with two players: a line the solver seldom takes. An action below this share of the range that takes it is hardly
 * worked out, and neither is what follows, so the answers after it are not graded. Measured on 1281 decisions against finer solves
 * (a mistake that costs under 1% of the pot, or a good answer that costs over 2.5%): with the rarest action on the way under 2%,
 * 10 to 11% of the marks were wrong, from 2 to 5% 4 to 7%, from 5 to 10% 1 to 3%, above that 1 to 2%. Solving longer does not
 * cure it, nor does solving again from the decision itself: who holds what after such an action is not settled by the solution.
 * THE rule for Practice, Play, own hands, Study and the tutor.
 */
export const RARE = 0.05;
/** `d.view.rare` is the smallest share on the way there (tree.js, playbot.js), `d.rough` a rare step that the tree no longer knows (drills.js). */
export const offLine = (d) => !!d.street && !d.limits && (!!d.rough || d.view?.rare < RARE);
export const RARE_SAYS = "The solver seldom takes the line that led here, so it has hardly worked out what follows. Take this answer as uncertain.";
/**
 * After a line the solver seldom takes, one thing can be sure all the same: that the last call of the river is right, or wrong, against
 * a fold. Null, or {wrong, right, equity, edge, need}: the choice that is wrong, the one better than it, how often the hand wins against the
 * range the solution has here, and against the worst range it could be mistaken for.
 *
 * What is in doubt after such a line is who holds what. The price of the call is not, and nothing is played after it. So:
 *   - The other player has done nothing seldom. Else their whole range is a guess: of the calls that looked eight times better than the
 *     price asks for, some were losing by another solution that is as exact.
 *   - Of the hands that speak for the play called right only one in MISSING is there, and of those against it as many as before the first seldom
 *     action, as if none of them had ever done anything else since. The price has to settle it even then.
 * Measured with two solutions of the same flops: see CONTRACT.md. Never on a flop or turn, where even an all-in call would need the cards to come.
 */
const MISSING = 3;
const priced = new WeakMap();
export function byPrice(d) {
  const v = d.view;
  if (isHint(d) || isLate(d) || !offLine(d) || d.street !== 3 || d.proxy || !d.ev || !(d.toCall > 0) || !d.seats || !v?.then || !v.seldom || d.hero?.cards?.length !== 2) return null;
  const me = combo(...d.hero.cards);
  if (!priced.has(v)) priced.set(v, new Map());
  const known = priced.get(v);
  if (!known.has(me)) known.set(me, settle(d, v));
  return known.get(me);
}
function settle(d, v) {
  const foe = 1 - v.player;
  // `trail`: steps from before this tree began.
  if (v.seldom[foe] < RARE || d.trail?.some((x) => x.a && x.p === foe && x.mix < RARE)) return null;
  if (d.trail?.some((x) => x.a && x.mix < RARE) && !(v.rare < RARE)) return null;
  const [f, c] = ["f", "c"].map((t) => d.acts.findIndex((a) => a.t === t));
  if (f < 0 || c < 0) return null;
  const mine = strength([...d.hero.cards, ...d.board]);
  // [worse, better], a tie half and half: now, and before the doubt began.
  const [now, then] = [[0, 0], [0, 0]];
  COMBOS.forEach((x, k) => {
    const [a, b] = [v.reach[foe][k] || 0, v.then[foe][k] || 0];
    if (!(a > 0 || b > 0) || x.some((y) => d.board.includes(y) || d.hero.cards.includes(y))) return;
    const s = strength([...x, ...d.board]);
    const worse = s < mine ? 1 : s > mine ? 0 : 0.5;
    now[0] += a * worse, now[1] += a * (1 - worse);
    then[0] += b * worse, then[1] += b * (1 - worse);
  });
  if (!(now[0] + now[1] > 0)) return null;
  const { need } = price(d);
  const equity = now[0] / (now[0] + now[1]);
  const [low, high] = [now[0] / MISSING / (now[0] / MISSING + then[1]), then[0] / (then[0] + now[1] / MISSING)];
  const out = low > need && d.ev[c] > d.ev[f] ? { wrong: f, right: c, equity, edge: low, need } : high < need && d.ev[c] < d.ev[f] ? { wrong: c, right: f, equity, edge: high, need } : null;
  return out && kindOf(d.acts[mainOf(d)]) !== kindOf(d.acts[out.wrong]) ? out : null;
}
/** Which choices byPrice() settles. The right one only where there is no raise that could be better still. */
const settles = (d, i) => { const s = byPrice(d); return !!s && (i === s.wrong || (i === s.right && d.acts.length === 2)); };
/**
 * Is the answer itself in doubt? The words under it then say so, and grade() must not say anything else. After the flop:
 * a line the solver seldom takes (offLine), but for a call that the price settles (byPrice). Before the flop: a hand out of order with its neighbours, a chart that is rough as a
 * whole, values that contradict the chart, or `d.unsure`, which
 * weigh() in preflop-why.js finds out before the player answers (it needs other seats' charts or equity).
 */
export function doubtful(d, i, raw = false) {
  if (!d.street && tsolverPre()) { const x = standing(d); return !x?.at.graded || !x.at.mark(x.k, kindOf(d.acts[i ?? mainOf(d)]), ownValue(d), !!d.acts[i ?? mainOf(d)].allin).v; }
  if (d.marks) return !d.marks.includes(i);
  if (!raw && (isLate(d) || openVote(d, i ?? mainOf(d)))) return true;
  if (isHint(d) || isShut(d) || isSeveral(d) || aloneOf(d)) return true;
  if (!d.street && Array.isArray(d.line) && otherSize(d.line, d.seats?.length, d.stackSize ?? 100) !== null) return true; // a raise of a size nobody checked, also before weigh() has said so
  if (d.unsure || d.view?.simple || d.view?.ungraded) return true; // from a flop solved with too few sizes (menu.js)
  if (offLine(d)) return !settles(d, i);
  if (turnDoubt(d)) return true;
  if (agreed(d)) return noisy(d, i) || unagreed(d, i ?? mainOf(d));
  if (Array.isArray(d.un)) return d.un.includes(i); // a packed spot (tutor-spotcard.js) brings the answer along
  if (d.street) return d.limits && d.ev && d.acts ? rival(d, i) >= 0 : noisy(d, i);
  const pf = d.view;
  if (!pf?.grid || !pf.seats?.[pf.seat]?.reach || !d.hero?.cards) return false;
  if (outOfOrder(pf, classOf(...d.hero.cards)) !== null || disorder(pf) > ROUGH) return true;
  if (!d.ev || d.sure) return false; // d.sure: exact equity against the price backs the chart, whatever the values say
  const kind = kindOf(d.acts[mainOf(d)]);
  const best = (own) => Math.max(...d.ev.filter((_, j) => (kindOf(d.acts[j]) === kind) === own));
  return best(true) - best(false) < -2 * TELL;
}

/**
 * An all-in on a river for more than DEEP times the pot, two players. The solver may make it at any depth (tree.js), but whether it is right there
 * hangs on ranges nobody knows that exactly: of 171 rivers, 12% of the hands it was called right for lost 2.5% of the pot or more by other ranges that are as
 * good, and 31% of the plays that were wrong only because of it were not (bot/eval/deep-allin.md). So one called right is uncertain, one called wrong
 * is graded, and every other play is held against the best of the others. Study shows it like any other play.
 */
export const DEEP = 2.5;
export function deepOnes(d) {
  if (Array.isArray(d.deep)) return d.deep; // a packed spot (tutor-spotcard.js) brings them along
  if (d.street !== 3 || d.limits || !d.ev || !d.acts) return [];
  const most = Math.max(0, ...(d.seats || []).map((s) => s?.bet || 0));
  return d.acts.map((_, i) => i).filter((i) => d.acts[i].allin && isAggro(d.acts[i]) && d.acts[i].to - most > DEEP * (d.pot + (d.toCall || 0)));
}
const shareOf = (d, l) => l.reduce((n, i) => n + d.freq[i], 0);
/** The decision without its deep all-ins, for grading the others: what they had goes to the best of the others. `kept`: it stays with the same kind of play, for the words. */
function others(d, deep, kept) {
  const rest = d.acts.map((_, i) => i).filter((i) => !deep.includes(i));
  const own = kept ? rest.filter((i) => isAggro(d.acts[i])) : [];
  if (!rest.length || (kept && !own.length)) return d;
  const to = own.length ? own.reduce((a, b) => (d.freq[b] > d.freq[a] ? b : a)) : rest.reduce((a, b) => (d.ev[b] > d.ev[a] ? b : a));
  const low = Math.min(...rest.map((i) => d.ev[i]));
  return { ...d, deep: [], freq: d.freq.map((f, i) => (deep.includes(i) ? 0 : i === to ? f + shareOf(d, deep) : f)), ev: d.ev.map((e, i) => (deep.includes(i) ? Math.min(e, low) : e)) };
}
/** The same where that all-in is left out of the grade of play `i`, or null: what is best among the plays that count, for the words. */
export function gradedOthers(d, i) {
  const deep = deepOnes(d);
  return deep.length && !deep.includes(i) && !isHint(d) && !offLine(d) && !d.proxy && shareOf(d, deep) >= 0.15 && !grade(d, i).deep && counts(grade(d, i)) ? others(d, deep) : null;
}
/** Where the solver goes all-in so deep often enough to be told, or the choice is that all-in and has no grade for it: what there is to say of it. Else "". */
export function deepSay(d, i) {
  const deep = deepOnes(d);
  if (!deep.length || isHint(d) || offLine(d) || d.proxy) return "";
  const often = shareOf(d, deep) >= 0.15;
  const g = grade(d, i);
  if (deep.includes(i)) return !g.deep ? "" : `${d.freq[i] >= 0.05 ? "The solver goes all-in here too, for more than two and a half pots." : "The solver hardly ever makes this all-in, though it comes out about as good as its own play. It is for more than two and a half pots."} Whether that is right depends on hands that nobody knows exactly, so it does not count either way.`;
  if (!often) return "";
  const big = "The solver often goes all-in here, for more than two and a half pots. That is not settled, so leaving it out does not count against you.";
  if (g.anySize) return `${big} ${d.acts[i].t === "b" ? "Betting" : "Raising"} is right, and which of the smaller sizes is best cannot be told.`;
  if (g.deep || !counts(g)) return `${big} Your play is not graded either.`;
  const rest = others(d, deep);
  const top = d.acts.map((_, k) => k).filter((k) => !deep.includes(k)).reduce((a, b) => (rest.ev[b] > rest.ev[a] ? b : a));
  const name = (k) => (isAggro(d.acts[k]) ? "" : { fold: "Folding", check: "Checking", call: "Calling" }[kindOf(d.acts[k])]) || (d.acts[k].t === "b" ? "Betting" : "Raising");
  const same = kindOf(d.acts[top]) === kindOf(d.acts[i]);
  if (g.score === 100) return `${big} Among the other plays yours is a good one.`;
  return `${big} ${same ? "Another size" : name(top)} is still better than what you did.`;
}
/** The decision the words under a choice go by: without a deep all-in that is made too seldom to be told. */
export function fair(d, i) {
  const deep = deepOnes(d);
  return deep.length && !deep.includes(i) && !isHint(d) ? others(d, deep, true) : d;
}

/**
 * Grade the action at index i. With EVs the loss in bb decides; without them, how often the
 * solver takes the action. An action the solver mixes in is never called wrong, and neither is a loss
 * smaller than the solution can tell (see margin). `close: true` when another choice is worth as much.
 * With `simple` only the kind of action counts, not the size. Where the solver read a raise as another size
 * (`d.lean`, see sizeDoubt in engine.js), straying to the side the real size asks for is no mistake. Where the answer itself
 * is in doubt there is no grade but "unsure", and neither is there for a loss smaller than the solution can be off (`near`), or for a
 * choice first in that would be graded wrong only because the chart seldom makes it, where the hand was measured to be close or too roughly to say (`tied`).
 * Before the flop a play that our own measured value has more than 0.05 bb behind is not right because the chart makes it: no grade, `behind` names the other play.
 * Nor is one right that the chart does not make: no grade either, `unplayed`.
 * With `d.marks` (the three-way flops that passed a test of their own, `marked` in multiway-lib.js) a play in it is a mistake at no exact price, and any other has no grade: `open`, never right.
 * Where one play first in was measured to be clearly better, the other is graded by the value it gives up (openOf in close-opens.js).
 */
/** `opt.raw`: what our own solution alone says, also in a part without grades: to choose a hand worth asking about there (drills.js), and for the lessons, whose few hands are far from close. Never for an answer in Practice, Play or Study. */
export function grade(d, i, opt = {}) {
  if (!d.street && tsolverPre()) return byStandard(d, i);
  if (!opt.raw && byVerdict(d)) {
    // Our own grade of the kind of play, where the verdict says the same: it only ever takes grades away.
    const g = gradeAll(d, i, { ...opt, simple: true });
    return d.av || !counts(g) || voted(d, i) === (right(g) ? 1 : -1) ? g : { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, split: true };
  }
  const g = gradeAll(d, i, opt);
  if (d.again && !counts(g)) return { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, again: true };
  return opt.simple || g.late || !(d.street > 1) || !d.ev || d.limits || d.marks || d.multi || g.deep || !isAggro(d.acts[i]) || sizesLike(d, i).length < 2 ? g : bySize(d, i, g, opt.raw);
}
/**
 * Before the flop, by TSolver's chart (tsolver.js has the rule). Kinds of play, never a size. No price: the chart has none, and what our own pots say is told for a small slip alone.
 * `also`: another play is right as well. `gap`: why there is no verdict (mark() in tsolver.js).
 */
function byStandard(d, i) {
  const none = { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score };
  const x = standing(d);
  if (!x?.at.graded) return { ...none, ...(isSeveral(d) ? { several: true } : { alone: aloneOf(d) || "chart" }) };
  const kind = kindOf(d.acts[i]);
  const own = ownValue(d);
  const m = x.at.mark(x.k, kind, own, !!d.acts[i].allin);
  if (!m.v) return { ...none, gap: m.why };
  if (m.v < 0) return m.slip === undefined ? { grade: "mistake", loss: null, share: null, score: GRADES.mistake.score } : { grade: "slip", slip: true, loss: m.slip, share: m.slip / 5, score: GRADES.slip.score };
  const also = x.at.kinds.some((y) => y !== kind && x.at.mark(x.k, y, own).v > 0);
  return { grade: x.at.favourite(x.k) === kind ? "best" : "good", loss: null, share: null, score: 100, ...(also && { also, close: true }) };
}
/** Whether to bet, and how much: where the kind of play is right, a size of it is judged only by the rule that was tested for sizes. Elsewhere it is neither right nor wrong (`anySize`), but for the size the solver takes most. `wrongSize`: the grade is about the size alone, the play was right. */
function bySize(d, i, g, raw) {
  const play = gradeAll(d, i, { simple: true, raw });
  if (!right(play)) {
    if (counts(play) || !counts(g) || g.score === 100) return g;
    // Whether to bet is in doubt: this bet is still wrong where the check or call alone beats it by enough, and never for what another size earns.
    const rest = Math.max(...d.ev.filter((_, j) => kindOf(d.acts[j]) !== kindOf(d.acts[i])));
    return rest - d.ev[i] >= wrongLine(d, i) * Math.max(1, d.toCall > 0 && d.seats ? price(d).win : d.pot) ? g : play;
  }
  const open = { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, anySize: true };
  const deep = deepOnes(d); // an all-in of many pots is set aside here as well
  const usual = !deep.includes(i) && d.freq[i] >= Math.max(...sizesLike(d, i).filter((j) => !deep.includes(j)).map((j) => d.freq[j])) - 1e-6;
  if (usual && counts(g) && g.score === 100) return g;
  const { mark } = lateSize(d, i, raw);
  // The play is right with another size, but this one earns less than no bet at all: that is not called right. Where a turn's rule calls the size wrong, that says it.
  const other = Math.max(...d.ev.filter((_, j) => kindOf(d.acts[j]) !== kindOf(d.acts[i])));
  if (mark === "unsure" && !deep.includes(i) && other - d.ev[i] > margin(d) * Math.max(1, d.toCall > 0 && d.seats ? price(d).win : d.pot)) {
    const { anySize, ...none } = open;
    return { ...none, under: d.acts[i].t === "b" ? "bet" : "raise" };
  }
  return mark === "wrong" ? (counts(g) && g.score < 100 ? { ...g, wrongSize: true } : open) : mark === "fine" ? (counts(g) && g.score === 100 ? g : play) : d.street === 2 && !counts(g) && g.near !== undefined ? g : open;
}
const sizesLike = (d, i) => (d.acts?.[i] && isAggro(d.acts[i]) ? d.acts.map((_, j) => j).filter((j) => d.acts[j].t === d.acts[i].t).sort((a, b) => d.acts[a].to - d.acts[b].to) : []);
const NO_SIZE = Object.freeze({ mark: "unsure", best: null, loss: null });
const right = (g) => counts(g) && g.score === 100;
/**
 * Turns. Plan, limits and counts: bot/eval/SIZE-LATE.md. For bets where betting is right; a raise has no size mark, nor has a bet where betting itself is wrong or in doubt.
 *   wrong    the hand picks the size less than 15% of the time and it loses at least LATE_SIZE.wrong of the pot against the hand's best size
 *   fine     the best size, where every other one loses at least LATE_SIZE.clear; also a size that the hand picks for a quarter of its bets
 *   unsure   the rest, which is most answers: with more sizes to choose from another one can be a little better
 * Rivers have no size mark: the rule for them failed its one judgement (right with these ranges, too often wrong with those of a finer turn). Do not switch it on without new spots.
 * An all-in for more than two and a half pots (deepOnes) is never fine and never the best size. `never`: nobody in the range makes this size, so that it is not made is sure, but not what it costs.
 */
export const LATE_SIZE = Object.freeze({ 2: Object.freeze({ wrong: 0.04, clear: 0.015, often: 0.25 }) });
export function lateSize(d, i, raw = false) {
  const line = LATE_SIZE[d.street];
  if ((!raw && byVerdict(d)) || !line || !d.ev || d.acts?.[i]?.t !== "b" || !right(grade(d, i, { simple: true, raw }))) return NO_SIZE;
  const all = sizesLike(d, i);
  const deep = deepOnes(d);
  const own = all.filter((j) => !deep.includes(j));
  if (all.length < 2 || !own.length) return NO_SIZE;
  const best = own.reduce((x, y) => (d.ev[y] > d.ev[x] ? y : x));
  const behind = (j) => (d.ev[best] - d.ev[j]) / Math.max(1, d.pot);
  const loss = Math.max(0, d.ev[best] - d.ev[i]);
  if (d.freq[i] < 0.15 && behind(i) >= Math.max(line.wrong, margin(d))) return { mark: "wrong", best, loss, ...(d.view?.mix?.[i] < 0.001 && { never: true }) };
  if (!own.includes(i)) return NO_SIZE;
  const clear = i === best && own.length > 1 && own.every((j) => j === i || behind(j) >= line.clear);
  return clear || (d.freq[i] >= 0.15 && d.freq[i] >= line.often * sum(all.map((j) => d.freq[j]))) ? { mark: "fine", best, loss } : NO_SIZE;
}
function gradeAll(d, i, opt = {}) {
  // Without sizes a bet is marked only if every size of it is.
  if (d.marks) return d.acts.every((a, j) => (opt.simple ? kindOf(a) !== kindOf(d.acts[i]) : j !== i) || d.marks.includes(j)) ? { grade: "mistake", loss: null, share: null, score: GRADES.mistake.score } : { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, open: true };
  if (doubtful(d, i, opt.raw)) return { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, ...(isHint(d) ? { hint: true } : isShut(d) ? { shut: true } : isSeveral(d) ? { several: true } : aloneOf(d) ? { alone: aloneOf(d) } : !opt.raw && isLate(d) ? { late: true } : !offLine(d) && unagreed(d, i) ? { split: true } : turnDoubt(d) && !offLine(d) && { led: true }) };
  if (offLine(d)) {
    const s = byPrice(d);
    if (i === s.right) return { grade: "best", loss: 0, share: 0, score: GRADES.best.score };
    const loss = Math.max(0, d.ev[s.right] - d.ev[i]);
    const share = loss / Math.max(price(d).win, 1);
    const g = share < 0.025 ? "inaccuracy" : share < 0.08 ? "mistake" : "blunder";
    return { grade: g, loss, share, score: GRADES[g].score };
  }
  const deep = deepOnes(d);
  const none = { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, deep: true };
  if (deep.length) {
    if (deep.includes(i)) { const g = graded(d, i, opt); return g.score === 100 && counts(g) ? none : g; }
    const g = graded(others(d, deep), i, opt);
    if (g.score < 100 || !counts(g)) return g;
    const mine = opt.simple ? shareOf(d, d.acts.map((_, k) => k).filter((k) => !deep.includes(k) && kindOf(d.acts[k]) === kindOf(d.acts[i]))) : d.freq[i];
    if (shareOf(d, deep) >= 0.15 && mine < 0.15) return none; // right only because the all-in is set aside
    return g.grade === "best" && mine < shareOf(d, deep) ? { ...g, grade: "good" } : g;
  }
  const g = graded(d, i, opt);
  const tied = (g.score < 100 || unmeasured(d, i)) && tiedBy(d, i);
  if (tied) return { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, tied };
  // Before the flop the chart alone never makes a play right that our own measured value has behind another one (bot/eval/CALL-SOURCES.md).
  const behind = !d.street && counts(g) && g.score === 100 && outrun(d, i);
  if (behind) return { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, behind };
  // Nor is a play right that the chart does not make: that nothing tells it from the right one is no proof that it is as good.
  if (!d.street && counts(g) && g.score === 100 && unplayed(d, i)) return { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, unplayed: true };
  // A pot with a wider line of its own (OWN_DOUBT in multiway-lib.js): more doubt never makes a wrong play a good one, it only takes the mark away.
  if (d.usual && g.score === 100 && graded({ ...d, limits: d.usual }, i, opt).score < 100) return { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, near: g.loss };
  // Several players, a play without its size: as long as one size of it cannot be told from another play, the whole play cannot. Else a small bet that is clearly behind was "right"
  // because only the big one is near. `mixed`: gradeAnswer() in size-mark.js gives the size no grade either.
  if (opt.simple && d.limits && d.street && g.score === 100 && counts(g) && d.acts.some((a, j) => kindOf(a) === kindOf(d.acts[i]) && !d.open?.includes(j) && rival(d, j) >= 0)) return { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, mixed: true };
  const fold = d.acts?.[i]?.t === "f";
  if (g.score < 60 && ((d.lean === "tight" && fold) || (d.lean === "loose" && !fold))) return { ...g, grade: "inaccuracy", score: 60 };
  return g;
}
/** Is an answer close only because another size of the same play is worth as much? Whether to bet at all is clear then. `g` from grade(). */
export function closeSize(d, i, g) {
  if (!g.close || !d?.ev || !d.street) return false;
  const base = Math.max(d.toCall > 0 && d.seats ? price(d).win : d.pot, 1);
  const far = (j) => (Math.max(...d.ev) - d.ev[j]) / base >= (d.limits ? (d.limits[j] + 1e-6) / base : slight(d));
  return d.acts.every((a, j) => kindOf(a) === kindOf(d.acts[i]) || far(j));
}
function graded(d, i, { simple = false } = {}) {
  simple ||= roughSizes(d) || agreed(d);
  const first = i;
  let { freq, ev, limits, open } = d; // limits: multiway pots know for every action how far, in bb, its value can be trusted
  if (simple) {
    const groups = byKind(d);
    i = groups.findIndex((x) => x.all.includes(i));
    freq = groups.map((x) => sum(x.all.map((j) => d.freq[j])));
    const known = (x) => (d.open && x.all.some((j) => !d.open.includes(j)) ? x.all.filter((j) => !d.open.includes(j)) : x.all);
    ev = ev && groups.map((x) => Math.max(...known(x).map((j) => d.ev[j])));
    limits = limits && groups.map((x) => Math.max(...known(x).map((j) => d.limits[j])));
    open = d.open && groups.flatMap((x, k) => (x.all.every((j) => d.open.includes(j)) ? [k] : []));
  }
  const f = freq[i];
  const top = Math.max(...freq);
  if (ev) {
    const best = Math.max(...ev);
    const loss = Math.max(0, best - ev[i]);
    // Preflop pots are tiny next to what is at stake, so mistakes there are measured against 5 bb at least.
    // The part of a bet above the player's stack is not at stake for them.
    const base = Math.max(d.toCall > 0 && d.seats ? price(d).win : d.pot, d.street ? 1 : 5);
    const share = loss / base;
    const tell = (k) => (limits ? (limits[k] + 1e-6) / base : margin(d));
    const m = tell(i);
    // Behind, but by less than the solution can be off: neither right nor wrong. `near` is what it comes out behind.
    const line = limits ? m : Math.max(m, openLine(d, first));
    if (f < Math.min(0.15, top - 1e-6) && share < line && share >= slight(simple ? { ...d, freq } : d, i)) return { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, near: loss, ...(!limits && byRanges(d, share, first) && { ranges: d.street > 1 ? "late" : d.view?.lead > 0 ? "lead" : true }) };
    let g = f >= top - 1e-6 ? "best" : f >= 0.15 || share < m ? "good" : share < Math.max(0.025, 2 * m) ? "inaccuracy" : share < Math.max(0.08, 3 * m) ? "mistake" : "blunder";
    if (g === "best" && share > Math.max(0.01, m)) g = "good";
    if (d.street === 3 && !limits && GRADES[g].score === 100 && thinRight(d.freq, d.acts, first)) return { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, thin: true };
    // Several players: a play whose every size loses more than that size can be off is never right, however often the solver takes it. The group goes by its widest limit, which alone let it pass.
    if (limits && GRADES[g].score === 100) {
      const mine = d.acts.map((_, j) => j).filter((j) => (simple ? kindOf(d.acts[j]) === kindOf(d.acts[first]) : j === first) && !d.open?.includes(j));
      const top = Math.max(...d.ev);
      if (mine.length && mine.every((j) => top - d.ev[j] > d.limits[j] + 1e-6)) return { grade: "unsure", loss: null, share: null, score: GRADES.unsure.score, near: loss };
    }
    const same = (k) => (limits ? tell(k) : slight(d));
    const close = GRADES[g].score === 100 && !(agreed(d) && !d.acts.some((a, j) => kindOf(a) !== kindOf(d.acts[first]) && voted(d, j) === 1)) && share < same(i) && ev.filter((x, k) => (k === i || !open?.includes(k)) && (best - x) / base < same(k)).length > 1;
    return { grade: g, loss, share, score: GRADES[g].score, ...(close && { close }) };
  }
  // First in, where the hand was measured: that decides and not how often the chart does it. The lines are those above.
  const o = openOf(d);
  const role = o && roleOf(o, d.acts[first]);
  if (role === "best" && !(o.how === "even" || o.how === "rough")) return { grade: "best", loss: null, share: null, score: GRADES.best.score };
  if (role && o.how === "clear") {
    const { g, share } = lost(d, o);
    // A raise of another size than the measured one: how much it loses nobody knows.
    return d.opened ? { grade: g === "blunder" ? "mistake" : g, loss: null, share: null, score: GRADES[g === "blunder" ? "mistake" : g].score } : { grade: g, loss: Math.abs(o.value), share, score: GRADES[g].score };
  }
  let g = f >= top - 1e-6 ? "best" : f >= 0.15 ? "good" : f >= 0.04 ? "inaccuracy" : "mistake"; // how often says nothing about cost, so never a blunder
  // Where the answers were also played out one by one, that decides between a close choice and a mistake (defend.js).
  const known = judged(d, first);
  if (known && !role && g !== "best") g = known.fine ? "good" : known.loss <= 2 * known.slack ? "inaccuracy" : "mistake";
  // A 3-bet the chart seldom makes: a mistake where solved pots put it behind by more than they can be off, good where they put it ahead, else nobody can say (closeness()).
  // The size of it is only roughly known, so there is no price and no blunder.
  const seldom = threeBetOf(d, first);
  if (seldom) g = seldom.wrong ? mild(lost(d, { value: seldom.trail }).g) : seldom.good ? "good" : "inaccuracy";
  // A hand the chart 3-bets, where the call was measured: a fold gives up that call at least, whatever the 3-bet is worth.
  const up = !o && d.acts?.[first]?.t === "f" ? recordOf(d) : null;
  if (up?.mark === "call") { const x = lost(d, up).g; if (worse(x, g) > 0) g = mild(x); }
  const close = f >= 0.15 && GRADES[g].score === 100 && freq.filter((x) => x >= 0.15).length > 1;
  return { grade: g, loss: null, share: null, score: GRADES[g].score, ...(close && { close }) };
}

const mild = (g) => (g === "blunder" ? "mistake" : g);
/** What the side of a record that was measured to be worse gives up. */
function lost(d, o) {
  const share = Math.abs(o.value) / Math.max(d.pot, 5);
  const m = margin(d);
  return { share, g: o.weak || share < Math.max(0.025, 2 * m) ? "inaccuracy" : share < Math.max(0.08, 3 * m) ? "mistake" : "blunder" };
}

/** The actions that are fine as far as can be told, where every answer was also played out (defend.js). */
export const fineOf = (d) => d.acts.map((_, j) => j).filter((j) => judged(d, j)?.fine && !unplayed(d, j));
/** What a pot is called by the number of raises. After a limp the second raise is no 3-bet: the first one opened nothing. */
export const potName = (raises, limped) => (limped && raises > 1 ? (raises === 2 ? "re-raised pot" : `pot raised ${raises === 3 ? "three" : raises === 4 ? "four" : raises} times`) : ["limped pot", "raised pot", "3-bet pot", "4-bet pot"][raises] || "5-bet pot");

/** Compact record of an answer, as kept in a session document. `sm` marks an answer given without a size. */
/** Does its solution come from a street that was solved ahead (late-ready.js), or follow from one? 1, or whose charts it is from if not ours. Kept with an answer: replay() fetches that street again and solves none of its own. */
export const aheadOf = (d) => d.view?.charts || (d.tree?.given?.size && d.steps?.some((s, i) => typeof s === "string" && d.tree.given.has(d.steps.slice(0, i + 1).join("."))) ? 1 : undefined);
export function attempt(d, i, extra = {}) {
  const g = grade(d, i, { simple: extra.sm });
  return {
    t: Date.now(), k: d.key, d: d.drill, s: d.street, c: d.hero.cards, b: d.board, p: d.seats[d.hero.seat].name,
    a: i, acts: d.acts.map((a) => a.t + (a.to ?? "") + (a.allin ? "!" : "")), f: d.freq.map((x) => Math.round(x * 100)), e: d.ev && d.ev.map((x) => Math.round(x * 100) / 100),
    g: g.grade, l: g.loss === null ? null : Math.round(g.loss * 1000) / 1000, pot: d.pot, n: d.title,
    ...(d.street && margin(d) > 0.005 && { ac: Math.round(margin(d) * 1e4) / 1e4 }), ...(d.street > 0 && !d.limits && { off: Math.round(reached(d) * 1e4) / 1e4 }), ...(g.close && { cl: 1 }), ...(isHint(d) && { hint: 1 }), ...(byVerdict(d) && !isLate(d) && { av: 1 }), ...(d.street === 3 && d.limits && /^mw\|[^~]*$/.test(d.key) && { rv: RIVERS }), ...(d.opened && { opened: d.opened }), ...(d.hard !== undefined && { hd: d.hard }), ...(d.worth && { fi: fineOf(d) }), ...(d.step && { st: d.step }), ...(d.odd && { od: 1 }), ...(aheadOf(d) && { sa: aheadOf(d) }), ...openKept(d, i, g), ...(d.street && d.toCall > 0 && { tc: Math.round(d.toCall * 100) / 100 }), ...extra,
  };
}
/** What a stored answer says where the play was right and nobody can tell which size is best (size-mark.js). "unsure" alone counts for nothing, then and later. */
export const openKept = (d, i, g) => (g.anySize ? { sz: "u", pg: grade(d, i, { simple: true }).grade } : {});
export const readAct = (s) => ({ t: s[0], to: s.length > 1 ? parseFloat(s.slice(1)) : undefined, allin: s.endsWith("!") });

/**
 * The price of a call: {win, need}. `win` is what a caller can win. That is less than the pot when somebody bet more
 * than the caller has left: the part above their stack is not theirs to win. `need` is the equity that breaks even.
 * Works on anything with `pot`, `toCall`, `seats` ({stack, bet}) and `hero.seat`.
 */
export function price(d) {
  const most = d.seats[d.hero.seat].bet + d.toCall;
  const win = d.pot - sum(d.seats.map((s) => Math.max(0, (s.bet || 0) - most)));
  return { win, need: d.toCall > 0 ? d.toCall / (win + d.toCall) : 0 };
}

/** Overall frequency of each action across a preflop grid, weighted by the player's range. */
export function preflopMix(pf, reach = pf.seats[pf.seat].reach) {
  const mix = pf.acts.map(() => 0);
  let tot = 0;
  // First in, a few rows of the grid name a play and are no share (close-opens.js): the untouched chart is what can be counted.
  (pf.chart || pf.grid).forEach((q, k) => {
    if (!q) return;
    const r = Math.floor(k / 13);
    const c = k % 13;
    const w = reach[k] * (r === c ? 6 : r > c ? 4 : 12);
    tot += w;
    q.forEach((x, i) => (mix[i] += w * x));
  });
  return { mix: mix.map((x) => x / (tot || 1)), combos: tot };
}
export { combo, sum };
