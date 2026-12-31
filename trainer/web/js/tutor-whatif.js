// "What if one thing were different?": one change to the hand on screen, and the solver's answer before and after it.
// Everything else stays as it is, so whatever moves comes from that one change. The other hands and bet sizes are read from the
// solution at hand; another seat or another stack is solved anew with the same cards and the same ranges. No page elements.
//
//   offers(d)               -> [{id, label}] the changes this decision allows: kicker, suit, size, seat, stack, player
//   change(d, id, {onProgress})  -> {id, title, words, sides: [before, after], verdict, moved, why, exact}
//     side: {name, cards, board, acts, freq, ev, pot, rows: [{id, label, x, text}], d}
import { deviceFlops } from "./menu.js";
import { bb, pct } from "./util.js";
import { COMBOS, combo, pretty, prettyAll, rank, read, suit } from "./cards.js";
import { actLabel, doubtful, isAggro, mainOf, price } from "./model.js";
import { because, meet } from "./because.js";
import { Tree } from "./tree.js";
import { KIND, byAction } from "./tutor-contrast.js";
import { isNode, roughness, treeOf } from "./tutor-facts.js";
import { replies, roughOf } from "./tutor-crowd.js";
import { checkedTo, multiIndex, openPot } from "./multiway-lib.js";
import { tooClose, unsettled } from "./tutor-choices.js";
import { between } from "./flop-pool.js";
import { Gone } from "./tutor-spot.js";

const no = (t) => { throw new Gone(t); };
const DOES = { up: "bets", check: "checks", call: "calls", fold: "folds" };
const NAMES = { kicker: "Another kicker", suit: "Other suits", size: "Another bet size", seat: "The other position", stack: "Another stack", player: "One more player" };
const placeOf = (d) => d.multi?.node || d.view;
const mineOf = (d) => (d.multi ? d.multi.node.p : d.view.player);
const apart = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].reduce((n, k) => n + Math.abs((a[k] || 0) - (b[k] || 0)), 0) / 2;
const only = (d) => d?.street > 0 && d.hero?.cards?.length === 2 && d.freq?.length > 1 && !d.proxy && !d.rough && (d.multi || (isNode(d.view) && d.ev && !doubtful(d, mainOf(d))));

/* ---------- which changes there are ---------- */

/** The actions on this street so far, or null when there were too many for a fair twin of the spot elsewhere. */
async function streetOf(d) {
  const { tree, steps } = await treeOf(d);
  const at = steps.findLastIndex((x) => typeof x === "string") + 1;
  const root = await tree.node(steps.slice(0, at));
  const acts = [];
  for (let i = at; i < steps.length; i++) acts.push((await tree.node(steps.slice(0, i))).acts[steps[i]]);
  const line = acts.map((a) => (isAggro(a) ? "b" : a.t)).join("");
  return (root.street > 1 || deviceFlops()) && ["", "x", "b", "xb"].includes(line) ? { tree, steps, at, root, line } : null;
}
export async function offers(d) {
  if (!only(d)) return [];
  const out = [];
  if (kickers(d).length) out.push("kicker");
  if (suited(d).length) out.push("suit");
  if (d.toCall > 0 && (await sizes(d).catch(() => [])).length) out.push("size");
  if (!d.multi && (await streetOf(d).catch(() => null))) out.push("seat", "stack");
  if (await crowdOf(d).catch(() => null)) out.push("player");
  return out.map((id) => ({ id, label: id === "player" && d.multi ? "One opponent only" : id === "kicker" && !paired(d) ? "Another side card" : NAMES[id] }));
}
const paired = (d) => d.hero.cards.some((c) => d.board.some((x) => rank(x) === rank(c)));

/* ---------- another hand at the same place ---------- */

