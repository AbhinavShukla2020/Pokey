// Two lines on one board: the same decision on the turn or river, reached in two ways, after a stored flop. No page (line-pair.js).
// Steps are those of study-walk.js.
//
//   waysOn(tree, pre, names)       the ways through one street that lead to the next card: [{steps, often, name, bets}], the commonest first
//   follow(tree, steps, j, way)    the same hand with another way through street j: its steps, or an error in words
//   linePair(tree, a, b, names)    the figures of both, in the form of pairOf() in flop-notes.js, and where the lines part
//   lineSays(p), handSays(p, k)    [{id, head, text}] and one sentence for a hand
//
// Nothing is graded. Both lines come out of one solution of the flop, and each street after it is solved like any other in Study. A line the solver hardly takes is
// not compared: what follows it is not worked out. test/study/line-pair.test.mjs counts every sentence again; one without a rule there fails.
import { pct, sum } from "./util.js";
import { COMBOS } from "./cards.js";
import { RARE, STREETS, isAggro } from "./model.js";
import { equities, num } from "./study-kit.js";
import { isCard } from "./study-parts.js";
import { LINE, handStep, pairSays, rolesOf, sideOf, some, strong } from "./flop-notes.js";
import { dealt, kindOn } from "./range-score.js";

export const street = (n) => STREETS[n].toLowerCase();
/** From so many times the pot on, two lines are said to be about different money. */
export const MONEY = 1.25;

/** The steps by street: [[...], [card, ...], ...]. */
export const streetsOf = (steps) => steps.reduce((l, s) => (isCard(s) ? l.push([s]) : l.at(-1).push(s), l), [[]]);
/** Street j of a line: pre, the steps up to its first decision, and end, those up to its last action. */
export function cut(steps, j) {
  const l = streetsOf(steps);
  const at = sum(l.slice(0, j).map((x) => x.length));
  return { pre: steps.slice(0, at + (j ? 1 : 0)), end: steps.slice(0, at + l[j].length) };
}
const share = (v, i) => (v.acts[i].to - v.bets[v.player]) / v.pot;
const an = (n) => (/^(8|11%|18%)/.test(n) ? `an ${n}` : `a ${n}`);

/** A street in words, from its decisions: "a checked flop", "a 33% flop bet by BTN". */
function wayName(path, names, full) {
  const ups = path.filter(({ v, i }) => isAggro(v.acts[i]));
  const on = street(path[0].v.street);
  if (!ups.length) return `a checked ${on}`;
  const { v, i } = ups.at(-1);
  if (ups.length === 1) return `${an(`${Math.round(share(v, i) * 100)}%`)} ${on} bet by ${names[v.player]}`;
  return `a ${on} raise to ${num(v.acts[i].to)} by ${names[v.player]}${full ? `, after ${wayName(path.slice(0, path.indexOf(ups[1])), names)}` : ""}`;
}
export async function pathOf(tree, pre, steps) {
  const out = [];
  for (let j = pre.length; j < steps.length; j++) out.push({ v: await tree.node(steps.slice(0, j)), i: steps[j] });
  return out;
}

export async function waysOn(tree, pre, names) {
  const out = [];
  const go = async (path, st, low, often) => {
    if (path.length && !tree.has(st)) return;
    const v = await tree.node(st);
    for (let i = 0; i < v.acts.length; i++) {
      const least = Math.min(low, v.mix[i]);
      if (!(least >= RARE)) continue; // what follows is hardly worked out
      const to = [...path, { v, i }];
      if (v.next(i) === "card") out.push({ path: to, steps: [...st, i].slice(pre.length), often: often * v.mix[i], bets: to.filter((x) => isAggro(x.v.acts[x.i])).length });
      else if (v.next(i) === "node") await go(to, [...st, i], least, often * v.mix[i]);
    }
  };
  await go([], pre, 1, 1);
  const short = out.map((w) => wayName(w.path, names));
  return out.map(({ path, ...w }, i) => ({ ...w, name: short.filter((n) => n === short[i]).length > 1 ? wayName(path, names, true) : short[i] })).sort((a, b) => b.often - a.often);
}

