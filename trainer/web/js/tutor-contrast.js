// Another hand at the same decision, to hold beside the player's own: one the solver clearly plays the other way, or clearly
// the same. Everything comes from the solution at hand, so what is said about it is as sure as the solution. No page elements.
//
//   neighbour(d, {same})  -> {cards, cls, name, kind, i, often, made} or null
//   mainKind(d)           -> "fold" | "check" | "call" | "up", "mix" when it has no main one, or null when its answer is in doubt
import { CLASS, COMBOS, className, classCombos, classOf, combo, read } from "./cards.js";
import { doubtful, isAggro, mainOf } from "./model.js";
import { ROUGH, chartFamily, disorder, isNode, isPre, outOfOrder } from "./tutor-facts.js";

export const KIND = (a) => (isAggro(a) ? "up" : { f: "fold", x: "check", c: "call" }[a.t]);
/** How often each kind of action is taken: {fold: 0.2, up: 0.8}. Sizes of a bet count together. */
export function byAction(acts, freq) {
  const out = {};
  acts.forEach((a, i) => (out[KIND(a)] = (out[KIND(a)] || 0) + freq[i]));
  return out;
}
const first = (m) => Object.entries(m).sort((a, b) => b[1] - a[1])[0];
const CLEAR = 0.85;

export function mainKind(d) {
  if (!d?.freq?.length || d.proxy || d.rough || d.doubt || d.hero?.cards?.length !== 2 || doubtful(d, mainOf(d))) return null;
  const [k, x] = first(byAction(d.acts, d.freq));
  return x >= 0.6 ? k : "mix";
}
const far = (a, b) => Math.abs(Math.floor(a / 13) - Math.floor(b / 13)) + Math.abs((a % 13) - (b % 13));

/** `skip`: classes of hands that are no use, so the next nearest is taken. */
export function neighbour(d, { same = false, skip = null } = {}) {
  const mine = mainKind(d);
  if (!mine || (same && mine === "mix")) return null;
  const cls = classOf(...d.hero.cards);
  if (isPre(d.view)) {
    if (disorder(d.view) > ROUGH || !d.view.known) return null;
    const list = chartFamily(d)?.list || [];
    const at = list.findIndex((x) => x.k === cls);
    if (at < 0) return null;
    const l = list.map((x, j) => ({ ...x, j, top: first(byAction(d.acts, x.q)) }))
      .filter((x) => x.k !== cls && !skip?.has(x.k) && !x.q.words && x.top[1] >= CLEAR && (x.top[0] === mine) === same && outOfOrder(d.view, x.k) === null)
      .sort((a, b) => Math.abs(a.j - at) - Math.abs(b.j - at));
    const x = l[0];
    if (!x) return null;
    const cards = [...COMBOS[classCombos(x.k)[0]]].reverse();
    return { cards, cls: x.k, name: className(x.k), kind: x.top[0], i: x.act, often: x.top[1], made: "", ev: null };
  }
  const v = d.multi?.node || (isNode(d.view) ? d.view : null);
  if (!v) return null;
  const me = d.multi ? v.p : v.player;
  const reach = v.reach[me];
  const most = Math.max(...reach);
  const self = read(d.hero.cards, d.board);
  // With two players a gap has to be well over what the solve can be off, and over a small share of the pot.
  const limit = d.multi ? null : Math.max(2 * (v.exploit || 0), 0.02) * d.pot;
  let best = null;
  for (const [c, h] of v.hands) {
    if (reach[c] < most * 0.1 || c === combo(...d.hero.cards) || CLASS[c] === cls || skip?.has(CLASS[c])) continue;
    const top = first(byAction(d.acts, h.freq));
    if (top[1] < CLEAR || (top[0] === mine) !== same) continue;
    const of = (k) => Math.max(...h.ev.filter((_, i) => KIND(d.acts[i]) === k));
    const i = h.ev.indexOf(of(top[0]));
    if (d.acts.some((a, j) => KIND(a) !== top[0] && h.ev[i] - h.ev[j] <= (limit ?? v.margin(h, j)))) continue;
    const r = read(COMBOS[c], d.board);
    // Near in what it has made comes before near on the chart: that is where the lesson is.
    const away = Math.abs(r.group - self.group) * 4 + (r.cat === self.cat ? 0 : 3) + far(CLASS[c], cls) - reach[c] / most;
    if (!best || away < best.away) best = { away, c, h, i, top, r };
  }
  if (!best) return null;
  return { cards: [...COMBOS[best.c]].reverse(), cls: CLASS[best.c], name: className(CLASS[best.c]), kind: best.top[0], i: best.i, often: best.top[1], made: best.r.label, ev: best.h.ev };
}
