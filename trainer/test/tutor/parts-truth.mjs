// Where a river play's gain over another one comes from, worked out a second time and in another way than web/js/why-parts.js does it: the player's best way on
// is settled first, then the hand is played out against each single hand of the other player. Used by claims.mjs and why-parts.test.mjs.
import { cards as C, load, model } from "./app.mjs";

const { strength, RAKE } = await load("dealer.js");

/** (play, hand) -> {fold: [how often, worth], call: ..., raise: ..., end: ...}; null for a play whose answers the solution does not hold. */
export async function playedOut(d) {
  const v = d.view;
  if (d.street !== 3 || !d.tree || !d.ev || v.rare < 0.05) return null;
  const me = v.player;
  const nodes = new Map();
  const fetch = async (st) => {
    if (!d.tree.has(st)) return;
    const n = await d.tree.node(st);
    nodes.set(st.join("."), n);
    for (let i = 0; i < n.acts.length; i++) if (n.next(i) === "node") await fetch([...st, i]);
  };
  await fetch(d.steps);
  nodes.set(d.steps.join("."), v);
  const mine = strength([...d.hero.cards, ...d.board]);
  const dead = v.pot - v.bets[0] - v.bets[1];
  const foes = [...v.reach[1 - me]].map((w, c) => [c, w]).filter(([c, w]) => w > 0 && !C.COMBOS[c].some((x) => d.hero.cards.includes(x)));
  const policy = new Map();
  const put = (n, i) => { const a = n.acts[i]; const b = [...n.bets]; if (a.to !== undefined) b[n.player] = a.to; else if (a.t === "c") b[n.player] = Math.min(b[1 - n.player], b[n.player] + n.stacks[n.player]); return b; };
  const ends = (n, i, c) => {
    const b = n.acts[i].t === "f" ? n.bets : put(n, i);
    const [low, spent] = [Math.min(b[0], b[1]), Math.min(b[0], b[1]) - v.bets[me]];
    const pot = dead + 2 * low;
    const net = d.tree.rake === "none" ? pot : pot - Math.min(pot * RAKE.pct, RAKE.cap / 100);
    if (n.acts[i].t === "f") return n.player === me ? -spent : net - spent;
    const his = strength([...C.COMBOS[c], ...d.board]);
    return (mine > his ? net : mine === his ? net / 2 : 0) - spent;
  };
  /** Worth against hand c after action i, everybody going on as settled. */
  const after = (st, i, c) => {
    const n = nodes.get(st.join("."));
    if (n.next(i) !== "node") return ends(n, i, c);
    const [to, k] = [[...st, i], nodes.get([...st, i].join("."))];
    if (!k) throw new Error("no answers");
    if (k.player === me) return after(to, policy.get(to.join(".")), c);
    const q = k.at(c)?.freq;
    return q ? q.reduce((s, f, j) => (f ? s + f * after(to, j, c) : s), 0) : 0;
  };
  // The player's own later decisions, the last ones first: what earns most against all that is left.
  const settle = (st, reach) => {
    const n = nodes.get(st.join("."));
    if (!n) return;
    for (let i = 0; i < n.acts.length; i++) if (n.next(i) === "node") settle([...st, i], n.player === me ? reach : reach.map(([c, w]) => [c, w * (n.at(c)?.freq[i] || 0)]));
    if (n.player !== me || n === v) return;
    const worth = n.acts.map((_, i) => { try { return reach.reduce((s, [c, w]) => (w ? s + w * after(st, i, c) : s), 0); } catch { return -Infinity; } });
    policy.set(st.join("."), worth.indexOf(Math.max(...worth)));
  };
  settle(d.steps, foes);
  return (i, c) => {
    if (v.next(i) !== "node") return { end: [1, after(d.steps, i, c)] };
    const k = nodes.get([...d.steps, i].join("."));
    const q = k?.at(c)?.freq;
    if (!q) return k ? {} : null;
    const out = {};
    q.forEach((f, j) => {
      if (!f) return;
      const e = (out[model.isAggro(k.acts[j]) ? (v.acts[i].t === "x" ? "bet" : "raise") : { f: "fold", c: "call", x: "check" }[k.acts[j].t]] ??= [0, 0]);
      e[1] = (e[0] * e[1] + f * after([...d.steps, i], j, c)) / (e[0] + f);
      e[0] += f;
    });
    return out;
  };
}

/** {gap, of: "reply side" -> {sum, met, worth, hands: [[combo, how often]]}, gains, costs, foes}: a against b. */
export function against(d, play, a, b) {
  const me = d.view.player;
  const most = strength([...d.hero.cards, ...d.board]);
  const foes = [...d.view.reach[1 - me]].map((w, c) => [c, w]).filter(([c, w]) => w > 0 && !C.COMBOS[c].some((x) => d.hero.cards.includes(x)));
  const all = foes.reduce((s, x) => s + x[1], 0);
  const of = {};
  for (const [c, w] of foes) {
    const [x, y] = [play(a, c), play(b, c)];
    if (!x || !y) return null;
    const base = Object.values(y).reduce((s, [f, e]) => s + f * e, 0);
    for (const [reply, [f, e]] of Object.entries(x)) {
      const t = (of[`${reply} ${Math.sign(most - strength([...C.COMBOS[c], ...d.board]))}`] ??= { sum: 0, met: 0, worth: 0, hands: [] });
      t.sum += (w / all) * f * (e - base);
      t.met += (w / all) * f;
      t.worth += (w / all) * f * e;
      t.hands.push([c, (w / all) * f, (w / all) * f * (e - base)]);
    }
  }
  const sums = Object.values(of).map((t) => t.sum);
  const add = (l) => l.reduce((s, x) => s + x, 0);
  return { of, gap: add(sums), gains: add(sums.filter((x) => x > 0)), costs: -add(sums.filter((x) => x < 0)), foes: foes.map(([c, w]) => [c, w / all]) };
}
