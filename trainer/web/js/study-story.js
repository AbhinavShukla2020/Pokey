// "What happened before?" in the custom solver: pot, stacks and hands on a turn or river after a flop that is solved already. They are read off the
// stored flop, the way the walk through a hand (study-walk.js, tree.js) does it. Nothing is made up here: no stored flop, no story.
//
//   storedFlop(ix, s)       the stored flop of these two players on the first three cards of s.board, or null
//   openStory(x, s)         {x, tree, perm, turn}: the tree, and the way from its suits to those on the table
//   lines(tree, from)       every way the street that starts at `from` can end with both still in: [{steps, share, rare, none, words(names)}]
//   after(st, steps)        {pot, stacks, ranges, rare} at the end of `steps`, in the suits on the table
import { amount, num } from "./study-kit.js";
import { cardRow } from "./table.js";
import { COMBOS, combo, name, parse } from "./cards.js";
import { RARE } from "./model.js";
import { sum } from "./util.js";
import { between, canon } from "./flop-pool.js";
import { shape } from "./hhparse.js";
import { openFlop } from "./tree.js";

const near = (a, b) => Math.abs(a - b) < 0.02;
const swap = (p, c) => (c & ~3) | p[c & 3];

/** `s`: {line, conf, board, base: {pot, stacks}}. Another open or other stacks are another hand, so pot and stacks have to be the same too. */
export function storedFlop(ix, s) {
  if (!s.line || !s.base || (s.conf?.stack ?? 100) !== 100 || s.board.length < 4) return null;
  const kind = shape(s.line, s.conf?.players);
  const c = canon(s.board.slice(0, 3).map(name).join(""));
  return ix.find((x) => !x.live && shape(x.line, x.players) === kind && near(x.pot, s.base.pot) && s.base.stacks.every((y) => near(x.stack, y)) && canon(x.board) === c) || null;
}

export async function openStory(x, s) {
  const tree = await openFlop(x.id);
  const perm = between(parse(x.board), s.board.slice(0, 3));
  const back = [0, 1, 2, 3].map((q) => perm.indexOf(q));
  return { x, tree, perm, card: (c) => name(swap(back, c)) };
}

const PART = [[0.25, "a quarter of the pot"], [1 / 3, "a third of the pot"], [0.5, "half the pot"], [0.75, "three quarters of the pot"], [1, "the pot"]];
const part = (f) => PART.find(([x]) => Math.abs(f - x) < 0.02)?.[1] || (f > 1 ? `${Math.round(f * 10) / 10} times the pot` : `${Math.round(f * 100)}% of the pot`);
/** One action in the past, in words: "BTN bet a third of the pot". */
export function did(who, a, v) {
  if (a.t === "x") return `${who} checked`;
  if (a.t === "c") return `${who} called`;
  if (a.t === "f") return `${who} folded`;
  if (a.allin) return `${who} went all-in`;
  return a.t === "b" ? `${who} bet ${part(a.to / v.pot)}` : `${who} raised to ${amount(a.to)}`;
}

/** Fewer combinations than this are what the solver has not quite ruled out, not a range. */
const FEW = 3;
/** The commonest first. `share`: how often the street goes this way. `rare`: a step on it is one the solver hardly ever takes. `none`: somebody has no hands to do it with. */
export async function lines(tree, from = []) {
  const out = [];
  const go = async (steps, share, least, past) => {
    const v = await tree.node(steps);
    for (let i = 0; i < v.acts.length; i++) {
      const next = v.next(i);
      if (next === "fold" || next === "show") continue;
      const st = [...steps, i];
      const all = [...past, { p: v.player, a: v.acts[i], v }];
      const x = [share * v.mix[i], Math.min(least, v.mix[i])];
      if (next === "node") tree.has(st) && (await go(st, ...x, all));
      else if (x[1] > 0) out.push({ steps: st, share: x[0], rare: x[1] < RARE, none: v.reachAfter(i).some((r) => sum(r) < FEW), words: (names) => (all.every((y) => y.a.t === "x") ? "Nobody bet" : all.filter((y) => y.a.t !== "x").map((y) => did(names[y.p], y.a, y.v)).join(", ")) });
    }
  };
  await go(from, 1, 1, []);
  return out.sort((a, b) => b.share - a.share);
}

/** Money and hands after `steps`, which end where a card comes. A bet nobody matched in full goes back, as in tree.js. */
export async function after(st, steps) {
  const v = await st.tree.node(steps.slice(0, -1));
  const i = steps.at(-1);
  const m = v.after(i);
  const over = m.bets.map((b, p) => Math.max(0, b - m.bets[1 - p]));
  const at = COMBOS.map(([a, b]) => combo(swap(st.perm, a), swap(st.perm, b)));
  const ranges = v.reachAfter(i).map((r) => {
    const out = new Float32Array(r.length);
    r.forEach((w, c) => (out[at[c]] = w));
    return out;
  });
  return { pot: m.pot - over[0] - over[1], stacks: m.stacks.map((x, p) => x + over[p]), ranges, rare: Math.min(v.rare ?? 1, v.mix[i]) };
}
/** The strip's columns for what was told, each leading to that place in the walk: `open(steps, at)`. `cards`: what lay there, on the flop and with the turn. */
export async function told(st, steps, names, cards, open) {
  const out = [];
  for (let i = 0; i < steps.length; i++) {
    const v = typeof steps[i] === "number" ? await st.tree.node(steps.slice(0, i)) : null;
    if (!i) out.push({ board: cardRow(cards[0], { small: true }), title: "Flop", sub: num(v.pot), hint: "Open the walk through this hand", onView: () => open(steps, 0) });
    if (!v) out.push({ board: cardRow(cards[1], { small: true }), title: "Turn", sub: num((await st.tree.node(steps.slice(0, i + 1))).pot), hint: "Open the walk through this hand", onView: () => open(steps, i + 1) });
    else out.push({ who: names[v.player], stack: num(v.stacks[v.player]), acts: v.acts, freq: v.mix, pot: v.pot, chosen: steps[i], onView: () => open(steps, i), onPick: (k) => (k === steps[i] ? open(steps, i + 1) : open([...steps.slice(0, i), k], i + 1)) });
  }
  return out;
}
