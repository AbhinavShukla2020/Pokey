// What Endless deals: before the flop, after it, or both. No screen here; practice.js has the feed that asks for spots.
//
// A spot is only dealt from what is on hand: the charts, the stored multiway pots, flops already solved, and turn and river
// spots worked out beforehand. Solving happens beside it (`ahead`), so a player who answers fast never gets spots before
// the flop only because a flop is not done yet.
import * as store from "./store.js";
import { DRILLS, atOnce, choose, flops, flopsIn, lateOn, onHandFor, owed, profile, similar, tuned } from "./drills.js";
import { flopOf, onHand } from "./flop-pool.js";
import { analyse } from "./leaks.js";
import { isBeginner, narrow, opening, within } from "./beginner.js";
import { pairOf } from "./flop-pairs.js";
import { betPair } from "./bet-pairs.js";
import { MOST, roomFor } from "./daily.js";
import { day, sum } from "./util.js";
import { lateGraded, tsolverPre } from "./trust.js";
import { flopNow, flopQuestion } from "./two-flop.js";
import { endlessPart, whichNow, whichQuestion } from "./which-hand.js";

/** While no turn or river is dealt (LATE_PARTS in trust.js) the words are about what comes. */
export const CHOICES = lateGraded() ? [["both", "All streets"], ["pre", "Preflop"], ["post", "Postflop"]] : [["both", "Mixed"], ["pre", "Preflop"], ["post", "Flop"]];
/** What the player wants Endless to deal: "both", "pre" or "post". */
export function choice() {
  const c = store.get("meta", "settings")?.endless;
  return CHOICES.some(([k]) => k === c) ? c : "both";
}
/** Does a street fit the choice? */
export const fits = (street, c = choice()) => c === "both" || (c === "pre") === !street;

export const HARDNESS = [["adapts", "Adapts"], ["hard", "Hard"]];
/** "adapts": as hard as the player does well. "hard": only hands that simple rules get wrong, and some that look the same and are not (AIMS in drills.js). Beginner mode has steps of its own. */
export const hardness = () => (!isBeginner() && store.get("meta", "settings")?.hardness === "hard" ? "hard" : "adapts");
/** Why a drill has no Hard although Adapts has it, "" for all others. On the button against a raise "raise the strong hands, fold the rest" is right in about four of five hands by TSolver's chart, whatever is asked (bot/eval/CHOOSING.md). */
export const notHard = (d) => (d?.id === "vs-open" && tsolverPre() ? "On the button against a raise, the chart nearly always raises again or folds. One rule gets most of it right: raise the strong hands, fold the rest. So there is nothing hard to ask here. Switch to Adapts to practise it." : "");
/** Can a drill be asked for hard hands only? Not one that chooses its hands by itself, as the pairs of flops do. Those with three or more players have a way of their own (dealHard in multiway.js), but for `thin` ones: too few hands there fool anybody. */
export const canHard = (d) => !!d && !notHard(d) && !d.own && !d.pairs && !d.sizes && !d.thin && (!d.spec?.study || !!d.spec.study.flops);
/** Was a spot dealt for the choice as it stands? */
export const suits = (d) => d.kind === "question" || !!d.picked === (hardness() === "hard");
const ALL_SEEN = "You have had all the hard hands we have ready for this choice.";

const AIM = 0.6; // share of new spots after the flop with Both; the later streets of a hand played on come on top
/** The same while no turn or river is dealt (LATE_PARTS in trust.js): the flops are nearly all button against big blind then, and with 0.6 more than half of a week was a bet faced there (test/practice/week.mjs). */
const FLOPS_ONLY = 0.5;
/** Who gets the places of a drill that had its share today: after the flop with `after`, there by street, else another hand before the flop. By what is at stake in pots with one raise: how often a decision
 * comes up (table-rates.js) times what hangs on it, 52 before the flop to 5, 8 and 17 on the three streets (test/practice/week-sum.mjs). */
const STAKE = { after: 0.37, street: [0.17, 0.25, 0.58] };
const PAIRS = { "vs-cbet": 0.5, "vs-raise": 0.35 }; // how often such a spot begins a pair: the same hand on two flops, one after the other (flop-pairs.js)
const SIZES = { "vs-cbet": 1 / 3 }; // how many of those pairs ask about two sizes of the bet on one flop instead (bet-pairs.js)
const LATER = 3; // turn and river spots kept ready
const drillOf = (d) => DRILLS.find((x) => x.id === d.drill);
/** Are hands of this drill solved ahead and to be had now? They stand on stored flops: until their list is here, or where it cannot be had, a spot before the flop comes instead of a wait. */
const readyNow = (d) => !!d.ready && flops().length > 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Which drill comes next, without dealing it. `next(pr, {c, pre, post})`: c is the choice, pre and post the drills that can be dealt now; null when the choice has none.
 * `note(d)` tells it what was really dealt.
 */
