// Where a play's gain over another one comes from, taken from the solution: which of the other player's hands bring it, by which answer, and what it costs.
//
//   partsOf(d)           -> what every play is worth against each single hand of the other player, by its answer (null where that is not known exactly)
//   turnParts(d)         -> the same for a turn that is still in the solver, or was solved ahead with its parts (a promise; null once another spot has taken its place). Ask early
//   split(p, a, b)       -> {gap, parts: [{reply, side, sum, met, worth, hands: [[combo, bb, how often]]}]}: what a earns more than b, taken apart. The parts add
//                           up to the gap. `met`: how often it comes to that, `worth`: what a brings in then
//   moved(p, a, b)       -> the same as {gap, gain, cost, gains, costs}: the largest part for and against a, and all of them on each side. Null where the parts hang on a choice further
//                           on between two plays worth the same
//
// With both strategies as they are, what a hand is worth is a plain sum over the hands it can meet. So the difference between two plays is one too:
//   share of the hand x how often it gives this answer to a x (worth of a after that answer - worth of b against the same hand).
// After either play the player goes on in the best way against the other one's whole range, the way the engine values a play (`prospects`), and never by
// the stored average: a hand that never checks has no play stored for after a check. WHY-EXACT.md has the definitions and where this holds.
import { COMBOS, combo, listed } from "./cards.js";
import { RAKE, strength } from "./dealer.js";
import { solvedAgainst } from "./engine.js";
import { RARE, isAggro } from "./model.js";

/** More of the other player's hands than this whose answer was not worked out, and nothing is said. */
const LOOSE = 0.05;
/** So far may a play's worth, put together here, be from the one the solution gives, as a share of the pot (and 0.02 bb, for its rounding). */
const OFF = 0.005;
/** Two plays of the player's own further on that are worth the same to within this share of the pot, each time it comes to that: which of them is taken decides what worse and better hands bring in, and nothing in the solution decides that. */
const EVEN = 0.01;

/**
 * {acts: [per action: null or {loose, by: {fold, call, raise, ...}}], foe: [[combo, share]], side: [1 worse than the player's hand, 0 level, -1 better], ev, said, pot, mix}
 * Each of an action's replies: {p: how often each hand gives it, v: what the player's hand is then worth against it}. An action nobody answers has one, "end".
 */