const known = (d) => {
  const v = placeOf(d);
  const reach = v.reach[mineOf(d)];
  const most = reach.reduce((a, b) => Math.max(a, b), 0);
  return [...v.hands].filter(([c]) => reach[c] > most * 0.1 && c !== combo(...d.hero.cards));
};
/** The same hand but for the card that does not decide what it has made. Pocket pairs have no such card. */
function kickers(d) {
  const [a, b] = d.hero.cards;
  if (rank(a) === rank(b)) return [];
  const on = (c) => d.board.some((x) => rank(x) === rank(c));
  if (on(a) && on(b)) return [];
  const [keep, swap] = on(a) ? [a, b] : on(b) ? [b, a] : rank(a) > rank(b) ? [a, b] : [b, a];
  const was = read(d.hero.cards, d.board);
  return known(d).map(([c, h]) => {
    const cs = COMBOS[c];
    if (!cs.includes(keep)) return null;
    const other = cs[0] === keep ? cs[1] : cs[0];
    if (suit(other) !== suit(swap) || rank(other) === rank(keep) || on(other)) return null;
    const is = read(cs, d.board);
    if (is.cat !== was.cat || is.draws.some((x) => x.k !== "backdoor") !== was.draws.some((x) => x.k !== "backdoor")) return null;
    return { cards: [keep, other], h, far: Math.abs(rank(other) - rank(swap)), words: `${pretty(swap)} becomes ${pretty(other)}` };
  }).filter(Boolean);
}
/** The same two ranks in other suits. */
const suited = (d) => {
  const [a, b] = d.hero.cards;
  return known(d).map(([c, h]) => {
    const cs = [...COMBOS[c]];
    if (rank(cs[0]) !== rank(a)) cs.reverse();
    return rank(cs[0]) === rank(a) && rank(cs[1]) === rank(b) ? { cards: cs, h, far: 0, words: `${prettyAll(d.hero.cards)} becomes ${prettyAll(cs)}` } : null;
  }).filter(Boolean);
};
/** The one that is played most differently; when all play alike, the one furthest away says so best. */
const telling = (d, l) => {
  const mine = byAction(d.acts, d.freq);
  return l.map((x) => ({ ...x, gap: apart(mine, byAction(d.acts, x.h.freq)) })).sort((x, y) => (Math.max(x.gap, y.gap) > 0.1 ? y.gap - x.gap : 0) || y.far - x.far)[0];
};

/* ---------- the same hand at another place ---------- */

/** Other sizes of the bet this hand is facing, where the solver uses them. */
async function sizes(d) {
  if (d.multi) {
    const v = d.multi.node;
    const up = v.path.length ? v.from.node(v.k, v.path.slice(0, -1)) : null;
    if (!up || !isAggro(up.acts[v.path.at(-1)])) return [];
    return up.acts.map((a, i) => ({ a, i, was: up.acts[v.path.at(-1)], pot: up.pot })).filter(({ a, i }) => i !== v.path.at(-1) && isAggro(a) && up.mix[i] >= 0.02 && v.from.has(v.k, [...v.path.slice(0, -1), i]))
      .map((x) => ({ ...x, node: v.from.node(v.k, [...v.path.slice(0, -1), x.i]) })).filter((x) => x.node.p === v.p && x.node.at(combo(...d.hero.cards)));
  }
  const { tree, steps } = await treeOf(d);
  const i = steps.at(-1);
  if (typeof i !== "number") return [];
  const up = await tree.node(steps.slice(0, -1));
  if (!isAggro(up.acts[i])) return [];
  const l = up.acts.map((a, k) => ({ a, i: k, was: up.acts[i], pot: up.pot })).filter((x) => x.i !== i && isAggro(x.a) && up.mix[x.i] >= 0.02 && tree.has([...steps.slice(0, -1), x.i]));
  const out = [];
  for (const x of l) {
    const node = await tree.node([...steps.slice(0, -1), x.i]);
    if (node.at(combo(...d.hero.cards))) out.push({ ...x, node, tree, steps: [...steps.slice(0, -1), x.i] });
  }
  return out;
}
/** The stored pot with one opponent that belongs to a pot with more, or the other way round: the same flop and the same seat. */
async function partner(d) {
  const ix = await multiIndex().catch(() => []);
  if (d.multi) {
    const v = d.multi.node;
    const me = ix.find((x) => x.id === v.from.id);
    return v.street === 1 && me?.solo && ix.some((x) => x.id === me.solo) ? me.solo : null;
  }
  const [id, steps] = String(d.key || "").split("|");
  return d.street === 1 && !steps?.includes("~") ? ix.find((x) => x.solo && x.solo === (d.flop || id))?.id || null : null;
}

