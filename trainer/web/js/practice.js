// Practice: pick a drill, then answer spot after spot with the solver's view of each choice.
import { CHART_SAY, lateFrom, byChart, onChart } from "./tsolver.js";
import { h, fill, bb, day, feel, felt, pct, signed, sum, toast, troubleSay, uid } from "./util.js";
import { without } from "./join.js";
import { CLASS, classOf, className, combo, name, pretty } from "./cards.js";
import { headingOf, never } from "./honest.js";
import { loadBB, openRaise, threeBetOf, unmeasured } from "./bb-exact.js";
import { certainty, checked, tiedBy } from "./close-opens.js";
import { AGAIN, RARE_SAYS, GRADES, STREETS, actColor, actSay, attempt, betterThan, byKind, closeSize, counts, doubtful, grade, isAggro, kindOf, labelOf, mainOf, offLine, margin, wrongLine, markOf as gradeMark, preflopMix, price, readPreKey, toneOf as tone, seatsOf, tieSay, unsureSay, slight, roughSizes, sizeless as noSizes } from "./model.js";
import { card, gather, glide, pokerTable as tableOf, stepTable, tableTop, toldActs } from "./table.js";
import { motif, ring } from "./motif.js";
import { readyList } from "./late-ready.js";
import { mixFill, preflopCells, rangeGrid, markOf } from "./grid.js";
import { SCREENS, go, icon } from "./app.js";
import { pages } from "./pages.js";
import * as store from "./store.js";
import { setSetting, settings } from "./settings.js";
import { textOf, unit } from "./setup.js";
import { figures, isBeginner, narrow, simple as sizeless, within } from "./beginner.js";
import { worded } from "./beginner-words.js";
import { explainWords, stepPanel, stepWatch } from "./beginner-view.js";
import { NEW_FOR, seatsSay } from "./seat-names.js";
import { activity, analyse, averaged, evOf, evOfRun, flatten } from "./leaks.js";
import { dealsAgain, noLonger } from "./guessed-answers.js";
import { recountNote } from "./recount.js";
import { turnParts } from "./why-parts.js";
import { quickOnes, stillSolving } from "./study-line.js";
import { ALIKE, DRILLS, bigReady, cardId, choose, coming, customDrill, drill, fetched, flops, isSure, tableNow, isWide, leadUp, listsIn, noFlops, offer, onHandFor, playOn, profile, rangeEquity, rangeSpot, rangeSummary, relive, replay, sigOfAnswer, similar, turnName, stock, sureOf, sureSays, tuned, validateSpec, withAnswer } from "./drills.js";
import { dealWhole, wholeFrom } from "./whole-hand.js";
import { goesOn, lessonOf, lowGame, storyOf } from "./hand-line.js";
import { JUDGEMENT, isLive } from "./low-stakes.js";
import { blinds } from "./table-money.js";
import { boardName as ranksOf, pairDrill } from "./flop-pairs.js";
import { betPairDrill } from "./bet-pairs.js";
import { turnCards, turnLine } from "./turn-cards.js";
import { MOST, handSum, oneThing, plan as planDay, roomFor } from "./daily.js";
import { focus, nextUp } from "./next.js";
import { begin as beginWarm, rest as warmRest, tick as tickWarm, warmLeft, warmPlan } from "./warmup.js";
import { current as playingLive } from "./notes.js";
import { questionOf, record } from "./range-questions.js";
import { sameQuestion } from "./flop-pool.js";
import { inOrder, nextCard, putOff } from "./review-cards.js";
import { CHOICES, HARDNESS, canHard, choice, endlessMix, fits, hardness, notHard, suits } from "./mix.js";
import { hardSay, lookOf } from "./habits.js";
import { threeSum } from "./three-sum.js";
import { SHARE as TWO, flopQuestion } from "./two-flop.js";
import { partFor, whichHad, whichQuestion } from "./which-hand.js";
import { lately, turnSay } from "./pre-sheet.js";
import { holding } from "./multiway-lib.js";
import { whoIsIn } from "./multiway-read.js";
import { hint, why as reasonsOf } from "./why.js";
import { SPOTS, layout } from "./retest.js";
import { foldsBySeat, habitOf, habitSay, leanIn, leanOf, leanSay, leanWord, seatsSum } from "./lean.js";
import { gradeAnswer, gradeStored, playOnly, sizeKept, wrongSize } from "./size-mark.js";
import { fold } from "./study-fold.js";
import { sizeReason, sizeRows, sizesOffer } from "./size-view.js";
import { focusOn, testView } from "./retest-view.js";
import { dropOpen, earlier as answersBefore, keepOpen, openQuestion, openRun, whole } from "./practice-open.js";
import { inFull, pace, playout, withAmount } from "./playout.js";
import { SURE, lateShut, lateCharts, onlySure, lateBack, lateGraded } from "./trust.js";
import { MARK_SAY, NO_MARK } from "./how-exact.js";
import { hasRanges } from "./range-spots.js";
import { rangeTimes } from "./range-progress.js";
import { coming as charts, onComing, preflop } from "./engine.js";
import { notHere, tellCharts, waitShape } from "./waiting.js";
import { acting, bigNow, looseNow, pickSeats, preOpt, wantedSeats } from "./seats.js";
import { followed, planBehind, runSay, spotOf } from "./playbook.js";
import { skillRow, tests as skillTests, SKILL_SHUT, skillShut } from "./skill-card.js";
import { chooser, lookAt, openAt } from "./chooser.js";
import { challengeRow, dailyRow } from "./challenge-card.js";
import { lookUpNow, planLink, planNote } from "./playbook-link.js";

const RUN_MAX = 100; // answers per stored session document
const AHEAD = 3; // decisions kept ready
const GEAR = "M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5";
const BOOK = "M6.5 3.5H18a1 1 0 011 1v15a1 1 0 01-1 1H6.5A1.5 1.5 0 015 19V5a1.5 1.5 0 011.5-1.5zM5 17.5h14M9 8h6M9 11.5h4";
const STAR = "M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z";

// Amounts are written in the player's own unit, big blinds or money.
const actLabel = (a, o) => unit().act(a, o);
/** The writer for the shares after an answer: a new player reads what a size is counted in. */
const own = () => (isBeginner() ? { ...unit(), act: unit().full } : unit());
const pokerTable = (d, o) => tableOf(d, { num: unit().num, places: true, ...o });

const SHEET = "(max-width:760px),(max-width:980px) and (max-height:500px)"; // where css/phone.css applies

let coaching = null; // the tutor under the answer on screen
let thinking = null; // the verdict on the player's reason beside it
const hush = () => (coaching?.stop(), thinking?.stop(), (coaching = thinking = null));
/**
 * The words under an answer, the tutor and the look back (coach.js, think.js) bring a third of all the code with them, and nobody needs them before the first answer. So they are asked for once a hand
 * is on the table: on a slow line that hand comes the sooner.
 */
let words = null;
let bringing = null;
const bringWords = () => (bringing ??= Promise.all([import("./coach.js"), import("./think.js")]).then(([a, b]) => (words = { ...a, ...b }), (e) => { bringing = null; throw e; }));
/** A panel of theirs, {el, stop}: at once if they are here, else its place, which it takes when they are. `make(words)` may give null. `say`: what stands there meanwhile. */
function panel(make, say) {
  if (words) return make(words);
  let real = null;
  let off = false;
  const el = h("div.co");
  const go = () => {
    fill(el, say && h("p.soft", { role: "status" }, say));
    bringWords().then((w) => {
      if (off) return;
      real = make(w);
      real?.el ? el.replaceWith(real.el) : el.remove();
    }, () => off || fill(el, say && h("p.soft", { role: "alert" }, "The reasons did not arrive. Check your connection. "), say && btn(".small", "Try again", go)));
  };
  go();
  return { el, stop: () => ((off = true), real?.stop()) };
}
const btn = (cls, text, onclick, extra = {}) => h("button.btn" + cls, { type: "button", onclick, ...extra }, text);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const lower = (s) => s[0].toLowerCase() + s.slice(1);
const potOf = (d) => (d.street ? d.pot : undefined);
/** The same drill with the spots the solver is less sure of. */
const wider = (d) => (d.custom ? customDrill(d.spec, d.id.slice(7), { everything: true }) : d.wider?.() || d);
/** The drills there are, with the one that deals the same hand on two flops. */
const drillBy = (id) => (id === "flop-pairs" ? pairDrill() : id === "bet-pairs" ? betPairDrill() : drill(id));
const nameOf = (id) => (id === "flop-pairs" ? "Same hand, other flop" : id === "bet-pairs" ? "Same hand, bigger bet" : id === "full-hand" ? "Full hands" : id === "ranges" ? "Whole ranges" : id === "which-hand" ? "Which is the better call" : drill(id)?.name || "Other hands");
/** The choices on the buttons: every size, or without sizes one per kind of action. `i` is the action behind each. */
function choices(d) {
  if (d.howMuch) return d.howMuch.map((i) => ({ a: d.acts[i], i, text: unit().full(d.acts[i], { pot: potOf(d) }) })); // the drill "How much?": the bet is given
  if (!sizeless()) return d.acts.map((a, i) => ({ a, i, text: unit().full(a, { pot: potOf(d) }) }));
  return byKind(d).map((g) => ({ a: d.acts[g.i], i: g.i, all: g.all, text: g.kind !== "raise" ? actLabel(d.acts[g.i]) : g.all.every((j) => d.acts[j].allin) ? "All-in" : d.acts[g.i].t === "b" ? "Bet" : "Raise" }));
}

/** One-of-many buttons. */
function seg(opts, value, onPick, label) {
  const el = h("div.seg", { role: "group", "aria-label": label }, opts.map(([v, t]) => h("button", { type: "button", "aria-pressed": String(v === value), onclick: (e) => {
    [...el.children].forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
    onPick(v);
  } }, t)));
  return el;
}

/* ---------- missed spots ---------- */

/** Missed spots, without those on streets that are not graded any more. Those from pots the solver is not sure of are kept, but wait until it is or the player asks for all. */
const saved = () => store.all("cards").filter((c) => c.attempt?.k && !noLonger(c.attempt));
const cards = () => saved().filter((c) => !onlySure() || isSure(c.attempt));
/** A missed hand facing a 3-bet is counted only once it is known which of those were measured (mayDeal in bb-exact.js): null where there is none or that is here, else resolves when it is. */
let measured = false;
const measuring = () => (measured || !onlySure() || !saved().some((c) => /^pf/.test(c.attempt.k) && readPreKey(c.attempt.k).line.filter((t) => /^[ra]/.test(t)).length > 1) ? null : loadBB().then(() => void (measured = true)));
/** Why there is nothing to review: no misses at all, or only some that wait. */
const noReview = () => ((n) => (n && !measuring() ? `${n === 1 ? "One missed spot waits" : `${n} missed spots wait`}: our answers there are rougher. To review ${n === 1 ? "it" : "them"}, turn on Every kind of spot in Settings.` : ""))(saved().length);
/** Missed ideas whose time has come, the most useful first (review-cards.js). `found`: what analyse() said, if it is at hand. */
const dueCards = (found) => inOrder(cards().filter((c) => (c.due || 0) <= Date.now()), Date.now(), found);
/** Keep a missed idea for later, or move a known one along. */
function remember(d, a, score) {
  const id = d.card || cardId(a);
  const { card: c, say } = nextCard(store.get("cards", id), a, score);
  if (say === "learned") store.remove("cards", id);
  else if (say) store.put("cards", id, c);
  return say;
}

/** The same for an answer that was not graded. */
function wait(d) {
  const c = d.card && putOff(store.get("cards", d.card));
  if (c) store.put("cards", d.card, c);
}
/**
 * What a run without a mistake says about itself. `graded`: how many answers were, `open`: whether some were not, because they were too close
 * to call or the solver is unsure there. Only what was graded was right.
 */
const flawless = (graded, open) => (!graded ? "None of these answers could be graded, so they say nothing about your play yet." : open ? "No graded answer was wrong." : "Every answer was one the solver plays.");


/* ---------- keeping spots ready ---------- */

/** The latest boards, those of the days before too, the last one last, so that none comes back while others rest longer (unseen() in drills.js). Read again after a pause: another device may have added some. */
const PAUSE = 60 * 60000;
const BOARDS = 300;
let sat = null; // {boards, t}
function boards() {
  if (!sat || Date.now() - sat.t > PAUSE) sat = { boards: store.all("sessions").flatMap((x) => x.hands || []).filter((a) => a.b?.length > 2).sort((a, b) => a.t - b.t).slice(-BOARDS).map((a) => boardName(a.b)), t: Date.now() };
  return sat.boards;
}
const boardName = (b) => b.slice(0, 3).map(name).join("");
const sawBoard = (d) => ((b) => b?.length > 2 && (boards().push(boardName(b)), (sat.t = Date.now()), b.length > 3 && turnsHad().add(turnName(b.map(name).join("")))))((d.d || d).board);
/** The flops with a turn of the last turn and river questions, in any suits: the same two streets come again only when nothing else is left (playTo() in drills.js). */
const TURNS = 1500;
let had = null;
const turnsHad = () => (had ??= new Set(store.all("sessions").flatMap((x) => x.hands || []).filter((a) => a.b?.length > 3 && !/^mw/.test(a.k)).sort((a, b) => a.t - b.t).slice(-TURNS).map((a) => turnName(a.b.map(name).join("")))));

/** The hard hands of the last weeks, by the names dealing goes by. */
const hardSeen = () => store.all("sessions").flatMap((s) => (s.hands || []).filter((a) => a.hc && a.t > Date.now() - 30 * 864e5)).sort((a, b) => a.t - b.t).map(sigOfAnswer).filter(Boolean);
/** The hands before the flop of the last two weeks, the longest ago first: each rests until others like it have had their turn (rested() in drills.js). */
const preHad = () => [...lately(store.all("sessions").flatMap((s) => (s.hands || []).filter((a) => !a.s && a.t > Date.now() - 14 * 864e5)).sort((a, b) => a.t - b.t).map(sigOfAnswer).filter(Boolean))];
/** Makes decisions ahead of time. `source(opt, {hurry})` returns a promise of one, or null when there are no more. */
class Feed {
  constructor(source, rescue, ahead) {
    Object.assign(this, { source, rescue, ahead, ready: [], waiting: [], busy: false, fails: 0, done: false, error: null, abort: new AbortController() });
    this.avoid = hardness() === "hard" ? hardSeen() : [];
    this.before = preHad();
    this.pump();
  }
  opt(hurry) {
    return { avoid: lately(this.avoid), before: this.before, flops: boards(), turns: turnsHad(), signal: this.abort.signal, fast: hurry, ...(this.back && { back: true }) }; // `back`: the player goes through the hard hands once more
  }
  take(d) {
    if (this.fits && !this.fits(d)) return; // the player has chosen something else meanwhile
    bringWords().catch(() => {}); // there is a hand: now the words for its answer
    if (d.view) turnParts(d); // where a turn play's gain comes from is asked while the turn is still in the solver
    this.avoid.push(d.sig);
    if (this.avoid.length > (hardness() === "hard" ? 4000 : this.keep || 60)) this.avoid.shift(); // hard hands are few, and one that comes again is easy
    sawBoard(d);
    this.fails = 0;
    this.error = null;
    const w = this.waiting.shift();
    w ? w.res(d) : this.ready.push(d);
  }
  async pump() {
    if (this.busy || this.done || this.abort.signal.aborted) return;
    if (this.ready.length >= AHEAD) return this.idle();
    this.busy = true;
    try {
      const d = await this.source(this.opt(this.ready.length < 2), { hurry: !this.ready.length });
      if (d) this.take(d);
      else this.done = true;
    } catch (e) {
      this.error = e;
      this.fails++;
    }
    this.busy = false;
    if (this.fails >= 3 || this.done || this.error?.spent) return this.waiting.splice(0).forEach((w) => (this.done ? w.res(null) : w.rej(this.error)));
    if (this.fails) await new Promise((r) => setTimeout(r, 200));
    this.pump();
  }
  /** With enough spots ready, solve flops for later. `ahead(signal)` resolves to false when there are plenty. */
  async idle() {
    if (this.idling || !this.ahead) return;
    this.idling = true;
    try {
      while (!this.abort.signal.aborted && (await this.ahead(this.abort.signal)));
    } catch { /* the next spot tries again */ }
    this.idling = false;
  }
  next() {
    const d = this.ready.shift();
    if (d) {
      this.pump();
      return Promise.resolve(d);
    }
    if (this.done) return Promise.resolve(null);
    // It has just been looked for behind the last hands, and nothing is left: said at once, not after the same search again.
    if (this.error?.spent && !this.busy) return Promise.reject(this.error);
    const p = new Promise((res, rej) => this.waiting.push({ res, rej }));
    this.fails = 0;
    this.pump();
    // Something is still being solved: deal a spot that needs no solving in the meantime.
    this.rescue?.(this.opt(true), () => this.waiting.length > 0).then((x) => {
      // A spot of a fixed plan is kept for later when it is no longer needed now.
      if (x && (this.waiting.length || x.item) && !this.abort.signal.aborted) this.take(x);
    }, () => {});
    return p;
  }
  /** Spots with two players that are still waiting were dealt at another table: let them go. Those of a fixed plan stay. */
  redeal() {
    this.error = null;
    this.ready = this.ready.filter((d) => d.multi || d.item || d.card || d.kind === "question");
    this.pump();
  }
  /** The player wants other spots from now on: `fits(d)` says which of those that are ready may stay. */
  refit() {
    this.error = null;
    this.ready = this.ready.filter((d) => this.fits(d));
    this.pump();
  }
  stop() {
    this.abort.abort();
  }
}

