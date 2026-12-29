// Deals the hands of the skill test: a place out of Practice's own drills, and there a hand of the kind that is asked for (skill-test.js says which).
import { COMBOS, combo } from "./cards.js";
import { drill } from "./drills.js";
import { byKind, counts, grade } from "./model.js";
import { firstSight } from "./skill-look.js";
import { JOBS, readSlot, slotOf } from "./skill-test.js";
import { draw, sum } from "./util.js";

/** Did player `p` of a stored flop raise last before it? */
function raised(entry, p) {
  const n = entry.players || 6;
  let last = null;
  let s = 2;
  const out = new Set();
  for (const t of entry.line.map(String)) {
    while (out.has(s)) s = (s + 1) % n;
    if (t === "f") out.add(s);
    if (t[0] === "r" || t === "a") last = s;
    s = (s + 1) % n;
  }
  return last === entry.seats[p];
}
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
  return { kinds, raiser: raised(entry, p), hands };
}

/* ---------- finding a hand for a slot ---------- */

/** What a decision is worth to the test: its slot, or null. */
export const slotFor = (job, d) => slotOf(job, { kinds: kindsOf(d), best: bestOf(d), cost: costsOf(d) }, firstSight({ cards: d.hero.cards, board: d.board, bet: d.toCall > 0 && !(d.view.raises === 0), raiser: !!d.entry && raised(d.entry, d.view.player) }));

/** Weighs a hand before the flop for a slot by what is known before it is dealt; whether it really fits is looked at afterwards. */
function early(slot) {
  const { job, side } = readSlot(slot);
  // Practice deals close hands more often. Here every hand that fits comes as often as it is dealt.
  const even = [1 / 0.13, 2, 1];
  return (h) => {
    const best = h.x[h.f.indexOf(Math.max(...h.f))];
    const goes = best.t !== "f";
    if (goes !== (side === "go")) return 0;
    const wrong = firstSight({ cards: h.c, bet: job === "blind" }).filter((k) => (k !== "fold") !== goes).length;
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
      const bet = kinds.includes("fold");
      const by = new Map();
      for (const x of hands) {
        const s = slotOf(job, { kinds, best: x.best, cost: x.cost }, firstSight({ cards: COMBOS[x.c], board: at.board, bet, raiser }));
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
  for (const l of [slots, [`face1 ${side} ${sort}`], [`blind ${side} ${sort}`]]) {
    const d = await dealOne(l, how);
    if (d) return d;
  }
  return null;
}

/**
 * The hands of one part, ready before they are asked for. Hands before the flop and on it are there at once; a turn or river is solved while the player thinks about
 * another hand, so the order follows what is ready. left: places in `order` still to come; used: {avoid: Set of signatures, flops: []}, shared by the parts of a test.
 */
export class Deck {
  constructor(order, left, used) {
    Object.assign(this, { order, left: [...left], used, ready: [], busy: null, stopped: new AbortController(), was: null });
    this.fill();
  }
  quick(q) {
    return readSlot(this.order[q]).street < 2;
  }
  /** One hand for one of these places: {q, d}, d null where there is none. */
  async make(places) {
    this.left = this.left.filter((q) => !places.includes(q));
    const how = { avoid: this.used.avoid, flops: this.used.flops, signal: this.stopped.signal };
    const slots = places.map((q) => this.order[q]);
    const d = await dealFor(slots, how);
    const q = d && slots.includes(d.slot) ? places[slots.indexOf(d.slot)] : places[0];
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
    while (!this.stopped.signal.aborted && this.ready.length < 5) {
      const late = this.left.filter((q) => !this.quick(q));
      if (!late.length) break;
      this.busy = this.make(late.filter((q) => job(q) === job(late[0])));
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
  /** The next hand, {q, d}, or null at the end of the part. */
  async next() {
    for (;;) {
      if (this.stopped.signal.aborted) throw new Error("cancelled");
      const fast = this.left.filter((q) => this.quick(q));
      const one = this.ready.length && (this.was !== "late" || !fast.length) ? this.ready.shift() : fast.length ? await this.make([fast[0]]) : null;
      if (one) {
        this.was = this.quick(one.q) ? "quick" : "late";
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
