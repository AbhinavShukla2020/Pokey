// Why a hand is played this way: what each action runs into, what the hand's own cards take away from the
// other range, and whether the price is right. Every figure is read out of the solution on screen.
import { h, fill, pct, sum } from "./util.js";
import { COMBOS, names as cardNames } from "./cards.js";
import { isAggro } from "./model.js";
import { strength } from "./dealer.js";
import { equity } from "./engine.js";
import { actLabel, ev2, evIn, evs, handKinds, mixLine, share } from "./study-kit.js";
import { totals } from "./study-view.js";
import { WORTH, aimOf, seen } from "./because.js";

const clash = (a, b) => COMBOS[a][0] === COMBOS[b][0] || COMBOS[a][0] === COMBOS[b][1] || COMBOS[a][1] === COMBOS[b][0] || COMBOS[a][1] === COMBOS[b][1];
const LITTLE = 0.002; // of the commonest hand

/**
 * What part of the other range does something, seen with some cards in hand and without knowing them.
 * mine: [[combo, weight]], foe: weights, part(c, m): 0..1. Returns {with, without, list}: list = [[combo, weight]] of the part.
 */
export function partOf(mine, foe, part) {
  let [a, b, x, y] = [0, 0, 0, 0];
  const list = [];
  const small = Math.max(...foe) * LITTLE;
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
    const n = await seen(tree, to);
    if (n.player === me) continue;
    const does = (ok) => partOf(mine, foe, (c) => {
      const q = n.at(c);
      return q ? sum(q.freq.map((f, j) => (ok(n.acts[j]) ? f : 0))) : 0;
    });
    if (isAggro(a)) {
      const [fold, call, raise] = [does((x) => x.t === "f"), does((x) => x.t === "c"), does(isAggro)];
      // Hands whose answer the solution does not hold are left out, not counted as staying in.
      for (const k of ["with", "without"]) {
        const known = fold[k] + call[k] + raise[k];
        if (known > 0.005) for (const x of [fold, call, raise]) x[k] /= known;
        if (k === "with") fold.known = known > 0.005 ? known : 1;
      }
      const risk = a.to - v.bets[me];
      const fi = n.acts.findIndex((x) => x.t === "f");
      const folds = (c) => n.at(c)?.freq[fi] || 0;
      // Better hands among the folds and worse ones among the rest; a tie counts half.
      const over = (a, b) => (1 + Math.sign(power(a) - power(b))) / 2;
      const beaten = partOf(mine, foe, (c, m) => folds(c) * over(c, m));
      const under = partOf(mine, foe, (c, m) => (n.at(c) ? 1 - folds(c) : 0) * over(m, c));
      const stay = call.with + raise.with;
      const b = { i, unknown: fold.with + stay < 0.005, risk, pot: v.pot, river: v.street === 3, need: risk / (risk + v.pot), fold, call, raise, eqCall: await ask(call.list), eqRaise: raise.with > 0.01 ? await ask(raise.list) : null, eqFold: await ask(fold.list), beaten: fold.with ? beaten.with / fold.known / fold.with : 0, beats: stay > 0.005 ? under.with / fold.known / stay : 0, calls: mostly(call.list, v.board), folds: mostly(fold.list, v.board) };
      const evs = v.unpriced ? [] : mine.map(([c, w]) => [v.at(c)?.ev?.[i], w]).filter(([e]) => Number.isFinite(e));
      const ev = evs.length ? sum(evs.map(([e, w]) => e * w)) / sum(evs.map((x) => x[1])) : null;
      b.called = ev !== null && fold.with < 0.99 ? (ev - fold.with * v.pot) / (1 - fold.with) : null;
      b.aim = aimOf({ ...b, fold: fold.with, eq: against(b), better: b.beaten, foldEq: b.eqFold === null ? 0 : 1 - b.eqFold });
      out.bets.push(b);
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

/** Equity against everything that does not fold, or null when nothing stays. */
export function against(b) {
  const stay = b.call.with + b.raise.with;
  return stay > 0.005 ? ((b.eqCall ?? 0) * b.call.with + (b.eqRaise ?? 0) * b.raise.with) / stay : null;
}
/** What a bet with this hand is for, in one sentence. */
export function purpose(b, last) {
  const eq = against(b);
  if (b.unknown) return "The solver never does this here, so the solution holds no answer to it.";
  if (b.aim === "folds") return "Almost everything folds.";
  if (b.aim === "value") return `For value: ${pct(b.beats)} of what stays in is worse now, and it has ${pct(eq)} equity against that.`;
  if (b.aim === "bluff") return `As a bluff: it wins mostly by folds, and ${pct(b.beaten)} of the hands that fold are better now${last ? "" : `. It still has ${pct(eq)} when they stay in`}.`;
  if (b.aim === "deny") return `For protection: the hands that fold had ${pct(1 - b.eqFold)} equity, and against what stays in it has ${pct(eq)}.`;
  if (b.aim === "wanted") return `It does not mind a call: with later betting counted it is worth ${evs(b.called)} when nobody folds, more than the pot.`;
  return `No single purpose: ${pct(b.beats)} of what stays in is worse, and ${pct(b.beaten)} of what folds is better.`;
}
/** What the hand's own cards do to the folds. Changes too small to matter are called that. */
export function blocks(b, foe) {
  if (b.unknown) return "";
  const d = b.fold.with - b.fold.without;
  if (Math.abs(d) < WORTH) return `Its cards hardly change how often ${foe} folds.`;
  const value = b.aim === "value" || b.aim === "wanted";
  return `Its cards take away ${d > 0 ? "calls" : "folds"}: ${foe} folds ${share(b.fold.with)} instead of ${share(b.fold.without)}. ${value ? (d > 0 ? "Fewer hands are left to pay it." : "More hands are left to pay it.") : b.aim !== "bluff" ? "" : d > 0 ? "That helps a bluff." : "That hurts a bluff."}`.trim();
}

/** The section under a hand. mine: [[combo, weight]], label: the hand's name. */
export function whyPanel({ tree, v, st, names, mine, label }) {
  const foe = names[1 - v.player];
  const box = h("section.why", h("h3", `The numbers behind ${label}`), h("p.soft", "Working it out"));
  reasonsFor(tree, v, st, mine).then((r) => {
    const said = [];
    const best = totals(v, v.reach[v.player], mine.map((m) => m[0]));
    const order = best && !v.unpriced ? [...best.evs.entries()].sort((a, b) => b[1] - a[1]) : [];
    if (best) {
      const [x, y] = [...best.evs.entries()].sort((a, b) => b[1] - a[1]);
      const gap = y ? x[1] - y[1] : 0;
      const tol = Math.max(0.005, v.exploit || 0) * v.pot;
      if (y && !v.unpriced) said.push(h("p", gap < tol ? `${actLabel(v.acts[x[0]], v)} and ${actLabel(v.acts[y[0]], v).toLowerCase()} are worth the same here, as far as this solution can tell. Either is fine.` : `${actLabel(v.acts[x[0]], v)} is worth ${evs(gap)} more than ${actLabel(v.acts[y[0]], v).toLowerCase()}, the next best.`));
    }
    if (r.eq !== null) said.push(h("p", `Against all of ${foe}'s range it has ${pct(r.eq)} equity.`));
    if (r.price) {
      const { need, better, worse } = r.price;
      const d = better.with - better.without;
      said.push(h("div.why-row", h("div.why-top", h("b", "Calling"), h("span.num", `needs ${pct(need)} equity`)),
        h("p", `${foe}'s bets are ${pct(better.with)} better hands${r.price.ahead.length ? ` (${kindsText(r.price.ahead)})` : ""} and ${pct(worse.with)} worse ones${r.price.behind.length ? ` (${kindsText(r.price.behind)})` : ""}.`),
        h("p", Math.abs(d) < WORTH ? "Its cards hardly change that mix." : `Its cards ${d < 0 ? "take away better hands" : "take away worse hands"}: better ones are ${pct(better.with)} instead of ${pct(better.without)}, which makes calling ${d < 0 ? "better" : "worse"}.`)));
    }
    if (r.check) said.push(h("div.why-row", h("div.why-top", h("b", "Checking")), h("p", `${foe} then bets ${share(r.check.bet)} of the time${r.check.eq === null ? "" : `, and it has ${pct(r.check.eq)} equity against those bets`}.`)));
    // Two actions or more next to each other: that is the question most often asked of a hand. The words to each are a tap away.
    const rows = r.bets.length > 0 && order.length > 1 && order.map(([i, ev]) => {
      const b = r.bets.find((z) => z.i === i);
      const eq = b && !b.unknown ? against(b) : null;
      return h("tr", h("th", { scope: "row" }, actLabel(v.acts[i], v)), h("td", { class: order[0][1] - ev < 0.005 ? "top" : "" }, ev2(ev)), h("td", b && !b.unknown ? share(b.fold.with) : ""), h("td", eq === null ? "" : pct(eq)));
    });
    if (rows) said.push(h("table.why-cmp.num", h("caption", "The actions side by side"), h("thead", h("tr", ["", `EV, ${evIn()}`, `${foe} folds`, `Equity if ${foe} stays`].map((t) => h("th", { scope: "col" }, t)))), h("tbody", rows)));
    const first = order.map(([i]) => r.bets.findIndex((b) => b.i === i)).find((i) => i >= 0) ?? 0;
    for (const [n, b] of r.bets.entries()) {
      const parts = [["f", b.fold], ["c", b.call], ["r", b.raise]].filter(([, x]) => x.with > 0.0005);
      said.push(h("details.why-row", { open: n === first }, h("summary.why-top", h("b", actLabel(v.acts[b.i], v)), h("span.num", `a pure bluff needs ${pct(b.need)} folds`)),
        parts.length > 0 && mixLine(parts.map(([, x]) => x.with), parts.map(([t]) => ({ t, to: 1 }))),
        h("div.why-eq.num", [["Against calls", b.eqCall], ["Against raises", b.eqRaise]].filter(([, x]) => x !== null).map(([t, x]) => h("span", t + " ", h("b", pct(x))))),
        h("p", purpose(b, v.street === 3)), !b.unknown && h("p", blocks(b, foe)), b.calls.length > 0 && h("p.soft.small", `Calls are mostly ${kindsText(b.calls)}.`)));
    }
    fill(box, h("h3", `The numbers behind ${label}`), said, h("p.soft.small", `EV counts from here on, so folding is 0. The bars show what ${foe} does against this hand. Read out of the solution above; equity is to the river, with no more betting.`));
  }).catch((e) => fill(box, h("p.soft", /stopped|rare/.test(e.message) ? "The other player's answers are not worked out here." : String(e.message))));
  return box;
}
