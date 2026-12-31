// Where a river play's gain over another one comes from, worked out a second time and in another way than web/js/why-parts.js does it: the player's best way on
// is settled first, then the hand is played out against each single hand of the other player. Used by claims.mjs and why-parts.test.mjs.
import { cards as C, engine, load, model } from "./app.mjs";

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

/** A turn solved ahead comes without its rivers: the same decision with the turn solved once more, as finely as late-pack.mjs does it, so that it can be played out. Dealt in other suits the solver
 * stops at slightly other figures (24 turns: mostly 0 to 0.03 bb apart, once 0.19). Null where they are further apart than a play may be off its value anyway. */
const twice = new WeakMap();
export async function solvedAgain(d) {
  if (d.view.solvedAs) return d;
  const { LATE } = await load("tree.js");
  const had = twice.get(d.view);
  const tree = had?.tree || Object.assign(Object.create(Object.getPrototypeOf(d.tree)), d.tree, { given: undefined, busy: new Map(), cache: new Map([...d.tree.cache].filter(([, v]) => v.source !== "live")) });
  if (had && engine.live.key !== had.solvedAs) for (const [k, v] of [...tree.cache]) if (v.source === "live") tree.cache.delete(k);
  const { target, maxMs } = LATE.turn;
  Object.assign(LATE.turn, { target: target / 2, maxMs: 120000 });
  const view = await tree.node(d.steps).finally(() => Object.assign(LATE.turn, { target, maxMs }));
  twice.set(d.view, { tree, solvedAs: view.solvedAs });
  const ev = view.at(C.combo(...d.hero.cards))?.ev;
  const far = ev ? Math.max(...ev.map((x, i) => Math.abs(x - d.view.at(C.combo(...d.hero.cards)).ev[i]))) : Infinity;
  return far < 0.002 * d.pot + 0.02 ? { ...d, tree, view, ev } : null;
}
/**
 * The same for a turn that is in the solver now, by asking it one decision after another, rivers included: hundreds of questions. (play, hand) as in playedOut().
 * Rivers solved only as the mirror image of another suit are asked for with the suits changed. `second`: where two ways on are worth the same to two hundredths of a big blind,
 * the other one is taken. The sum stays, but single hands bring more or less: how far the parts are settled at all.
 */