export function dealer(random = Math.random) {
  const recent = [];
  let dealt = []; // was it after the flop? the latest spots
  let past = []; // the drills of those after it
  /** A player who gets more wrong after the flop than before it sees more of it. Never less than the aim. */
  const aim = (pr) => {
    const need = (l) => l.reduce((t, s) => t + (pr.street[s]?.need ?? 0.18), 0) / l.length;
    if (!lateOn()) return FLOPS_ONLY;
    return Math.min(0.75, Math.max(AIM, AIM + 0.4 * (need([1, 2, 3]) - need([0]))));
  };
  const take = (pr, list) => {
    const d = choose(pr, recent, list);
    recent.push(d.id);
    return d;
  };
  return {
    recent,
    get past() { return past; },
    wantsPost(pr) {
      const a = aim(pr);
      const now = dealt.slice(-12);
      return random() < a + 1.5 * (a - (now.length ? now.filter(Boolean).length / now.length : 0));
    },
    before: (pr, list) => take(pr, list),
    after: (pr, list) => take(pr, owed(pr, past, list, random)),
    /** `instead`: it stands in for one before the flop, and counts as that here, or the next ones would make up for it. */
    note(d, instead) {
      dealt = [...dealt.slice(-30), d.street > 0 && !instead];
      if (d.street > 0) past = [...past.slice(-30), d];
    },
    turn: () => (dealt = []),
  };
}

/**
 * `due()`: missed spots whose time has come. Gives source, rescue and ahead for the feed, and
 *   turn()    the player has chosen something else
 *   solving   true while nothing can be dealt before a turn or river is solved; hear() is then called, and hear(progress) as it goes on
 */