/** The endless adaptive mix (mix.js). */
function mixFeed() {
  const mix = endlessMix({ due: dueCards });
  const feed = new Feed(mix.source, mix.rescue, mix.ahead);
  return Object.assign(feed, { mix, fits: (d) => fits(d.street) && suits(d), keep: isBeginner() ? 60 : 200 });
}
/** What Endless deals. */
const streetsSeg = (after) => seg(CHOICES, choice(), (v) => (setSetting("endless", v), after?.()), "Spots in Endless");
/** How hard the hands are, for Endless and the drills that can choose. */
const hardSeg = (after) => seg(HARDNESS, hardness(), (v) => (setSetting("hardness", v), after?.()), "How hard the hands are");
const HARD_SAY = "Most are hands that simple rules get wrong. The rest look the same, but there the plain play is right. They have a score of their own and do not lower your others.";
const hardRow = (after) => h("div.pr-seatrow.pr-which.pr-hardrow", h("span", h("b", "How hard"), h("small", "For Endless and drills. Hard deals hands that simple rules get wrong, and look-alikes.")), hardSeg(after));
function drillFeed(d) {
  let pr = profile(store.all("sessions"));
  let n = 0;
  const hard = () => canHard(d) && hardness() === "hard";
  const none = () => hardness() === "hard" && notHard(d);
  const feed = new Feed(async (opt) => {
    if (none()) throw Object.assign(new Error(none()), { spent: true, none: true });
    if (++n % 12 === 0) pr = profile(store.all("sessions"));
    const deal = () => d.make({ ...opt, ...tuned(pr, d), pos: undefined, ...(hard() && { hard: true }) });
    // Drills with few hard hands compare two hands now and then, and go on with that when the hands have run out (which-hand.js).
    const more = hard() && (partFor(d.id) || (!isBeginner() && !narrow() && TWO[d.id] && { share: TWO[d.id] }));
    if (!more) return deal();
    const ask = () => (d.street ? flopQuestion(d, opt) : whichQuestion({ ...opt, avoid: [...opt.avoid, ...whichHad(store.all("sessions"))], part: more.part })).then((q) => q && Object.assign(q, { picked: true }));
    return (Math.random() < more.share && (await ask())) || deal().catch(async (e) => {
      const q = e.spent && (await ask());
      if (!q) throw e;
      return q;
    });
  }, d.street && !d.own ? async (opt, waiting) => {
    if (hard()) return null; // nothing but hard ones
    if (d.spec?.study?.line) return null; // one line and one kind of card, chosen in Study: another decision would not be what was asked for
    // Give the drill itself a moment first; only a real wait is worth filling with something else.
    await new Promise((r) => setTimeout(r, 1200));
    // Who has chosen one decision of the river came for that one: a few seconds of waiting are better than a hand before the flop.
    if (d.quick || d.picks || d.ready) await new Promise((r) => setTimeout(r, d.picks ? 18800 : 4800));
    return waiting() ? leadUp(d).make(opt) : null;
  } : null, (signal) => stock(d, { signal }));
  return Object.assign(feed, { keep: d.own || isBeginner() ? 60 : 200, fits: (x) => !none() && (!canHard(d) || !!x.picked === hard()) });
}
/** Today's plan, one spot after another. Whatever is ready goes first, the rest is prepared behind it. */
function dailyFeed(todo) {
  const pr = profile(store.all("sessions"));
  const left = [...todo];
  let now = null; // what is being prepared
  let beside = null; // what was dealt while that took long
  // The plan was made when the day began: what Endless has dealt since counts too (MOST in daily.js). A missed hand that was promised for this run is not in the plan and comes all the same.
  const room = (id) => roomFor(id, store.all("sessions"));
  const began = Object.fromEntries(Object.keys(MOST).map((id) => [id, room(id)]));
  const had = {};
  const full = (id) => !!MOST[id] && !narrow() && Math.min(room(id), began[id] - (had[id] || 0)) <= 0;
  /** Counted from when it is begun: where the first one takes long, a second is dealt beside it. */
  const counted = async (id, make) => {
    had[id] = (had[id] || 0) + 1;
    const d = await make().catch((e) => (had[id]--, Promise.reject(e)));
    if (!d) had[id]--;
    return d;
  };
  const get = async (it, opt) => {
    const step = narrow();
    if (it.t === "ask" && !step) return ask1(opt).then((q) => Object.assign(q, { item: it }));
    if (it.t === "card" && !full(it.id)) {
      await measuring();
      const c = store.get("cards", it.card);
      const d = c && !noLonger(c.attempt) && (!onlySure() || isSure(c.attempt)) && (await counted(it.id, () => similar(c.attempt, { ...opt, week: true }).catch(() => null)));
      if (opt.signal.aborted) return null;
      if (d) return Object.assign(d, { card: it.card, again: true, item: it });
    }
    // A plan made earlier today may still name a drill that is no longer dealt.
    const own = drill(it.id);
    const d = own && own.available !== false && (!onlySure() || SURE.has(own.id)) && (!step || step.drills.includes(own.id)) && !full(own.id) ? own : pickOf(within(DRILLS.filter((x) => !x.street === !(own?.street && canPost()) && !full(x.id)), step));
    return Object.assign(await counted(d.id, () => d.make({ ...opt, ...tuned(pr, d), wide: false })), { item: it });
  };
  const ready = (it) => it.t === "ask" || (it.t === "card" ? !store.get("cards", it.card)?.attempt.s : !drill(it.id)?.street || drill(it.id).quick || drill(it.id).ready);
  const take = (hurry) => {
    const i = hurry ? left.findIndex(ready) : 0;
    return left.splice(Math.max(0, i), 1)[0];
  };
  const feed = new Feed(async (opt, { hurry }) => {
    if (!left.length && beside) {
      // The last one is on its way by the other road: not finished before it has arrived.
      await beside.catch(() => {});
      await new Promise((r) => setTimeout(r));
    }
    if (!left.length) return null;
    const it = (now = take(hurry));
    try {
      return await get(it, opt);
    } catch (e) {
      left.push(it.t === "drill" && drill(it.id)?.street ? { t: "drill", id: "bb-defend" } : it); // a flop that would not solve
      throw e;
    }
  }, async (opt, waiting) => {
    const i = left.findIndex(ready);
    if (i >= 0) {
      const [it] = left.splice(i, 1);
      return (beside = get(it, opt).catch((e) => (left.push(it), Promise.reject(e))));
    }
    // Only spots that need a solve are left. If that takes long, a decision that leads to such a flop fills the wait, on top of the plan.
    await new Promise((r) => setTimeout(r, 5000));
    return waiting() ? leadUp(drill(now?.id)?.street ? drill(now.id) : drill("cbet-ip")).make({ ...opt, wide: false }) : null;
  }, (signal) => {
    const d = left.map((x) => drill(x.id)).find((x) => x?.street && !x.quick && !x.ready);
    return d ? stock(d, { signal, wide: false }, 1) : false;
  });
  /**
   * A place in the plan for one more spot of a drill: that of a new spot of the same drill, else of the drill with the most new spots still to come. Those that are ready count too, or there
   * would be none for the last hands. null: only missed ideas and questions are left.
   */
  feed.place = (id) => {
    const isNew = (x) => x?.t === "drill";
    const more = [...left, ...feed.ready.map((d) => d.item)].filter(isNew).map((x) => x.id);
    const from = more.includes(id) ? id : more.sort((a, b) => more.filter((x) => x === b).length - more.filter((x) => x === a).length)[0];
    const i = left.findIndex((x) => isNew(x) && x.id === from);
    if (i >= 0) return left.splice(i, 1)[0];
    const j = feed.ready.findIndex((d) => isNew(d.item) && d.item.id === from);
    return j < 0 ? null : feed.ready.splice(j, 1)[0].item;
  };
  return feed;
}
/** A re-test (retest.js): spots of one kind that tell the most, from its drills in turn. One that cannot be dealt is left out. `done`: how many were answered before the app was closed. */
function retestFeed(id, done = 0) {
  const { drills, order: all, wants } = layout(id);
  const order = all.slice(done);
  const from = drills.map((x) => drill(x)).filter((d) => d && d.available !== false);
  let i = 0;
  let misses = 0;
  return new Feed(async (opt) => {
    while (i < order.length && from.length) {
      const d = from[(i + misses) % from.length];
      const made = await d.make({ ...opt, level: 2, wide: false, tells: wants(order[i]) }).catch((e) => {
        if (opt.signal?.aborted || e.newer) throw e;
        return null;
      });
      if (made) return i++, (misses = 0), made;
      if (++misses > 2 * from.length) i++, (misses = 0);
    }
    return null;
  });
}
/** A re-test that was cut short a moment ago, by a phone that ended the app or by a slip: it goes on where it was. */
const cutShort = ({ id, at }) => store.all("sessions").filter((s) => s.mode === "retest" && s.focus === id && s.since === at && s.hands?.length && s.hands.length < SPOTS && Date.now() - s.hands.at(-1).t < 30 * 60000).sort((a, b) => b.start - a.start)[0];
const canPost = () => DRILLS.some((x) => x.street);
const pickOf = (l) => l[Math.floor(Math.random() * l.length)];
/** A question about whole ranges. Not every spot has a good one, so a few are looked at. */
async function ask1(opt = {}, type) {
  for (let i = 0; i < 12; i++) {
    const q = questionOf(await rangeSpot({ ...opt, wide: false }), { type });
    if (q) return q;
    if (opt.signal?.aborted) break;
  }
  return questionOf(await rangeSpot({ ...opt, wide: false }), { type: "often" });
}
const rangeFeed = () => new Feed((opt) => ask1(opt), null, (signal) => stock(DRILLS.find((d) => d.id === "cbet-ip"), { signal, wide: false }, 4));
const whichFeed = () => Object.assign(new Feed(async (opt) => {
  const q = await whichQuestion(opt);
  if (!q) throw Object.assign(new Error("These questions could not be loaded. Check the connection and try again."), { spent: true });
  return q;
}), { keep: 400 });
function reviewFeed(open) {
  const list = dueCards();
  const todo = list.length ? list : cards().sort((a, b) => b.attempt.t - a.attempt.t).slice(0, 20);
  let i = 0;
  return new Feed(async (opt) => {
    while (i < todo.length) {
      const c = todo[i++];
      if (c.id === open) continue; // it is on the table already
      // Mostly the same idea in new clothes, now and then the very hand.
      const d = await (Math.random() < 0.8 ? similar(c.attempt, opt) : replay(c.attempt, { background: true, signal: opt.signal })).catch(() => null);
      if (opt.signal.aborted) return null;
      // The app is no longer sure of its own answer there: nothing to learn from it, so the card goes.
      if (d && doubtful(d, mainOf(d))) {
        if (d.key === c.attempt.k && String(d.hero.cards) === String(c.attempt.c)) store.remove("cards", c.id);
        continue;
      }
      if (d) return Object.assign(d, { card: c.id });
    }
    return null;
  });
}

/* ---------- a stored run of answers ---------- */

class Run {
  constructor(drillId, mode, about) {
    Object.assign(this, { drill: drillId, mode, about, // of a re-test: {id, at} of the weakness
      id: uid(), start: Date.now(), hands: [], all: [], asks: [], asked: [], streak: 0 });
  }
  save() {
    store.put("sessions", this.id, { start: this.start, drill: this.drill, mode: this.mode, hands: this.hands, ...(this.about && { focus: this.about.id, since: this.about.at }), ...(this.asks.length && { asks: this.asks }) });
  }
  /** A question about ranges: kept with the run, but it is not a hand, so it does not count in the averages of hands. */
  answered(q, i, ms) {
    const e = { q, i, right: q.ok.includes(i), t: record(q, i, ms) };
    this.asked.push(e);
    this.asks.push(e.t);
    this.streak = e.right ? this.streak + 1 : 0;
    this.save();
    return e;
  }
  /** A turn or river keeps 1 to 3 MB of its solution, which a long run piled up. What can still be opened keeps it: the last hands, the worst and those with a reason given. */
  lighten() {
    const worst = new Set(this.all.filter((e) => e.g.score < 100).sort((a, b) => a.g.score - b.g.score || (b.g.loss || 0) - (a.g.loss || 0)).slice(0, 30));
    for (const e of this.all.slice(0, -20)) if (e.d.tree && !e.think && !worst.has(e)) Object.assign(e.d, { tree: null }), (e.light = true);
  }
  add(d, i, extra) {
    const g = gradeAnswer(d, i, { simple: extra?.sm });
    const a = attempt(d, i, { ...extra, ...sizeKept(d, i, g) });
    const e = { d, i, a, g };
    this.all.push(e);
    if (this.all.length % 10 === 0) this.lighten();
    if (scored(e)) this.streak = g.score === 100 ? this.streak + 1 : 0;
    if (!judged(e)) wait(d);
    // Where the solver itself is unsure, the answer says nothing about the player's habits.
    if (d.proxy || d.rough) return e;
    // The very hand again, right after it was missed: a second miss is remembered, but neither answer says how well the player plays.
    const known = wrongSize(g) ? GRADES[g.grade].score : g.score; // a wrong size comes back by what it costs, whatever the play was worth
    if (d.twice) return counts(g) && known < 60 && remember(d, a, known), e;
    if (this.hands.length >= RUN_MAX) Object.assign(this, { id: uid(), start: Date.now(), hands: [], asks: [] });
    this.hands.push(a);
    e.run = this.id;
    e.memory = counts(g) ? remember(d, a, known) : null;
    this.save();
    return e;
  }
  /** Keep the player's reason and what was found about it with the answer (think.js). */
  think(e, why) {
    const s = e.run && store.get("sessions", e.run);
    if (s) store.put("sessions", e.run, { ...s, hands: s.hands.map((x) => (x.t === e.a.t && x.k === e.a.k ? { ...x, why } : x)) });
    const h = this.hands.find((x) => x === e.a);
    e.a.why = why;
    if (h) h.why = why;
  }
  /** Star an answer, in whichever document it went to. */
  star(e) {
    e.a.star = !e.a.star || undefined;
    const s = store.get("sessions", e.run);
    if (s) store.put("sessions", e.run, { ...s, hands: s.hands.map((x) => (x.t === e.a.t && x.k === e.a.k ? { ...x, star: e.a.star } : x)) });
    const h = this.hands.find((x) => x === e.a);
    if (h) h.star = e.a.star;
    return !!e.a.star;
  }
  get score() {
    const l = this.all.filter(scored);
    return l.length ? Math.round(sum(l.map((e) => e.g.score)) / l.length) : null;
  }
  get lost() {
    return evOfRun(this.all.filter(judged)).evLost;
  }
}

/* ---------- pieces of the trainer ---------- */

const cap = (t) => t[0].toUpperCase() + t.slice(1);
const WIDE = "A rough guide: our solver may call too much here."; // not settled (seats.js); one line on a phone
/** Does an answer belong in the score of a run? Where only mistakes can be marked (`d.marks`), an average would hold nothing but mistakes. */
const scored = (e) => judged(e) && !e.d.marks; // nor one that is said not to count towards the progress
/** Does an answer say something about the player? Not where the solver was guessing. */
const judged = (e) => !e.d.rough && !e.d.proxy && counts(e.g);
/** An answer after the flop that a habit can be counted in: also one without a grade, as long as the solver's play is known. */
const countable = (e) => e.d.street > 0 && !e.old && !e.d.rough && !e.d.proxy;

/** The lines of a history for the screen. In money with exact amounts, so that a bet reads the same here as on the table and on the buttons; big blinds are rounded alike everywhere. */
const linesOf = (d) => (unit().money ? inFull(d) : d.history);
/** "You 3-bet. " or "BB 3-bet. ": who made the last raise before the flop, where that was a reraise. Else "". */
function reraised(d) {
  const at = d.history.findIndex((x) => /^Flop /.test(x));
  const xs = d.history.slice(0, Math.max(0, at)).map(step).filter(Boolean);
  const last = inWords(xs, d.seats[d.hero.seat].name, true).filter((x) => x.up).at(-1);
  const how = /^\d-bet/.exec(last?.says || "");
  return how ? `${last.who} ${how[0]}. ` : "";
}
/** The short story above the table: what happened on this street, or who raised before the flop. One line, also on a narrow phone. */
export function story(d) {
  const lines = linesOf(d);
  let from = lines.length;
  while (from > 0 && !/^(Flop|Turn|River) /.test(lines[from - 1])) from--;
  const now = lines.slice(from).filter((x) => !/ folds$/.test(x));
  if (now.length && !d.street) {
    // Limpers and callers after one another are told together.
    const said = [];
    for (const x of inWords(lines.map(step).filter(Boolean), d.seats[d.hero.seat].name, true)) {
      if (x.folds) continue;
      const last = said.at(-1);
      if (last?.says === x.says && !x.up && x.who !== "You") last.who.push(x.who);
      else said.push({ says: x.says, up: x.up, who: [x.who] });
    }
    return said.slice(-3).map((x) => (x.who.length > 1 ? `${x.who.slice(0, -1).join(", ")} and ${x.who.at(-1)} ${x.says.replace(/s$/, "")}` : `${x.who[0]} ${x.says}`)).join(", ");
  }
  // In a pot reraised before the flop, who did it comes first: all else follows from that. Then only the last play has room: the bets before it lie on the table.
  const big = d.street && reraised(d);
  if (now.length) return big + unit().text(now.slice(big ? -1 : -3).join(", "));
  if (d.street) return big + `${STREETS[d.street]}, you act first`;
  return lines.length ? "Folded to you" : "You act first";
}

