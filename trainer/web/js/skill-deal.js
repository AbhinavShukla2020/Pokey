// Deals the hands of the skill test: a place out of Practice's own drills, and there a hand of the kind that is asked for (skill-test.js says which).
import { COMBOS, combo } from "./cards.js";
import { drill } from "./drills.js";
import { raiserOf } from "./habits.js";
import { byKind, counts, grade } from "./model.js";
import { JOBS, readSlot, sightOf, slotOf } from "./skill-test.js";
import { draw, sum } from "./util.js";

export const kindsOf = (d) => byKind(d).map((g) => g.kind);
/** The grade of every kind of play: what it gives up as a share of the pot, -1 where it is right, null where it has no grade. */
export const costsOf = (d) => byKind(d).map((g) => {
  const x = grade(d, g.i, { simple: true });
  return !counts(x) ? null : x.score === 100 ? -1 : x.share ?? 0;
});
/** The kind of play the solver makes most. */
export const bestOf = (d) => {
  const l = byKind(d).map((g) => [g.kind, sum(g.all.map((i) => d.freq[i]))]);
  return l.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
};
/** Every hand that gets to a place after the flop, graded: {kinds, raiser, hands: [{c, w, best, cost}]}. place: {entry, p, view}, as drills.js names it. */
export function gradedHands({ entry, p, view: v }) {
  const reach = v.reach[p];
  const top = Math.max(...reach);
  const base = { street: v.street, board: v.board, pot: v.pot, toCall: Math.min(v.toCall, v.stacks[p]), seats: v.stacks.map((stack, i) => ({ stack, bet: v.bets[i] })), acts: v.acts, view: v, exploit: v.exploit };
  const hands = [];
  let kinds = null;
  for (const [c, h] of v.hands) {
    if (!(reach[c] > top * 0.06)) continue;
    const t = sum(h.freq) || 1;
    const d = { ...base, hero: { seat: p, cards: [...COMBOS[c]].reverse() }, freq: h.freq.map((x) => x / t), ev: h.ev };
    kinds ??= byKind(d).map((g) => g.kind);
    hands.push({ c, w: reach[c] / top, best: bestOf(d), cost: costsOf(d) });
  }
  return { kinds, raiser: raiserOf(entry) === entry.seats[p], hands };
}

/* ---------- finding a hand for a slot ---------- */

/** What a decision is worth to the test: its slot, or null. */
export const slotFor = (job, d) => ((kinds) => slotOf(job, { kinds, best: bestOf(d), cost: costsOf(d) }, sightOf({ cards: d.hero.cards, board: d.board, kinds, raiser: !!d.entry && raiserOf(d.entry) === d.hero.seat })))(kindsOf(d));

/** Weighs a hand before the flop for a slot by what is known before it is dealt; whether it really fits is looked at afterwards. */
function early(slot) {
  const { job, side } = readSlot(slot);
  // Practice deals close hands more often. Here every hand that fits comes as often as it is dealt.
  const even = [1 / 0.13, 2, 1];
  return (h) => {
    const best = h.x[h.f.indexOf(Math.max(...h.f))];
    const goes = best.t !== "f";
    if (goes !== (side === "go")) return 0;
    const wrong = sightOf({ cards: h.c, board: [], kinds: job === "open" ? ["fold", "raise"] : ["fold", "call", "raise"] }).filter((k) => (k !== "fold") !== goes).length;
    return (readSlot(slot).sort === "plain") === !wrong ? even[h.hd ?? 2] : 0;
  };
}
/**
 * The same after the flop, where every hand of the place can be graded. A turn or river takes long to solve, so a place serves whichever of the slots still to be
 * filled it has a hand for. That hand is drawn as often as it is dealt, and only it is let through.
 */
function late(slots) {
  const { job } = readSlot(slots[0]);
  let at = null;
  let one = null;
  return ({ place, c }) => {
    if (at !== place.view) {
      at = place.view;
      const { kinds, raiser, hands } = gradedHands(place);
      const by = new Map();
      for (const x of hands) {
        const s = slotOf(job, { kinds, best: x.best, cost: x.cost }, sightOf({ cards: COMBOS[x.c], board: at.board, kinds, raiser }));
        if (slots.includes(s)) by.set(s, [...(by.get(s) || []), x]);
      }
      const fits = [...by.values()][Math.floor(Math.random() * by.size)];
      one = fits ? fits[draw(fits.map((x) => x.w))].c : null;
    }
    return one !== null && combo(...c) === one ? 1 : 0;
  };
}
/**
 * A hand for one of these slots of one job out of Practice's own drills, or null where none can be had just now; `d.slot` says for which.
 * how: {avoid: signatures, flops: names of flops not to repeat, signal}.
 */