export function partsOf(d) {
  const v = d.view;
  if (d.street !== 3 || d.multi || d.proxy || d.hint || !d.ev || !d.tree?.has || !v?.reach || typeof v.at !== "function" || v.rare < RARE) return null;
  const me = v.player;
  const hero = d.hero.cards;
  // Hands under a hundredth of the commonest one were left out when this street was solved (tree.js): no answer of theirs is known.
  const next = v.acts.map((_, i) => v.next(i) === "node" && d.tree.cache.get([...d.steps, i].join("."))).filter(Boolean);
  const foe = listed(v.reach[1 - me]).filter(([c]) => (!next.length || next.some((n) => n.at(c))) && !COMBOS[c].some((x) => hero.includes(x)));
  const all = foe.reduce((s, x) => s + x[1], 0);
  if (!(all > 0)) return null;
  const w = foe.map((x) => x[1] / all);
  const mine = strength([...hero, ...d.board]);
  const side = foe.map(([c]) => Math.sign(mine - strength([...COMBOS[c], ...d.board])));
  const start = v.pot - v.bets[0] - v.bets[1];
  const rake = (pot) => (d.tree.rake === "none" ? 0 : Math.min(RAKE.cap / 100, RAKE.pct * pot));
  /** The hand is over with `bets` in front: what the player has more than at the decision. An unmatched part of a bet goes back. */
  const paid = (bets, won) => {
    const m = Math.min(...bets);
    const pot = start + 2 * m;
    return won * (pot - rake(pot)) - (m - v.bets[me]);
  };
  const flat = (x) => foe.map(() => x);
  const shown = (bets) => side.map((s) => paid(bets, (1 + s) / 2));
  /** {v: worth against each hand after action i at this decision, loose: share of hands met on a line the range hardly takes} */
  const after = (steps, n, i, reach) => {
    const a = n.acts[i];
    const bets = n.after(i).bets;
    if (a.t === "f") return { v: n.player === me ? flat(-(n.bets[me] - v.bets[me])) : flat(paid(n.bets, 1)), loose: 0 };
    if (n.next(i) === "show") return { v: shown(bets), loose: 0 };
    const to = [...steps, i];
    if (!d.tree.has(to)) throw new Error("not stored");
    return worth(to, d.tree.cache.get(to.join(".")), reach);
  };
  const worth = (steps, n, reach) => {
    if (!n) throw new Error("not stored");
    if (n.player === me) {
      let best = null;
      const all = [];
      for (const i of n.acts.keys()) {
        const x = after(steps, n, i, reach);
        const s = x.v.reduce((t, y, k) => t + y * reach[k], 0);
        all.push({ s, v: x.v });
        if (!best || s > best.s) best = { ...x, s, i };
      }
      // Fold or call, say, after a raise: the sum is the same either way, its parts are not.
      const met = reach.reduce((t, x) => t + x, 0);
      if (all.some((x) => x.v !== best.v && best.s - x.s < EVEN * v.pot * met && x.v.reduce((t, y, k) => t + Math.abs(y - best.v[k]) * reach[k], 0) > 0.1 * v.pot * met)) best.even = true;
      // What follows a play the range hardly makes was hardly worked out by the other player's side. A fold or the end of the hand needs no answer.
      if (n.mix[best.i] < RARE && n.next(best.i) === "node") best.loose = reach.reduce((t, x) => t + x, 0);
      return best;
    }
    const out = { v: foe.map(() => 0), loose: 0, even: false };
    const q = foe.map(([c]) => n.at(c)?.freq);
    // A hand that shares a card with every hand the player takes this line with never had to answer it: what it would do is not known.
    q.forEach((x, k) => !x && (out.loose += reach[k]));
    n.acts.forEach((_, i) => {
      const r = reach.map((x, k) => x * (q[k]?.[i] || 0));
      if (!r.some((x) => x > 0)) return;
      const x = after(steps, n, i, r);
      out.loose += x.loose;
      out.even ||= !!x.even;
      x.v.forEach((y, k) => (out.v[k] += y * (q[k]?.[i] || 0)));
    });
    return out;
  };
  const one = (a, i) => {
    if (v.next(i) !== "node") return { loose: 0, by: { end: { p: flat(1), v: after(d.steps, v, i, w).v } } };
    const to = [...d.steps, i];
    const n = d.tree.has(to) && d.tree.cache.get(to.join("."));
    if (!n) return null;
    const by = {};
    let loose = foe.reduce((t, [c], k) => t + (n.at(c) ? 0 : w[k]), 0);
    n.acts.forEach((b, j) => {
      const p = foe.map(([c]) => n.at(c)?.freq[j] || 0);
      const r = w.map((x, k) => x * p[k]);
      if (!r.some((x) => x > 0)) return;
      const x = after(to, n, j, r);
      loose += x.loose;
      // Several sizes of a raise are one answer.
      const e = (by[isAggro(b) ? (a.t === "x" ? "bet" : "raise") : { f: "fold", c: "call", x: "check" }[b.t]] ??= { p: flat(0), v: flat(0) });
      if (x.even) e.even = true;
      p.forEach((y, k) => {
        const t = e.p[k] + y;
        if (t > 0) e.v[k] = (e.v[k] * e.p[k] + x.v[k] * y) / t;
        e.p[k] = t;
      });
    });
    return { loose, by };
  };
  const acts = v.acts.map((a, i) => {
    try {
      return one(a, i);
    } catch {
      return null;
    }
  });
  const total = (x) => x && Object.values(x.by).reduce((s, r) => s + r.p.reduce((t, p, k) => t + w[k] * p * r.v[k], 0), 0);
  return { foe: foe.map(([c], k) => [c, w[k]]), side, acts, ev: acts.map(total), said: d.ev, pot: v.pot, mix: v.mix };
}

const asked = new WeakMap();
/**
 * A turn: what a check is worth against one hand depends on every river, and only the solver has those. So it is asked, once a decision, while the turn is
 * still there; the answer has the form of partsOf() and says so by itself where the range hardly goes.
 */
export function turnParts(d) {
  if (!asked.has(d)) asked.set(d, askTurn(d).catch(() => null));
  return asked.get(d);
}
async function askTurn(d) {
  const v = d.view;
  if (d.street !== 2 || d.multi || d.proxy || d.hint || !d.ev || !v || v.rare < RARE) return null;
  const kept = v.why?.get(combo(...d.hero.cards));
  if (kept) return fromPack(d, v, kept);
  if (!v.solvedAs) return null;
  const r = await solvedAgainst(v.solvedAs, d.steps.slice(v.frameSteps.length), combo(...d.hero.cards));
  const all = r ? r.foe.reduce((s, x) => s + x[1], 0) : 0;
  if (!(all > 0)) return null;
  const foe = r.foe.map(([c, w]) => [c, w / all]);
  const mine = strength([...d.hero.cards, ...d.board]);
  const side = foe.map(([c]) => Math.sign(mine - strength([...COMBOS[c], ...d.board])));
  const acts = r.acts.map((x, i) => {
    if (!x) return null;
    const by = {};
    for (const { t, p, v: worth } of x.by) {
      const e = (by[t === "end" ? t : answer(v.acts[i], { t })] ??= { p: foe.map(() => 0), v: foe.map(() => 0) });
      foe.forEach((_, k) => {
        const [q, sum] = [p ? p[k] : 1, e.p[k] + (p ? p[k] : 1)];
        if (sum > 0) e.v[k] = (e.v[k] * e.p[k] + worth[k] * q) / sum;
        e.p[k] = sum;
      });
    }
    return { loose: x.loose, deals: x.deals, by };
  });
  return { foe, side, acts, ev: acts.map((x) => x && foe.reduce((s, [, w], k) => s + w * whole(x, k), 0)), said: d.ev, pot: v.pot, mix: v.mix };
}