/** The action of `v` that is the same as action i of `was`: the same kind and, for a bet, the nearest share of the pot. The pots differ, so chips would not do. -1: none. */
export function likeAct(v, was, i) {
  const a = was.acts[i];
  const far = v.acts.map((y, j) => (y.t !== a.t ? Infinity : a.to === undefined || !isAggro(a) ? 0 : Math.abs(share(v, j) - share(was, i))));
  const best = Math.min(...far);
  return best < Infinity ? far.indexOf(best) : -1;
}

/** The decision after `steps`, one street at a time: between two of them live() is asked, so that nobody who has left starts another solve. */
export async function nodeAt(tree, steps, onProgress, live = () => true) {
  for (let i = 0; i <= steps.length; i++) {
    if (i < steps.length && !isCard(steps[i])) continue;
    if (!live()) throw new Error("stopped");
    await tree.node(steps.slice(0, i + 1), onProgress);
  }
  if (!live()) throw new Error("stopped");
  return tree.node(steps, onProgress);
}
export async function follow(tree, steps, j, way, onProgress, live) {
  const parts = streetsOf(steps);
  const { pre, end } = cut(steps, j);
  const was = [...end];
  const out = [...pre, ...way];
  for (const p of parts.slice(j + 1)) {
    const last = await tree.node(out.slice(0, -1), onProgress);
    if (last.next(out.at(-1)) !== "card") throw new Error("On that line no more cards come: the hand is over or all the money is in.");
    was.push(p[0]);
    out.push(p[0]);
    for (const s of p.slice(1)) {
      const [a, b] = [await nodeAt(tree, was, onProgress, live), await nodeAt(tree, out, onProgress, live)];
      const i = likeAct(b, a, s);
      if (i < 0) throw new Error("The solver does not play the rest of the hand that way after this line.");
      was.push(s);
      out.push(i);
    }
  }
  return out;
}

/** What a player does with strong hands and with the others at a decision: the share of each that takes each of the actions `of`. null where one of the two is not there. */
function splitOf(v, of) {
  const w = dealt(v);
  const tot = [0, 0];
  const go = [of.map(() => 0), of.map(() => 0)];
  for (const [c, q] of v.hands) {
    if (!(w[c] > 0)) continue;
    const s = strong({ [kindOn(COMBOS[c], v.board)]: 1 }) ? 0 : 1;
    const t = sum(q.freq) || 1;
    tot[s] += w[c];
    of.forEach((i, k) => (go[s][k] += (w[c] * q.freq[i]) / t));
  }
  return tot[0] && tot[1] ? go.map((l, s) => l.map((x) => x / tot[s])) : null;
}
/** Where the lines part, what that player does there with strong hands and with the others, and the same for a call of the bet that only one of the lines has. */
async function partOf(tree, a, b, names) {
  const n = a.findIndex((s, i) => s !== b[i]);
  if (n < 0 || isCard(a[n]) || isCard(b[n])) return null;
  const v = await tree.node(a.slice(0, n));
  const go = splitOf(v, [a[n], b[n]]);
  if (!go) return null;
  const act = (i) => { const x = v.acts[i]; return x.t === "r" ? `raises to ${num(x.to)}` : isAggro(x) ? `bets ${Math.round(share(v, i) * 100)}%` : { x: "checks", c: "calls", f: "folds" }[x.t]; };
  let call = null;
  const up = [a, b].filter((l) => isAggro(v.acts[l[n]]));
  if (up.length === 1 && !isCard(up[0][n + 1])) {
    const u = await tree.node(up[0].slice(0, n + 1));
    if (u.acts[up[0][n + 1]].t === "c") call = { who: names[u.player], go: splitOf(u, [up[0][n + 1]])?.map((l) => l[0]), at: up[0].slice(0, n + 2) };
  }
  return { who: names[v.player], street: v.street, acts: [a[n], b[n]].map(act), go, call: call?.go ? call : null };
}
/** Two lines in few words, for sentences: "the checked flop" and "the flop bet", "the 33% bet" and "the 75% bet"; the whole names where that would not tell them apart. paths: of the only street that differs. */
function shortNames(paths, names) {
  const ups = paths.map((l) => l.filter(({ v, i }) => isAggro(v.acts[i])));
  const on = street(paths[0][0].v.street);
  const kinds = ups.map((l) => Math.min(l.length, 2));
  if (kinds[0] !== kinds[1]) return kinds.map((k) => [`the checked ${on}`, `the ${on} bet`, `the ${on} raise`][k]);
  if (kinds[0] !== 1) return null;
  const [m, n] = ups.map((l) => l[0]);
  if (m.v.player !== n.v.player) return [m, n].map((x) => `the bet by ${names[x.v.player]}`);
  const sizes = [m, n].map((x) => `the ${Math.round(share(x.v, x.i) * 100)}% bet`);
  return sizes[0] === sizes[1] ? null : sizes;
}