function rangeView(d, { picked, who } = {}) {
  if (d.multi) return d.multi.panel();
  const v = d.view;
  const k = who ? picked : classOf(...d.hero.cards);
  const info = h("p.pr-cell.num", { "aria-live": "polite" });
  let cells;
  if (v.grid) cells = preflopCells(v, actLabel);
  else {
    // Average the exact hands of each class; the bar's height is how much of the class is still in range.
    const by = new Map();
    const n = new Map();
    CLASS.forEach((c) => n.set(c, (n.get(c) || 0) + 1));
    for (const [c, x] of v.hands) {
      const w = v.reach[v.player][c];
      const e = by.get(CLASS[c]) || { w: 0, q: v.acts.map(() => 0) };
      e.w += w;
      x.freq.forEach((y, i) => (e.q[i] += w * y));
      by.set(CLASS[c], e);
    }
    const top = Math.max(...[...by].map(([c, e]) => e.w / n.get(c)), 1e-9);
    cells = (c) => {
      const e = by.get(c);
      if (!e || e.w < 0.002) return null;
      const q = e.q.map((x) => x / e.w);
      return { fill: mixFill(q, v.acts), weight: Math.min(1, e.w / n.get(c) / top), title: v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${pct(q[i])}`).join(", ") };
    };
  }
  const say = (c) => {
    const x = c === null || c === undefined ? null : cells(c);
    info.textContent = c === null || c === undefined ? "" : `${className(c)}: ${x && x.weight ? x.title : "not in range here"}`;
  };
  const grid = rangeGrid({ cells, picked: k, onPick: say, onHover: (c) => say(c ?? k), label: who ? `${who}'s range here` : "Your range here" });
  say(k);
  return h("div.stackv", grid, info, h("div.pr-key", v.acts.map((a) => h("span", h("i", { "data-m": markOf(a), style: { background: actColor(a, v.acts) } }), actLabel(a, { pot: potOf(d) }))), h("span.pr-not", { title: "Folded or played another way earlier, or a card of it is on the board" }, h("i"), "Not in range here")));
}

/** How well a drill goes: the average score of its latest answers. A few spots are luck, so those stay grey. */
const mastery = (scores) => Math.round(sum(scores.slice(-150)) / Math.min(150, scores.length));
const skillTone = (x, n) => (n < 10 ? "soft" : x >= 85 ? "ok" : x >= 65 ? "warn" : "bad");

/** The action buttons with the solver's shares on them, for the dock under the table. */
function told(e) {
  const { d } = e;
  const ev = figures() && d.ev;
  const groups = e.a.sm && byKind(d);
  // The player's own tile says at once how good it was, and the solver's main choice is marked beside it when it was another one.
  const judged = (el) => {
    el.classList.add("g-" + tone(e.g));
    const all = [...el.children];
    const top = all.reduce((x, y) => (+y.style.getPropertyValue("--f") > +x.style.getPropertyValue("--f") ? y : x));
    // Where big mistakes are marked, that is what the tiles tell, and no play is called the best.
    if (d.marks) all.forEach((x, k) => {
      if (!(all.length < d.acts.length ? groups[k].all : [k]).every((j) => d.marks.includes(j))) return;
      x.classList.add("marked");
      x.setAttribute("aria-label", `${x.getAttribute("aria-label")}, marked as a big mistake`);
      x.append(h("small", "Mistake"));
    });
    else if (counts(e.g) && !e.g.close && e.g.score < 100 && !top.matches(".mine")) {
      top.classList.add("best");
      top.setAttribute("aria-label", `${byChart(d) ? "The chart" : "The solver"}'s main choice: ${top.getAttribute("aria-label")}`);
      top.append(h("em", "Best"));
    }
    return el;
  };
  if (!groups || groups.length === d.acts.length) return judged(toldActs(d.acts, d.freq, { own: own(), ev, pot: potOf(d), chosen: e.i }));
  const el = toldActs(groups.map((g) => d.acts[g.i]), groups.map((g) => sum(g.all.map((j) => d.freq[j]))), { own: own(), ev: ev && groups.map((g) => Math.max(...g.all.map((j) => d.ev[j]))), pot: potOf(d), chosen: groups.findIndex((g) => g.all.includes(e.i)) });
  // Answered without sizes, so none is named here; the text says which one the solver likes.
  groups.forEach((g, k) => {
    if (g.kind !== "raise") return;
    const word = d.acts[g.i].t === "b" ? "Bet" : "Raise";
    const t = el.children[k];
    const was = own().act(d.acts[g.i], { pot: potOf(d) });
    t.querySelector("span").textContent = word;
    t.setAttribute("aria-label", t.getAttribute("aria-label").replace(was, word));
  });
  return judged(el);
}

/** One line of a hand's story as {who, t, to, jam}, or null for a line that is not an action. */
function step(t) {
  const m = /^(\S+) (folds|checks|calls|bets|raises to)(?: (\S+?))?(, all-in)?$/.exec(t);
  return m && { who: m[1], t: { folds: "f", checks: "x", calls: "c", bets: "b", "raises to": "r" }[m[2]], to: m[3], jam: !!m[4] };
}
/** A street's actions in words: [{who, says, up}], neighbouring folds as one, the player as "You". */
function inWords(xs, me, pre) {
  const out = [];
  let raises = pre ? 1 : 0;
  for (const x of xs) {
    const you = x.who === me;
    const v = (a) => (you ? a : a + "s");
    if (x.t === "f") {
      const last = out.at(-1);
      if (last?.folds) last.folds.push(x.who);
      else out.push({ folds: [x.who] });
      continue;
    }
    let says;
    if (x.t === "x") says = v("check");
    else if (x.t === "c") says = pre && raises === 1 ? v("limp") : v("call");
    else {
      raises++;
      const how = x.t === "b" ? v("bet") : pre && raises > 2 ? `${raises}-${v("bet")} to` : pre && !out.some((y) => y.limp) ? `${v("open")} to` : `${v("raise")} to`;
      says = `${how} ${unit().chips(+x.to)}`;
    }
    if (x.jam) says += ", all-in";
    out.push({ who: you ? "You" : x.who, says, up: x.t === "b" || x.t === "r", limp: x.t === "c" && pre && raises === 1 });
  }
  for (const x of out) if (x.folds) Object.assign(x, { who: x.folds.length > 1 ? `${x.folds.slice(0, -1).join(", ")} and ${x.folds.at(-1)}` : x.folds[0], says: x.folds.length > 1 ? "fold" : "folds" });
  return out;
}
/** How the hand got here, in words: before the flop, then street by street. */
function way(d, plain) {
  const me = plain ? null : d.seats[d.hero.seat].name;
  const line = (x) => h("li", { class: `${x.folds ? "fold" : x.up ? "up" : ""} ${x.who === "You" ? "me" : ""}` }, h("b", x.who), " ", h("span", x.says));
  const turn = () => h("li.you", h("b", plain ? `${d.seats[d.hero.seat].name} to act` : "Your turn"));
  if (!d.street) return h("ol.pr-seats", inWords(linesOf(d).map(step).filter(Boolean), me, true).map(line), turn());
  const streets = [{ name: "Preflop", cards: "", xs: [] }];
  for (const t of linesOf(d)) {
    const m = /^(Flop|Turn|River) (.*)$/.exec(t);
    if (m) streets.push({ name: m[1], cards: m[2], xs: [] });
    else {
      const x = step(t);
      if (x) streets.at(-1).xs.push(x);
    }
  }
  return h("ol.pr-streets", streets.map((x, i) => h("li", h("h4", x.name), x.cards && h("span.pr-dealt", x.cards), i > 0 && h("span.cards.pr-wide", { "aria-hidden": "true" }, (i === 1 ? d.board.slice(0, 3) : d.board.slice(i + 1, i + 2)).map((c) => card(c, { small: true }))),
    h("ol", inWords(x.xs, me, i === 0).filter((y) => i > 0 || !y.folds).map(line), i === streets.length - 1 && turn()))));
}

/** At a table with bigger opens: how much tighter the solver opens from this seat when its raise is 4.2 bb. From the charts, or nothing. */
function bigOpen(d) {
  if (!settings().opens || d.line?.some((t) => t !== "f") || d.view?.raises || (d.stackSize || 100) < 100) return null;
  const el = h("p.soft.pr-exact");
  const opt = preOpt(d.stackSize, d.seats.length);
  Promise.all([preflop(d.line, opt), preflop(d.line, { ...opt, big: true })]).then(([a, b]) => {
    const raises = (pf) => sum(preflopMix(pf).mix.filter((_, i) => pf.acts[i].t === "r"));
    const to = (pf) => unit().chips(pf.acts.find((x) => x.t === "r").to);
    if (d.view.other && a.known && b.known) el.textContent = `This chart raises to ${to(b)}, close to your table, with ${pct(raises(b))} of all hands. When its raise is ${to(a)}, it raises ${pct(raises(a))}.`;
    else if (a.known && b.known) el.textContent = `This chart raises to ${to(a)}, with ${pct(raises(a))} of all hands. When its raise is ${to(b)}, closer to your table, it raises ${pct(raises(b))}.${a.acts.some((x) => x.t === "c") ? "" : " The hands it drops are the weakest ones."}`;
  }).catch(() => el.remove());
  return el;
}
/** What a choice is worth or costs, finely. */
const value2 = (x) => (unit().money ? unit().say(x) : `${x.toFixed(2)} bb`);
/** The same as a gain or a loss, with its sign. */
const gain = (x, d = 2) => (unit().money ? (x > 0 ? "+" : "") + unit().say(x) : `${signed(x, d)} bb`);
const sixSaid = {}; // the spots at which it was said that the table is smaller than the player's: one for each reason, for this visit
let skips = 0; // replays skipped by hand in a row
let allReasons = false; // whether every reason is open, for this visit
let studied = null; // the answer whose spot was opened in Study, with the run it belongs to: coming back shows it again. Or the summary of a run, kept as it stands: {run, t}
/** The very spot in Study, with every hand of both players. The practice left open waits (practice-open.js). */
async function inStudy(d) {
  const o = await import("./tutor-spot.js").then(async (m) => m.studyLink(await m.findSpot({ decision: d }, {}), d.hero?.cards?.length === 2 ? combo(...d.hero.cards) : null)).catch(() => null);
  if (o) studied = current?.answered?.() || current?.summary?.() || null, go("study", o);
  else toast("This spot cannot be opened in Study.");
}
/** Everything about one answer. The solver's shares are on the action tiles (`told`); under the verdict is room for words. `more` holds the buttons that only make sense while practising. */
function feedback(e, { onSimilar, onMatch, onStar, brief, lead, answers } = {}) {
  const { d, i, g } = e;
  const opt = settings();
  const simple = e.a.sm;
  const kinds = simple || roughSizes(d) || noSizes(d); // where the size is not reliable, the better play is named without one
  const groups = kinds ? byKind(d) : d.acts.map((_, j) => ({ all: [j], i: j }));
  const share = (x) => sum(x.all.map((j) => d.freq[j]));
  const mine = groups.find((x) => x.all.includes(i));
  const best = groups.reduce((x, y) => (share(y) > share(x) ? y : x));
  const top = best.i;
  const word = (x) => (kinds && isAggro(d.acts[x.i]) ? (d.acts[x.i].t === "b" ? "bet" : "raise") : lower(own().act(d.acts[x.i], { pot: potOf(d) })));
  // Another choice worth as much, as far as this solution can tell.
  const base = Math.max(d.pot, d.street ? 1 : 5);
  const value = (x) => Math.max(...x.all.map((j) => d.ev[j]));
  const rival = !g.close ? null : groups.filter((x) => x !== mine).sort((x, y) => (d.ev ? value(y) - value(x) : share(y) - share(x)))[0];
  // The share is that of betting or raising, whatever the size. Where a size was picked and the tiles show how that one does, the words say so.
  const does = kinds && !simple && isAggro(d.acts[i]) && share(mine) - d.freq[i] >= 0.01 ? `The solver ${d.acts[i].t === "b" ? "bets" : "raises"} ${pct(share(mine))} of the time, in several sizes` : `${byChart(d) ? "The chart" : "The solver"} does this ${pct(share(mine))} of the time`;
  // The play is right and its size has no verdict: then it is the play that is told of, and never that this size earns as much as another.
  const played = !kinds && g.size?.mark === "unsure" && sum(d.freq.filter((_, j) => kindOf(d.acts[j]) === kindOf(d.acts[i])));
  const open = played !== false && `The solver ${d.acts[i].t === "b" ? "bets" : "raises"} ${pct(played)} of the time${d.freq[i] < 0.5 * played ? ", mostly in another size" : ""}`;
  // Where sizes are not reliable the loss is that of the best size: the player's own can stand further back on its tile.
  const least = kinds && !simple && d.ev && g.loss > 0 && Math.max(...d.ev) - d.ev[i] >= g.loss + 0.02;
  const cost = d.marks ? (counts(g) ? MARK_SAY : NO_MARK) : open && counts(g) && !g.tied && !g.close ? open : checked(d.freq, i) && !g.tied && counts(g) ? certainty(d) : g.tied && (openRaise(d, i) || unmeasured(d, i) || threeBetOf(d, i)) ? "" /* the reason below says what was not measured */ : g.tied ? `${cap(tieSay(g))}. It does not count for or against you` : !counts(g) ? (g.near !== undefined ? `${g.near < 0.005 ? "A hair" : value2(g.near)} behind: does not count` : `${g.led || (g.again && reasonsOf(d, i, { simple }).plain?.text.includes(AGAIN)) ? "This" : unsureSay(g, value2)} does not count for or against you` /* the reason below begins with why */) : g.close ? (d.ev ? `${cap(word(mine))} and ${word(rival)} are worth about the same` : `${byChart(d) ? "The chart" : "The solver"} does both: ${word(mine)} ${pct(share(mine))}, ${word(rival)} ${pct(share(rival))}`)
    : g.loss === null ? g.score === 100 ? does
      : share(mine) < 0.005 ? `${cap(word(mine))} is almost never ${byChart(d) ? "the chart's" : "the solver's"} play` : `${cap(word(mine))} is ${byChart(d) ? "the chart's" : "the solver's"} play ${pct(share(mine))} of the time`
    : g.loss < 0.005 ? share(mine) < 0.3 ? "Worth as much as the solver's usual play" : does
    : g.score === 100 ? (g.share < slight(d) ? `Too close to matter: ${value2(g.loss)}` : (d.freq[i] >= 0.5 ? does : `${does}, worth ${value2(g.loss)} less`))
    : `Costs ${least ? "at least " : never(d.freq[i]) ? "about " : ""}${value2(g.loss)}${g.loss > d.pot ? "" : `, ${pct(g.loss / d.pot, g.loss / d.pot < 0.1 ? 1 : 0)} of the pot`}`;
  const label = headingOf(d, i, g);
  const sized = e.since || d.marks ? null : sizeRows(e, { amount: (a) => lower(own().act(a, { pot: potOf(d) })).replace(/^(?:bet|raise to) /, ""), value: value2 }); // play and size, each with its own verdict
  // For a new player the words below say why; what it costs is one plain amount, and how often the solver does it is on the tiles.
  const fresh = isBeginner();
  const cost1 = d.marks || !fresh || !counts(g) || g.tied || g.close ? cost : g.score === 100 ? "" : g.loss ? `Costs ${least ? "at least" : "about"} ${value2(g.loss)} on average` : "";
  const sizes = simple && !d.marks && !roughSizes(d) && best.all.length > 1 && isAggro(d.acts[top]) && share(best) > 0.1 ? `When it ${d.acts[top].t === "b" ? "bets" : "raises"}, the solver mostly ${d.acts[top].allin ? "goes all-in" : d.acts[top].t === "b" ? `bets ${actLabel(d.acts[top], { pot: d.pot }).slice(4)} of the pot` : `makes it ${unit().chips(d.acts[top].to)}`}.` : null;
  const talk = playOnly(d, i, g); // the words are about the play alone where the size is not called wrong or has its reason apart
  const marked = g.size?.mark || (d.street > 0 && isAggro(d.acts[i]) && counts(g) && g.score === 100 && !d.marks ? "unsure" : ""); // a right bet: then its words are for betting (rightBet in plain.js)
  hush();
  const coach = (coaching = panel((w) => w.coachPanel({ kind: "decision", decision: d, chosen: i, ...((simple || talk) && { sm: 1 }), ...(marked && { sized: marked }) }, { score: g.score, auto: !brief && !e.think?.text, onMatch }), "Thinking it through...")); // one question to Claude at a time
  thinking = e.think || Array.isArray(e.a.why?.r) ? panel((w) => w.verdictOf(e, { how: { simple: simple || talk }, save: e.keep })) : null;
  // Verdict, cost, the reason and the rule come first; the other reasons are one tap away, and stay open once asked for.
  const rest = h("button.btn.small.quiet.pr-rest", { type: "button", "aria-expanded": String(allReasons), onclick: () => {
    allReasons = !allReasons;
    lay();
  } });
  const lay = () => (out.classList.toggle("all", allReasons), rest.setAttribute("aria-expanded", String(allReasons)), (rest.textContent = allReasons ? "Fewer reasons" : "More reasons"));
  const tools = h("div.wrap.pr-tools");
  if (onSimilar) tools.append(btn(".small", "Similar spot", onSimilar));
  if (!fresh && !brief && SCREENS.study) tools.append(btn(".small.quiet.pr-study", "Open in Study", () => inStudy(d)));
  if (onStar) {
    const s = h("button.btn.small.quiet.pr-star", { type: "button", "aria-pressed": String(!!e.a.star), "aria-label": "Star this hand", title: "Star this hand", onclick: () => s.setAttribute("aria-pressed", String(onStar())) }, icon(STAR));
    tools.append(s);
  }
  const planned = planNote(e);
  const looks = !fresh && !e.since && !d.howMuch && !d.marks && !d.proxy && !d.rough && !!(d.view || d.multi) && counts(g) && !((p) => p?.lure || /looks natural/.test(p?.text))((d.meet || d.multi) && reasonsOf(d, i).plain) ? hardSay(d, holding, d.look || undefined) : ""; // not where the reason says already what looks natural
  // Looks and is stands with the verdict. On a phone it takes the place of how often the solver does it (.pr-ontile): the tile above has that share.
  const looksEl = looks && (([, say, why]) => h("span.pr-looks", { class: g.score < 100 && (d.look || lookOf(d)).seems === kindOf(d.acts[i]) ? "twice" : "" }, say, why && h("span", why), "."))(/^([^:]*)(: .*)?\.$/.exec(looks));
  const onTile = looks && Math.abs((simple ? 0 : share(mine) - d.freq[i])) < 0.01 && ["The solver", "The chart"].some((who) => [`${who} does this ${pct(share(mine))} of the time`, `${cap(word(mine))} is ${who.toLowerCase()}'s play ${pct(share(mine))} of the time`, `${cap(word(mine))} is almost never ${who.toLowerCase()}'s play`].includes(cost1));
  const onTiles = onTile || (looks && g.size?.mark === "unsure"); // a right bet whose size has no verdict: two lines at most
  const turned = !fresh && !e.since && counts(g) && turnSay(d.turn); // where the same hand is the other way round
  // One idea that comes back and a word on how rough the answer is: one paragraph.
  const rough = d.wide && !d.proxy && !d.doubt && WIDE;
  const body = h("div");
  const tabs = { range: () => rangeView(d), facts: () => h("ul.pr-facts", rangeSummary(d).map((t) => h("li", textOf(d)(t)))), hand: () => h("ol.pr-facts", linesOf(d).filter((x) => !/ folds$/.test(x)).map((t) => h("li", unit().text(t)))) };
  // On a computer there is room for the range beside the reasons (css/desk.css), so it is open from the start.
  const first = !brief && !fresh && matchMedia("(min-width:981px)").matches ? "range" : null;
  if (first) fill(body, tabs[first]());
  const ranges = seg([["range", "Range"], ["facts", d.multi ? "In words" : "Both ranges"], ["hand", "Hand"]], first, (t) => fill(body, tabs[t]()), "More about this spot");
  // Which cards on the turn help whom, counted from the cards and the ranges: it comes a moment after the answer.
  const ahead = d.street === 1 && !fresh && !d.multi && h("p.pr-turn", { hidden: true });
  if (ahead) turnCards(d).then((x) => ((t) => t && (fill(ahead, h("b", "On the turn: "), textOf(d)(t)), (ahead.hidden = false)))(turnLine(x, reasonsOf(d, mainOf(d)).plain?.text))).catch(() => {});
  const out = h("div.pr-fb.land",
    h("div.pr-grade", { role: "status", class: sized ? "sized" : "" },
      !sized && h("span.pr-mark", { class: tone(g) }, icon(gradeMark(g))),
      sized || h("h3", { class: tone(g) }, label),
      sized ? h("span.num", !wrongSize(g) && (onTiles ? h("span.pr-ontile", cost1) : cost1), looksEl) : e.since ? h("span.num", wrongSize(g) && counts(e.since) && e.since.score === 100 ? "This is the verdict from when you played it. Worked out again, the bet is still right, but your size comes too close to the best one to be called wrong." : ["This is the grade from when you played it. ", counts(e.since) ? `${d.freq.words ? `Since then the ${kindOf(d.acts[top])} was found to be better` : `The solver's numbers have changed since: today ${word(mine)} is its play ${pct(share(mine))} of the time`}, and the grade would be ${GRADES[e.since.grade].label}.`
        : e.since.tied === "rough" ? "Since then we found that this hand is not measured well enough to call that wrong, so it would not be graded now." : e.since.tied ? "Since then this hand was measured to be close, so it would not be graded now." : "The solver's answer for this hand looks uncertain today, so it would not be graded now."])
        : h("span.num", g.score < 100 && best !== mine && !d.marks && ["Better: ", h("b", [best, ...betterThan(d, i, { simple: kinds }).map((j) => groups.find((x) => x.all.includes(j)))].filter((x, k, l) => x !== mine && l.indexOf(x) === k && (k === 0 || kindOf(d.acts[x.i]) !== kindOf(d.acts[top]))).map(word).join(" or ")), ". "], onTile ? h("span.pr-ontile", cost1) : cost1, looksEl)),
    lead && h("p.pr-soon", h("b", lead), rough && [" ", h("span.soft", rough)]),
    turned && h("p.pr-better.pr-turned", textOf(d)(turned)),
    planned,
    thinking?.el,
    !e.since && (wrongSize(g) ? sizeReason(e) : fold("size", "Why this size?", sizeReason(e))), sizesOffer(e),
    d.pair && pairView(d, answers),
    sizes && h("p.pr-better", sizes),
    !lead && rough && h("p.soft", rough),
    d.proxy && h("p.soft", "The solver never plays your hand this way, so these numbers belong to the closest hand that gets here: ", h("span.cards", d.proxy.map((c) => card(c, { small: true })))),
    d.marks && h("p.soft", "The bars show how often one of the two solutions takes each play, not which one is right. This answer does not count towards your progress."),
    // Without a grade the line above and the reason below say the same already: once is enough.
    d.rough && !d.marks && !d.proxy && (counts(g) || !offLine(d)) && h("p.soft", ...(counts(g) ? ["The solver seldom takes this line, so this answer"] : [RARE_SAYS, " It"]), " does not count towards your progress."),
    d.doubt && h("p.soft", d.doubt),
    d.before && h("p.soft.pr-before", "You had this very hand a while ago."),
    d.twice && h("p.soft.pr-twice", "You had just seen this hand, so it does not count towards your progress."),
    d.note && h("p.soft", textOf(d)(d.note)),
    coach.el, ahead, rest, d.view?.charts === "tsolver" && h("p.soft.pr-whose", lateFrom(d.street)), tools,
    fresh ? h("details.pr-deep", { ontoggle: (ev) => ev.target.open && !body.firstChild && ranges.firstChild.click() }, h("summary", "Look deeper"), ranges, body) : fold("range", "Ranges and hand", h("div.pr-ranges", ranges, body), { start: !!first }),
    !fresh && !planned && d.street > 0 && !d.proxy && h("div.pr-mk", planLink(() => spotOf(d), ".quiet")),
    // Once a visit for each reason: the player asked for a bigger table than this pot can be dealt at. Said after the answer, for before it the table needs the room.
    d.seats?.length === 6 && wantedSeats() > 6 && (sixSaid[!!d.multi] ??= d) === d && h("p.soft.pr-exact.pr-six", `${d.multi ? "Pots with three or more players" : "Spots like this one"} are dealt six-handed for now, not at a table of ${wantedSeats()} like yours.`),
    !fresh && fold("about", "About these numbers", h("div.pr-about",
      onChart(d) ? h("p.soft.pr-exact", CHART_SAY) : !d.street && !fresh && bigOpen(d),
      !d.street && !fresh && !onChart(d) && h("p.soft.pr-exact", "The preflop charts come from self-play. They are rough for borderline hands and rare lines, so read 60% as mostly."),
      !fresh && d.street > 0 && d.exploit > 0 && h("p.soft.pr-exact", `Solved to within ${pct(Math.max(d.exploit, 0.001), 1)} of the pot for these bet sizes, on average. ${d.street > 1 && wrongLine(d) > margin(d) ? `One hand can be off by more, and other ranges or more bet sizes can change an answer. So a play the solver seldom makes is called wrong only from ${pct(wrongLine(d), 0)} of the pot` : `One hand can be off by more, so a gap under ${pct(wrongLine(d), 1)} of the pot is not held against you`}.`))));
  lay();
  return out;
}

/** Under the second answer of a pair (flop-pairs.js, bet-pairs.js): both flops, or both bets, side by side with the play that is right there, and the one reason. */
function pairView(d, answers) {
  const { first, same, sizes, text, rule } = d.pair;
  const side = (x) => {
    const best = x.acts[mainOf(x)];
    return h("div", sizes ? h("span.pr-against", textOf(d)(`Bet of ${bb(x.toCall)} bb`)) : h("span.cards", x.board.slice(0, 3).map((c) => card(c, { small: true }))), h("b", { style: { "--c": actColor(best, x.acts) } }, { fold: "Fold", call: "Call", raise: "Raise", check: "Check" }[kindOf(best)]), did(x));
  };
  // What the player chose there, for as long as this sitting knows it.
  const did = (x) => ((e) => e && h("small", e.i === mainOf(x) || kindOf(x.acts[e.i]) === kindOf(x.acts[mainOf(x)]) ? "You got it" : `You: ${{ fold: "fold", call: "call", raise: "raise", check: "check" }[kindOf(x.acts[e.i])]}`))(answers?.findLast((e) => e.d === x));
  return h("section.pr-pair", h("h3", sizes ? (same ? "Another size, the same play" : "Same hand, other size, other play") : same ? "Another flop, the same play" : "Same hand, other flop, other play"), h("div.pr-two", (sizes && first.toCall > d.toCall ? [d, first] : [first, d]).map(side)), h("p", textOf(d, first)(text)), h("p.pr-pairrule", h("b", "Remember: "), rule));
}

/** The answer to a question about a range, with the chart it comes from. */
function rangeAnswer(e) {
  const { q } = e;
  hush();
  const word = (i) => (!q.options[i].cards ? q.options[i].text : q.street ? q.options[i].cards.map(pretty).join("") : className(classOf(...q.options[i].cards)));
  return h("div.pr-fb.land",
    h("div.pr-grade", { role: "status" }, h("span.pr-mark", { class: e.right ? "ok" : "bad" }, icon(e.right ? "check" : "cross")), h("h3", { class: e.right ? "ok" : "bad" }, e.right ? "Right" : "Wrong"),
      !q.after[0]?.startsWith(`${word(q.right)} `) && h("span.num", e.right ? word(e.i) : `Better: ${word(q.right)}`)), // else the sentence below begins with it
    q.after.map((t) => h("p.pr-better", t)),
    q.type !== "which" && rangeView(q.d, { picked: q.picks?.[0], who: q.d.seats[q.d.hero.seat].name }),
    q.d.exploit > 0 && h("p.soft.pr-exact", `From a solution within ${pct(q.d.exploit, 1)} of the pot. Another equally good one could mix a little differently.`));
}
/** How many sit at the table before the flop, for this visit. Nothing while the charts know only six. */
function seatsRow(after) {
  const el = h("div.pr-seatrow", { hidden: true });
  bigReady().then((ok) => {
    if (!ok) return;
    el.hidden = false;
    fill(el, h("span", h("b", "Players at the table"), h("small", "After the flop, pots with three or more players are dealt with six.")), seg([[6, "6"], [7, "7"], [8, "8"]], wantedSeats(), (n) => (pickSeats(n), after?.(n)), "Players at the table"));
  });
  return el;
}
/** Say why first, where a run is begun: the setting is in the menu of a run too. */
const whyRow = () => h("div.pr-seatrow.pr-which", h("span", h("b", "Say why first"), h("small", "Give your reason before you see the answer. The tutor checks both.")), seg([[false, "Off"], [true, "On"]], !!settings().thinkFirst, (v) => setSetting("thinkFirst", v), "Say why first"));
/** With or without bet sizes on the buttons. */
const sizesSeg = (after) => seg([[true, "Action only"], [false, "Exact sizes"]], sizeless(), (v) => (setSetting("simple", v), after?.()), "Answer with");

/* ---------- the daily session ---------- */

/** Today's plan, made once a day: {kind, day, size, todo, done, right, why, work?, past}. `found`: what analyse(sessions) said, if it is at hand. */
function today(sessions = store.all("sessions"), found) {
  const was = store.get("meta", "daily");
  if (was?.day === day() && Array.isArray(was.todo)) return was;
  found ??= analyse(sessions);
  const due = dueCards(found).filter((c) => !isWide(c.attempt));
  const { todo, why } = planDay({ ...profile(sessions, found), focus: focus()?.drill, room: Object.fromEntries(Object.keys(MOST).map((id) => [id, roomFor(id, sessions)])) }, due, within(DRILLS), ALIKE, narrow() ? { asks: 0 } : {});
  const past = [...(was?.past || []), ...(was?.done ? [{ day: was.day, done: was.done, right: was.right, work: was.work?.drill }] : [])].slice(-60);
  return { kind: "daily", day: day(), size: todo.length, todo, done: 0, right: 0, ticks: {}, why, repeats: todo.filter((x) => x.t === "card").length, past };
}
/** The plan a session was begun with. One that goes on past midnight still belongs to the day it began. */
const planFor = (date) => {
  const t = store.get("meta", "daily");
  return t?.day === date && Array.isArray(t.todo) ? t : date === day() ? today() : null;
};
/** Answers of the day too close to call: done, but neither right nor wrong. */
const unsure = (t) => Object.values(t.ticks || {}).filter((x) => x.right === null).length;
function tickOff(item, right, date) {
  const t = planFor(date);
  if (!t) return;
  // Each answer is kept by itself, so that a session shared between two devices counts them all (join.js).
  store.put("meta", "daily", { ...t, todo: without(t.todo, item), ticks: { ...t.ticks, [uid()]: { item, right: right === null ? null : !!right } }, done: t.done + 1, right: t.right + (right ? 1 : 0) });
}
function startDaily(el, exit, shows) {
  const t = today();
  store.put("meta", "daily", t); // the same plan if the session is left and opened again
  if (!t.todo.length) return start(el, { mode: "endless", title: "Endless", exit });
  const o = dayOpen(t);
  start(el, { mode: "daily", title: "Today's session", exit, todo: t.todo, date: t.day, from: o && { ...o, ids: [], count: 0 }, shows });
}
/** The day's session as it was left with a question of this plan open, or null. */
function dayOpen(t) {
  const o = openRun("daily");
  return o?.date === t.day && o.q && (!o.q.more.item || without(t.todo, o.q.more.item).length < t.todo.length) ? o : null;
}
/** The run that was left and can go on (practice-open.js), as options for start(), or null. */
function leftOpen() {
  const o = openRun();
  if (!o || (o.mode === "drill" ? !o.drill : !NAMES[o.mode])) return null;
  let d = o.mode === "drill" ? drillBy(o.drill) : undefined;
  if (o.mode === "drill" && (!d || (d.available === false && !coming(d)))) return null;
  if (o.everything) d = wider(d);
  const about = o.mode === "retest" ? layout(o.focus) && focusOn(o.focus) : undefined;
  // A re-test is one go: it waits half an hour, as after an answer (cutShort).
  if (o.mode === "retest" && (!about || about.at !== o.since || !o.q || Date.now() - o.t > 30 * 60000)) return null;
  return { mode: o.mode, d, about, most: o.most > 0 ? o.most : 0, title: d ? (d.book ? "My plan" : d.name) : NAMES[o.mode], from: o };
}
/** Keep the one thing to work on with the day. A later part of the same day only replaces it with something of its own. */
function closeDay(one, run, date, idea) {
  const t = planFor(date);
  if (t && (one || idea || !t.work)) store.put("meta", "daily", { ...t, work: idea || (one ? { drill: one.drill, text: one.text } : null), last: run.id });
}
/** Bets or checks nearly everything (lean.js): said wherever a good score would say something else. The whole-range drill counts how often one bets, and is there for the flop. */
const leanPanel = (l) => ((s) => h("div.panel.pr-work.pr-lean", h("h2", s.head), h("p", s.count), h("p", s.why), h("p", h("b", "Do this instead: "), s.fix),
  l.street === 1 && hasRanges(flops()) && btn("", "Practise the whole range", () => go("range"))))(leanSay(l));
/** `graded`, `open`: see flawless(). `harder`: do these answers make the next spots harder? */
const workOn = (one, full, { graded, open, harder }) => (one || full) && h("div.panel.pr-work", h("h2", one ? `${one.wrong > 1 ? "Work on" : "One miss"}: ${lower(nameOf(one.drill))}` : graded ? "Nothing stands out" : "Nothing was graded"), h("p", one ? unit().text(one.text) : `${flawless(graded, open)}${harder ? " The next session leans on harder spots." : ""}`),
  one && drill(one.drill)?.available !== false && drill(one.drill) && btn("", "Drill it now", () => go("practice", { drill: one.drill })));

/* ---------- the trainer ---------- */

/** Drills in which the grade of a single hand says little. */
const WAYS = new Set(["cbet-ip"]);
/** Whole hands: is every answer judged at once, or all of them when the hand is over? */
const judgedNow = () => settings().handSay === "now";
const NAMES = { endless: "Endless", review: "Review", hand: "Play the hand out", ranges: "Whole ranges", "which-hand": "Which is the better call", retest: "Re-test" };

/**
 * mode: "drill" | "endless" | "review" | "hand" | "daily" | "ranges" | "retest" (of the weakness `about`: {id, title}). Returns {stop()}. `todo`: the spots left in the session of `date`.
 * `from`: the run that was left open and goes on here, `brought` its question if that is on its way already (warm()).
 * One screen: status line, table, feedback, and a dock with the buttons at the bottom.
 */
function trainer(el, { mode, d: chosen, title, exit, todo, date, about, from: left, brought, shows, most = 0 }) {
  const test = mode === "retest"; // nothing but its own spots: no hints, no look-alikes, no later streets
  const run = new Run(mode === "hand" ? "full-hand" : mode === "drill" ? chosen.id : mode, mode, about);
  const length = test ? SPOTS : mode === "daily" || mode === "warmup" ? todo.length : mode === "review" || mode === "hand" ? 0 : chosen?.again || most || settings().setLength || 0;
  const broken = test && cutShort(about);
  // Answers go into a session of their own from here on: the run may have been left on another device (as in play.js).
  if (left && !test) Object.assign(run, answersBefore(left), { streak: left.streak || 0 });
  const ids = new Set(left && !test ? left.ids : []);
  if (broken) Object.assign(run, { id: broken.id, start: broken.start, hands: [...broken.hands] });
  // With a question still open the rest begins after it.
  const deal = (open) => ({ hand: () => null, endless: mixFeed, review: () => reviewFeed(open?.card), ranges: rangeFeed, "which-hand": whichFeed, daily: () => dailyFeed(open?.item ? without(todo, open.item) : todo), warmup: () => dailyFeed(todo), drill: () => drillFeed(chosen), retest: () => retestFeed(about.id, run.hands.length + (open ? 1 : 0)) })[mode]();
  let feed = deal(left?.q?.more);
  const earlier = mode === "daily" ? today().done : 0; // done before the session was left and opened again
  let count = test ? run.hands.length : left?.count || 0; // spots so far; the later streets of a hand played on belong to the spot it began with
  const before = store.all("sessions");
  const doneToday = activity(before, day, undefined, rangeTimes()).today;
  const fresh = () => run.all.filter((e) => !e.old); // the ones since the run was taken up again; the others are in `before`
  const steps = stepWatch();
  const known = new Map(); // earlier answers by drill
  for (const a of flatten(before)) known.set(a.d, [...(known.get(a.d) || []), a]);
  const past1 = flatten(before, { all: true }); // with the ones that had no grade
  /** What lean.js finds on the streets this run has been on. */
  const leaning = () => {
    if (chosen?.again) return null; // hands counted once already
    const now = run.all.filter((e) => !e.old && !e.d.rough && !e.d.proxy).map((e) => e.a);
    const met = [1, 2, 3].filter((s) => now.filter((a) => a.s === s && !a.acts.some((x) => x[0] === "f")).length >= 5);
    return met.length ? leanIn([...past1, ...now].filter((a) => met.includes(a.s))) : null;
  };
  const leanCard = (l) => ((s) => h("div.panel.pr-work.pr-lean", { role: "status" }, h("h3", s.head), h("p", s.count, " A mark on a single hand cannot show that.")))(leanSay(l));
  let leant = false; // said in this run
  let hand = null;
  let further = null; // {d, hand}: what may follow the question on screen, worked out while the player thinks
  let now = null; // {d, at} while waiting for an answer, {d, e} after it
  let gone = false;
  let over = false; // the summary is shown
  let clock = null;
  let auto = null;
  let ticket = 0;
  let playing = null; // while a hand is played out: ends that without going on
  let upcoming = null; // and the decision it leads to
  let skip = null; // and goes straight to the decision
  const back2 = []; // missed ideas on their way back in this run: {a, id, asked: spots before it, due: after how many it comes, d: the look-alike once it is made}
  let rested = 0; // before this many spots no other one comes back
  let shown = []; // the history of the last decision shown, so that a hand played on is told only from there

  const bar = h("div.pr-bar");
  const stage = h("div.pr-stage");
  const fb = h("div.pr-side.split-side");
  // On a phone the rule stands above the solver's shares whole, or begins under them: never cut in half by them.
  const uncut = () => {
    const tip = fb.querySelector(".pr-fb .co-tip");
    if (!tip) return;
    const all = tip.closest(".pr-fb");
    // Both can still change when the rest does not: words get their explanations, low stakes come in later.
    for (const x of [tip, all.querySelector(".co-low")]) if (x && resized) resized.observe(x);
    tip.style.marginBlockStart = "";
    all.classList.remove("rule-first");
    const told = dock.querySelector(".told");
    const on = told ? dock : dock.querySelector(".pr-next");
    if (!on || !root.matches(".done") || !matchMedia("(max-width:760px) and (min-height:501px)").matches) return;
    const [r, end] = [tip.getBoundingClientRect(), on.getBoundingClientRect().top];
    const top = r.top + scrollY;
    // Without room for low stakes and the rule, the rule comes first, as long as the note on low stakes still begins above the shares (its gap and a line: 40). Else the note stays and the rule goes under them.
    const low = all.querySelector(".co-low:not([hidden])")?.getBoundingClientRect();
    if (low && low.top < r.top && top + r.height > end && low.top + scrollY + r.height + 40 <= end) return all.classList.add("rule-first");
    // offsetTop: where the shares come to rest, they may still be on their way up
    if (top < end + (told?.offsetTop || 0) && top + r.height > end) tip.style.marginBlockStart = `${Math.ceil(end + (told?.offsetTop || 0) - top + parseFloat(getComputedStyle(tip).marginBlockStart) + 6)}px`;
  };
  const resized = typeof ResizeObserver !== "undefined" && new ResizeObserver(() => requestAnimationFrame(uncut)); // in the next frame: a change of what is observed, made while it is told of one, is an error to the browser
  resized && resized.observe(fb);
  const dock = h("div.pr-dock");
  // On a phone the settings are a sheet over the hand: a tap beside it puts it away.
  const menu = h("div.panel.pr-menu", { hidden: true, onclick: (ev) => ev.target === menu && matchMedia(SHEET).matches && toggleMenu() });
  const root = h("div.pr.split", bar, menu, stage, fb, dock);
  fill(el, root);

  let held = (!judgedNow() && left?.hand?.held) || null; // the figures as they stood before the hand under way, where its verdicts wait for the end
  const paintBar = () => {
    const f = held || { score: run.score, streak: run.streak, lost: run.lost };
    const s = f.score;
    fill(bar,
      h("button.btn.small.quiet.pr-end", { type: "button", onclick: finish }, count ? "Finish" : "Back"),
      h("b.pr-name", { role: "heading", "aria-level": "1" }, mode === "endless" && choice() !== "both" ? CHOICES.find(([k]) => k === choice())[1] : title, choosable() && hardness() === "hard" && ", hard"),
      h("span.pr-stats.num",
        h("span", { title: "Hands" }, length ? `${count + earlier} of ${length + earlier}` : plural(count, mode === "hand" ? "hand" : "spot")),
        s !== null && h("span", { title: "Average score", "aria-label": `Average score ${s} out of 100` }, h("b", s), h("small", " / 100")),
        f.streak > 2 && h("span.pr-streak", { title: "Right answers in a row" }, `${f.streak} in a row`),
        f.lost > 0.004 && figures() && h("span.pr-lost", { title: "EV lost after the flop" }, gain(-f.lost))),
      h("button.btn.small.quiet.pr-book", { type: "button", "aria-label": "Look up my playbook", title: "My playbook", onclick: () => lookUpNow() }, icon(BOOK)),
      h("button.btn.small.quiet", { type: "button", "aria-label": "Practice settings", title: "Practice settings", "aria-expanded": String(!menu.hidden), onclick: (ev) => toggleMenu(ev.detail === 0) }, icon(GEAR)));
  };
  const toggleMenu = (focus) => {
    menu.hidden = !menu.hidden;
    paintMenu();
    paintBar();
    if (focus) bar.lastChild.focus(); // the bar was drawn again
  };
  const paintMenu = () => {
    if (menu.hidden) return;
    const o = settings();
    const row = (t, c) => h("div.pr-set", h("span", t), c);
    const flag = (k, t) => row(t, seg([[false, "Off"], [true, "On"]], !!o[k], (v) => setSetting(k, v), t));
    fill(menu, h("div.pr-sheet", h("div.pr-sheet-top", h("h2", "Practice settings"), btn(".quiet", "Done", (ev) => toggleMenu(ev.detail === 0))), mode === "endless" && row("Spots", streetsSeg(changeStreets)),
      mode === "hand" && row("Verdicts", seg([[false, "When the hand is over"], [true, "After every answer"]], judgedNow(), (v) => setSetting("handSay", v ? "now" : "end"), "Verdicts")), choosable() && [row("How hard", hardSeg(changeHard)), h("p.soft.pr-hardsay", { hidden: hardness() !== "hard" }, HARD_SAY)], row("Answer with", sizesSeg(() => (upcoming || (now && !now.e && !now.q && now.pick === undefined)) && paintActs(upcoming || now.d))), row("Play the hand on", seg([[false, "Off"], [true, "On"]], playsOn(), (v) => setSetting("playOn", v), "Play the hand on after a flop decision")), row("Play out the hand first", seg([[false, "Off"], ["fast", "Fast"], [true, "Normal"]], settings().playOut ?? true, (v) => (setSetting("playOut", v), !v && skip?.()), "Play out the hand first, after the flop")), flag("autoNext", "Next hand by itself"), flag("askConfidence", "Ask how sure you are"), flag("thinkFirst", "Say why first"), row("Show values (EV)", seg([[false, "Off"], [true, "On"]], figures(), (v) => setSetting("showEv", v), "Show values (EV)")), flag("socratic", "Question first"),
      row("Tutor talks", seg([["all", "Always"], ["mistakes", "Mistakes"], ["ask", "When asked"]], o.coach, (v) => setSetting("coach", v), "When the tutor speaks up")),
      (onlySure() || bigNow()) && row("Players at the table", seg([[6, "6"], [7, "7"], [8, "8"]], wantedSeats(), (n) => (pickSeats(n), feed?.redeal()), "Players at the table")),
      row("Time to decide", seg([[0, "None"], [10, "10 s"], [20, "20 s"], [30, "30 s"]], o.timer || 0, (v) => setSetting("timer", v), "Time to decide"))));
  };

  /** Other spots from now on. An unanswered one that does not fit goes at once; a hand under way is played out. */
  function changeStreets() {
    feed.mix.turn();
    feed.refit();
    paintBar();
    const d = upcoming || (now && !now.e && now.d);
    if (d && !hand && !fits(d.street)) next();
  }
  /** May the player choose how hard the hands are here? */
  const choosable = () => !test && !isBeginner() && (mode === "endless" || mode === "hand" || (mode === "drill" && (canHard(chosen) || !!notHard(chosen))));
  function changeHard() {
    if (mode === "hand") return paintBar(), void (menu.querySelector(".pr-hardsay").hidden = hardness() !== "hard"); // from the next hand on
    if (hardness() === "hard") feed.avoid = [...hardSeen(), ...feed.avoid];
    feed.mix?.turn();
    feed.done = false;
    feed.refit();
    paintBar();
    const say = menu.querySelector(".pr-hardsay");
    if (say) say.hidden = hardness() !== "hard";
    const d = upcoming || (now && !now.e && now.d);
    if (!hand && (!d || !feed.fits(d)) && !now?.e) next();
  }
  const toAdapts = (cls = ".main") => btn(cls, "Switch to Adapts", () => (setSetting("hardness", "adapts"), changeHard()));
  /** The hard hands are used up: the same ones once more, the longest ago first let in. */
  const onceMore = () => btn("", "Play them again", () => {
    feed.back = true;
    feed.error = null;
    feed.mix?.turn();
    next();
  });
  const toBlind = () => btn(".main", "Hard hands in the big blind", () => go("practice", { drill: "bb-defend" }));
  const toBoth = () => btn("", lateGraded() ? "Switch to all streets" : "Also deal spots before the flop", () => {
    setSetting("endless", "both");
    changeStreets();
    paintMenu();
    if (!feed.waiting.length) next();
  });

  let endSaid = false; // that a flop after a 3-bet is the end of the hand, too
  let roundSaid = false; // that hands come round again is said once in a run
  let lookBack = null; // the look back at the end of a run
  const calm = () => {
    hush();
    clearInterval(clock);
    clearTimeout(auto);
    now?.why?.stop();
    root.classList.remove("asking");
    playing?.();
  };
  /** What is coming takes its place at once: a table with the cards face down, or for the next card the table as it is. */
  const wait = (text, keep) => {
    root.classList.remove("done");
    now = null;
    const i = h("i", { style: { width: "4%" } });
    const p = h("p", text);
    const say = h("div.pr-say", { role: "status" }, p, h("div.bar", i));
    const box = h("div.load.pr-coming", say);
    const lay = () => {
      if (!box.firstElementChild.matches(".felt")) box.prepend((keep && stage.querySelector(".felt")) || backsUp());
      fill(stage, box);
    };
    // Quick spots should not flash a loading message.
    const t = setTimeout(lay, 250);
    // On a first visit the charts may still be on their way: then it says that, and how far they are.
    const news = () => {
      if (now || gone || (on && !box.isConnected)) return off();
      if (charts.here) return off(), (p.textContent = text), void (i.style.width = "4%");
      if (!box.isConnected) return;
      on = true;
      tellCharts(p);
      if (charts.of) i.style.width = pct(Math.min(1, Math.max(0.04, charts.bytes / charts.of)));
    };
    let on = false;
    const off = charts.here ? () => {} : onComing(news);
    fill(dock);
    const w = { stop: () => (clearTimeout(t), off()), tell: (x) => (off(), (p.textContent = x)), say: (x, b) => (clearTimeout(t), off(), (p.textContent = x), box.isConnected || lay(), fill(dock, b)), progress: (x) => x.exploit && (i.style.width = pct(Math.min(1, Math.max(0.04, 1 - Math.log(Math.max(x.exploit, x.target) / x.target) / Math.log(1 / x.target))))) };
    return w;
  };
  const trouble = (e) => {
    if (gone) return;
    const text = troubleSay(e);
    fill(stage, h("div.load", { role: "alert" }, h("h2", e?.offLine ? "This hand ends here" : e?.none ? "Nothing hard here" : e?.spent ? "No more hard hands for now" : "No spot this time"), h("p", text)));
    fill(fb);
    fill(dock, e?.spent ? (mode === "drill" && chosen.id === "open" ? [toBlind(), toAdapts("")] : toAdapts()) : e?.newer ? btn(".main", "Load the page again", () => (window.pokeyLoad || (() => location.reload()))((x) => toast(x))) : btn(".main", feed && hand ? "Next spot" : "Try again", () => (feed ? next() : newHand())), e?.again && onceMore(), mode === "endless" && (choice() === "post" || (e?.spent && choice() === "pre")) && toBoth(), partly() && chosen.whole && btn("", "Deal all of it", dealAll), btn("", e?.spent && count ? "Summary, then another drill" : "Choose another drill", finish));
  };

  /** A custom drill of which only the reliable part is dealt (trust.js), and the way to the rest. */
  const partly = () => !!chosen?.sure && !chosen.everything && chosen.sure === "some" && sureSays(chosen.sure, chosen.spec);
  const dealAll = () => (gone = true, start(el, { mode, d: wider(chosen), title, exit, most }));
  /** The run as it stands, with the question on screen, for whoever leaves now. A hand from the tutor or the history cannot be named. */
  function keep(d) {
    if (chosen?.own || mode === "warmup") return; // a warm-up keeps what is left of it (warmup.js)
    if (run.hands.length || run.asks.length) ids.add(run.id);
    keepOpen({ mode, count, streak: run.streak, ids: [...ids], ...(mode === "hand" && d && inHand(d) && { hand: { n: run.all.slice(hand.from).filter((e) => e.run).length, held, ...(d.went && { went: d.went }), ...(d.checked && { checked: true }), ...(hand.state.turned && { turned: true, wents: hand.wents || [] }) } }), ...(mode === "drill" && { drill: chosen.id, ...(chosen.everything && { everything: true }), ...(most && { most }) }), ...(test && { focus: about.id, since: about.at }), ...(date && { date }) }, d);
  }
  const inHand = (d) => !!hand && hand.state?.decision === d;
  function ask(d) {
    if (gone) return;
    calm();
    root.classList.remove("done");
    changed = performance.now(); // the answers take the place of the last ones: the second half of a double tap does nothing
    keep(d);
    if (d.kind === "question") return askRange(d);
    const on = inHand(d) && run.all.length > hand.from;
    const steps = settings().playOut !== false && playout(d, on && shown.every((t, i) => t === d.history[i]) ? shown.length : 0);
    shown = d.history;
    fill(fb, wideHint(d));
    paintActs(d);
    lookAhead(d);
    if (steps?.length) return playOutHand(d, steps);
    fill(stage, spot(d, story(d)), pokerTable(d, { deal: !inHand(d) || run.all.length === hand.from }));
    offerAgain(d);
    begin(d);
  }
  const spot = (d, text) => h("div.pr-spot", h("b", d.title), h("span.soft", text));
  /** On a short phone the answer needs the room of the table: what lies on it in one row, and a tap brings the table back. */
  const inShort = (d) => {
    const u = unit().num;
    const bets = d.seats.map((s, i) => ({ s, i })).filter(({ s, i }) => i !== d.hero.seat && !s.folded && s.bet > (d.street ? 0 : 1));
    const top = bets.sort((x, y) => y.s.bet - x.s.bet)[0]?.s;
    const el = h("button.pr-strip", { type: "button", "aria-expanded": "false", "aria-label": `Your hand ${d.hero.cards.map((c) => name(c)).join(" ")}${d.board.length ? `, board ${d.board.map((c) => name(c)).join(" ")}` : ""}, pot ${u(d.pot)}${top ? `, ${top.name} ${u(top.bet)}` : ""}. Show the table`, onclick: () => el.setAttribute("aria-expanded", String(stage.classList.toggle("whole"))) },
      h("span.cards", d.hero.cards.map((c) => card(c, { small: true }))), h("span.cards", d.board.map((c) => card(c, { small: true }))),
      h("span.num", h("span", "Pot ", h("b", u(d.pot))), top && h("span", `${top.name} `, h("b", u(top.bet)))), h("i"));
    stage.classList.remove("whole");
    stage.querySelector(".pr-strip")?.remove();
    stage.append(el);
  };
  /** Said once ever, after three replays skipped in a row: they can stay away. The same setting stands in the menu. */
  function offerSkip() {
    setSetting("playOutAsked", true);
    const line = h("p.soft.pr-noplay", { role: "status" }, btn(".small.quiet", "Always skip the replay", () => (setSetting("playOut", false), fill(line, "Replays are off. The settings at the top turn them on again."))), btn(".small.quiet", "No", () => line.remove()));
    fb.append(line);
  }

  /**
   * The hand is played on the table up to the decision. Words and buttons already have their places, so nothing jumps at
   * the end; until then they are hidden, and the button over them, a tap on the table or the space bar goes there at once.
   */
  function playOutHand(d, steps, { again, onEnd } = {}) {
    now = null;
    upcoming = d;
    root.classList.add("playing");
    const say = h("p", { role: "status" });
    let fast = settings().playOut === "fast";
    let stays = pace(steps, fast);
    // How fast hands are played out is set right here too, and kept.
    const quick = btn(".pr-speed", "2×", (ev) => {
      ev.stopPropagation();
      fast = !fast;
      setSetting("playOut", fast ? "fast" : true);
      stays = pace(steps, fast);
      over.firstElementChild.getAnimations?.().forEach((a) => a.updatePlaybackRate(a.playbackRate * (fast ? 2 : 0.5)));
      quick.setAttribute("aria-pressed", String(fast));
    });
    quick.setAttribute("aria-pressed", String(fast));
    quick.setAttribute("aria-label", "Twice as fast");
    const over = h("div.pr-over", { style: { "--all": `${stays.reduce((x, y) => x + y, 0)}ms` } }, h("i", { "aria-hidden": "true" }), say, quick, btn("", ["Skip", h("kbd", "space")], (ev) => (ev.stopPropagation(), skip?.(true))));
    over.onclick = () => skip?.(true); // anywhere on the strip, as on the table
    dock.append(over);
    scrollTo(0, 0);
    let timer;
    // The story beside the table is there from the start, so that nothing moves; its lines show as they happen.
    const how = fb.querySelector(".pr-how");
    const rows = (el) => [...el.querySelectorAll(".pr-streets>li")].map((x) => [x, [...x.querySelectorAll("ol>li:not(.you)")]]);
    const tell = (n) => {
      const far = rows(way({ ...d, history: linesOf(d).slice(0, n) }));
      rows(how).forEach(([x, l], i) => {
        x.classList.toggle("later", !far[i]);
        l.forEach((y, j) => y.classList.toggle("later", j >= (far[i]?.[1].length || 0)));
      });
      how.querySelector(".you")?.classList.toggle("later", n < Infinity);
    };
    const end = () => {
      clearTimeout(timer);
      over.remove();
      stage.onclick = null;
      if (how) tell(Infinity);
      root.classList.remove("playing");
      playing = skip = upcoming = null;
    };
    const show = (k) => {
      const s = steps[k];
      if (!s) return skip();
      const { el, words, told, chips } = oneStep(d, steps, k);
      say.textContent = words;
      if (how) tell(told);
      fill(stage, spot(d, words), el);
      chips?.(el);
      timer = setTimeout(show, stays[k], k + 1);
    };
    playing = end;
    // `byHand`: the player did not wait for its end
    skip = (byHand) => {
      if (!again) skips = byHand ? skips + 1 : 0;
      end();
      fill(stage, spot(d, story(d)), stepTable(d, { num: unit().num, was: stage.querySelector(".felt") }));
      offerAgain(d);
      begin(d);
      onEnd?.();
      if (!again && skips >= 3 && settings().playOut !== false && !settings().playOutAsked) offerSkip();
    };
    stage.onclick = () => skip?.(true);
    show(0);
  }
  /** One step on the table: {el: the table, words, told: how many lines of the history have happened by then, chips: what gather() gives} */
  function oneStep(d, steps, k) {
    const s = steps[k];
    const el = stepTable(s, { deal: !k && !s.board.length, num: unit().num, was: stage.querySelector(".felt") });
    // Before the flop the word for a raise depends on the ones before it, so the last thing said about all of them is taken.
    // Its place is counted: "SB calls" can stand there twice, once for the limp and once for the raise it called.
    const told = d.history.length - steps.slice(k + 1).reduce((n, x) => n + x.line.length, 0);
    const lines = linesOf(d).slice(s.street ? told - s.line.length : 0, told);
    const last = inWords(lines.map(step).filter(Boolean), d.seats[d.hero.seat].name, !s.street).at(-1);
    return { el, told, words: last ? `${last.who} ${last.says}` : s.line.length ? STREETS[s.street] : "The blinds are in", chips: s.street && s.fresh ? gather(stage.querySelector(".felt")) : null };
  }
  /** "Replay" at the end of the line over the table, where no seat can be under it: the whole hand once more, as often as one likes, before the answer and after it, and also where replays are turned off. */
  function offerAgain(d) {
    const steps = playout(d);
    if (!steps?.length) return;
    const b = h("button.pr-rewatch", { type: "button", "aria-label": "Replay the hand", onclick: (ev) => {
      ev.stopPropagation(); // a tap on the table ends a replay
      if (now?.d === d && !now.e && !now.why && now.pick === undefined) {
        const spent = performance.now() - now.at;
        calm();
        dock.querySelector(".pr-clock")?.remove();
        playOutHand(d, steps, { again: true, onEnd: () => (now.at -= spent) }); // the replay is no time to think that was used
      } else showAgain(d, steps);
    } }, icon("again"), h("span", "Replay"));
    stage.append(b);
  }
  /** The same once the answer is given: only the table plays, and everything beside it stays. Next, a tap on the table or the end puts the table back as it was. */
  function showAgain(d, steps) {
    playing?.();
    const was = [...stage.childNodes];
    const stays = pace(steps, settings().playOut === "fast");
    let timer;
    const end = (playing = () => {
      clearTimeout(timer);
      stage.onclick = null;
      stage.classList.remove("rewatch");
      playing = null;
      fill(stage, was);
    });
    const show = (k) => {
      if (k >= steps.length) return end();
      const { el, words, chips } = oneStep(d, steps, k);
      fill(stage, spot(d, words), el);
      chips?.(el);
      timer = setTimeout(show, stays[k], k + 1);
    };
    stage.classList.add("rewatch");
    stage.onclick = end;
    show(0);
  }
  /** From here on the player may answer, and the clock runs. */
  function begin(d) {
    now = { d, at: (changed = performance.now()) };
    const secs = settings().timer;
    if (secs && !d.howMuch) { // out of time means check or fold, and neither is asked there
      const i = h("i", { style: { width: "100%" } });
      dock.prepend(h("div.bar.pr-clock", { "aria-hidden": "true" }, i));
      let spent = 0;
      let last = performance.now();
      clock = setInterval(() => {
        // Time with another app in front does not count: a phone freezes the page then, and one late tick follows.
        const t = performance.now();
        if (!document.hidden) spent += Math.min(t - last, 1000);
        last = t;
        const left = 1 - spent / (secs * 1000);
        i.style.width = pct(Math.max(0, left));
        // Out of time means what it means at a real table: check, or else fold.
        if (left <= 0) answer(Math.max(0, d.acts.findIndex((a) => a.t === "x" || a.t === "f")), { late: true });
      }, 100);
    }
    scrollTo(0, 0);
  }
  const paintActs = (d) => {
    const list = choices(d);
    const old = dock.querySelector(".acts:not(.told)");
    const box = h("div.acts", list.map((x, k) => h("button.act", { type: "button", class: k > 0 && actColor(x.a, d.acts) === "var(--bet1)" ? "pale" : "", style: { "--c": x.all?.length > 1 ? "var(--bet2)" : actColor(x.a, d.acts) }, onclick: (ev) => !quick(ev) && pickAct(x.i) },
      x.text, sub(d, x, k))));
    old ? old.replaceWith(box) : fill(dock, d.allHad && h("p.pr-ask", "You have had every hand of this drill. They now come again."), d.howMuch && h("p.pr-ask", "You bet. How much?"), box);
  };
  const sub = (d, { a, all }, i) => {
    const t = a.t === "c" ? unit().chips(d.toCall) : a.t === "b" && !a.allin && !(all?.length > 1) ? unit().chips(a.to) : "";
    return h("small", t, h("kbd", String(i + 1)));
  };

  /* questions about whole ranges */
  function askRange(q) {
    const { d } = q;
    fill(stage, h("div.pr-spot", h("b", q.title), h("span.soft", story(d))), pokerTable({ ...d, hero: { ...d.hero, cards: [] } }));
    fill(fb, h("div.pr-wait", h("h2.pr-q", q.ask), h("section.pr-how", h("h3", "How it got here"), way(d, q.type !== "which")),
      h("p.soft.pr-wide", q.type === "which" ? q.note : "No cards this time: think of everything you could hold.")));
    now = { q, at: (changed = performance.now()) };
    fill(dock, h("div.pr-opts", { class: !q.options[0].cards ? "" : q.type === "which" ? "duo" : "four", role: "group", "aria-label": q.ask }, q.options.map((o, i) => h("button.btn", { type: "button", "aria-label": o.cards ? (q.street && q.type === "which" ? o.cards.map(pretty).join(" ") : className(classOf(...o.cards))) : undefined, onclick: (ev) => !quick(ev) && answerRange(i) }, o.cards ? h("span.cards", o.cards.map((c) => card(c, { small: true }))) : o.text, h("kbd", String(i + 1))))));
    scrollTo(0, 0);
  }
  function answerRange(i) {
    if (!now?.q || now.e) return;
    calm();
    const { q, at } = now;
    const e = run.answered(q, i, Math.round(performance.now() - at));
    count++;
    now = { q, e };
    changed = performance.now();
    root.classList.add("done");
    note({ item: q.item }, e.right);
    keep(null);
    feel(e.right ? "right" : "wrong");
    paintBar();
    fill(fb, rangeAnswer(e));
    const last = length && count >= length;
    fill(dock, btn(".main.pr-next", [last ? "See the summary" : "Next", h("kbd", "space")], onward));
    if (settings().autoNext && e.right && !last) auto = setTimeout(onward, 1600);
  }
  /** Today's list gets shorter with every answer, so a session can be left and picked up again. */
  const note = (d, right) => mode === "warmup" ? d.item && tickWarm(without(warmRest(), d.item)) : mode === "daily" && d.item && tickOff(d.item, right, date);
  /** While the player thinks: the figures that matter, how it came to this, and how the day is going. */
  const wideHint = (d) => {
    const me = d.seats[d.hero.seat];
    const deep = Math.min(me.stack, Math.max(0, ...d.seats.filter((x) => x !== me && !x.folded).map((x) => x.stack)));
    // Everyone folded to the player: there is no bet to price, only a choice to open or not.
    const first = !d.street && d.history.every((x) => / folds$/.test(x));
    const { num } = unit();
    const figures = first ? [["Pot", num(d.pot)], ["Your stack", num(me.stack)], ["Still to act", String(d.seats.filter((x) => x !== me && !x.folded).length)]]
      : d.toCall > 0 ? [["To call", num(d.toCall)], isBeginner() ? ["You can win", num(price(d).win)] : ["Equity you need", pct(price(d).need)], ["Your stack", num(me.stack)]]
      : [["Pot", num(d.pot)], ["Your stack", num(me.stack)], d.street && !isBeginner() ? ["Stack to pot", (deep / d.pot).toFixed(1)] : ["Players in", String(d.seats.filter((x) => !x.folded).length)]];
    // In today's session the session is what there is to finish; elsewhere the player's own daily goal.
    const own = mode === "daily";
    const done = own ? earlier + count : doneToday + fresh().length;
    // Of a hand whose verdicts wait for its end nothing shows here either.
    const shut = held && hand ? run.all.slice(hand.from) : [];
    const open = run.all.filter((e) => !shut.includes(e));
    const mark = averaged([...(known.get(d.drill) || []).filter((a) => !shut.some((e) => e.a.t === a.t && e.a.k === a.k)), ...flatten([{ hands: fresh().filter((e) => e.d.drill === d.drill && scored(e) && !shut.includes(e)).map((e) => e.a) }])]).map((a) => a.score);
    const skill = mark.length ? mastery(mark) : null;
    const goal = own ? earlier + length : settings().dailyGoal || 16;
    const clue = !d.howMuch && h("div.pr-clue", btn(".small.quiet", "Give me a hint", () => (fill(clue, h("p", { role: "status" }, worded(textOf(d)(hint(d))))), explainWords([clue]))));
    return h("div.pr-wait",
      h("dl.bignums.pr-figs", figures.map(([t, v]) => h("div", h("dt", t), h("dd", v)))),
      d.lead && h("p.soft", d.lead === true ? "The next spot after the flop is still being solved. Meanwhile, a decision that leads to one." : ""),
      d.again && h("p.soft", "You missed this idea before. Same thinking, new cards."),
      d.round && !roundSaid && (roundSaid = true) && h("p.soft.pr-round", d.round === "some" ? "Some hands you have had come round again from here on." : `You have had all the ${d.round === "all" ? "" : "hard "}hands of this kind. Some of them come round again from here on.`),
      (d.went || d.checked) && h("p.soft.pr-went", { role: "status" }, d.went || "You checked first: here the solver checks nearly every hand."),
      d.pair && h("p.soft.pr-same", d.pair.sizes ? textOf(d)(`The same hand on the same flop. Last time the bet was ${bb(d.pair.first.toCall)} bb, now it is ${bb(d.toCall)} bb. Does the size change your play?`) : `You held these very cards before, on ${ranksOf(d.pair.first.board)}, against the same ${d.seats[d.hero.seat].bet > 0.01 ? "raise" : "bet"}. Does the new flop change your play?`),
      chosen?.spec?.study && !run.all.length && h("p.soft.pr-mixed", chosen.blurb),
      WAYS.has(chosen?.id) && !d.picked && !run.all.length && h("p.soft.pr-mixed", "With most single hands here a bet and a check are both fine. What matters is how often you bet, so that is counted too."),
      partly() && h("p.soft.pr-part", partly(), " ", chosen.whole && h("button.btn.small.quiet", { type: "button", onclick: dealAll }, "Deal all of it")),
      // Before the hand and not only after it, or a play without a mark would be taken for a right one.
      d.marks && h("p.soft.pr-bigonly", "Only big mistakes are marked here. ", !run.all.length && "Any other play gets no grade, and nothing counts towards your progress."),
      h("section.pr-how", h("h3", "How you got here"), way(d)),
      !test && sum([...known.values()].map((l) => l.length)) + run.all.length < NEW_FOR && !d.multi && h("p.soft.pr-seats", seatsSay(d)),
      d.multi && ((l) => h("p.pr-who", h("b", l[0]), " ", l[1]))(whoIsIn(d)),
      !test && clue,
      h("div.pr-run.pr-wide", skill === null ? ring(null, "") : ring(skill / 100, String(skill), { cls: leant ? "warn" : skillTone(skill, mark.length), label: `Score ${skill} out of 100` }),
        h("div", h("h3", nameOf(d.drill)), h("p.soft", mark.length ? `Your score over ${plural(mark.length, "spot")}` : d.marks ? "No score here: only big mistakes are marked" : "Your first spot of this kind")),
        ring(done / goal, String(done), { label: `${done} of ${goal} spots today`, cls: "goal" }),
        h("div", h("h3", done >= goal ? (own ? "Last one done" : "Goal reached today") : `${goal - done} to go ${own ? "in this session" : "today"}`),
          open.length > 0 ? h("div.pr-marks", { role: "img", "aria-label": `${open.filter((e) => scored(e) && e.g.score === 100).length} right of ${open.filter(scored).length}` }, open.slice(-20).map((e) => h("i", { class: tone(e.g) }))) : h("p.soft", "This run starts now."))),
      h("p.pr-wide.pr-keys.soft", "Keys: ", h("kbd", "1"), " to ", h("kbd", String(choices(d).length)), " for an action, or ", h("kbd", "f"), " ", h("kbd", "c"), " ", h("kbd", "r")));
  };

  // The answers and Next share one place on a phone, so the second half of a double tap must do nothing.
  let changed = 0;
  const quick = (ev) => ev?.detail > 0 && performance.now() - changed < 300;
  function pickAct(i) {
    if (!now || now.e || !now.d?.acts[i]) return;
    if (!settings().askConfidence) return askWhy(i);
    clearInterval(clock);
    now.pick = i;
    fill(dock, h("p.pr-ask", `${choices(now.d).find((x) => x.i === i)?.text || actLabel(now.d.acts[i], { pot: potOf(now.d) })}. How sure are you?`),
      h("div.acts", btn("", "Not sure", () => askWhy(i, { conf: "unsure" })), btn(".main", "Sure", () => askWhy(i, { conf: "sure" }))));
  }

  /** Say why first: the reason is asked for while nothing about the answer is on screen. What the check needs is worked out meanwhile. */
  function askWhy(i, extra = {}) {
    if (!settings().thinkFirst) return answer(i, extra);
    if (!now?.d || now.e || now.why) return;
    if (!words) {
      const me = now;
      return void bringWords().then(() => now === me && askWhy(i, extra), () => now === me && !me.e && answer(i, extra)); // without them nobody can be asked
    }
    clearInterval(clock);
    const { d, at } = now;
    const ms = Math.round(performance.now() - at);
    const back = () => {
      now.why.stop();
      now.why = now.pick = undefined;
      root.classList.remove("asking");
      changed = performance.now();
      fill(dock);
      paintActs(d);
      dock.querySelector(".act")?.focus({ preventScroll: true });
    };
    now.pick = i;
    now.why = words.whyPanel(d, i, { word: choices(d).find((x) => x.i === i)?.text || actLabel(d.acts[i], { pot: potOf(d) }), onBack: back, onDone: (said) => {
      if (quick({ detail: 1 })) return; // the second half of a double tap on the action
      now.why.stop();
      answer(i, { ...extra, ms, said });
    } });
    changed = performance.now();
    root.classList.add("asking");
    fill(dock, now.why.el);
    now.why.focus();
    rangeEquity(d).catch(() => {});
  }

  function answer(i, extra = {}) {
    if (!now || now.e) return;
    calm();
    const { d, at } = now;
    const later = inHand(d) && run.all.length > hand.from;
    if (hand && !inHand(d)) dropHand();
    const { late, said, ...kept } = extra;
    d.multi?.latest?.(); // the device may have found a better solution while the player was thinking
    const plan = planBehind(d);
    const did = plan && followed(plan, d, i, { simple: sizeless() && !d.howMuch && byKind(d).length < d.acts.length });
    const e = run.add(d, i, { ...kept, ...(plan && did !== null && { pf: +did }), ...(late && { late: 1 }), ...(sizeless() && !d.howMuch && byKind(d).length < d.acts.length && { sm: 1 }), ...((d.picked || d.howMuch) && { hc: 1 }), ms: kept.ms ?? Math.round(performance.now() - at) });
    if (said) Object.assign(e, { think: said, keep: (why) => run.think(e, why) });
    if (!later && (mode !== "daily" || d.item)) count++; // a look-alike asked for on the way is extra
    now = { d, e };
    changed = performance.now();
    if (held) {
      // The hand goes on without a word: what every answer was worth is told when it is over.
      root.classList.remove("asking");
      keep(null); // it is answered: whoever leaves now is not asked it again
      paintBar(); // the hand is counted from its first answer on; the figures stay those from before it
      goAhead(i);
      return void goOnHand();
    }
    const good = counts(e.g) && e.g.score === 100;
    if (counts(e.g) && !(said && e.g.score === 100)) felt(e.g.score); // a right play is no full success before its reason is checked
    root.classList.remove("asking");
    glide(stage.querySelector(".felt"));
    root.classList.add("done");
    inShort(d);
    paintBar();
    const stand = steps(!!d.step);
    const l = !leant && !test && d.street > 0 && !(d.toCall > 0) && leaning();
    if (l) leant = true;
    const up = stand?.matches(".bg-up"); // the next step has begun: said first, once, where a phone shows it
    const saved = h("p.soft", "Saved to your review list. The idea comes back tomorrow.");
    if (e.memory === "missed") comeBack(e)?.then((ok) => ok && (saved.textContent = "Saved to your review list. The idea comes back in a few hands, and tomorrow."));
    fill(fb, extra.late && h("p.warn", "Time ran out."), up && stand, l && leanCard(l), feedback(e, { answers: run.all,
      onSimilar: !good && counts(e.g) && mode !== "hand" && !test ? () => like(e) : null,
      onMatch: mode !== "hand" && !test ? () => like(e) : null, // after "Check that I understood"
      onStar: d.proxy || d.rough ? null : () => run.star(e),
      lead: d.soon && `${d.moved ? `The hand from ${plural(count - d.soon.asked, "hand")} ago in another spot` : d.near ? `A neighbour of the hand from ${plural(count - d.soon.asked, "hand")} ago, in the same spot` : d.wider ? `The same decision as ${plural(count - d.soon.asked, "hand")} ago, with another hand on another flop` : d.paired ? `A hand like the one from ${plural(count - d.soon.asked, "hand")} ago, on another flop` : `Same idea as ${plural(count - d.soon.asked, "hand")} ago`}${counts(e.g) ? (good ? ", right this time" : ", missed again") : ""}.`,
    }), e.memory === "missed" && saved, e.memory === "learned" && h("p.soft", "Learned. This one leaves your review list."), e.memory === "unsure" && h("p.soft", `${good ? "Right, though you were not sure." : "A small miss, and you were not sure."} It comes back in three days.`), !up && stand);
    if (!later) note(d, counts(e.g) ? good : null); // an uncertain one is done with, but neither right nor wrong
    keep(null);
    if (inHand(d) && !(mode === "hand" && !d.street && d.acts[i].t === "f")) goAhead(i); // a fold before the flop has been told all there is
    // After the flop the same hand can go on. Its turn is worked out while the feedback is read.
    else if (mode !== "hand" && canGoOn(d, i) && playsOn() && mode !== "daily") startHand(d, i);
    else dropHand(); // a fold, say: nothing follows
    const last = length && count >= length;
    const forth = last ? "See the summary" : "Next spot";
    const main = (text, f) => btn(".main.pr-next", [text, h("kbd", "space")], (ev) => !quick(ev) && (calm(), f()));
    const next2 = () => (dropHand(), last ? finish() : next());
    const turned = hand && hand.instead !== null ? insteadSay(d, hand.instead) : null;
    // Under the reason and the rule, which it pushed off the first screen of a phone. The button names the other play as well.
    if (turned) (fb.querySelector(".pr-fb .co") || fb.querySelector(".pr-fb .pr-grade"))?.after(h("p.soft.pr-instead", `${d.freq[i] >= 0.05 ? "Over all its hands the solver" : "The solver"} hardly ever makes this ${isAggro(d.acts[i]) ? (d.acts[i].t === "b" ? "bet" : "raise") : kindOf(d.acts[i])} here, so nothing after it could be graded. If you play on, the hand goes on with ${turned.long}.`));
    // A flop after a 3-bet or 4-bet is the last street with a grade. Said once in a run, where the player would wait for a turn.
    else if (!test && !endSaid && d.view?.agree && d.acts[i].t !== "f" && d.view.next?.(i) !== "show") {
      endSaid = true;
      (fb.querySelector(".pr-fb .co") || fb.querySelector(".pr-fb .pr-grade"))?.after(h("p.soft.pr-instead.pr-ends", `The hand ends here: after a ${/4-bet pot/.test(d.title) ? "4-bet" : "3-bet"} only the flop can be graded so far.`));
    }
    const more = hand ? [main(turned ? `Play on: ${turned.short}` : mode === "hand" ? (now.ends ? "How the hand ended" : "Continue") : "Play on", goOnHand), mode !== "hand" && btn(".quiet", forth, (ev) => !quick(ev) && next2())]
      : [main(last ? forth : "Next", next2), canGoOn(d, i) && mode !== "hand" && btn(".quiet", "Play this hand on", (ev) => !quick(ev) && (calm(), startHand(d, i), goOnHand()))];
    fill(dock, told(e), h("div.pr-on", more));
    if (settings().autoNext && good && !last && !hand && !said && !l) auto = setTimeout(onward, 1100);
  }
  /** The play a hand goes on with in place of the player's own: on a button, and in a sentence. */
  const insteadSay = (d, i) => {
    const a = d.acts[i];
    const what = lower(actLabel(a, { pot: potOf(d) }));
    return { short: what, long: isAggro(a) ? (a.allin ? "an all-in" : a.t === "b" ? `a bet of ${what.replace(/^bet /, "")}` : `a ${what}`) : `a ${what}` };
  };
  /** The hand went on with another play than the player's own: in one sentence. It says how rare the play is, not what it was worth. */
  const wentSay = ({ d, i, on }) => {
    const a = d.acts[i];
    const what = kindOf(a) !== "raise" ? kindOf(a) : a.allin ? "all-in" : a.t === "b" ? "bet" : "raise";
    const size = isAggro(a) && isAggro(d.acts[on]);
    return `${d.freq[i] >= 0.05 ? "Over all its hands the solver" : "The solver"} almost never makes ${size ? `a ${what === "all-in" ? "bet" : what} of your size` : `your ${what}`} on the ${STREETS[d.street].toLowerCase()}, so the hand went on with ${insteadSay(d, on).long}.`;
  };
  const playsOn = () => settings().playOn ?? (!narrow() && !lateShut(2) && !lateCharts("turn")); // a new player gets one decision at a time, and while turns have no grade, or only those solved ahead, nobody is led to one: it is a button beside Next
  const canGoOn = (d, i) => !test && !d.twice && d.street === 1 && !!d.entry && !d.proxy && !d.rough && !!d.view?.next && !["fold", "show"].includes(d.view.next(i)) && !!goesOn(d, i);
  /** Where the hand will be played on, begin with the next street now: for the solver's own play, which is the likeliest answer. Another answer is worked out when it is given. */
  function lookAhead(d) {
    if (hand || mode === "daily" || !playsOn() || d.kind === "question" || !canGoOn(d, d.freq.indexOf(Math.max(...d.freq)))) return;
    further = { d, hand: playOn(d) };
    further.hand.think();
  }
  function startHand(d, i) {
    hand = further?.d === d ? further.hand : playOn(d);
    further = null;
    hand.from = run.all.length - 1;
    goAhead(i);
  }
  /** Work out what follows an answer at once, so the next street is often ready when it is asked for. */
  function goAhead(i) {
    if (mode === "hand") {
      const other = now.d.street ? goesOn(now.d, i) : null; // whole-hand.js goes on with the same one
      hand.instead = other?.instead ? other.i : null;
      const p = hand.act(i, (x) => hand?.show?.(x), { reading: !held }); // whole-hand.js ends it where nobody can say how to play on
      p.catch(() => {});
      now.then = p;
      now.ends = now.d.acts[i].t === "f";
      return;
    }
    // Where nothing after this answer could be graded, the hand goes on from a play the solver does make (hand-line.js). The button names it.
    const way = goesOn(hand.state.decision, i);
    hand.instead = way?.instead ? way.i : null;
    const p = hand.act(way ? way.i : i, (x) => hand?.show?.(x), { reading: true });
    p.catch(() => {});
    now.then = p;
  }
  function dropHand() {
    hand?.stop();
    hand = null;
    further?.hand.stop();
    further = null;
  }
  // Reading the feedback stops the automatic step.
  fb.addEventListener("pointerdown", () => clearTimeout(auto));

  function onward(ev) {
    if (quick(ev)) return;
    calm();
    if (hand && now?.then) return goOnHand();
    if (mode === "hand") return newHand();
    if (length && count >= length) return finish();
    next();
  }

  const OTHER_NOW = "The hand you left could not be brought back, so here is another one.";
  /** The question that was open when the player left. If it cannot be brought back, the run goes on with another one. */
  async function sameAgain() {
    const onProgress = (x) => bringing?.(x);
    if (brought) brought.hear = onProgress;
    const d = (await brought?.d) || (gone ? null : await openQuestion(left, { onProgress }));
    if (d || gone) return d;
    toast(OTHER_NOW);
    if (!feed) return null;
    feed.stop();
    feed = deal();
    return feed.next();
  }
  let bringing = null; // told how the solve goes that the question of an earlier visit needs
  /** What a drill after the flop waits for: flops are stored, so at most a turn, or a turn and a river, is left to solve. */
  const solves = () => {
    if (chosen && fetched(chosen)) return "Fetching the next hand"; // if its file is slow one is looked for here as well (eitherDeal() in drills.js)
    const last = chosen?.plan && onHandFor(chosen) ? Math.max(...chosen.plan.street) : 0;
    return last > 1 ? `Solving a turn${last > 2 ? " and a river" : ""} on this device for the next spot` : "Finding a spot";
  };
  /**
   * A missed idea comes back after a few hands, on another board and with other cards, while it is still fresh what was wrong. It takes no place of its own:
   * in today's session that of a new spot of the same drill. It is dealt only if a look-alike is on hand, never the same hand again.
   */
  function comeBack(e) {
    const id = e.d.card || cardId(e.a);
    const times = e.d.soon ? e.d.soon.times : 0;
    if (!["endless", "drill", "daily"].includes(mode) || chosen?.own || narrow() || times > 1 || back2.length > 1 || back2.some((x) => x.id === id)) return null;
    // A drill with few hands that had its share of today comes back on another day.
    if (mode !== "drill" && back2.filter((x) => x.a.d === e.a.d).length >= roomFor(e.a.d, store.all("sessions"))) return null;
    // Never more than one in four, and near the end of a run a little sooner: after its last hand nothing comes back, and then nothing says that it will.
    const least = Math.max(rested, ...back2.map((x) => x.due + 4));
    let due = Math.max(least, count + 4 + Math.floor(Math.random() * 3));
    if (length && due > length - 1) due = length - 1;
    if (due < Math.max(least, count + 2)) return null;
    const x = { a: e.a, id, times, asked: count, due };
    back2.push(x);
    const drop = () => (back2.splice(back2.indexOf(x), 1), false);
    const like = () => similar(e.a, { avoid: new Set([...feed.avoid, e.d.sig]), flops: boards(), other: true, week: mode !== "drill", hard: !!e.d.picked, signal: feed.abort.signal });
    const same = (d) => sameQuestion(d, e.a);
    const fit = (d) => d && !same(d) && String([...d.hero.cards].sort()) !== String([...e.a.c].sort()) && !d.proxy && !d.rough && !doubtful(d, mainOf(d));
    // Some play has to be graded wrong, or the hand asks nothing. A question of size (late-drills.js) and a pot of several players have their own marks.
    const asks = (d) => d.multi || d.ready || lookOf(d).clear;
    // On Hard another hard hand, or a clear one that belongs to the missed one, with the score of the hard ones. A turn or a river may have to be solved, so few of those are looked at.
    const seek = async (tries = 6) => {
      const d = await like();
      if (!d) return d;
      if (!e.d.picked) return asks(d) && !same(d) ? d : tries > (d.street > 1 ? 5 : 1) && !feed.abort.signal.aborted ? seek(tries - 1) : null;
      const look = Object.assign(lookOf(d), (d.moved || d.near || d.paired || d.wider) && { twin: true });
      return (look.hard || d.moved || d.near || d.paired || d.wider) && fit(d) ? Object.assign(d, { look, picked: true }) : tries > 1 && !feed.abort.signal.aborted ? seek(tries - 1) : null;
    };
    return seek().then((d) => {
      if (!fit(d)) return drop();
      sawBoard(d);
      feed.avoid.push(d.sig);
      x.d = d;
      return true;
    }, drop);
  }
  /** The missed idea whose turn it is, or null. */
  function soonDue() {
    if ((length && count >= length) || count < rested || now?.e?.d?.begins) return null; // between the two hands of a pair nothing comes: the second one speaks of the last
    const i = back2.findIndex((x) => x.d && x.due <= count && (!choosable() || suits(x.d)) && (mode !== "endless" || fits(x.d.street)));
    if (i < 0) return null;
    const x = back2[i];
    const item = mode === "daily" ? feed.place(x.a.d) : null;
    back2.splice(i, 1);
    rested = count + 4; // three of four hands stay new, however many are missed
    return Object.assign(x.d, { card: x.id, soon: { times: x.times + 1, asked: x.asked }, ...(item && { item }) });
  }
  async function next(given) {
    if (mode === "hand" && !given) return newHand();
    given ||= soonDue();
    const me = ++ticket;
    calm();
    dropHand();
    const mine = !!given && given === back;
    const w = wait(mine ? "Bringing back your question" : (test && !count) || (mode === "drill" && chosen.street && !chosen.own && !chosen.quick) ? solves() : "Finding a spot");
    // One line chosen in Study: a rare one can take a minute. After five seconds it says what is being solved, and offers the nearest drill whose hands are here already.
    const line = !given && mode === "drill" && chosen.spec?.study?.line ? chosen.spec : null;
    const long = line && setTimeout(() => {
      if (me !== ticket || gone) return;
      const other = quickOnes(line.study, line.street, line.facing).map(drill).find((d) => d && d.available !== false && (d.street > 1 ? d.ready : d.quick));
      w.say(stillSolving(line.study, line.street), [other && btn(".main", `Meanwhile: ${other.name}`, () => go("practice", { drill: other.id })), btn("", "Choose another drill", finish)]);
    }, 5000);
    bringing = !mine ? null : (x) => me === ticket && !gone && (w.tell(`Bringing back your question. ${left.q.a.s > 1 ? `${["", "", "The turn is", "The turn and the river are"][left.q.a.s] || "It is"} being solved again on this device` : "The flop is being opened"}`), w.progress(x));
    if (feed?.mix) {
      // Postflop only, and the first turn or river is still being worked out: say so, and leave a way out.
      const hear = (x) => me === ticket && !gone && (x ? w.progress(x) : w.say("Working out the next turn or river on this device", toBoth()));
      feed.mix.hear = hear;
      if (feed.mix.solving) hear();
    }
    try {
      const d = await (given || feed.next());
      if (feed?.mix) feed.mix.hear = null;
      if (gone || me !== ticket) return;
      w.stop();
      if (mode === "hand") {
        const x = d && wholeFrom(d, { flops: boards(), hard: hardness() === "hard", turned: !!left?.hand?.turned });
        if (d && !x && mine) toast(OTHER_NOW);
        return x ? take(x, mine ? left.hand : null) : void newHand();
      }
      d ? ask(d) : finish();
    } catch (e) {
      w.stop();
      if (me === ticket) trouble(e);
    } finally {
      clearTimeout(long);
    }
  }
  const like = (e) => next(similar(e.a, { now: true, avoid: new Set([e.d.sig]), signal: feed.abort.signal }));

  /* full hands */
  /** `was`: what this hand had when it was left open: {n: answers given, held}. They belong to it still, and their verdicts wait for its end. */
  function take(x, was) {
    hand = x;
    hand.from = Math.max(0, run.all.length - (was?.n || 0));
    if (was?.wents) hand.wents = [...was.wents];
    if (was?.went) x.state.decision.went = was.went;
    if (was?.checked) x.state.decision.checked = true;
    held = judgedNow() ? null : was?.held || { score: run.score, streak: run.streak, lost: run.lost };
    paintBar();
    show(x.state);
    x.think();
  }
  const dealt = new Set(); // hands before the flop that this run has had
  async function newHand() {
    const me = ++ticket;
    const w = wait("Dealing a hand");
    try {
      hand?.stop();
      const x = await dealWhole({ n: tableNow(), flops: boards(), avoid: dealt, hard: hardness() === "hard" });
      if (gone || me !== ticket) return x.stop();
      w.stop();
      dealt.add(x.state.decision.sig);
      take(x);
      bringWords().catch(() => {});
    } catch (e) {
      w.stop();
      trouble(e);
    }
  }
  async function goOnHand() {
    const p = now?.then;
    if (!p) return mode === "hand" ? newHand() : next();
    const me = ++ticket;
    const shares = dock.querySelector(".told");
    const w = wait("The solver is working out the next card", true);
    // The answer stays where it is until the card comes: nothing moves while it is still being read.
    root.classList.toggle("done", !!shares);
    fill(dock, shares);
    if (mode !== "hand") fill(dock, shares, btn("", length && count >= length ? "See the summary" : "Next spot instead", () => (ticket++, w.stop(), dropHand(), length && count >= length ? finish() : next())));
    hand.show = w.progress;
    hand.hurry();
    try {
      const s = await p;
      w.stop();
      if (!gone && me === ticket) show(s);
    } catch {
      w.stop();
      if (gone || me !== ticket) return;
      if (mode === "hand") return show({ over: "off", say: "This hand could not be played on just now. Perhaps the connection is gone." });
      trouble(new Error(navigator.onLine === false ? "The rest of this hand needs a connection, so it stops here." : "The solver could not follow this line any further, so the hand stops here."));
    }
  }
  const show = (s) => {
    if (s.went) (hand.wents ||= []).push(wentSay(s.went)); // in words, so that they can be kept with a hand that is left open
    if (!s.over) {
      if (s.went && held) s.decision.went = hand.wents.at(-1);
      if (mode === "hand" && s.decision.board.length === 3 && !hand.saw) (hand.saw = true), sawBoard(s.decision);
      return ask(s.decision);
    }
    held = null;
    paintBar();
    recap(s);
  };
  function recap(s) {
    now = null;
    root.classList.add("done");
    const { entry } = hand;
    const mine = run.all.slice(hand.from);
    const base = mine[mine.length - 1]?.d;
    const names = entry && seatsOf(entry);
    const early = s.over === "pre" || s.over === "off"; // before the flop, or where nobody can say how to play on
    /** What had just been dealt when a decision came: the player's own cards, the flop, or one more card. */
    const dealtOn = (e) => (e.d.street ? e.d.board.slice(e.d.street === 1 ? 0 : -1) : e.d.hero.cards);
    const final = early ? base && { ...base, toCall: 0 } : base && { ...base, board: s.board, pot: s.pot, street: s.board.length - 2, toCall: 0, seats: base.seats.map((q, i) => ({ ...q, bet: 0, stack: entry.seats.includes(i) ? s.stacks[entry.seats.indexOf(i)] : q.stack })) };
    const who = names?.[s.seat];
    const line = early ? (s.over === "off" ? (["flop", "split", "thin"].includes(s.why) ? "The hand ends on the flop" : "The hand stops here") : s.say) : s.turned ? "The hand is over" : s.over === "fold" ? (s.won ? `${who} folds. You win ${unit().chips(s.pot - s.rake)}.` : `You fold. ${who} had this:`) : s.won === 1 ? `You win ${unit().chips(s.pot - s.rake)} at showdown.` : s.won === 0 ? `${who} wins ${unit().chips(s.pot - s.rake)} at showdown.` : `Split pot, ${unit().chips((s.pot - s.rake) / 2)} each.`;
    fill(stage, h("div.pr-spot", h("b", line), s.over === "off" || s.turned ? h("span.soft", "No result") : h("span.soft.num", `${unit().money ? (s.net > 0 ? "+" : "") + unit().chips(s.net) : gain(s.net, 1)} for the hand${s.won && s.rake ? `, after rake of ${unit().say(s.rake)}` : ""}`)), final && pokerTable(final, early ? {} : { reveal: { [s.seat]: s.villain } }));
    const graded = mine.filter(judged);
    const lost = sum(graded.map((e) => e.g.loss || 0));
    const wrong = graded.filter((e) => e.g.score < 100);
    const worst = wrong.sort((a, b) => (b.g.loss || 0) - (a.g.loss || 0))[0];
    const say = (e, i) => (e.a.sm && isAggro(e.d.acts[i]) ? (e.d.acts[i].t === "b" ? "bet" : "raise") : lower(actLabel(e.d.acts[i], { pot: potOf(e.d) })));
    const does = (e, i) => say(e, i).replace(/^all-in/, "go all-in");
    const peak = Math.max(0.25, ...graded.map((e) => e.g.loss || 0));
    const said = handSum({ all: mine.length, graded: graded.length, lost, worst: worst && { street: STREETS[worst.d.street].toLowerCase(), did: does(worst, worst.i), best: does(worst, mainOf(worst.d)), loss: worst.g.loss || 0 } }, value2);
    const lead = h("div.pr-lesson", h("h2", said.title), h("p", said.text));
    const whys = new Map(mine.map((e) => [e, h("small.pr-whyso")])); // the reason under each wrong answer, once it is known
    // What the whole hand teaches, once the solutions have been read for it. With one decision the answer has said it all.
    if (mine.length > 1) storyOf(mine, judged, { low: lowGame({ live: isLive(), ...blinds(settings().stakes) }) }).then((story) => {
      whys.forEach((el, e) => ((x) => x?.wrong && x.why && e !== worst && fill(el, textOf(e.d)(x.why.split(/(?<=[.!?]) /).slice(0, 2).join(" "))))(story[mine.indexOf(e)])); // the worst one is what the words above are about
      const l = lessonOf(story, { won: s.turned ? 0 : s.net || 0 });
      if (!l || !lead.isConnected) return;
      fill(lead, h("h2", l.head), h("p", textOf(...mine.map((e) => e.d))(l.text)), l.rule && h("div.co-tip", h("b", "Remember: "), l.rule), l.low && h("p", h("b", "At low stakes. "), textOf(...mine.map((e) => e.d))(`${l.low.where}: ${l.low.text}`), h("span.soft", ` ${JUDGEMENT}`)), worst && h("p.soft", `The dearest decision, on the ${STREETS[worst.d.street].toLowerCase()}, cost about ${value2(worst.g.loss || 0)}${lost - (worst.g.loss || 0) < 0.005 ? "" : ` of ${value2(lost)} in all`}.`));
      explainWords([lead]);
    }).catch((e) => console.warn("hand", e));
    // A hand of one decision: the answer to it says all there is.
    // One hand cannot show that somebody always checks, or always bets: with most hands both are fine. Said once in a run, when the count shows it.
    const l = mode === "hand" && !leant && mine.some((e) => e.d.street) && leaning();
    if (l) leant = true;
    if (mode === "hand" && mine.length === 1 && !judgedNow()) fill(fb, feedback(mine[0], { answers: run.all, onStar: mine[0].d.proxy || mine[0].d.rough ? null : () => run.star(mine[0]) }));
    else fill(fb, h("div.stackv.pr-review", lead,
      h("p.soft", `${s.over === "off" ? `${s.say} What you did until then still counts.` : s.turned ? `${hand.wents?.length ? hand.wents.join(" ") : "The hand went on with another play than yours."} So the result is not yours, but all your answers count.` : "The result is luck, this is the part you control."}${mode === "hand" && hardness() !== "hard" ? ` Flops are often picked so that there is something to decide.${["flop", "split", "thin"].includes(s.why) ? "" : " The turn and the river come as they fall."}` : mode === "hand" ? " On Hard most hands are picked so that the usual habits go wrong, so do not count how often each comes, or how often the other player folds." : isBeginner() ? "" : " Some turn and river cards are picked to leave you a real decision, so do not count how often each comes."} Tap a decision to look at it again.`),
      list(mine, (e) => STREETS[e.d.street], (e) => [whys.get(e), h("i.pr-cost", { "aria-hidden": "true", hidden: !(graded.includes(e) && e.g.loss > 0.004), class: e === worst ? "worst" : "", style: { width: pct(graded.includes(e) ? Math.min(1, (e.g.loss || 0) / peak) : 0) } })], ...(mode === "hand" ? [dealtOn] : [])),
      (lost > 0.004 || graded.length < mine.length) && h("p.soft", graded.length < mine.length ? `${lost > 0.004 ? "Longer bars cost more. " : ""}Decisions that are too close to call, or where the solver's own answer is rough or uncertain, are not graded.${mine.some((e) => e.g?.late) ? ` ${lateBack()}` : ""}` : "Longer bars cost more."),
      s.trail && h("details", h("summary", "The whole hand"), h("ol.pr-facts", [...(base ? linesOf(base).slice(0, base.history.findIndex((x) => x.startsWith("Flop"))) : []).filter((x) => !/ folds$/.test(x)), ...s.trail.map((t) => (t.a ? `${STREETS[t.street]}: ${unit().money && t.a.to ? withAmount(actSay(names[entry.seats[t.p]], t.a), t.a.to) : actSay(names[entry.seats[t.p]], t.a)}` : null)).filter(Boolean)].map((t) => h("li", unit().text(t)))))));
    if (l) fb.firstElementChild.before(leanCard(l));
    if (s.over === "off" && !fb.querySelector(".pr-review")) ((el, at) => (at ? at.after(el) : fb.append(el)))(h("p.pr-stop", h("b", "Why it stops here: "), s.say), fb.querySelector(".pr-grade"));
    const last = length && count >= length;
    fill(dock, btn(".main.pr-next", [mode === "hand" ? "Next hand" : last ? "See the summary" : "Next spot", h("kbd", "space")], mode === "hand" ? newHand : () => (dropHand(), last ? finish() : next())));
    scrollTo(0, 0);
  }

  /** The missed hands of this run once more, one after another, as they were: nothing says what was wrong until they are answered. */
  function playAgain(es) {
    const all = es.map((e) => e.a);
    let i = 0;
    const make = async (opt) => {
      while (i < all.length) {
        const a = all[i++];
        const d = await replay(a, { background: true, signal: opt.signal }).catch(() => null);
        if (opt.signal.aborted) return null;
        if (d && !doubtful(d, mainOf(d))) return Object.assign(d, { twice: true, card: cardId(a) });
      }
      return null;
    };
    gone = true;
    start(el, { mode: "drill", d: { id: "again", make, own: true, again: all.length }, title: all.length > 1 ? "Your missed hands" : "Your missed hand", exit });
  }
  /** Rows of answers that open again on tap. */
  const list = (es, lead, bar, cards = (e) => e.d.hero.cards) => h("div.pr-list", es.map((e) => h("button", { type: "button", onclick: () => reopen(e) },
    h("span.cards", cards(e).map((c) => card(c, { small: true }))),
    h("span", h("b", lead ? lead(e) : e.d.title), h("small", e.a.sm && isAggro(e.d.acts[e.i]) ? (e.d.acts[e.i].t === "b" ? "bet" : "raise") : lower(actLabel(e.d.acts[e.i], { pot: potOf(e.d) }))), bar?.(e)),
    h("span.num", { class: judged(e) ? tone(e.g) : "soft" }, !counts(e.g) ? labelOf(e.g) : !judged(e) && !e.d.rough ? "Not graded" : e.g.close && !e.g.also && !closeSize(e.d, e.i, e.g) ? "Close" : labelOf(e.g), h("small", e.g.loss > 0.004 && !e.d.rough && !e.d.proxy ? gain(-e.g.loss) : "")))));
  /** One answer once more. `on`: what comes after it, in place of the way back. */
  function reopen(e, on) {
    if (e.light) {
      // Its solution was let go of (Run.lighten): it comes back first, so that the tutor and Study have what they had. Without it the answer still opens.
      if (e.light === "coming") return;
      e.light = "coming";
      const say = setTimeout(() => toast("Opening the hand"), 300);
      const open = () => (clearTimeout(say), (e.light = false), root.isConnected && !gone && reopen(e, on));
      return void relive(e.d, e.a).then(open, open);
    }
    if (e.bare) return void whole(e).then(() => root.isConnected && !gone && reopen(e), () => toast("This hand cannot be opened."));
    const keep = [...root.children].map((x) => [x, [...x.childNodes]]);
    const was = [root.className, now];
    const at = scrollY;
    const sides = [stage, fb].map((x) => [x, x.scrollTop]); // on a computer the columns scroll by themselves
    now = on ? { d: e.d, e } : null;
    root.className = "pr split done";
    fill(stage, h("div.pr-spot", h("b", e.d.title), h("span.soft", story(e.d))), pokerTable(e.d));
    inShort(e.d);
    fill(fb, feedback(e, { answers: run.all, onStar: e.d.proxy || e.d.rough ? null : () => run.star(e) }));
    fill(dock, told(e), h("div.pr-on", btn(".main.pr-next", [on ? "Next spot" : "Back", h("kbd", "space")], (onSpace = () => {
      onSpace = null;
      if (on) return on();
      keep.forEach(([x, kids]) => x.replaceChildren(...kids));
      [root.className, now] = was;
      hush();
      scrollTo(0, at);
      sides.forEach(([x, y]) => (x.scrollTop = y));
    }))));
    scrollTo(0, 0);
  }
  let onSpace = null;

  function finish(anyway) {
    calm();
    ticket++;
    feed?.stop();
    dropHand();
    if (count && !chosen?.own && mode !== "warmup") dropOpen(mode);
    if (!count || !(run.all.length + run.asked.length)) {
      exit();
      if (test && !count && feed.done) toast("No spots of this kind could be dealt just now. The re-test stays on offer.");
      return;
    }
    if (!words && anyway !== true) return void bringWords().catch(() => {}).then(() => gone || over || finish(true)); // the look back is one of them; without a connection the summary stands without it
    over = true;
    mark(null);
    now = null;
    root.className = "pr split over";
    menu.hidden = true;
    const onlyBig = run.all.length > 0 && run.all.every((e) => e.d.marks); // nothing but flops on which big mistakes are marked: there is no score, and no play was right
    const wrong = run.all.filter((e) => e.g.score < 100).sort((a, b) => a.g.score - b.g.score || (b.g.loss || 0) - (a.g.loss || 0));
    const by = new Map();
    const asked = run.asked.length;
    const right2 = run.asked.filter((e) => e.right).length;
    fill(bar, h("h1", mode === "daily" ? (length && count >= length ? "Today's session is done" : "So far today") : mode === "warmup" && count >= length ? "You are warmed up" : "Summary"));
    if (!run.all.length) {
      fill(stage, h("div.pr-sum", h("div", h("b.num", `${right2} of ${asked}`), h("span", "right"))));
      fill(fb, h("div.stackv", h("h2", "What to look at"), run.asked.filter((e) => !e.right).slice(0, 12).map((e) => h("p", h("b", e.q.title), ". ", e.q.after[0])), right2 === asked && h("p.soft", "Every answer was right.")));
      fill(dock, btn(".main", "Go again", () => (gone = true, start(el, { mode, d: chosen, title, exit }))), btn("", "All drills", exit));
      return;
    }
    // Today's session may have been played in parts, and a re-test cut short: the summary covers all of them.
    const parts = test || mode === "warmup" ? [store.get("sessions", run.id)].filter(Boolean) : mode === "daily" ? store.all("sessions").filter((x) => x.mode === "daily" && day(x.start) === date) : [];
    const part = flatten(parts);
    const said = parts.flatMap((x) => x.asks || []);
    const one = part.length > 0 && oneThing(part, DRILLS);
    const rows = part.length ? part.map((a) => [a.d, a.score]) : run.all.filter(scored).map((e) => [e.d.drill, e.g.score]);
    const after = part.length ? evOf(part) : evOfRun(run.all.filter(scored));
    const open = part.length ? parts.flatMap((x) => x.hands).filter((a) => !counts(a.g)).map((a) => tiedBy(a, a.a)) : run.all.filter((e) => !scored(e) && !e.d.marks).map((e) => e.g.tied || false);
    const unsure = open.length;
    const why = [open.includes(true) && "too close to call wrong", open.includes("rough") && "not measured well enough", open.includes(false) && "the solver is not sure there"].filter(Boolean).join(", or ");
    const mean = (l) => (l.length ? String(Math.round(sum(l.map((x) => x[1])) / l.length)) : "None");
    rows.forEach((x) => by.set(x[0], [...(by.get(x[0]) || []), x]));
    const [q1, q2] = said.length ? [sum(said.map((x) => x.ok)), said.length] : [right2, asked];
    const lean = !test && leaning();
    // Whole hands: what was done nearly every time, with the hands where that was wrong, before any score.
    const mine = mode === "hand" ? run.all.filter(countable) : [];
    const habit = mine.length ? habitOf(mine.map((e) => e.a)) : null;
    const shows = habit ? habit.at.slice(0, 4).map((i) => mine[i]) : [];
    const habitPanel = habit && ((s) => h("div.panel.pr-work.pr-habit", h("h2", s.head), list(shows, (e) => `${STREETS[e.d.street]}: ${e.d.title}`), h("p", s.count), h("p", s.why), h("p", h("b", "Do this instead: "), s.fix)))(habitSay(habit, shows.length));
    const seats = chosen?.spec?.study?.seats ? foldsBySeat(run.all.map((e) => ({ seat: /^BB vs (\w+)/.exec(e.d.title)?.[1], a: e.a }))) : [];
    const every = store.all("sessions");
    const harder = mode === "daily" && rows.length > 0 && profile(every).level > profile(every.filter((x) => !parts.some((y) => y.id === x.id))).level;
    const graded = run.all.filter(judged).length; // of this run alone, which the list below is about
    // On a phone the hands to look at come first, and this list after them.
    const byDrill = by.size > 1 && h("div.stackv", h("h2", "By drill"), h("div.pr-table", [...by].map(([id, es]) => [id, es, sum(es.map((x) => x[1])) / es.length]).sort((a, b) => a[2] - b[2])
      .map(([id, es, s]) => h("div", h("span", nameOf(id)), h("span.num.soft", plural(es.length, "spot")), h("b.num", String(Math.round(s)))))));
    const narrow = matchMedia("(max-width:760px)").matches;
    // A day played in parts is summed up by the day (workOn), one played in one go by the look back, never by both.
    const inOne = mode === "daily" && part.length > 0 && part.length === fresh().filter(scored).length;
    lookBack = inOne || !(mode === "daily" || mode === "warmup" || chosen?.again) ? words?.sessionPanel(fresh(), { lean, habit: habit || (mode === "hand" && lean) || null, list: (es) => list(es), tenBelow: true, clean: `${flawless(graded, graded < run.all.length)} ` }) : null;
    if (mode === "daily" && !lookBack?.ideas.length) lookBack = (lookBack?.stop(), null);
    const idea = lookBack?.ideas[0];
    const ten = lookBack?.ten; // what to do about it: the first button below, in sight on every screen
    const tenBtn = (cls) => h("button.btn.pr-ten" + cls, { type: "button", onclick: () => (gone = true, go("practice", { ...ten, most: 10 })) }, "Ten hands on exactly this", h("small", unit().text(ten.say || nameOf(ten.drill))));
    // The list of drills names the same thing as this summary, with the same ten hands.
    if (mode === "daily") closeDay(one, run, date, idea && { drill: ten?.drill || idea.hand.d.drill, text: `${cap(idea.text)}. ${idea.ask}`, ...(ten && { ten }) });
    // What was counted and how. On a phone it comes last, or it pushes what to take from the run off the screen.
    const notes = [
      ((l) => l.length > 0 && h("p.soft.pr-hardrun", `${plural(l.length, "hard hand")}, ${l.filter((e) => e.g.score === 100).length} right. Hard hands do not lower your averages in Progress.`))(run.all.filter((e) => scored(e) && (e.d.picked || e.d.look?.hard))),
      unsure > 0 && h("p.soft", `${plural(unsure, "more answer")} ${unsure === 1 ? "is" : "are"} not graded and not counted: ${why}.`),
      run.all.some((e) => e.d.marks) && h("p.soft", `Three-way flops are not in the score, because only big mistakes are marked there. You made ${plural(run.all.filter((e) => e.d.marks && counts(e.g)).length, "marked mistake")} in ${plural(run.all.filter((e) => e.d.marks).length, "spot")}.`),
    ].filter(Boolean);
    const missed = run.asked.filter((e) => !e.right);
    const shown1 = wrong.length === 1 && idea?.hand === wrong[0]; // the one miss stands above already
    fill(stage, test && testView(about.id), habitPanel, lean && !(habit?.free && habit.act === lean.act && habit.street === lean.street) && leanPanel(lean), mode === "warmup" && h("div.panel.pr-work", h("h2", one ? "One thing to take to the table" : "Ready"), h("p", one ? unit().text(`${nameOf(one.drill)}: ${lower(one.text)}`) : "Nothing went wrong that is worth thinking about tonight."), h("p.soft", "Ten hands are a warm-up, not a test. The score says nothing about how tonight will go.")),
      mode === "daily" && !lookBack && !(lean && !one) && workOn(one, length && count >= length, { graded: rows.length, open: unsure > 0 || !run.all.every(judged), harder }), h("div.pr-sum", onlyBig ? [
      h("div", h("b.num", String(run.all.length)), h("span", run.all.length === 1 ? "spot" : "spots")),
      h("div", h("b.num", String(wrong.length)), h("span", wrong.length === 1 ? "marked mistake" : "marked mistakes"))] : [
      h("div", h("b.num", mean(rows)), h("span", "score out of 100")),
      h("div", h("b.num", String(rows.length)), h("span", rows.length === 1 ? "spot" : "spots")),
      h("div", h("b.num", String(rows.filter((x) => x[1] === 100).length)), h("span", "right"))],
      q2 > 0 && h("div", h("b.num", `${q1} of ${q2}`), h("span", run.asked.some((e) => e.t.y === "which") ? "questions right" : "range questions right")),
      after.evHands > 0 && h("div", h("b.num", unit().money ? unit().say(after.evLost) : after.evLost.toFixed(2)), h("span", unit().money ? "lost after the flop" : "bb lost after the flop"))),
      chosen?.book && ((t) => t && h("p.pr-kept", t))(runSay(run.all)),
      chosen?.id === "vs-3bet" && ((l) => l.length > 0 && h("div.stackv.pr-threesum", h("h2", "Facing a 3-bet"), l.map((t) => h("p", t))))(threeSum(run.all)),
      !test && stepPanel(),
      !narrow && notes,
      seats.length > 0 && h("div.stackv.pr-seatsum", h("h2", "How often you folded"), h("p", seatsSum(seats)), h("div.pr-table", seats.map((x) => h("div", h("span", `Against ${x.seat}`), h("span.num.soft", `solver about ${x.solver}`), h("b.num", `${x.folds} of ${x.n}`))))),
      !narrow && byDrill);
    // One verdict is enough when the session above already says that nothing stood out.
    const quiet = !wrong.length && (mode === "daily" ? length && count >= length : lookBack?.clean && !run.all.some((e) => e.a.why?.v === "wrong"));
    fill(fb, lookBack?.el, words?.reasonsPanel(run.all, (es) => list(es), { told: lookBack?.ideas.some((x) => x.reason) }), !quiet && h("div.stackv", h("h2", wrong.length ? (shows.length && wrong.length > shows.length ? "Also worth another look" : "Worth another look") : onlyBig ? "No marked mistake" : !graded ? "Nothing was graded" : rows.length > run.all.length ? "Nothing to fix since you carried on" : run.all.some((e) => e.a.why?.v === "wrong") ? "No play to fix, but a reason" : lean ? "No single answer to fix" : "Nothing to fix"),
      wrong.length > 10 && h("p.soft", `The ten worst of ${wrong.length}. The others come back in Review mistakes.`),
      wrong.length > 0 && btn(".small.pr-replay", wrong.length > 1 ? `Play ${wrong.length > 10 ? "these ten" : wrong.length > 2 ? `these ${wrong.length}` : "both"} again` : "Play it again", () => playAgain(wrong.slice(0, 10))),
      shown1 ? null : wrong.length ? list(wrong.slice(0, 10).filter((e) => !shows.includes(e))) : h("p.soft", onlyBig ? NO_MARK : lean ? "No single answer was marked as a mistake. How often you do it is what to work on: see above." : `${flawless(graded, graded < run.all.length)} ${graded ? "Try a harder drill" : "Try another drill"} or the endless mix.`)),
      missed.length > 0 && h("div.stackv.pr-askmiss", h("h2", missed.length > 1 ? "Range questions you missed" : "The range question you missed"), missed.slice(0, 12).map((e) => h("p", h("b", e.q.title), ". ", h("span.soft", e.q.ask), " ", e.q.after[0]))), narrow && byDrill, narrow && notes.length > 0 && h("div.stackv.pr-notes", notes));
    if (mode === "daily") {
      const more = date === day() && store.get("meta", "daily")?.todo?.length;
      const second = ten && !more ? "" : ".main";
      const on = btn(second, more ? `Carry on, ${more} left` : "Play on in the endless mix", () => (gone = true, more ? startDaily(el, exit) : start(el, { mode: "endless", title: "Endless", exit })));
      fill(dock, ten && tenBtn(second ? "" : ".main"), on, btn("", "All drills", exit));
      if (!more) upNext(on, () => (gone = true), second);
    } else if (mode === "warmup") fill(dock, count < length ? btn(".main", `Carry on, ${length - count} left`, () => (gone = true, startWarm(el, exit))) : btn(".main", playingLive() ? "To your session" : "Start the session", () => (gone = true, go("more", { page: "live" }))), btn("", "All drills", exit));
    else if (test) fill(dock, btn(".main", "See your progress", () => (gone = true, go("progress"))), ten && tenBtn(""), btn("", "All drills", exit));
    else if (chosen?.again) fill(dock, btn(".main", "Endless practice", () => (gone = true, start(el, { mode: "endless", title: "Endless", exit }))), btn("", "All drills", exit));
    else fill(dock, ten && tenBtn(".main"), btn(ten ? "" : ".main", "Go again", () => (gone = true, start(el, { mode, d: chosen, title, exit, most }))), btn("", "All drills", exit));
    scrollTo(0, 0);
  }

  const onKey = (ev) => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat || ev.target.closest?.("input,textarea,select,[role=dialog],dialog")) return;
    if (ev.key === "Escape" && !menu.hidden) return ev.preventDefault(), toggleMenu(true);
    const onButton = ev.target.closest?.("button,a,summary");
    if (ev.key === " " || ev.key === "Enter") {
      // Inside the table or feedback, a focused button keeps its own meaning.
      if (onButton && (!dock.contains(onButton) || now?.why)) return;
      if (now?.why) return ev.preventDefault(), now.why.send();
      if (skip) return ev.preventDefault(), skip(true);
      const b = dock.querySelector(".pr-next") || (now?.pick !== undefined && dock.querySelector(".btn.main"));
      if (b) ev.preventDefault(), b.click();
      return;
    }
    if (now?.why && now.why.key(+ev.key - 1)) return ev.preventDefault();
    if (!now || now.e || now.pick !== undefined) return;
    const k = ev.key.toLowerCase();
    let i = /^[1-9]$/.test(k) ? +k - 1 : -1;
    if (now.q) {
      if (now.q.options[i]) ev.preventDefault(), answerRange(i);
      return;
    }
    const a = now.d.acts;
    if (i >= 0) i = choices(now.d)[i]?.i ?? -1;
    if (now.d.howMuch && /^[fcxrb]$/.test(k)) return;
    if (k === "f") i = a.findIndex((x) => x.t === "f");
    if (k === "c" || k === "x") i = a.findIndex((x) => x.t === "c" || x.t === "x");
    if (k === "r" || k === "b") i = choices(now.d).find((x) => isAggro(x.a))?.i ?? -1;
    if (a[i]) ev.preventDefault(), pickAct(i);
  };
  document.addEventListener("keydown", onKey);
  // After a tap or click the space bar goes back to meaning "next".
  root.addEventListener("click", (ev) => ev.detail > 0 && !document.activeElement?.matches("input,textarea") && document.activeElement?.blur?.());

  // After an answer a swipe to the left turns the page, like Next. A swipe from the edge belongs to the phone.
  let from = null;
  const still = "textarea,input,.scroll,.seg,.grid13,.tv";
  root.addEventListener("touchstart", (ev) => {
    const t = ev.touches[0];
    from = ev.touches.length === 1 && t.clientX > 24 && t.clientX < innerWidth - 24 && !ev.target.closest?.(still) ? { x: t.clientX, y: t.clientY, t: performance.now() } : null;
  }, { passive: true });
  root.addEventListener("touchend", (ev) => {
    const t = ev.changedTouches[0];
    if (from && root.classList.contains("done") && menu.hidden && getSelection()?.isCollapsed !== false && from.x - t.clientX > 90 && Math.abs(from.y - t.clientY) < 40 && performance.now() - from.t < 600) dock.querySelector(".pr-next")?.click();
    from = null;
  }, { passive: true });

  paintBar();
  if (shows) back2.push(...shows.soon);
  const back = left?.q ? sameAgain() : null;
  // Left after the last answer: only the summary was still to come.
  if (left && !back && length && count >= length) finish();
  else if (shows && !back && feed) reopen(shows.e, () => next());
  else next(back);
  return {
    /** The answer on screen, for the way back from Study. */
    answered: () => (over || chosen?.own || !now?.e || hand?.state?.trail?.length > 1 ? null : { e: now.e, mode, drill: chosen?.id, soon: back2.filter((x) => x.d), t: Date.now() }),
    /** What show() needs to go on with this later. A hand from the tutor or the history has no such name. */
    place: () => (over || chosen?.own ? null : { ...(mode === "drill" ? { drill: chosen.id, ...(chosen.everything && { everything: true }) } : { mode, ...(test && { focus: about.id }) }), resume: true }),
    /** The summary, or an answer opened from it, for the way back from Study: the same elements, so rows stay open and nothing is worked out again. */
    summary() {
      if (!over) return null;
      const at = [root, ...root.querySelectorAll("*")].filter((x) => x.scrollTop > 0).map((x) => [x, x.scrollTop]);
      const [page, main] = [scrollY, document.getElementById("main")?.scrollTop || 0];
      const run = {
        sleep() {
          calm();
          document.removeEventListener("keydown", onKey);
        },
        wake(to) {
          el = to;
          fill(el, root);
          document.addEventListener("keydown", onKey);
          const back = () => {
            if (!root.isConnected) return;
            at.forEach(([x, y]) => (x.scrollTop = y));
            document.getElementById("main")?.scrollTo?.(0, main);
            scrollTo(0, page);
          };
          back();
          requestAnimationFrame(back); // the screen puts itself at its top once more when it is there
        },
      };
      return { run, of: this, t: Date.now() };
    },
    stop() {
      gone = true;
      ticket++;
      calm();
      lookBack?.stop();
      feed?.stop();
      brought?.stop.abort();
      dropHand();
      document.removeEventListener("keydown", onKey);
    },
  };
}

const backsUp = () => {
  const backs = (n) => Array.from({ length: n }, (_, i) => h("span.deal", { style: { "--i": i } }, card(0, { back: true })));
  return h("div.felt", { "aria-hidden": "true" }, tableTop(), h("div.middle", h("div.board", backs(3))), h("div.seat.hero", { style: { left: "50%", top: "88%" } }, h("span.cards.mine", card(0, { back: true }), card(0, { back: true }))));
};

/* ---------- choosing what to practise ---------- */

let current = null;
export const place = () => current?.place();
/** The run on screen stands in the browser's own step (`at`), so that loading the page again leads back to its hand and not to the list. `null`: there is none to go on with. */
function mark(at) {
  try {
    const { at: was, ...rest } = history.state || {};
    if (location.hash === "#practice" && (at || was)) history.replaceState({ ...rest, ...(at && { at }) }, "", location.href);
  } catch { /* a sandboxed page may not touch history */ }
}
const marked = () => {
  try {
    return history.state?.at || null;
  } catch {
    return null;
  }
};
let pg = null; // a run begun from the list is a step the back button undoes
let warming = null; // solving flops while the player chooses
let reopening = null; // the question that was left open, on its way back meanwhile: {q, d, stop, hear}
/**
 * Have ready what the player is likely to ask for: first the question that was left open (a turn or river has to be solved again for it), then flops for
 * today's session, or else the common spots.
 */
function warm(todo, open) {
  warming?.abort();
  reopening?.stop.abort();
  const back = (reopening = open?.q ? { q: open.q, d: null, stop: new AbortController(), hear: null } : null);
  if (back) back.d = new Promise((r) => setTimeout(r, 200)).then(() => (back.stop.signal.aborted ? null : openQuestion(open, { background: true, signal: back.stop.signal, onProgress: (x) => back.hear?.(x) }))).catch(() => null);
  const stop = (warming = new AbortController());
  const list = [...new Set(todo.map((x) => x.id))].map(drill).filter((d) => d?.street);
  setTimeout(async () => {
    try {
      await back?.d;
      for (const d of list.length ? list : [drill("cbet-ip"), drill("vs-cbet")]) if (!stop.signal.aborted && !d.quick) await stock(d, { signal: stop.signal, wide: false }, 1);
    } catch { /* practice solves them when it needs them */ }
  }, 1200);
}
function start(el, o) {
  warming?.abort();
  const brought = o.from?.q && reopening?.q === o.from.q ? reopening : null;
  if (!brought) reopening?.stop.abort();
  reopening = null;
  current?.stop();
  mark(null);
  current = trainer(el, { ...o, brought });
  mark(current.place());
}

/** Start a drill. A custom one with nothing the solver is sure of says so first, and is dealt when the player still wants it. */
/** `most`: so many hands and then the summary, as after "Ten hands on exactly this". */
function startDrill(el, d, exit, most) {
  const begin = (x) => start(el, { mode: "drill", d: x, title: x.book ? "My plan" : x.name, exit, most });
  if (d.sure !== "none" || d.everything || !sureSays(d.sure, d.spec)) return begin(d);
  warming?.abort();
  current?.stop();
  current = null;
  fill(el, h("div.load.pr-rougher", h("h2", d.name), h("p", sureSays(d.sure, d.spec)), h("p.soft", "Practice leaves them out unless you turn on Every kind of spot in Settings. You can still play them: take close answers loosely."),
    h("div.wrap", btn(".main", "Deal them anyway", () => begin(wider(d))), btn("", "Back to practice", exit))));
}

function picker(el) {
  pg.front();
  const home = () => pg.close();
  const begin = (o) => (pg.open("run"), start(el, { ...o, exit: home }));
  const play = (d) => (d.available === false ? toast(d.error || "This drill is not available yet.") : (pg.open("run"), startDrill(el, d, home)));
  const sessions = store.all("sessions");
  const all = flatten(sessions);
  const every = flatten(sessions, { all: true });
  const found = analyse(sessions);
  const by = new Map();
  for (const a of all) by.set(a.d, [...(by.get(a.d) || []), a]);
  const plan = today(sessions, found);
  const left = leftOpen();
  const focused = focus();
  const weak = found.leaks.filter((l) => l.drill && (!onlySure() || SURE.has(l.drill)) && l.drill !== "full-hand" && drill(l.drill)?.available !== false && drill(l.drill)).sort((a, b) => (b.drill === focused?.drill) - (a.drill === focused?.drill)).slice(0, 3);

  const line = (title, words, end, onclick, extra) => h("li.pr-line", h("button", { type: "button", onclick }, h("span", h("b", title), h("small", words)), end || icon("next")), extra);
  const row = (d, extra) => {
    const l = by.get(d.id) || [];
    const lean = l.length > 0 && leanOf(every.filter((a) => a.d === d.id));
    const s = l.length ? mastery(averaged(l).map((a) => a.score)) : null;
    return line(d.name, d.error || [d.id === "open" && onlySure() ? "Everyone folds to you. Raise or fold." : d.blurb, sureSays(d.sure || "all", d.spec)].filter(Boolean).join(" "), s !== null && h("span.pr-score.num", ring(s / 100, String(s), { cls: lean ? "warn" : skillTone(s, l.length), label: `Score ${s} out of 100` }), h("small", lean ? leanWord(lean) : plural(l.length, "spot"))), () => play(d), extra);
  };
  // Two stored flops for the same hand: only where Practice deals such flops, and not for somebody new, whose hands have to be clear ones.
  const pairs = () => (!noFlops() && !narrow() ? [pairDrill(), betPairDrill()] : []);

  const endlessWords = h("span");
  const sayEndless = () => fill(endlessWords, hardness() === "hard" ? `Hard hands${{ pre: " before the flop", post: " after the flop" }[choice()] || ""}, with a score of their own.` : narrow() ? `Hands of your step, one after another.${{ pre: " Only before the flop.", post: " Only after the flop." }[choice()] || ""}` : { pre: "Only decisions before the flop.", post: lateGraded() ? "Only flops, turns and rivers." : settings().playOn ? "Hands from the flop on. Turns and rivers have no grade." : "Only flops." }[choice()] || (all.length < 20 ? "Mixed spots, one after another. They adapt as you play." : "Mixed spots that lean on what you miss most."));
  sayEndless();
  const testWaits = !narrow() && !skillShut() && !!skillTests().open; // begun and not finished: it does not hide behind a door
  const ways = chooser({ begin, play, row, line, weak, pairs, remover,
    builder: (close) => builder((spec) => {
      const id = saveSpec(spec, "me");
      play(drill("custom-" + id));
    }, close),
    hard: !isBeginner() && hardRow(() => (sayEndless(), ways.draw())), isHard: () => hardness() === "hard", startHard: () => (setSetting("hardness", "hard"), begin({ mode: "endless", title: "Endless" })),
    options: [whyRow(), !onlySure() && seatsRow(), h("div.pr-seatrow.pr-which", h("span", h("b", "Spots per run"), h("small", "For Endless and drills. The day's session has its own length.")), seg([[0, "No limit"], [10, "10"], [25, "25"], [50, "50"]], settings().setLength || 0, (v) => setSetting("setLength", v), "Spots per run"))], tests: [!narrow() && !testWaits && skillRow()], friends: [challengeRow()] });
  const reviewing = () => {
    const [due, kept] = [dueCards().length, cards().length];
    return (kept > 0 || noReview()) && h("button.pr-again", { type: "button", onclick: () => (kept ? begin({ mode: "review", title: "Review" }) : toast(noReview())) }, icon("review"),
      h("b", "Review mistakes"), h("span", !kept ? noReview() : due ? `${plural(due, "missed idea")} due again.` : "None due today. You can still look at the last ones."));
  };
  const again = reviewing();
  const session = dailyPanel(plan, () => (pg.open("run"), startDaily(el, home)), home);
  fill(el, h("div.head", h("h1", "Practice"), h("button.btn.quiet.pr-mybook", { type: "button", onclick: () => lookUpNow() }, icon(BOOK), "My playbook")),
    recountNote(),
    session,
    stepPanel(),
    left && h("section.panel.pr-left", h("div", h("h2", "Go on where you were"), h("p.soft", `${left.title}, ${left.from.count ? `${plural(left.from.count, "spot")} so far` : "at the first spot"}.`)), btn("", "Go on", () => begin(left))),
    testWaits && skillRow(".pr-waits"),
    ways.recent,
    h("div.pr-start",
      // When the day is done the panel above leads on to more, so Endless is only a quiet way in.
      h("div.pr-endless", h("button.pr-big", { type: "button", onclick: () => begin({ mode: "endless", title: "Endless" }) }, h("span.pr-art", { "aria-hidden": "true" }, tableTop(), h("span.cards.mine", card(51), card(46))), h("b", "Endless", icon("next")), endlessWords), streetsSeg(sayEndless)),
      again),
    dailyRow(),
    ways.el);
  measuring()?.then(() => {
    if (!session.isConnected) return;
    const now = reviewing();
    if (now) again ? again.replaceWith(now) : el.querySelector(".pr-start").append(now);
    session.replaceWith(dailyPanel(today(sessions, found), () => (pg.open("run"), startDaily(el, home)), home));
  });
  // Left open over midnight it would offer yesterday's session.
  const [front, date] = [el.firstChild, day()];
  const off = store.watch(() => {
    if (!front.isConnected) return off();
    if (day() !== date) off(), picker(el);
  });
  bigReady().then((ok) => ok && ways.el.isConnected && ways.draw());
  listsIn.then(() => ways.el.isConnected && ways.draw());
  listsIn.then(readyList).then(() => ways.el.isConnected && ways.draw()); // drills of hands solved ahead only join when their list is here
  warm(plan.todo, [left?.mode !== "retest" && left?.from, plan.todo.length > 0 && dayOpen(plan)].filter((x) => x?.q).sort((a, b) => b.t - a.t)[0]);
}

/** After the session the next step is the same one Home names (next.js). Until it is known, the endless mix stands there. */
function upNext(b, leave, cls = ".main") {
  nextUp().then(({ list: [x] }) => {
    if (!b.isConnected || x.id === "endless" || x.id === "session") return;
    b.replaceWith(btn(cls, x.done ? x.label : `Next: ${x.title[0].toLowerCase()}${x.title.slice(1)}`, () => (leave(), x.open())));
  }).catch((e) => console.warn("next", e));
  return b;
}

/** Today's session at the top of the list: what is in it and why, or how it went. */
function dailyPanel(t, begin, home) {
  const left = t.todo.length;
  const mark = h("span.pr-day-ring", ring(t.done / Math.max(1, t.size), left ? `${t.done}/${t.size}` : icon("check"), { cls: "goal", label: `${t.done} of ${t.size} spots done today` }));
  if (!left) {
    const lean = !t.work && leanIn(flatten(store.all("sessions"), { all: true }));
    const on = btn(".main", "Endless practice", () => (home(), go("practice", { mode: "endless" })));
    setTimeout(() => upNext(on, () => {}));
    return h("section.panel.pr-day", mark, h("div", h("h2", "Today's session is done"), h("p", `${t.right} of ${t.done - unsure(t)} right. `, t.work?.ten ? h("span", h("b", "What cost most: "), unit().text(lower(t.work.text))) : t.work ? h("span", h("b", nameOf(t.work.drill)), ": ", unit().text(t.work.text)) : lean ? leanSay(lean).count : "Nothing stood out."),
      t.work?.ten ? btn(".small", "Ten hands on exactly this", () => (home(), go("practice", { ...t.work.ten, most: 10 }))) : t.work && drill(t.work.drill) ? btn(".small", "Drill that", () => (home(), go("practice", { drill: t.work.drill }))) : null), on);
  }
  // A plan made with all spots may name some that are not dealt now (trust.js); others take their place.
  const why = (t.why || []).filter((w) => !onlySure() || SURE.has(w.id));
  const back = t.todo.filter((x) => x.t === "card" && !noLonger(store.get("cards", x.card)?.attempt) && (!onlySure() || isSure(store.get("cards", x.card)?.attempt))).length;
  const what = [`${left} spots`, back && !t.done ? `${plural(back, "idea")} you missed before` : null].filter(Boolean).join(", ");
  return h("section.panel.pr-day", mark, h("div", h("h2", t.done ? "Carry on with today's session" : "Today's session"), h("p.soft", `${what}, about ${Math.max(2, Math.round(left * 0.6))} minutes.`),
    why.length && why.every((w) => w.fresh) ? h("p.pr-whys", "Common spots to begin with. From tomorrow it follows your results.")
      : why.length > 0 && h("ul.pr-whys", h("li", h("b", nameOf(why[0].id)), " ", h("span.soft", why[0].text)),
        why.length > 1 && h("li", h("span.soft", "Also "), why.slice(1).map((w, i, l) => [i > 0 && (i === l.length - 1 ? " and " : ", "), lower(nameOf(w.id))])))), btn(".main", t.done ? "Carry on" : "Start", begin));
}

/** Delete in two taps, since there is no way back. */
function remover(d, done) {
  let armed = false;
  const b = h("button.btn.small.quiet", { type: "button", "aria-label": `Delete ${d.name}`, onclick: () => {
    if (!armed) {
      armed = true;
      b.textContent = "Delete?";
      setTimeout(() => ((armed = false), (b.textContent = "Delete")), 3000);
      return;
    }
    store.remove("meta", "drill-" + d.uid);
    done();
  } }, "Delete");
  return b;
}

/** Store a spec and return its uid; the same drill is not stored twice. */
function saveSpec(spec, by) {
  const same = store.all("meta").find((m) => m.kind === "drill" && JSON.stringify(m.spec) === JSON.stringify(spec));
  if (same) return same.id.slice(6);
  const id = uid();
  store.put("meta", "drill-" + id, { kind: "drill", spec, created: Date.now(), by });
  return id;
}

function builder(onDone, onCancel) {
  const s = { name: "", street: "preflop" };
  const err = h("p.bad", { role: "alert" });
  const loose = h("p.soft.pr-loose", { role: "status" });
  const parts = h("div.stackv");
  const table = () => s.seats || 6;
  if ((onlySure() || bigNow()) && wantedSeats() > 6) s.seats = wantedSeats();
  const many = (label, key, opts) => h("div.pr-field", h("span", label), h("div.wrap", opts.map(([v, t]) => {
    const b = h("button.chip-btn", { type: "button", "aria-pressed": String(!!s[key]?.includes(v)), onclick: () => {
      const l = new Set(s[key] || []);
      l.has(v) ? l.delete(v) : l.add(v);
      s[key] = [...l];
      b.setAttribute("aria-pressed", String(l.has(v)));
      check();
    } }, t);
    return b;
  })));
  const spec = () => {
    const pre = s.street === "preflop";
    const o = { name: s.name, street: s.street, hero: s.hero, villain: s.villain, hands: s.hands, difficulty: s.difficulty, stacks: s.street === "preflop" ? undefined : s.stacks, seats: s.seats > 6 ? s.seats : undefined, ...(pre ? { spots: s.spots } : { pot: s.pot, texture: s.texture, facing: s.facing }) };
    return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "" && v.length !== 0));
  };
  const check = () => {
    const v = validateSpec({ ...spec(), name: s.name || "Drill" });
    err.textContent = v.ok ? "" : v.error;
    const blind = (l) => !l?.length || l.some((x) => x === "SB" || x === "BB");
    const big = s.street === "preflop" ? s.spots?.includes("vs_3bet") && blind(s.villain) : s.pot?.includes("3bet") && (blind(s.hero) || blind(s.villain));
    const sure = v.ok ? sureSays(sureOf(v.spec), v.spec) : "";
    loose.textContent = sure ? `${sure} ${/^Only/.test(sure) ? (table() > 6 && !bigNow() ? "" : "You can deal the rest too once it starts.") : "You can still play them."}` : big && looseNow() ? "3-bets from the blinds are included. It is not settled whether our solver calls those with too many hands, so take their numbers loosely. The daily session leaves them out." : "";
    return v;
  };
  const input = (label, key, place, tidy = (x) => x) => h("label.pr-field", h("span", label), h("input", { value: s[key] || "", placeholder: place, oninput: (e) => ((s[key] = tidy(e.target.value)), check()) }));
  const paint = () => {
    const seats = acting(table()).map((x) => [x, x]);
    // A seat that this table does not have cannot stay chosen.
    for (const k of ["hero", "villain"]) if (s[k]) s[k] = s[k].filter((x) => acting(table()).includes(x));
    if (table() === 6 && s.spots) s.spots = s.spots.filter((x) => x !== "vs_iso");
    fill(parts,
      (onlySure() || bigNow()) && h("div.pr-field", h("span", "Players at the table"), seg([[6, "6"], [7, "7"], [8, "8"]], table(), (v) => ((s.seats = v), paint()), "Players at the table")),
      many("You sit in", "hero", seats), many("Against", "villain", seats),
      s.street === "preflop" ? [
        many("Situation", "spots", [["rfi", "First in"], ["vs_open", "Facing an open"], ["vs_3bet", "Facing a 3-bet"]]),
      ] : [
        many("Pot", "pot", [["raised", "Raised"], ["3bet", "3-bet"], ["4bet", "4-bet"], ["limped", "Limped"]]),
        many("Flop", "texture", [["ace_high", "Ace-high"], ["low", "Low"], ["paired", "Paired"], ["connected", "Connected"], ["monotone", "One suit"], ["two_tone", "Two suits"], ["rainbow", "Three suits"]]),
        h("div.pr-field", h("span", "You face"), seg([["any", "Anything"], ["check", "No bet"], ["bet", "A bet"], ["raise", "A raise"]], s.facing || "any", (v) => ((s.facing = v), check()), "You face")),
      ],
      s.street !== "preflop" && many("Stacks", "stacks", [[100, "100 bb"], [150, "150 bb"], [60, "60 bb"], [40, "40 bb"], [20, "20 bb"]]),
      input("Hands, if only some", "hands", s.street === "preflop" ? "77-22, A5s-A2s, suited connectors" : "draws, top pairs, QQ+", (x) => x.split(",").map((y) => y.trim()).filter(Boolean)),
      h("div.pr-field", h("span", "Difficulty"), seg([[0, "Adapts"], [1, "Easy"], [2, "Normal"], [3, "Hard"]], s.difficulty || 0, (v) => (s.difficulty = v || undefined), "Difficulty")));
    check();
  };
  paint();
  return h("form.panel.stackv.pr-form", { onsubmit: (e) => {
    e.preventDefault();
    const v = validateSpec(spec());
    if (!v.ok) return void (err.textContent = v.error);
    onDone(v.spec);
  } },
    h("label.pr-field", h("span", "Name"), h("input", { maxlength: "60", placeholder: "BB against late opens", oninput: (e) => (s.name = e.target.value) })),
    h("div.pr-field", h("span", "Street"), seg([["preflop", "Preflop"], ["flop", "Flop"], ["turn", "Turn"], ["river", "River"]], s.street, (v) => ((s.street = v), paint()), "Street")),
    h("p.soft", "Choose what matters to you. A row left empty allows everything. Spots after the flop come from the solved flops."), parts, loose, err, h("div.wrap", h("button.btn.main", { type: "submit" }, "Save and play"), btn("", "Cancel", onCancel)));
}

