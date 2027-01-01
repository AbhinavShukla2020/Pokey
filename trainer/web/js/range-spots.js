// Which decisions a whole range can be painted for (range-practice.js): only flops of the library, solved by the full solver, with two players. A flop
// solved on this device is never used here, and neither is one solved in place of a file that did not arrive: then there is no question.
import { COMBOS, deckWithout, name, parse, rank } from "./cards.js";
import { RARE, isAggro, seatsOf } from "./model.js";
import { byShare } from "./flop-pool.js";
import { openFlop } from "./tree.js";
import { replay, sureEntry } from "./drills.js";
import { onlySure } from "./trust.js";
import { FACETS } from "./study-kit.js";
import { shutPot, unjudged } from "./menu.js";
import { spotsOf } from "./range-score.js";

/* ---------- the turn after a stored flop ---------- */

const pickBy = (l, w, random) => {
  let t = random() * l.reduce((a, x) => a + w(x), 0);
  return l.find((x) => (t -= w(x)) < 0) || l.at(-1);
};
/**
 * The decisions on one turn card of this flop: [{e, s: {steps, side, facing, mix, acts, before, card}}], none where the way there is one the solver seldom takes. The flop
 * went bet and call, or was checked through (`before`: the bet, or null). The turn is solved on the device, as after a flop played on in Practice.
 * `like`: a decision of before, for another card of the same way.
 */
export async function turnsOf(e, { like, random = Math.random, avoid = [] } = {}) {
  const tree = await openFlop(e.id);
  const [root, reply] = [await tree.node([]), await tree.node([0])];
  if (!(root.mix[0] >= RARE)) return [];
  const ways = [];
  for (const [i, a] of reply.acts.entries()) {
    if (!(reply.mix[i] >= RARE)) continue;
    if (!isAggro(a)) ways.push({ steps: [0, i], w: reply.mix[i], before: null });
    else if (!a.allin && tree.has([0, i])) {
      const v = await tree.node([0, i]);
      const c = v.acts.findIndex((x) => x.t === "c");
      if (v.mix[c] >= RARE) ways.push({ steps: [0, i, c], w: reply.mix[i], before: a });
    }
  }
  const same = like && ways.filter((w) => w.steps.join() === like.steps.slice(0, w.steps.length).join() && w.steps.length === like.steps.findIndex((x) => typeof x === "string"));
  const way = pickBy(same?.length ? same : ways, (w) => w.w, random);
  if (!way) return [];
  const cards = deckWithout(parse(e.board)).map(name);
  const fresh = cards.filter((c) => !avoid.includes(c));
  const card = pickBy(fresh.length ? fresh : cards, () => 1, random);
  const first = [...way.steps, card];
  const a = await tree.node(first);
  const out = [];
  const put = (v, steps, facing) => v && out.push({ e, s: { steps, side: v.player, facing, mix: v.mix, acts: v.acts, before: way.before, card, pot: a.pot } });
  if (!way.before) put(a, first, null);
  if (a.mix[0] >= RARE) {
    const b = await tree.node([...first, 0]);
    put(b, [...first, 0], null);
    for (const [j, x] of b.acts.entries()) if (isAggro(x) && !x.allin && b.mix[j] >= RARE) put(await tree.node([...first, 0, j]), [...first, 0, j], x);
  }
  return out.filter((x) => worthIt(x.s));
}

/** A decision there with one of the hands that get this far, as Practice makes it. Fails where the stored solution is not there. */
export async function spotAt(e, steps) {
  const tree = await openFlop(e.id);
  const turn = steps.some((s) => typeof s === "string");
  if (!turn && !tree.has(steps)) throw new Error("This decision is not in the stored solution.");
  const v = await tree.node(steps);
  const [c] = v.hands.keys();
  if (c === undefined || (!turn && v.source !== "library")) throw new Error("This decision is not in the stored solution.");
  const d = await replay({ k: `${e.id}|${steps.join(".")}`, c: COMBOS[c], p: seatsOf(e)[e.seats[v.player]] });
  if (!turn && d.view.source !== "library") throw new Error("This flop could not be loaded.");
  return d;
}