export async function linePair(tree, a, b, names, onProgress, live) {
  const nodes = [];
  for (const st of [a, b]) nodes.push(await nodeAt(tree, st, onProgress, live)); // one after the other: there is one solver
  const [v, w] = nodes;
  if (v.player !== w.player || v.toCall > 0 !== w.toCall > 0) throw new Error("These two are not the same decision, so there is nothing to compare.");
  const [pa, pb] = [streetsOf(a), streetsOf(b)];
  const n = pa.length - 1;
  const alter = pa.slice(0, n).map((x, j) => x.join() !== pb[j].join());
  const said = [[], []];
  let short = null;
  for (let j = 0; j < n; j++) {
    if (!alter[j] && alter.includes(true)) continue;
    const paths = [];
    for (const st of [a, b]) { const { pre, end } = cut(st, j); paths.push(await pathOf(tree, pre, end)); }
    const twin = wayName(paths[0], names) === wayName(paths[1], names);
    short = alter.filter(Boolean).length === 1 ? shortNames(paths, names) : null;
    paths.forEach((x, i) => said[i].push(wayName(x, names, twin)));
  }
  const eqs = [];
  for (const x of nodes) eqs.push(await equities(x.reach, x.board));
  const roles = rolesOf(v, w, names);
  const sides = nodes.map((x, i) => {
    const n = Math.round((x.toCall / (x.pot - x.toCall)) * 100);
    return { ...sideOf(x, eqs[i], kindOn), title: said[i].join(" and "), name: short?.[i] || said[i].join(" and "), steps: [a, b][i], pot: x.pot - x.bets[0] - x.bets[1], left: Math.min(...x.stacks.map((s, p) => s + x.bets[p])), ...(x.toCall > 0 && { size: { key: String(n), name: `${n}%` } }) };
  });
  return { ...roles, same: false, what: "line", sides, part: await partOf(tree, a, b, names), rare: sides.map((s) => (s.v.rare ?? 1) < RARE), led: nodes.some((x) => x.street === 3 && x.led) };
}

