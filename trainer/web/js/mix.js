// What Endless deals: before the flop, after it, or both. No screen here; practice.js has the feed that asks for spots.
//
// A spot is only dealt from what is on hand: the charts, the stored multiway pots, flops already solved, and turn and river
// spots worked out beforehand. Solving happens beside it (`ahead`), so a player who answers fast never gets spots before
// the flop only because a flop is not done yet.
import * as store from "./store.js";
import { DRILLS, atOnce, choose, flopsIn, onHandFor, owed, profile, similar, stock, tuned } from "./drills.js";
import { flopOf, onHand } from "./flop-pool.js";
import { analyse } from "./leaks.js";

export const CHOICES = [["both", "All streets"], ["pre", "Preflop"], ["post", "Postflop"]];
/** What the player wants Endless to deal: "both", "pre" or "post". */
export function choice() {
  const c = store.get("meta", "settings")?.endless;
  return CHOICES.some(([k]) => k === c) ? c : "both";
}
/** Does a street fit the choice? */
export const fits = (street, c = choice()) => c === "both" || (c === "pre") === !street;

const AIM = 0.6; // share of new spots after the flop with Both; the later streets of a hand played on come on top
const LATER = 3; // turn and river spots kept ready
const FLOPS = { both: 4, post: 6 }; // solved flops wanted for every drill
const drillOf = (d) => DRILLS.find((x) => x.id === d.drill);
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
    note(d) {
      dealt = [...dealt.slice(-30), d.street > 0];
      if (d.street > 0) past = [...past.slice(-30), d];
    },
    turn: () => (dealt = []),
  };
}

/**
 * `due()`: missed spots whose time has come. Gives source, rescue and ahead for the feed, and
 *   turn()    the player has chosen something else
 *   solving   true while nothing can be dealt before a flop is solved; hear() is then called, and hear(progress) as it goes on
 */
export function endlessMix({ due = () => [], solve = stock, random = Math.random } = {}) {
  let pr = null;
  let found = null; // what the results show, for the order in which missed ideas come back
  let n = 0;
  let last = {};
  let even = false;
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
  const held = []; // missed spots that need solving first
  const later = []; // decisions that took solving, ready to be dealt
  const poor = new Set(); // drills the flops on hand have nothing for
  const mix = { solving: false, hear: null };

  const look = () => {
    const s = store.all("sessions");
    pr = profile(s, (found = analyse(s)));
  };
  const make = (d, opt) => d.make({ ...opt, ...tuned(pr, d), wide: false, stored: true });
  const note = (d) => {
    next.note(drillOf(d) || d);
    return d;
  };
  const before = (opt) => make(next.before(pr, DRILLS.filter((x) => !x.street)), opt);
  const after = () => DRILLS.filter((x) => x.street);
  /** Can a spot like this missed one be dealt without solving? */
  const free = async (a) => !a.s || String(a.k).startsWith("mw|") || (a.s === 1 && flopOf(a.k.split("|")[0]).then(onHand, () => false));
  const again = async (c, opt) => {
    const d = await similar(c.attempt, opt).catch(() => null);
    return d && Object.assign(d, { card: c.id, again: true });
  };

  async function deal(c, opt) {
    // About one spot in six is an idea that was missed before and is due again.
    if (n % 6 === 4) {
      const card = due(found).find((x) => !used.has(x.id) && fits(x.attempt.s, c));
      if (card) {
        used.add(card.id);
        if (await free(card.attempt)) {
          const d = await again(card, opt);
          if (d) return d;
        } else held.push(card);
      }
    }
    if (c === "pre" || (c === "both" && !next.wantsPost(pr))) return before(opt);
    const old = later.findIndex((x) => opt.avoid?.has(x.sig));
    if (old >= 0) later.splice(old, 1);
    const back = later.findIndex((x) => x.card);
    if (back >= 0) return later.splice(back, 1)[0];
    const from = after().filter((x) => (x.multi ? x.quick : atOnce(x, { wide: false })) || later.some((y) => y.drill === x.id));
    if (!from.length) return c === "both" ? before(opt) : null;
    const d = next.after(pr, from);
    const i = later.findIndex((x) => x.drill === d.id);
    return i >= 0 ? later.splice(i, 1)[0] : make(d, opt);
  }

  mix.source = async (opt) => {
    if (n++ % 12 === 0) look();
    if (n === 1) opt.signal.addEventListener("abort", () => (work.abort(), turned.now()), { once: true });
    last = opt;
    for (;;) {
      if (opt.signal.aborted) throw new Error("cancelled");
      if (choice() === "post") await Promise.race([flopsIn, turned]); // nothing else will do, and most are not solved here but fetched
      const d = await deal(choice(), opt);
      // The choice may have changed while this one was made.
      if (d && fits(d.street)) return note(d);
      if (d) continue;
      mix.solving = true;
      mix.hear?.();
      const job = mix.ahead();
      job.catch(() => {});
      try {
        if ((await Promise.race([job, turned])) === false) throw new Error("This device could not solve a flop well enough to practise on. With Both you also get spots before the flop.");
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
    if (held.length) {
      const d = await again(held.shift(), { signal, avoid: last.avoid });
      if (d) later.push(d);
      return true;
    }
    // New flops and new spots on the flops there are, in turn.
    const more = () => after().filter((x) => !x.multi && !atOnce(x, { wide: false }) && onHandFor(x, { wide: false }) && !poor.has(x.id) && !later.some((y) => y.drill === x.id));
    const street = async () => {
      // What is behind its share and waits for solving goes first, so that rivers are ready when their turn comes.
      const d = choose(pr, recent, owed(pr, [...next.past, ...later.map(drillOf).filter(Boolean)], more(), random));
      try {
        later.push(await make(d, { signal, avoid: last.avoid, flops: last.flops }));
      } catch (e) {
        if (signal.aborted) throw e;
        poor.add(d.id);
      }
      return true;
    };
    const room = () => later.length < LATER && more().length > 0;
    if ((even = !even) && room()) return street();
    for (let from = after().filter((x) => !x.multi); from.length;) {
      const d = choose(pr, recent, from);
      if (await solve(d, { signal, wide: false, onProgress: (x) => mix.hear?.(x) }, FLOPS[c])) {
        poor.clear();
        return true;
      }
      from = from.filter((x) => x !== d);
    }
    return room() ? street() : false;
  };
  mix.turn = () => {
    next.turn();
    if (choice() === "pre") {
      work.abort();
      work = new AbortController();
    }
    turned.now();
    wait();
  };
  return mix;
}