export async function dealOne(slots, how = {}) {
  const { job, street } = readSlot(slots[0]);
  const ids = JOBS[job].drills;
  for (let go = 0; go < [40, 3, 1, 1][street]; go++) {
    const id = ids[Math.random() < 1 / 3 ? ids.length - 1 : 0];
    const d = await drill(id).make({ ...how, level: 2, wide: false, tells: street ? late(slots) : early(slots[0]) }).catch((e) => {
      if (how.signal?.aborted || e.newer) throw e;
      return null;
    });
    const slot = d && slotFor(job, d);
    if (slots.includes(slot)) return Object.assign(d, { slot });
  }
  return null;
}
/** The same, and where there is none a hand of the same sort and side takes the place of the first slot, one that needs no solving. */
export async function dealFor(slots, how = {}) {
  const { side, sort } = readSlot(slots[0]);
  for (const l of [slots, [`face1 ${side} ${sort}`], [`${side === "stop" ? "open" : "blind"} ${side} ${sort}`]]) {
    const d = await dealOne(l, how);
    if (d) return d;
  }
  return null;
}

/** So many turns and rivers are kept ready. */
const AHEAD = 6;
/**
 * The hands of one part, ready before they are asked for. Hands before the flop and on it are there at once; a turn or river is solved while the player thinks about
 * another hand, so the order follows what is ready. left: places in `order` still to come; used: {avoid: Set of signatures, flops: []}, shared by the parts of a test.
 * later: places of the parts after this one. A turn or river that is solved serves the first of all places it has a hand for, so that hardly any is solved for nothing: where
 * that place is in a later part, the two change their slots in `order`. A test keeps its make-up, and what kind of hand comes is still not told by its place.
 */
export class Deck {
  constructor(order, left, used, later = []) {
    Object.assign(this, { order, left: [...left], later: [...later], used, ready: [], busy: null, stopped: new AbortController() });
    this.fill();
  }
  quick(q) {
    return readSlot(this.order[q]).street < 2;
  }
  /** One hand for one of these places: {q, d}, d null where there is none. `spare`: places of later parts that may change with the first of them. */
  async make(places, spare = []) {
    this.left = this.left.filter((q) => !places.includes(q));
    const how = { avoid: this.used.avoid, flops: this.used.flops, signal: this.stopped.signal };
    const all = [...places, ...spare];
    let d;
    try {
      d = await dealFor(all.map((q) => this.order[q]), how);
    } catch (e) {
      this.left.push(...places);
      throw e;
    }
    const fits = d && all.find((q) => this.order[q] === d.slot);
    const q = places.includes(fits) ? fits : places[0];
    if (fits !== undefined && fits !== null && fits !== q) [this.order[q], this.order[fits]] = [this.order[fits], this.order[q]];
    this.left.push(...places.filter((x) => x !== q));
    if (d) {
      this.used.avoid.add(d.sig);
      if (d.flop) this.used.flops.push(d.flop);
    }
    return { q, d };
  }
  /** Solves turns and rivers ahead, one after another. */
  async fill() {
    if (this.busy) return;
    const job = (q) => readSlot(this.order[q]).job;
    while (!this.stopped.signal.aborted && this.ready.length < AHEAD) {
      const late = this.left.filter((q) => !this.quick(q));
      if (!late.length) break;
      const same = (q) => job(q) === job(late[0]);
      this.busy = this.make(late.filter(same), this.later.filter(same));
      try {
        this.ready.push(await this.busy);
      } catch (e) {
        this.busy = null;
        if (!this.stopped.signal.aborted) this.error = e;
        break;
      }
      this.busy = null;
      this.heard?.();
    }
  }
  /** Should a hand that is ready come now, or one that needs no solving? By how many there are of each; while more are being solved, one is held back, so that nobody waits for it. */
  takesReady(fast) {
    const to = this.left.length - fast.length + (this.busy ? 1 : 0); // still to be solved
    if (!this.ready.length || (fast.length && to > 0 && this.ready.length < 2)) return !fast.length;
    return !fast.length || Math.random() < (this.ready.length + to) / (this.ready.length + to + fast.length);
  }
  /** The next hand, {q, d}, or null at the end of the part. */
  async next() {
    for (;;) {
      if (this.stopped.signal.aborted) throw new Error("cancelled");
      const fast = this.left.filter((q) => this.quick(q));
      const one = this.takesReady(fast) ? this.ready.shift() : await this.make([fast[0]]);
      if (one) {
        this.fill();
        return one;
      }
      if (this.error) {
        const e = this.error;
        this.error = null;
        throw e;
      }
      if (!this.busy) {
        if (!this.left.length) return null;
        this.fill();
      }
      await new Promise((r) => {
        this.heard = r;
        this.busy?.catch(() => {}).then(r);
      });
    }
  }
  stop() {
    this.stopped.abort();
  }
}