/** What is said of two lines: how the choice differs first, then what the way there did to the hands, then what goes with it. */
export function lineSays(p) {
  const [s, t] = p.sides;
  if (p.rare.some(Boolean)) return [{ id: "rare", head: "Too rare to compare", text: `The solver hardly ever gets to this decision after ${p.rare[0] ? s.name : t.name}, so what it does there is not worked out well enough to set next to the other.` }];
  const l = pairSays(p);
  const by = (id) => l.find((x) => x.id === id);
  const out = [by("gap")];
  if (p.part) {
    const { who, acts, go } = p.part;
    // The play that strong hands take more than the others do, if they do so clearly for one of the two.
    const gap = [0, 1].map((k) => go[0][k] - go[1][k]);
    const k = Math.abs(gap[0]) >= Math.abs(gap[1]) ? 0 : 1;
    const clear = Math.abs(gap[k]) >= LINE.lead;
    const { call } = p.part;
    const keeps = call && call.go[0] - call.go[1] >= LINE.lead;
    const on = `on the ${street(p.part.street)}`;
    out.push({ id: "part", k, clear, keeps, head: `The lines part when ${who} ${acts[0]} or ${acts[1]} ${on}`, text: [clear
      ? `${who} ${acts[k]} with ${some(go[0][k])} of the strong hands and with ${some(go[1][k])} of the others, so this choice already tells something about the hand.`
      : `Strong hands and the others make that choice not very differently, so by itself it tells little about ${who}'s hand.`,
    keeps && `${call.who} calls the bet with ${some(call.go[0])} of the strong hands and ${some(call.go[1])} of the others, so many weak hands are gone after it.`].filter(Boolean).join(" ") });
  }
  const mine = p.b === p.me ? 0 : 1;
  const holds = [[p.who, mine], [p.foe, 1 - mine]].map(([who, i]) => ({ who, was: [s.strong[i], t.strong[i]], d: s.strong[i] - t.strong[i] }));
  const moved = holds.filter((x) => Math.abs(x.d) >= LINE.strong);
  if (moved.length) {
    const more = (x) => (x.d > 0 ? s : t).name;
    const told = (x) => `${pct(x.was[0])} of ${x.who}'s hands are strong after ${s.name}, ${pct(x.was[1])} after ${t.name}`;
    out.push({ id: "hands", holds: moved, head: moved.length === 2 && more(moved[0]) === more(moved[1]) ? `Both have more strong hands after ${more(moved[0])}` : moved.map((x) => `${x.who} has more strong hands after ${more(x)}`).join(", "), text: `${moved.map(told).join(". ")}.` });
  }
  if (by("why")) out.push(by("why"));
  if (by("price")) out.push(by("price"));
  const [big, small] = s.pot >= t.pot ? [s, t] : [t, s];
  if (big.pot >= MONEY * small.pot) out.push({ id: "money", head: `There is more to win after ${big.name}`, text: `The pot was ${num(big.pot)} with ${num(big.left)} behind when this street began, against ${num(small.pot)} with ${num(small.left)} behind. Fewer bets are needed to get all the money in.` });
  if (!moved.length && by("mix")) out.push(by("mix"));
  out.push(by("kind") || by("none"));
  return out;
}

export function handSays(p, k) {
  if (p.rare.some(Boolean)) return null;
  const d = p.sides[1].go - p.sides[0].go;
  return handStep(p, k, null, { on: (z) => `after ${z.name}`, does: p.job === "bet" ? "bets" : "stays in", d: Math.abs(d) >= LINE.sure ? Math.sign(d) : 0 });
}

/** The decisions of the last street that come up in both lines: [{id, label, ends: [steps on this street, the same in the other line]}]. Everything on it is solved already. */
export async function decisionsOn(tree, a, b, names) {
  const out = [{ id: "first", label: `${names[0]} first`, ends: [[], []] }];
  const node = (pre, end) => tree.node([...pre, ...end]);
  const [v, w] = [await node(a, []), await node(b, [])];
  const add = async (x, y, ends, id) => {
    const l = x.acts.map((q, i) => ({ i, f: x.mix[i] })).filter((q) => isAggro(x.acts[q.i]) && q.f >= RARE).map((q) => ({ ...q, j: likeAct(y, x, q.i) })).filter((q) => q.j >= 0 && y.mix[q.j] >= RARE)
      .sort((m, n) => Math.min(n.f, y.mix[n.j]) - Math.min(m.f, y.mix[m.j]));
    const q = l[0];
    if (q && x.next(q.i) === "node" && y.next(q.j) === "node" && tree.has([...a, ...ends[0], q.i]) && tree.has([...b, ...ends[1], q.j])) out.push({ id, label: `${names[1 - x.player]} facing a bet`, ends: [[...ends[0], q.i], [...ends[1], q.j]] });
  };
  const c = [v, w].map((x) => x.acts.findIndex((q) => q.t === "x"));
  if (c.every((i, n) => i >= 0 && [v, w][n].mix[i] >= RARE)) {
    out.push({ id: "second", label: `${names[1]} after a check`, ends: [[c[0]], [c[1]]] });
    await add(await node(a, [c[0]]), await node(b, [c[1]]), [[c[0]], [c[1]]], "answer0");
  }
  await add(v, w, [[], []], "answer1");
  return out;
}
