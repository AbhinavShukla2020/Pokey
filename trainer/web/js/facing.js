// The answer to a bet over all stored flops of a pot: how often it folds, calls and raises, by size of bet and by kind of flop. No page.
//
//   facesOf(tree)            what trainer/index.mjs puts into the list for every flop (`face`), and what is read from the flop itself where the list has none
//   faced(flops, side)       {sizes: [{key, name, share, flops: [{x, f, c, r, w}], left: [flops where the bet is hardly made]}]}
//   average(rows)            {f, c, r, n}, each flop as often as it is dealt; null where too few flops are there
//   groups(rows)             the same by kind of flop, only those with enough flops
//   findings(size, sizes)    what the flops clearly show, as data; facing-report.js puts it into words
//
// Only flops of the library count, and only where the bet is one the solver really makes (RARE in model.js): after a bet it hardly ever makes, its answers
// are not worked out, and nothing in the app is graded or averaged by them.
import { sum } from "./util.js";
import { RARE, isAggro, kindOf } from "./model.js";
import { parse } from "./cards.js";
import { FACETS } from "./study-kit.js";
import { bluffWorks } from "./theory.js";

/** So many flops an average has to rest on: over all of them, and in one kind. With fewer nothing is said. */
export const FEW = { all: 8, kind: 4 };

const round = (x) => Math.round(x * 1000) / 1000;
/**
 * {"2": [fold, call, raise], "0.1": ...}: under the steps to a bet on the flop, how often the whole range of the other player does each. `raise` adds up all sizes
 * and is null where there is none. Both a first bet and one after a check; raises are not in it.
 */
export async function facesOf(tree) {
  const out = {};
  for (const at of [[], [0]]) {
    if (!tree.has(at)) continue;
    const n = await tree.node(at);
    if (at.length && n.player !== 1) continue; // the first action was no check
    for (const [i, a] of n.acts.entries()) {
      if (!isAggro(a) || !tree.has([...at, i])) continue;
      const v = await tree.node([...at, i]);
      if (!sum(v.mix)) continue; // a bet that is never made has no answer
      const of = (k) => (v.acts.some((b) => kindOf(b) === k) ? round(sum(v.acts.map((b, j) => (kindOf(b) === k ? v.mix[j] : 0)))) : null);
      out[[...at, i].join(".")] = [of("fold"), of("call"), of("raise")];
    }
  }
  return out;
}

/** The name of a size, the same on every flop of a pot: "33%" or "All-in". */
export const sizeOf = (a, x) => (a.allin || a.to >= x.stack - 0.011 ? { key: "all", name: "All-in", share: a.to / x.pot } : { key: String(Math.round((a.to / x.pot) * 100)), name: `${Math.round((a.to / x.pot) * 100)}%`, share: a.to / x.pot });

/**
 * The bets one side faces, smallest first. `side`: 0 the player out of position, who has checked, or 1 the one in position, bet into. Every flop has {id, root, reply, face, w}.
 * How often the bet is made (`often`) is kept, since a flop where it hardly is stands under `left` and not among the rows.
 */
export function faced(flops, side) {
  const by = new Map();
  for (const x of flops) {
    if (x.live || !x.face) continue;
    const n = side ? x.root : x.reply;
    // After a check that is hardly ever made nothing is known either.
    const way = side ? 1 : x.root?.mix[0] ?? 0;
    n?.acts.forEach((a, i) => {
      if (!isAggro(a)) return;
      const f = x.face[side ? String(i) : `0.${i}`];
      const s = sizeOf(a, x);
      if (!by.has(s.key)) by.set(s.key, { ...s, flops: [], left: [] });
      const often = n.mix[i];
      if (f && often >= RARE && way >= RARE) by.get(s.key).flops.push({ x, cards: parse(x.board), steps: side ? [i] : [0, i], f: f[0] ?? 0, c: f[1] ?? 0, r: f[2], often, w: x.w || 0 });
      else by.get(s.key).left.push(x);
    });
  }
  return [...by.values()].sort((a, b) => a.share - b.share);
}