/** One stored answer, opened from another screen. */
async function review(el, a, exit, back = "Back to practice") {
  fill(el, h("div.load", { role: "status" }, h("p", "Opening the hand"), h("div.bar", h("i", { style: { width: "30%" } }))));
  try {
    const d = withAnswer(await replay(a), a);
    if (!el.isConnected) return;
    const i = d.did ?? Math.min(a.a, d.acts.length - 1);
    const now = gradeAnswer(d, i, { simple: a.sm });
    // An old answer keeps the grade it was given. The numbers beside it are today's, so where they would give another one,
    // that is said: the charts are trained again now and then.
    const same = !d.then;
    const loss = typeof a.l === "number" ? a.l : null;
    const e = { d, i, a, g: same ? now : gradeStored(a) || { grade: a.g, loss, share: loss === null ? null : loss / Math.max(d.pot, d.street ? 1 : 5), score: GRADES[a.g].score }, since: !same && now };
    fill(el, h("div.pr.split.done", h("div.pr-bar", h("b.pr-name", "Hand from your history")), h("div.pr-stage", h("div.pr-spot", h("b", d.title), h("span.soft", story(d))), pokerTable(d)), h("div.pr-side.split-side", feedback(e)), h("div.pr-dock", told(e), h("div.pr-on", btn(".main", back, exit)))));
  } catch (e) {
    fill(el, h("div.load", h("h2", "This hand cannot be opened"), h("p", e.message), btn("", back, exit)));
  }
}
/** Ten hands before a live session (warmup.js): the one that was left, or a new one. The player's own hands are asked for a moment at most. */
function startWarm(el, exit, shows) {
  const run = (w) => start(el, { mode: "warmup", title: "Warm-up", exit, todo: w.todo, shows });
  const left = warmLeft();
  if (left) return run(left);
  current?.stop();
  let gone = false;
  const mine = (current = { place: () => ({ mode: "warmup" }), stop: () => (gone = true) });
  fill(el, waitShape("Warm-up", "Choosing your ten hands."));
  const own = import("./own-hands.js").then((m) => m.ownLeaks()).then((o) => [...o.leaks, ...o.early.map((l) => ({ ...l, early: true }))]).catch(() => []);
  Promise.race([own, new Promise((r) => setTimeout(r, 2500, []))]).then((leaks) => {
    if (gone || current !== mine) return;
    const sessions = store.all("sessions");
    const found = analyse(sessions);
    const made = warmPlan(profile(sessions, found), dueCards(found).filter((c) => !isWide(c.attempt)), within(DRILLS), ALIKE, leaks);
    made.todo.length ? run(beginWarm(made)) : start(el, { mode: "endless", title: "Endless", exit });
  });
}
/** A part of its own that runs its hands itself and stores its answers apart from all others: the skill test, a challenge. */
function apart(el, mode, name, begin) {
  warming?.abort();
  reopening?.stop.abort();
  reopening = null;
  current?.stop();
  let gone = false;
  const mine = (current = { place: () => ({ mode }), stop: () => (gone = true) });
  fill(el, waitShape(name, "Opening."));
  begin({ words: { way, story }, review, keep: (a, score = GRADES[a.g].score) => remember({}, a, score) }).then((run) => {
    if (gone || current !== mine) return run.stop();
    current = run;
  }).catch((e) => gone || fill(el, notHere(`${name} did not open`, troubleSay(e), () => apart(el, mode, name, begin))));
}
const skill = (el, exit) => apart(el, "skill", "Skill test", (o) => import("./skill-view.js").then((m) => m.startSkill(el, { ...o, exit })));
/** Ten hands against a friend (challenge-view.js). `code`: out of a friend's link. */
const challenge = (el, exit, code) => apart(el, "challenge", "Challenge a friend", (o) => import("./challenge-view.js").then((m) => m.startChallenge(el, { ...o, exit, code })));