/** Two cards of the player in the suits a stored pot was solved in: practice deals the same flop in other suits. Null when it is another flop. */
export function cardsIn(pot, d) {
  const p = between(d.board.slice(0, 3), pot.cards);
  return p && d.hero.cards.map((c) => (c & ~3) | p[c & 3]);
}
/** This hand with another number of players, checked to, or null. Its cards and its board are in the suits of that pot. */
async function crowdOf(d) {
  if (d.toCall > 0) return null; // only the first bet can be compared
  const id = await partner(d);
  const pot = id && (await openPot(id));
  const cards = pot && cardsIn(pot, d);
  return cards && crowdAt(d, checkedTo(pot, d.seats[d.hero.seat].name), cards);
}

/** A decision like `d` at another place of a solution with two players. */
function decisionAt(d, v, cards, tree, steps) {
  const h = v.at(combo(...cards));
  if (!h) return null;
  const me = v.player;
  const foe = d.seats.findIndex((s, i) => !s.folded && i !== d.hero.seat);
  const seats = d.seats.map((s, i) => (i === d.hero.seat ? { ...s, stack: v.stacks[me], bet: v.bets[me] } : i === foe ? { ...s, stack: v.stacks[1 - me], bet: v.bets[1 - me] } : s));
  return { kind: d.kind, key: d.key, title: d.title, entry: d.entry, history: d.history, hero: { ...d.hero, cards }, seats, board: v.board, street: v.street, pot: v.pot, toCall: Math.min(v.toCall, v.stacks[me]), acts: v.acts, freq: h.freq, ev: h.ev, view: v, tree, steps, exploit: v.exploit };
}
const crowdAt = (d, v, cards) => {
  const h = v?.at(combo(...cards));
  return h && { key: d.key, title: d.title, hero: { ...d.hero, cards }, seats: [], board: v.board, street: v.street, pot: v.pot, toCall: Math.min(v.toCall, v.stacks[v.p]), acts: v.acts, freq: h.freq, ev: h.ev, limits: h.ev.map((_, i) => v.margin(h, i)), multi: { node: v, hand: h } };
};
const nearest = (acts, pot, share) => acts.map((a, i) => ({ a, i })).filter(({ a }) => isAggro(a) && a.to).sort((x, y) => Math.abs(x.a.to / pot - share) - Math.abs(y.a.to / pot - share))[0]?.i ?? -1;

/** Solve this street once more with one thing changed and walk to the same kind of decision. */
async function again(d, { swap = false, times = 1 }, onProgress) {
  const s = await streetOf(d);
  if (!s) no("Too much has been bet on this street already to change that fairly.");
  const { root, tree, steps, line } = s;
  const me = d.view.player;
  const own = swap ? 1 - me : me;
  const turned = (l) => (swap ? [l[1], l[0]] : l);
  const twin = new Tree({ ranges: turned(root.reach), board: root.board, pot: root.pot, stacks: turned(root.stacks.map((x) => x * times)), rake: tree.rake, quick: true });
  const bet = line.includes("b") ? steps.at(-1) : null;
  const size = bet === null ? 0 : (await tree.node(steps.slice(0, -1))).acts[bet].to / root.pot;
  let at = [];
  let v = await twin.node(at, onProgress);
  const go = async (i) => {
    if (i < 0 || v.next(i) !== "node" || !twin.has([...at, i])) no("The solver never gets to that decision after this change.");
    v = await twin.node((at = [...at, i]));
  };
  const x = () => v.acts.findIndex((a) => a.t === "x");
  // Who acts first has nothing to answer yet, so the other one checks to them, or bets into them.
  if (bet === null) { if (own === 1) await go(x()); } else {
    if (own === 0) await go(x());
    await go(nearest(v.acts, root.pot, size));
  }
  return decisionAt(d, v, d.hero.cards, twin, at) || no("The solver does not get there with this hand after this change.");
}

/* ---------- what is measured ---------- */

