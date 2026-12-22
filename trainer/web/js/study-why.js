// Why a hand is played this way: what each action runs into, what the hand's own cards take away from the
// other range, and whether the price is right. Every figure is read out of the solution on screen.
import { h, fill, pct, sum } from "./util.js";
import { COMBOS, names as cardNames } from "./cards.js";
import { actLabel, isAggro } from "./model.js";
import { strength } from "./dealer.js";
import { equity } from "./engine.js";
import { ev2, handKinds, mixLine, share } from "./study-kit.js";
import { totals } from "./study-view.js";

const clash = (a, b) => COMBOS[a][0] === COMBOS[b][0] || COMBOS[a][0] === COMBOS[b][1] || COMBOS[a][1] === COMBOS[b][0] || COMBOS[a][1] === COMBOS[b][1];
const small = 0.002;

/**
 * What part of the other range does something, seen with some cards in hand and without knowing them.
 * mine: [[combo, weight]], foe: weights, part(c, m): 0..1. Returns {with, without, list}: list = [[combo, weight]] of the part.
 */
export function partOf(mine, foe, part) {
  let [a, b, x, y] = [0, 0, 0, 0];
  const list = [];
  const tot = sum(mine.map((m) => m[1])) || 1;
  foe.forEach((w, c) => {
    if (w < small) return;
    let got = 0;
    let free = 0;
    let all = 0;
    for (const [m, q] of mine) {
      const f = part(c, m);
      all += (q / tot) * f;
      if (clash(c, m)) continue;
      free += q / tot;
      got += (q / tot) * f;
    }
    x += w * got;
    y += w * free;
    a += w * all;
    b += w;
    if (got > small) list.push([c, Math.min(1, w * got)]);
  });
  return { with: y ? x / y : 0, without: b ? a / b : 0, list };
}

/** The commonest kinds of hand in a part of a range: [["Top pair", 0.4], ...] */
export function mostly(list, board, most = 3) {
  const kinds = handKinds(board);
  const by = new Map();
  let all = 0;
  for (const [c, w] of list) if (kinds[c]) by.set(kinds[c].kind, (by.get(kinds[c].kind) || 0) + w), (all += w);
  return [...by].map(([k, w]) => [k, w / all]).sort((a, b) => b[1] - a[1]).filter(([, x], i) => i < most && x > 0.08);
}

/**
 * The numbers. mine: [[combo, weight]] of the player to act.
 *   eq      equity against the whole of the other range
 *   bets    [{i, need, fold, call, raise, eqCall, eqRaise, eqFold, beaten, calls, folds}]: what each bet or raise meets
 *   price   facing a bet: {need, better, worse, calls} where better and worse are {with, without}
 *   check   out of position with nothing to call: {bet, eq}: how often the other player then bets
 */
export async function reasonsFor(tree, v, st, mine) {
  const me = v.player;
  const foe = v.reach[1 - me];
  const board = cardNames(v.board);
  const ask = async (list) => (list.length && mine.length ? equity({ a: mine, b: list, board }).then((r) => r.equity, () => null) : null);
  const rank = new Map();
  const power = (c) => (rank.has(c) ? rank.get(c) : (rank.set(c, strength([...COMBOS[c], ...v.board])), rank.get(c)));
  const all = partOf(mine, foe, () => 1);
  const out = { eq: await ask(all.list), bets: [], price: null, check: null };
  for (const [i, a] of v.acts.entries()) {
    const to = [...st, i];
    if (v.next(i) !== "node" || !tree.has(to)) continue;
    const n = await tree.node(to);
    if (n.player === me) continue;
    const does = (ok) => partOf(mine, foe, (c) => {
      const q = n.at(c);
      return q ? sum(q.freq.map((f, j) => (ok(n.acts[j]) ? f : 0))) : 0;
    });
    if (isAggro(a)) {
      const [fold, call, raise] = [does((x) => x.t === "f"), does((x) => x.t === "c"), does(isAggro)];
      const risk = a.to - v.bets[me];
      const beaten = partOf(mine, foe, (c, m) => (n.at(c) ? n.at(c).freq[n.acts.findIndex((x) => x.t === "f")] || 0 : 0) * (power(c) > power(m) ? 1 : 0));
      out.bets.push({ i, need: risk / (risk + v.pot), fold, call, raise, eqCall: await ask(call.list), eqRaise: raise.with > 0.01 ? await ask(raise.list) : null, eqFold: await ask(fold.list), beaten: fold.with ? beaten.with / fold.with : 0, calls: mostly(call.list, v.board), folds: mostly(fold.list, v.board) });
    } else if (a.t === "x") {
      const bet = does(isAggro);
      out.check = { bet: bet.with, eq: await ask(bet.list) };
    }
  }
  if (v.toCall > 0.005) {
    const better = partOf(mine, foe, (c, m) => +(power(c) > power(m)));
    const worse = partOf(mine, foe, (c, m) => +(power(c) < power(m)));
    // Only what the caller can match is there to be won.
    const pay = Math.min(v.toCall, v.stacks[me]);
    const win = v.pot - (v.toCall - pay);
    out.price = { need: pay / (win + pay), better, worse, ahead: mostly(better.list, v.board), behind: mostly(worse.list, v.board) };
  }
  return out;
}

const kindsText = (l) => l.map(([k, x]) => `${k.toLowerCase()} ${pct(x)}`).join(", ");
const LEAST = 0.01; // a change of less than a point is not worth a word