/** Each flop counts as often as it is dealt (`w`, see trainer/flop-set.mjs). */
export function average(rows, least = FEW.all) {
  const l = rows.filter((r) => r.w > 0);
  if (l.length < least) return null;
  const all = sum(l.map((r) => r.w));
  const m = (k) => sum(l.map((r) => r.w * (r[k] ?? 0))) / all;
  return { f: m("f"), c: m("c"), r: l.some((r) => r.r !== null) ? m("r") : null, n: l.length };
}
/** [{title, kinds: [{key, name, ...average, rows}], few: [names of the kinds with too few flops]}] */
export const groups = (rows) => FACETS.map(([title, l]) => {
  const kinds = l.map(([key, name, fits]) => ({ key, name, rows: rows.filter((r) => fits(r.cards)) }));
  return { title, kinds: kinds.map((k) => ({ ...k, ...average(k.rows, FEW.kind) })).filter((k) => k.n), few: kinds.filter((k) => k.rows.length && k.rows.filter((r) => r.w > 0).length < FEW.kind).map((k) => k.name) };
});

/**
 * A difference between two kinds of flops is told only when it is this large and this many times what chance between the flops would make. That is a strict line, since
 * ten kinds are looked at: with the answers dealt out at random among the flops 0.8 sentences came up over the 81 bets of the 605 flops of December 2026, with the real ones 5.
 */
const GAP = 0.06;
const SURE = 5;
function spreadOf(rows, k) {
  const l = rows.filter((r) => r.w > 0);
  const all = sum(l.map((r) => r.w));
  const m = sum(l.map((r) => r.w * (r[k] ?? 0))) / all;
  const v = sum(l.map((r) => r.w * ((r[k] ?? 0) - m) ** 2)) / all;
  return { m, err: (v * sum(l.map((r) => (r.w / all) ** 2))) * (l.length / Math.max(1, l.length - 1)) };
}
/**
 * What these flops clearly show about one size: [{kind: "bigger", than, more} | {kind: "texture", group, what: "f" | "r", more: true | false, gap} | {kind: "raise", often: false}].
 *   bigger   a smaller bet is folded to less on nearly every flop that has both
 *   texture  a kind of flop where folds, or raises, are clearly more or fewer than on all other flops
 *   raise    hardly ever raised, on any flop
 *   pays     folded to more often than a bet with nothing needs to win at once, on nearly every flop
 */
export function findings(size, sizes) {
  const rows = size.flops.filter((r) => r.w > 0);
  const all = average(rows);
  if (!all) return [];
  const out = [];
  const small = sizes.filter((s) => s.share < size.share && s.key !== size.key)[0];
  if (small) {
    const other = new Map(small.flops.map((r) => [r.x.id, r]));
    const both = rows.filter((r) => other.has(r.x.id));
    const gap = both.length && sum(both.map((r) => r.w * (r.f - other.get(r.x.id).f))) / sum(both.map((r) => r.w));
    if (both.length >= FEW.all && gap >= GAP && both.filter((r) => r.f > other.get(r.x.id).f).length >= 0.9 * both.length) out.push({ kind: "bigger", than: small, gap, n: both.length });
  }
  const kinds = FACETS.flatMap(([, l]) => l.flatMap(([key, name, fits]) => {
    const [a, b] = [rows.filter((r) => fits(r.cards)), rows.filter((r) => !fits(r.cards))];
    if (a.length < FEW.kind || b.length < FEW.kind) return [];
    return ["f", "r"].map((what) => {
      const [x, y] = [spreadOf(a, what), spreadOf(b, what)];
      return { kind: "texture", key, name, what, more: x.m > y.m, gap: Math.abs(x.m - y.m), sure: Math.abs(x.m - y.m) / Math.sqrt(x.err + y.err || 1e-12), n: a.length };
    });
  }));
  // One for folds, one for raises: the clearest.
  for (const what of ["f", "r"]) {
    const best = kinds.filter((k) => k.what === what && k.gap >= GAP && k.sure >= SURE).sort((a, b) => b.gap - a.gap)[0];
    if (best) out.push(best);
  }
  const need = bluffWorks(1, size.share);
  if (all.f - need >= 0.03 && rows.filter((r) => r.f > need).length >= 0.9 * rows.length) out.push({ kind: "pays", need, n: rows.filter((r) => r.f > need).length });
  if (all.r !== null && all.r < 0.05 && Math.max(...rows.map((r) => r.r ?? 0)) < 0.1) out.push({ kind: "raise" });
  return out;
}