/** The same for a turn solved ahead: the worths come with it (late-ready.js), and how often each hand answers so stands in the street. */
function fromPack(d, v, kept) {
  const next = v.acts.map((_, i) => (v.next(i) === "node" ? d.tree.cache.get([...d.steps, i].join(".")) : null));
  const known = new Set(kept.flatMap((a) => Object.values(a.by).flatMap((m) => [...m.keys()])));
  const open = listed(v.reach[1 - v.player]).filter(([c]) => known.has(c) && (!next.some(Boolean) || next.some((n) => n?.at(c))));
  const all = open.reduce((s, x) => s + x[1], 0);
  if (!(all > 0)) return null;
  const foe = open.map(([c, w]) => [c, w / all]);
  const mine = strength([...d.hero.cards, ...d.board]);
  const side = foe.map(([c]) => Math.sign(mine - strength([...COMBOS[c], ...d.board])));
  const acts = v.acts.map((a, i) => {
    const k = kept.find((x) => x.i === i);
    if (!k || (!k.by.end && !next[i])) return null;
    const by = {};
    for (const [r, worth] of Object.entries(k.by)) {
      const js = r === "end" ? [] : next[i].acts.map((b, j) => [answer(a, b), j]).filter((x) => x[0] === r).map((x) => x[1]);
      by[r] = { p: foe.map(([c]) => (r === "end" ? 1 : js.reduce((s, j) => s + (next[i].at(c)?.freq[j] || 0), 0))), v: foe.map(([c]) => worth.get(c) ?? 0) };
    }
    return { loose: k.loose, deals: v.next(i) === "card", by };
  });
  return { foe, side, acts, ev: acts.map((x) => x && foe.reduce((s, [, w], k) => s + w * whole(x, k), 0)), said: d.ev, pot: v.pot, mix: v.mix };
}
/** What an answer to play `a` is called: all sizes of a raise are one. */
const answer = (a, b) => (isAggro(b) ? (a.t === "x" ? "bet" : "raise") : { f: "fold", c: "call", x: "check" }[b.t]);

/** What each play is worth against one hand, whatever it answers. */
const whole = (x, k) => Object.values(x.by).reduce((s, r) => s + r.p[k] * r.v[k], 0);

/** What `a` earns more than `b`, by the answer to `a` and by whether the hand is worse (1), level (0) or better (-1). Null where one of the two is not solved well. */
export function split(p, a, b) {
  const [x, y] = [p?.acts[a], p?.acts[b]];
  if (!x || !y) return null;
  // A play the range hardly makes was not worked out: what the others answer to it is no answer. A fold, and a call that ends the hand, are answered by nobody; after another call there are rivers to come (`deals`).
  if ([a, b].some((i) => p.acts[i].loose > LOOSE || (p.mix[i] < RARE && (!p.acts[i].by.end || p.acts[i].deals)) || Math.abs(p.ev[i] - p.said[i]) > OFF * p.pot + 0.02)) return null;
  const parts = new Map();
  let gap = 0;
  p.foe.forEach(([c, w], k) => {
    const base = whole(y, k);
    for (const [reply, r] of Object.entries(x.by)) {
      const e = w * r.p[k] * (r.v[k] - base);
      if (!e) continue;
      gap += e;
      const id = `${reply} ${p.side[k]}`;
      if (!parts.has(id)) parts.set(id, { reply, side: p.side[k], sum: 0, met: 0, worth: 0, hands: [], ...(r.even && { even: true }) });
      const t = parts.get(id);
      t.sum += e;
      t.met += w * r.p[k];
      t.hands.push([c, e, w * r.p[k]]);
      t.worth += w * r.p[k] * r.v[k];
    }
  });
  return { gap, parts: [...parts.values()].sort((s, t) => t.sum - s.sum) };
}

export function moved(p, a, b) {
  const s = split(p, a, b);
  if (!s) return null;
  // Against these answers what worse and better hands bring in is a matter of taste (EVEN). Where that is a part worth speaking of, nothing is taken apart.
  const loose = s.parts.filter((x) => x.even).map((x) => Math.abs(x.sum));
  if (loose.length > 1 && Math.max(...loose) > 0.1 * s.parts.reduce((t, x) => t + Math.max(0, x.sum), 0)) return null;
  const [up, down] = [s.parts.filter((x) => x.sum > 0), s.parts.filter((x) => x.sum < 0).reverse()];
  const add = (l) => l.reduce((t, x) => t + x.sum, 0);
  return { ...s, gain: up[0] || null, cost: down[0] || null, gains: add(up), costs: -add(down) };
}