/** The ten hands of the day, the same for everybody (daily-view.js). */
const daily10 = (el, exit) => apart(el, "daily10", "Daily challenge", (o) => import("./daily-view.js").then((m) => m.startDaily10(el, { ...o, exit })));

/**
 * opts: {mode: "daily"} for today's session | {mode: "daily10"} for the daily challenge | {mode: "warmup"} for ten hands before a live session | {goal: a kind of decision in chooser.js} | {mode: "ranges"} | {mode: "skill"} for the skill test | {mode: "challenge", code?} for ten hands against a friend | {mode: "retest", focus: id of a weakness} | {drill: id, everything: of a custom one also what the solver is less sure of} | {spec, by} | {spot: a stored answer without its choice, to be played and then followed by others like it} | {mode: "endless" | "review" | "hand"} | {attempt} | {} for the list.
 */
export async function show(el, opts = {}) {
  offer(); // the choice may have come from another device
  pg = pages("practice", (id) => {
    if (id) return;
    current?.stop();
    current = null;
    picker(el);
  });
  const at = !Object.keys(opts).length && !studied && marked();
  if (at) opts = at;
  const mine = pg;
  const exit = () => pg.close(); // of the screen as it is then: a summary outlives a visit to Study
  // Back from Study: the answer again and the run it belongs to, not the list.
  const s = studied && Date.now() - studied.t < 30 * 60000 && !Object.keys(opts).length ? studied : null;
  if (!s) studied?.of?.stop();
  studied = null;
  if (["review", "daily", "warmup"].includes(opts.mode)) await measuring(); // else a missed hand facing a 3-bet would be left out
  if (!el.isConnected) return () => mine.stop();
  if (opts.goal) lookAt(opts.goal);
  if (opts.door) openAt(opts.door);
  const o = s && s.mode !== "daily" && leftOpen();
  if (s?.run) (current = s.of), s.run.wake(el);
  else if (opts.mode === "warmup" || s?.mode === "warmup") startWarm(el, exit, s?.mode === "warmup" ? s : undefined);
  else if (s?.mode === "daily" && today().todo.length) startDaily(el, exit, s);
  else if (o && o.mode === s.mode && o.d?.id === s.drill) start(el, { ...o, exit, shows: s });
  else if (opts.attempt) opts.from === "progress" ? review(el, opts.attempt, () => go("progress"), "Back to Progress") : review(el, opts.attempt, exit);
  else if (opts.mode === "daily") startDaily(el, exit);
  else if (opts.mode === "skill" && skillShut()) picker(el), toast(SKILL_SHUT);
  else if (opts.mode === "skill") skill(el, exit);
  else if (opts.mode === "daily10") daily10(el, exit);
  else if (opts.mode === "challenge") challenge(el, exit, opts.code);
  else if (opts.resume && leftOpen()) start(el, { ...leftOpen(), exit });
  else if (opts.spot && !dealsAgain(opts.spot)) {
    picker(el);
    toast("Spots like this one are not graded any more, so Practice does not deal them. You can look at it in Study.");
  } else if (opts.spot) {
    let dealt = false;
    const make = async (opt) => {
      const d = await (dealt ? similar(opts.spot, opt) : replay(opts.spot, { signal: opt.signal }));
      dealt = true;
      return d;
    };
    start(el, { mode: "drill", d: { id: opts.spot.d || "example", street: opts.spot.s, make, own: true }, title: /^book-/.test(opts.spot.d) ? "My plan" : "From the tutor", exit });
  }
  else if (opts.mode === "review" && !cards().length) {
    picker(el);
    toast(noReview() || "Nothing to review yet. Missed spots collect here.");
  } else if (["endless", "review", "hand", "ranges", "which-hand"].includes(opts.mode)) start(el, { mode: opts.mode, title: NAMES[opts.mode], exit });
  else if (opts.mode === "retest" && layout(opts.focus) && focusOn(opts.focus)) start(el, { mode: "retest", title: "Re-test", exit, about: focusOn(opts.focus), from: leftOpen()?.about?.id === opts.focus ? leftOpen().from : null });
  else if (opts.drill || opts.spec) {
    let d;
    let why = "That drill is not there any more.";
    if (opts.spec) {
      const v = validateSpec(opts.spec);
      if (v.ok) d = customDrill(v.spec, saveSpec(v.spec, opts.by || "me"));
      else why = v.error;
    } else d = drillBy(opts.drill);
    if (opts.everything && d?.available) d = wider(d);
    if (d && (d.available !== false || coming(d))) startDrill(el, d, exit, opts.most);
    else {
      picker(el);
      toast(d ? d.error || "The solved flops for this drill are not available yet." : why);
    }
  } else picker(el);
  return () => {
    mark(null); // asked for afresh from here: then the list is meant. On the way to another screen the step is that one's already
    mine.stop();
    warming?.abort();
    reopening?.stop.abort();
    reopening = null;
    studied?.of && studied.of === current ? studied.run.sleep() : current?.stop();
    current = null;
  };
}