let turn = {}; // what the last turn answered
/** How often a hand does this. A node leaves out hands that share a card with all the player still has there: they never had to choose, and the solution holds even odds for them. */
const says = (n, c, i) => (n.at.has(c) ? n.at.get(c)[i] || 0 : 1 / n.acts.length);
export async function turnPlayedOut(d, { second } = {}) {
  const v = d.view;
  const { live } = engine;
  if (d.street !== 2 || !d.tree || !d.ev || !v?.solvedAs || live.key !== v.solvedAs || !live.info || v.rare < 0.05) return null;
  const { info } = live;
  if (turn.key !== live.key) turn = { key: live.key, nodes: new Map() };
  const [me, frame] = [v.player, v.frame];
  const deep = Math.min(...frame.stacks);
  const SUITS = [0, 1, 2, 3].flatMap((a) => [0, 1, 2, 3].filter((b) => b > a).map((b) => [a, b]));
  const turned = (c, s) => (!s ? c : (c & 3) === s[0] ? c - s[0] + s[1] : (c & 3) === s[1] ? c - s[1] + s[0] : c);
  const hand = (c, s) => (s ? C.combo(...C.COMBOS[c].map((x) => turned(x, s))) : c);
  const swaps = SUITS.filter((s) => d.board.every((c) => d.board.includes(turned(c, s))));
  const { nodes } = turn;
  const get = async (st) => {
    const key = st.join(".");
    if (!nodes.has(key)) nodes.set(key, await engine.solvedNode(st).then((r) => ({ ...r, at: new Map(r.hands.map((h) => [h[0], h[2]])) }), () => null));
    return nodes.get(key);
  };
  const share = (put, won) => { const m = Math.min(...put); const pot = frame.pot + 2 * m; return won * (d.tree.rake === "none" ? pot : pot - Math.min(pot * RAKE.pct, RAKE.cap / 100)) - m; };
  const foes = [...v.reach[1 - me]].map((w, c) => [c, w]).filter(([c, w]) => w > 0 && !C.COMBOS[c].some((x) => d.hero.cards.includes(x)));
  const root = await get(d.steps.slice(v.frameSteps.length));
  const spent = root.put[me];
  /** Every hand's worth after action i of n; `s`: the suits changed on the way. */
  const after = async (st, n, i, reach, board, s, put) => {
    const a = n.acts[i];
    const mine = strength([...d.hero.cards, ...board]);
    if (a.t === "f") return new Map(reach.map(([c]) => [c, n.player === me ? -put[me] : share(put, 1)]));
    const now = [...put];
    if (a.to !== undefined) now[n.player] = n.before + a.to;
    else if (a.t === "c") now[n.player] = now[1 - n.player];
    if (a.to !== undefined || (a.t === "x" && n.player === 0)) return worth([...st, i], reach, board, s, now);
    if (board.length === 5) return new Map(reach.map(([c]) => [c, share(now, (1 + Math.sign(mine - strength([...C.COMBOS[c], ...board]))) / 2)]));
    const out = new Map(reach.map(([c]) => [c, 0]));
    for (let c = 0; c < 52; c++) {
      if (board.includes(c) || d.hero.cards.includes(c)) continue;
      const five = [...board, c];
      const left = reach.filter(([x]) => !C.COMBOS[x].includes(c));
      let r;
      if (Math.min(...now) >= deep - 0.011) r = new Map(left.map(([x]) => [x, share(now, (1 + Math.sign(strength([...d.hero.cards, ...five]) - strength([...C.COMBOS[x], ...five]))) / 2)]));
      else {
        let t = null;
        let to = [...st, i, C.name(c)];
        for (const q of swaps) if (!(await get(to))) { t = q; to = [...st, i, C.name(turned(c, q))]; }
        r = await worth(to, left, five, t, now);
      }
      r.forEach((x, k) => out.set(k, out.get(k) + x / 44));
    }
    return out;
  };
  const blind = (n, reach, s) => reach.reduce((q, [c, w]) => q + (n.at.has(hand(c, s)) ? 0 : w), 0) > 0.005 * reach.reduce((q, [, w]) => q + w, 0);
  const worth = async (st, reach, board, s, put) => {
    const n = await get(st);
    if (!n) throw new Error("no answers");
    if (n.player === me) {
      const ways = [];
      for (let i = 0; i < n.acts.length; i++) {
        // Where the player's range never bets, the node behind the bet names nobody: how it is answered cannot be seen, so it is not followed.
        const next = n.acts[i].to !== undefined && (await get([...st, i]));
        if (next && blind(next, reach, s)) continue;
        const x = await after(st, n, i, reach, board, s, put);
        const sum = reach.reduce((t, [c, w]) => t + w * x.get(c), 0);
        ways.push([sum, x]);
      }
      ways.sort((p, q) => q[0] - p[0]);
      return ways[second && ways[1] && ways[0][0] - ways[1][0] < 0.02 * reach.reduce((q, [, w]) => q + w, 0) ? 1 : 0][1];
    }
    const out = new Map(reach.map(([c]) => [c, 0]));
    for (let i = 0; i < n.acts.length; i++) {
      const q = (c) => says(n, hand(c, s), i);
      const x = await after(st, n, i, reach.map(([c, w]) => [c, w * q(c)]), board, s, put);
      x.forEach((y, c) => out.set(c, out.get(c) + q(c) * y));
    }
    return out;
  };
  const plays = [];
  for (let i = 0; i < root.acts.length; i++) {
    const by = {};
    const a = root.acts[i];
    if (v.next(i) !== "node") by.end = [() => 1, await after(d.steps.slice(v.frameSteps.length), root, i, foes, d.board, null, root.put)];
    else {
      const st = [...d.steps.slice(v.frameSteps.length), i];
      const n = await get(st);
      const put = [...root.put];
      if (a.to !== undefined) put[me] = root.before + a.to;
      for (let j = 0; j < n.acts.length; j++) {
        const q = (c) => says(n, c, j);
        const x = await after(st, n, j, foes.map(([c, w]) => [c, w * q(c)]), d.board, null, put);
        const name = model.isAggro(n.acts[j]) ? (a.t === "x" ? "bet" : "raise") : { f: "fold", c: "call", x: "check" }[n.acts[j].t];
        (by[name] ??= []).push([q, x]);
      }
    }
    plays.push(by);
  }
  if (live.key === turn.key) live.info = info; // a card that was refused is no lost solution
  return (i, c) => Object.fromEntries(Object.entries(plays[i]).map(([name, l]) => {
    if (name === "end") return [name, [1, l[1].get(c) + spent]];
    const f = l.reduce((s, [q]) => s + q(c), 0);
    return [name, [f, f ? l.reduce((s, [q, x]) => s + q(c) * x.get(c), 0) / f + spent : 0]];
  }));
}

/** {own: what a and b are worth in all, gap, of: "reply side" -> {sum, met, worth, hands: [[combo, how often]]}, gains, costs, foes}: a against b. */
export function against(d, play, a, b) {
  const me = d.view.player;
  const most = strength([...d.hero.cards, ...d.board]);
  const foes = [...d.view.reach[1 - me]].map((w, c) => [c, w]).filter(([c, w]) => w > 0 && !C.COMBOS[c].some((x) => d.hero.cards.includes(x)));
  const all = foes.reduce((s, x) => s + x[1], 0);
  const of = {};
  const own = [0, 0];
  for (const [c, w] of foes) {
    const [x, y] = [play(a, c), play(b, c)];
    if (!x || !y) return null;
    const base = Object.values(y).reduce((s, [f, e]) => s + f * e, 0);
    own[0] += (w / all) * Object.values(x).reduce((s, [f, e]) => s + (f ? f * e : 0), 0);
    own[1] += (w / all) * base;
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
  return { of, own, gap: add(sums), gains: add(sums.filter((x) => x > 0)), costs: -add(sums.filter((x) => x < 0)), foes: foes.map(([c, w]) => [c, w / all]) };
}