/** The stored flops that may be practised, none that nothing is graded by (menu.js): with "every kind of spot" off only pots the solver is sure of. `every`: whatever is there. Never one whose flop has no grades for now: with no hand marked, any way to play the range would be called good. */
export const usable = (list, every = !onlySure()) => list.filter((e) => !e.live && e.root && e.reply && !unjudged(e) && !shutPot(e.match) && (every || sureEntry(e)));
/** By pot: [{match, who, pot_type, note, flops}], in the order of the library. */
export function potsOf(list) {
  const by = new Map();
  for (const e of list) {
    if (!by.has(e.match)) by.set(e.match, { match: e.match, who: e.who, pot_type: e.pot_type, note: e.note, flops: [] });
    by.get(e.match).flops.push(e);
  }
  return [...by.values()];
}

/** What a decision is about, the same on every flop of a pot: who acts, and which size of bet is faced. */
export const jobOf = (e, s) => [e.match, s.side, s.facing ? (s.facing.allin ? "all" : Math.round((s.facing.to / e.pot) * 20)) : ""].join();
/** Nothing to decide where the whole range does one thing. */
const DULL = 0.92;
const worthIt = (s) => !!s.facing || Math.max(...s.mix) < DULL;
export const jobs = (list) => list.flatMap((e) => spotsOf(e, RARE).filter(worthIt).map((s) => ({ e, s, job: jobOf(e, s) })));

/** Is there anything to play in this list? */
export const hasRanges = (list) => jobs(usable(list)).length > 0;

/** A decision to deal: {e, s}. `past`: keys dealt before, the latest last; those come again last of all. Pots, then what is decided, then the flop by its share (byShare in flop-pool.js), so that no pot and no kind of flop comes more often for having more flops. */
export function deal(list, { past = [], random = Math.random } = {}) {
  const all = jobs(list);
  if (!all.length) return null;
  const one = (l) => l[Math.floor(random() * l.length)];
  const seen = (x) => past.lastIndexOf(keyOf(x));
  const fresh = all.filter((x) => seen(x) < 0);
  const from = fresh.length ? fresh : [...all].sort((a, b) => seen(a) - seen(b)).slice(0, Math.ceil(all.length / 3));
  const match = one([...new Set(from.map((x) => x.e.match))]);
  const job = one([...new Set(from.filter((x) => x.e.match === match).map((x) => x.job))]);
  const again = new Set(from);
  return byShare((fresh.length ? all : from).filter((x) => x.job === job), { of: (x) => x.e, fresh: (x) => again.has(x), random });
}
export const keyOf = ({ e, s }) => `${e.id}|${s.steps.join(".")}`;

/** In how many ways two flops are of the same kind (high card, suits, shape), 0 to 3. */
export const alike = (a, b) => FACETS.filter(([, l]) => l.some(([, , f]) => f(a) && f(b))).length;
/** The same decision in the same pot on the flop most like this one: {e, s, same: 0 to 3}, or null. */
export function similarTo(list, { e, s }, past = []) {
  const [board, job] = [parse(e.board), jobOf(e, s)];
  const near = (x) => -[...parse(x.board)].map(rank).sort((p, q) => q - p).reduce((t, r, i) => t + Math.abs(r - [...board].map(rank).sort((p, q) => q - p)[i]), 0);
  const l = jobs(list.filter((x) => x.match === e.match && x.id !== e.id)).filter((x) => x.job === job).map((x) => ({ ...x, same: alike(parse(x.e.board), board), was: past.lastIndexOf(keyOf(x)), near: near(x.e) }));
  return l.sort((a, b) => (a.was >= 0) - (b.was >= 0) || b.same - a.same || b.near - a.near || a.was - b.was)[0] || null;
}