const UNIT = { equity: 0.05, beats: 0.08, fold: 0.06, called: 0.06, spr: 1, price: 0.04, field: 1 };
async function measure(d) {
  const rows = [];
  const put = (id, label, x, text = pct(x)) => x !== null && x !== undefined && Number.isFinite(x) && rows.push({ id, label, x, text });
  const ups = d.acts.map((a, i) => i).filter((i) => isAggro(d.acts[i]));
  const top = ups.sort((a, b) => d.freq[b] - d.freq[a] || a - b)[0];
  if (d.multi) {
    const v = d.multi.node;
    put("field", "Opponents", v.live.length - 1, String(v.live.length - 1));
    put("equity", "Chance to win", d.multi.hand.eq);
    if (top !== undefined && !(d.toCall > 0)) put("fold", "Everybody folds to a bet", replies(v, top).all);
  } else {
    const m = await meet(d);
    if (m) {
      put("equity", "Chance to win", m.equity);
      put("beats", "Hands you beat now", m.beats);
      const b = top !== undefined && !(d.toCall > 0) ? m.bets[top] : null;
      if (b) put("fold", "They fold to a bet", b.fold), put("called", "Chance to win when called", b.eq);
    }
    put("spr", "Stack to pot", Math.min(...d.view.stacks) / d.pot, (Math.min(...d.view.stacks) / d.pot).toFixed(1));
  }
  if (d.toCall > 0) put("price", "Price of a call", d.multi ? d.toCall / (d.pot + d.toCall) : price(d).need);
  return rows;
}
const top = (d) => Object.entries(byAction(d.acts, d.freq)).sort((x, y) => y[1] - x[1])[0];
const how = (k, d) => (k === "up" && d.toCall > 0 ? "raises" : DOES[k]);
const best = (d, k) => d.acts.map((_, i) => i).filter((i) => KIND(d.acts[i]) === k).reduce((m, i) => (m < 0 || d.ev[i] > d.ev[m] ? i : m), -1);
/** Whether the solution cannot tell these two kinds of action apart at a decision. */
const even = (d, k, l) => {
  const [i, j] = [best(d, k), best(d, l)];
  return i >= 0 && j >= 0 && tooClose(d, i, j) && !unsettled(d, i, j);
};
const most = (x) => (x >= 0.6 ? "mostly" : "most often");
/** One or two sentences on what the change does to the answer. A switch between two actions worth the same is no change of the answer. */
export function verdictOf(a, b) {
  const [[k, x], [l, y]] = [top(a), top(b)];
  const now = byAction(b.acts, b.freq)[k] || 0;
  if (k !== l) {
    const [e, f] = [even(a, k, l), even(b, k, l)];
    if (e && f) return `The solver ${most(x)} ${how(k, a)} before (${pct(x)}) and ${most(y)} ${how(l, b)} now (${pct(y)}), but both are worth about the same each time. Do not read much into it.`;
    // One side a clear choice and the other a toss-up: that is less than a change of answer.
    if (e || f) return `Before, the solver ${most(x)} ${how(k, a)} (${pct(x)})${e ? ", but the two were worth about the same each time" : ""}. Now it ${most(y)} ${how(l, b)} (${pct(y)})${f ? ", but the two are worth about the same each time" : ""}.`;
    return `The answer changes. Before, the solver ${most(x)} ${how(k, a)} (${pct(x)}). Now it ${most(y)} ${how(l, b)} (${pct(y)}).`;
  }
  return Math.abs(x - now) < 0.1 ? `The answer stays: the solver ${most(Math.min(x, now))} ${how(k, a)}, ${pct(x)} before and ${pct(now)} now.` : `The solver still ${most(Math.min(x, now))} ${how(k, a)}, but ${now > x ? "more" : "less"} often: ${pct(x)} before, ${pct(now)} now.`;
}
/** The figure that moved most: {id, text}, or null when none moved enough to matter. */
export function movedOf(a, b) {
  const l = a.map((x) => ({ x, y: b.find((q) => q.id === x.id) })).filter((q) => q.y).map((q) => ({ ...q, d: Math.abs(q.x.x - q.y.x) / UNIT[q.x.id] })).sort((p, q) => q.d - p.d)[0];
  return l && l.d >= 1 ? { id: l.x.id, text: `What moved most: ${l.x.label[0].toLowerCase()}${l.x.label.slice(1)}, ${l.x.text} before and ${l.y.text} now.` } : null;
}

/* ---------- the change ---------- */