/** Equity against everything that does not fold, or null when nothing stays. */
export function against(b) {
  const stay = b.call.with + b.raise.with;
  return stay > 0.005 ? ((b.eqCall ?? 0) * b.call.with + (b.eqRaise ?? 0) * b.raise.with) / stay : null;
}
/** What a bet with this hand is for, in one sentence. */
export function purpose(b, last) {
  const eq = against(b);
  if (eq === null) return "Almost everything folds.";
  if (eq >= 0.5) return `For value: it has ${pct(eq)} equity against what stays in.`;
  if (b.beaten >= 0.25) return `As a bluff: ${pct(b.beaten)} of the hands that fold are better now${last ? "" : `, and it still has ${pct(eq)} when they stay in`}.`;
  if (!last && b.eqFold !== null && 1 - b.eqFold >= 0.2) return `For protection: the hands that fold had ${pct(1 - b.eqFold)} equity, and against what stays in it has ${pct(eq)}.`;
  return `It gains little: worse hands fold, and it has only ${pct(eq)} against what stays in.`;
}
/** What the hand's own cards do to the folds. Changes under a point are called what they are. */
export function blocks(b, foe) {
  const d = b.fold.with - b.fold.without;
  if (Math.abs(d) < LEAST) return `Its cards hardly change how often ${foe} folds.`;
  const value = (against(b) ?? 0) >= 0.5;
  return `Its cards take away ${d > 0 ? "calls" : "folds"}: ${foe} folds ${share(b.fold.with)} instead of ${share(b.fold.without)}. ${value ? (d > 0 ? "Fewer hands are left to pay it." : "More hands are left to pay it.") : d > 0 ? "That helps a bluff." : "That hurts a bluff."}`;
}

/** The section under a hand. mine: [[combo, weight]], label: the hand's name. */
export function whyPanel({ tree, v, st, names, mine, label }) {
  const foe = names[1 - v.player];
  const box = h("section.why", h("h3", `Why ${label} plays this way`), h("p.soft", "Working it out"));
  reasonsFor(tree, v, st, mine).then((r) => {
    const said = [];
    const best = totals(v, v.reach[v.player], mine.map((m) => m[0]));
    if (best) {
      const [x, y] = [...best.evs.entries()].sort((a, b) => b[1] - a[1]);
      const gap = y ? x[1] - y[1] : 0;
      const tol = Math.max(0.005, v.exploit || 0) * v.pot;
      if (y && !v.unpriced) said.push(h("p", gap < tol ? `${actLabel(v.acts[x[0]], v)} and ${actLabel(v.acts[y[0]], v).toLowerCase()} are worth the same here, as far as this solution can tell. Either is fine.` : `${actLabel(v.acts[x[0]], v)} is worth ${ev2(gap)} bb more than ${actLabel(v.acts[y[0]], v).toLowerCase()}, the next best.`));
    }
    if (r.eq !== null) said.push(h("p", `Against all of ${foe}'s range it has ${pct(r.eq)} equity.`));
    if (r.price) {
      const { need, better, worse } = r.price;
      const d = better.with - better.without;
      said.push(h("div.why-row", h("div.why-top", h("b", "Calling"), h("span.num", `needs ${pct(need)} equity`)),
        h("p", `${foe}'s bets are ${pct(better.with)} better hands${r.price.ahead.length ? ` (${kindsText(r.price.ahead)})` : ""} and ${pct(worse.with)} worse ones${r.price.behind.length ? ` (${kindsText(r.price.behind)})` : ""}.`),
        h("p", Math.abs(d) < LEAST ? "Its cards hardly change that mix." : `Its cards ${d < 0 ? "take away better hands" : "take away worse hands"}: better ones are ${pct(better.with)} instead of ${pct(better.without)}, which makes calling ${d < 0 ? "better" : "worse"}.`)));
    }
    if (r.check) said.push(h("div.why-row", h("div.why-top", h("b", "Checking")), h("p", `${foe} then bets ${share(r.check.bet)} of the time${r.check.eq === null ? "" : `, and it has ${pct(r.check.eq)} equity against those bets`}.`)));
    for (const b of r.bets) {
      const parts = [["f", b.fold], ["c", b.call], ["r", b.raise]].filter(([, x]) => x.with > 0.0005);
      said.push(h("div.why-row", h("div.why-top", h("b", actLabel(v.acts[b.i], v)), h("span.num", `a pure bluff needs ${pct(b.need)} folds`)),
        mixLine(parts.map(([, x]) => x.with), parts.map(([t]) => ({ t, to: 1 }))),
        h("div.why-eq.num", [["Against calls", b.eqCall], ["Against raises", b.eqRaise]].filter(([, x]) => x !== null).map(([t, x]) => h("span", t + " ", h("b", pct(x))))),
        h("p", purpose(b, v.street === 3)), h("p", blocks(b, foe)), b.calls.length > 0 && h("p.soft.small", `Calls are mostly ${kindsText(b.calls)}.`)));
    }
    fill(box, h("h3", `Why ${label} plays this way`), said, h("p.soft.small", `The bars show what ${foe} does against this hand. Read out of the solution above; equity is to the river, with no more betting.`));
  }).catch((e) => fill(box, h("p.soft", /stopped|rare/.test(e.message) ? "The other player's answers are not worked out here." : String(e.message))));
  return box;
}