/**
 * What the flops clearly show about how often one side bets: [{key, name, more, gap, n, eq, folds}], at most one kind of flop with more bets and one with fewer.
 * `rows`: [{cards, w, f: how often it bets, eq: its equity, folds: how often the other player folds to the smallest bet}], the last two undefined where not known.
 * `eq` and `folds` are true where that figure is clearly higher on the same flops, false where it is clearly lower, null where neither is sure.
 */
export function betFindings(rows) {
  const l = rows.filter((r) => r.w > 0);
  if (l.length < FEW.all) return [];
  const all = FACETS.flatMap(([, k]) => k).flatMap(([key, name, fits]) => {
    const [a, b] = [l.filter((r) => fits(r.cards)), l.filter((r) => !fits(r.cards))];
    if (a.length < FEW.kind || b.length < FEW.kind) return [];
    const test = (what, gap) => {
      if (l.some((r) => typeof r[what] !== "number")) return null;
      const [x, y] = [spreadOf(a, what), spreadOf(b, what)];
      return Math.abs(x.m - y.m) >= gap && Math.abs(x.m - y.m) / Math.sqrt(x.err + y.err || 1e-12) >= SURE ? { more: x.m > y.m, gap: Math.abs(x.m - y.m) } : null;
    };
    const f = test("f", GAP);
    return f ? [{ key, name, ...f, n: a.length, eq: test("eq", 0.01)?.more ?? null, folds: test("folds", 0.02)?.more ?? null }] : [];
  }).sort((a, b) => b.gap - a.gap);
  return [true, false].map((m) => all.find((x) => x.more === m)).filter(Boolean);
}
/** The same in words. `who` bets, `foe` is the other player. A reason is given only where the figures of the same flops show it. */
export const betSentences = (l, who, foe) => l.map((x) => {
  const why = [x.eq === x.more && `${who} has ${x.more ? "more" : "less"} equity there`, x.folds === x.more && `${foe} folds ${x.more ? "more" : "less"} there`].filter(Boolean);
  return `${who} bets ${x.more ? "more" : "less"} often on ${listed(x.name)} than on the others.${why.length ? ` ${why.join(", and ")}.` : ""}`;
});

export const flopsOf = (n) => `${n} flop${n === 1 ? "" : "s"}`;
/** The kind of flop inside a sentence: "ten-high or lower flops". */
export const listed = (name) => (name === "Neither" ? "flops that are neither paired nor connected" : `${name.toLowerCase()} flops`);
/** One sentence for each thing the flops clearly show. `who` answers. */
export function sentences(size, sizes, who) {
  return findings(size, sizes).map((f) => {
    if (f.kind === "bigger") return `The bigger the bet, the more ${who} folds: on nearly every flop here more hands give up against ${size.name.toLowerCase()} than against ${f.than.name}.`;
    if (f.kind === "raise") return `${who} hardly ever raises this bet, on any of these flops. A raise is not part of the plan: call or fold.`;
    if (f.kind === "pays") return `A bet with nothing at all wins money at once here. ${who} folds more often than such a bluff needs${f.n < size.flops.length ? " on nearly every flop" : " on every one of these flops"}, and that is still correct: the hands that fold are not worth a call.`;
    return `${who} ${f.what === "f" ? "folds" : "raises"} ${f.more ? "more" : "less"} on ${listed(f.name)} than on the others. That rests on ${flopsOf(f.n)} of that kind.`;
  });
}