export async function change(d, id, { onProgress } = {}) {
  if (!only(d)) no("There is no solved decision after the flop here to change.");
  const own = d.hero.cards;
  let after;
  let words;
  let names = ["Before", "After the change"];
  let same = true; // both from one solution
  if (id === "kicker" || id === "suit") {
    const x = telling(d, id === "kicker" ? kickers(d) : suited(d)) || no(id === "kicker" ? "The solver gets here with no other hand of this kind that differs in one card only." : "The solver does not get here with these ranks in other suits.");
    after = d.multi ? crowdAt(d, d.multi.node, x.cards) : decisionAt(d, d.view, x.cards, ...Object.values(await treeOf(d)));
    words = `${x.words}.`;
    names = [own, [...x.cards].sort((p, q) => q - p)].map(prettyAll);
  } else if (id === "size") {
    const l = await sizes(d);
    const x = l.sort((p, q) => Math.abs(q.a.to - q.was.to) - Math.abs(p.a.to - p.was.to))[0] || no("The solver does not use another size there.");
    after = d.multi ? crowdAt(d, x.node, own) : decisionAt(d, x.node, own, x.tree, x.steps);
    names = [x.was, x.a].map((a) => `Facing ${a.allin ? "all-in" : actLabel(a, { pot: x.pot }).replace(/^Bet /, "").replace(/^Raise to/, "a raise to")}`);
    words = `You face ${x.a.allin ? "an all-in" : `a bet or raise to ${bb(x.a.to)} bb`} instead of ${bb(x.was.to)} bb.`;
  } else if (id === "seat") {
    after = await again(d, { swap: true }, onProgress);
    const last = d.view.player === 1;
    names = last ? ["You act last", "You act first"] : ["You act first", "You act last"];
    words = `Same cards, same two ranges, same pot. Now you act ${last ? "first" : "last"} on every street.`;
    same = false;
  } else if (id === "stack") {
    const s = await streetOf(d);
    if (!s) no("Too much has been bet on this street already to change that fairly.");
    const deep = Math.min(...s.root.stacks);
    const times = deep / s.root.pot > 3 ? 0.5 : 2;
    after = await again(d, { times }, onProgress);
    names = [deep, deep * times].map((x) => `${bb(x)} bb behind`);
    words = `Same cards, same ranges, same pot. Now there is ${times < 1 ? "half" : "twice"} as much money behind.`;
    same = false;
  } else if (id === "player") {
    after = (await crowdOf(d)) || no("This hand has not been solved with another number of players.");
    const n = [d.multi ? d.multi.node.live.length - 1 : 1, after.multi.node.live.length - 1];
    names = n.map((x) => (x === 1 ? "One opponent" : `${["", "", "Two", "Three", "Four"][x]} opponents`));
    words = `Same cards, same flop, same seat, with ${n[1] === 1 ? "one opponent" : `${names[1].toLowerCase()}`} instead of ${names[0].toLowerCase()}. The pot is ${bb(after.pot)} bb instead of ${bb(d.pot)}.`;
    same = false;
  } else no("That cannot be changed here.");
  if (!after) no("The solver does not get there with this hand after this change.");
  const sides = [d, after].map((x, i) => ({ name: names[i], cards: id === "player" ? own : x.hero.cards, board: id === "player" ? d.board : x.board, acts: x.acts, freq: x.freq, ev: x.ev, pot: x.pot, d: x }));
  const rows = await Promise.all(sides.map((s) => measure(s.d)));
  sides.forEach((s, i) => (s.rows = rows[i]));
  let why = "";
  if (!after.multi) {
    const b = because(after, mainOf(after));
    if (b && !["none", "noise", "lean", "only", "same", "odd"].includes(b.code)) why = b.lead;
  }
  const off = (x) => pct(x.view.exploit, 1);
  const exact = d.behind ? "This is behind a flop that this device solved. It is rougher than a stored flop, so only clear differences mean something." : after.multi ? `${roughOf(d.multi ? (after.multi.node.live.length > d.multi.node.live.length ? after : d) : after)}` : `${same ? `Both from one solution, within ${off(d)} of the pot of perfect play.` : `The changed spot was solved just now, within ${off(after)} of the pot of perfect play. The first one is within ${off(d)}.`} ${id === "seat" ? "Real players would hold other hands in the other seat. " : ""}${roughness(d)}`.trim();
  return { id, title: NAMES[id], words, sides, verdict: verdictOf(d, after), moved: movedOf(rows[0], rows[1]), why, exact };
}
export const saySide = (s) => `${s.name}: ${s.acts.map((a, i) => `${actLabel(a, { pot: s.pot })} ${pct(s.freq[i])}`).join(", ")}; ${s.rows.map((r) => `${r.label.toLowerCase()} ${r.text}`).join(", ")}`;