export function endlessMix({ due = () => [], random = Math.random } = {}) {
  let pr = null;
  let found = null; // what the results show, for the order in which missed ideas come back
  let n = 0;
  let last = {};
  let work = new AbortController();
  let turned;
  const wait = () => {
    let res;
    turned = Object.assign(new Promise((r) => (res = r)), { now: () => res("turned") });
  };
  wait();
  const next = dealer(random);
  const { recent } = next;
  const used = new Set(); // missed spots that have come up in this run
  let second = null; // the other flop of a pair, dealt next
  const held = []; // missed spots that need solving first
  const later = []; // decisions that took solving, ready to be dealt
  const poor = new Set(); // drills the flops on hand have nothing for
  const mix = { solving: false, hear: null };

  const look = () => {
    const s = store.all("sessions");
    pr = profile(s, (found = analyse(s)));
  };
  const done = new Set(); // drills that have no other hard hand
  const make = (d, opt) => d.make({ ...opt, ...tuned(pr, d), wide: false, stored: true, ...(hardness() === "hard" && { hard: true }) }).catch((e) => {
    if (e.spent) done.add(d.id);
    throw e;
  });
  const left = (l) => (hardness() === "hard" ? l.filter((d) => canHard(d) && !done.has(d.id)) : l);
  const note = (d) => {
    if (MOST[d.drill]) today();
    if (MOST[d.drill] && !d.pair) had[d.drill] = (had[d.drill] || 0) + 1;
    next.note(drillOf(d) || d, d.instead);
    return d;
  };
  const early = () => left(within(DRILLS.filter((x) => !x.street)));
  /** May another one of this drill come today (MOST in daily.js)? What was dealt here and is not answered yet counts too. */
  let [had, began, on] = [{}, {}, ""];
  const today = () => {
    if (on !== day()) [had, began, on] = [{}, Object.fromEntries(Object.keys(MOST).map((id) => [id, roomFor(id, store.all("sessions"))])), day()]; // a run can go past midnight
  };
  const open = (id) => !MOST[id] || (today(), false) || Math.min(roomFor(id, store.all("sessions")), began[id] - (had[id] || 0)) > 0;
  const some = (l) => ((x) => (x.length ? x : l))(l.filter((d) => open(d.id)));
  const before = (opt) => make(next.before(pr, some(early())), opt);
  /** Where a drill that had its share today would have come: the street that gets the place, or 0 for another hand before the flop. */
  const instead = (c) => {
    const l = early();
    if (c !== "both" || hardness() === "hard" || narrow() || l.every((d) => open(d.id)) || open(choose(pr, recent, l).id) || random() >= STAKE.after) return 0;
    // Only streets that are dealt at all (LATE_PARTS in trust.js).
    const at = STAKE.street.map((x, i) => (after().some((d) => d.street === i + 1 && !d.multi) ? x : 0));
    return 1 + at.findIndex(((t) => (x) => (t -= x) < 0)(random() * (sum(at) || 1)));
  };
  const after = () => left(within(DRILLS.filter((x) => x.street)));
  /** Can a spot like this missed one be dealt without solving? */
  const free = async (a) => !a.s || String(a.k).startsWith("mw|") || (a.s === 1 && flopOf(a.k.split("|")[0]).then(onHand, () => false));
  const again = async (c, opt) => {
    const d = await similar(c.attempt, { ...opt, week: true }).catch(() => null);
    return d && Object.assign(d, { card: c.id, again: true });
  };

  /** The first of two flops, or of two bets, for the same hand, or null: then a single spot is dealt as ever. Not on Hard, where every hand has to be a hard one, nor for somebody new. */
  const pair = async (d, opt) => {
    if (hardness() === "hard" || narrow() || !(random() < (PAIRS[d.id] || 0))) return null;
    const none = (e) => {
      if (opt.signal?.aborted || e.newer) throw e;
      return null;
    };
    const how = { ...opt, looks: 24 };
    const two = (random() < (SIZES[d.id] || 0) && (await betPair(how).catch(none))) || (await pairOf(how).catch(none));
    second = two?.[1] || null;
    return two?.[0] || null;
  };

  async function deal(c, opt) {
    if (second) {
      const d = second;
      second = null;
      if (fits(d.street, c) && suits(d)) return d;
    }
    // About one spot in six is an idea that was missed before and is due again.
    if (n % 6 === 4 && hardness() !== "hard") {
      const card = due(found).find((x) => !used.has(x.id) && fits(x.attempt.s, c) && open(x.attempt.d));
      if (card) {
        used.add(card.id);
        if (await free(card.attempt)) {
          const d = await again(card, opt);
          if (d) return d;
        } else held.push(card);
      }
    }
    // Now and then two hands to compare. The same on Hard: its easier pairs belong to it (which-hand.js).
    if (n > 3 && whichNow(c, random)) {
      const q = (await whichQuestion({ ...opt, random, part: endlessPart(random) })) || (await whichQuestion({ ...opt, random }));
      if (q) return q;
    }
    const two = n > 3 && flopNow(c, random, hardness() === "hard");
    const from2 = two && DRILLS.find((x) => x.id === two);
    if (from2 && (readyNow(from2) || atOnce(from2, { wide: false }))) { // a turn only where it is solved ahead
      const q = await flopQuestion(from2, { ...opt, random, wide: false, stored: true });
      if (q) return q;
    }
    if (hardness() === "hard") {
      // A drill may run out of hard hands. Then another one, and when none is left that is said, never the same hands again.
      const [pre, post] = [early().length, after().length];
      if (!(c === "pre" ? pre : c === "post" ? post : pre + post)) throw Object.assign(new Error(ALL_SEEN), { spent: true, again: c !== "post" }); // those before the flop can be gone through once more
      if (c === "both" && !(pre && post)) c = pre ? "pre" : "post";
    }
    if (c === "pre" || (c === "both" && ((n <= 4 && opening()) || !next.wantsPost(pr)))) {
      const street = instead(c);
      const from = street ? after().filter((x) => x.street === street && !x.multi && !/^[34]bet/.test(x.id) && (readyNow(x) || atOnce(x, { wide: false }))) : [];
      const d = from.length && (await make(choose(pr, recent, from), opt).catch((e) => { if (opt.signal?.aborted) throw e; return null; }));
      if (d) recent.push(d.drill);
      return d ? Object.assign(d, { instead: true }) : before(opt);
    }
    const old = later.findIndex((x) => opt.avoid?.has(x.sig));
    if (old >= 0) later.splice(old, 1);
    const back = later.findIndex((x) => x.card);
    if (back >= 0) return later.splice(back, 1)[0];
    const from = after().filter((x) => (x.multi ? x.quick : readyNow(x) || atOnce(x, { wide: false })) || later.some((y) => y.drill === x.id));
    if (!from.length) return c === "both" ? before(opt) : null;
    const d = next.after(pr, some(from));
    const i = later.findIndex((x) => x.drill === d.id);
    return i >= 0 ? later.splice(i, 1)[0] : (await pair(d, opt)) || make(d, opt);
  }

  /** One drill had nothing this time: a hand of any other that is on hand and fits the choice, without a word. Only where none has any the failure is told. */
  const otherwise = async (opt, e) => {
    const from = [...early(), ...after().filter((x) => (x.multi ? x.quick : readyNow(x) || atOnce(x, { wide: false })))].filter((x) => fits(x.street));
    for (const few of [false, true]) for (const d of some(from).sort(() => random() - 0.5)) {
      const x = await make(d, few ? { ...opt, avoid: new Set([...(opt.avoid || [])].slice(-5)) } : opt).catch((y) => { if (y.newer || opt.signal.aborted) throw y; return null; });
      if (x) return x;
    }
    throw e;
  };

  mix.source = async (opt) => {
    if (n++ % 12 === 0) look();
    if (n === 1) opt.signal.addEventListener("abort", () => (work.abort(), turned.now()), { once: true });
    last = opt;
    for (;;) {
      if (opt.signal.aborted) throw new Error("cancelled");
      if (choice() === "post") await Promise.race([flopsIn, turned]); // nothing else will do, and they are fetched, never solved here
      const d = await deal(choice(), opt).catch((e) => {
        if (e.spent && e.message !== ALL_SEEN) return "other";
        // Without a connection the flops that are not here yet stay away. The hands before the flop need none.
        if (globalThis.navigator?.onLine === false && choice() === "both" && hardness() !== "hard" && !opt.signal.aborted) return before(opt);
        if (e.spent || e.newer || opt.signal.aborted) throw e;
        return otherwise(opt, e);
      });
      if (d === "other") continue;
      // The choice may have changed while this one was made.
      if (d && fits(d.street) && suits(d)) return note(d);
      if (d) continue;
      mix.solving = true;
      mix.hear?.();
      const job = mix.ahead();
      job.catch(() => {});
      try {
        const more = await Promise.race([job, turned]);
        if (more === false && hardness() === "hard") {
          for (const x of after()) if (!atOnce(x, { wide: false })) done.add(x.id); // nothing more to solve for them
          continue;
        }
        if (more === false) throw new Error(`There is no solved flop to practise on yet, or it could not be loaded. More are being solved. With ${CHOICES[0][1]} you also get spots before the flop.`);
      } finally {
        mix.solving = false;
      }
    }
  };
  /** The feed asks for this when the player is left waiting, say for a file that loads slowly. */
  mix.rescue = async (opt, waiting) => {
    await sleep(1500);
    if (!waiting() || !pr || choice() === "post") return null;
    const d = await before(opt);
    return waiting() ? note(d) : null;
  };
  /** One piece of work for later. Resolves to false when there is plenty. */
  mix.ahead = async () => {
    const c = choice();
    if (c === "pre" || !pr) return false;
    const { signal } = work;
    if (held.length && hardness() !== "hard") {
      const d = await again(held.shift(), { signal, avoid: last.avoid });
      if (d) later.push(d);
      return true;
    }
    // New turns and rivers on the flops there are. Flops are never solved here: they are stored or not dealt (menu.js).
    const more = () => after().filter((x) => !x.multi && !x.ready && !atOnce(x, { wide: false }) && onHandFor(x, { wide: false }) && !poor.has(x.id) && !later.some((y) => y.drill === x.id));
    const street = async () => {
      // What is behind its share and waits for solving goes first, so that rivers are ready when their turn comes.
      const d = choose(pr, recent, owed(pr, [...next.past, ...later.map(drillOf).filter(Boolean)], more(), random));
      try {
        const x = await make(d, { signal, avoid: last.avoid, flops: last.flops, turns: last.turns });
        if (suits(x)) later.push(x); // the choice may have changed meanwhile
      } catch (e) {
        if (signal.aborted) throw e;
        poor.add(d.id);
      }
      return true;
    };
    const room = () => later.length < LATER && more().length > 0;
    return room() ? street() : false;
  };
  mix.turn = () => {
    next.turn();
    done.clear();
    second = null;
    later.splice(0, later.length, ...later.filter(suits));
    if (choice() === "pre") {
      work.abort();
      work = new AbortController();
    }
    turned.now();
    wait();
  };
  return mix;
}
