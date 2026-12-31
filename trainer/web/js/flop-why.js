// Why a pattern of flops is there, as far as the figures bear it out, and the drill that practises it. No page. The patterns: flop-find.js.
//
//   load()                       data/flop-why.json (trainer/flop-why.mjs), fetched once: {id: [mark, strong and nothing of the player who acts first, the same of the other one, swing], shares in thousandths}
//   knownOf(rows, data)          Map row -> what both sides have there, without the flops that were solved again since
//   reasons(pools, inside, what, more, known)   [{key, text, figures}], two at most
//   holdsIn(s, rows, pots)      is the pattern there in the pots Practice deals
//   drillOf(s, want)             {spec, note} for "Practise this pattern", or null where the question of the pattern is not one that Practice asks
//
// A reason is told only where it passes two tests, both inside single pots, since pots differ in everything: these flops are clearly different in it from the others (LEAST, in most pots), and on
// the OTHER flops of the pots, too, the play goes with it (GOES). The second keeps out what is only true of these flops by the way.
import { sum } from "./util.js";
import { FEW } from "./facing.js";
import { markOf } from "./turns.js";
import { FACETS } from "./flop-kinds.js";
import { ask } from "./files.js";

let data;
export const load = () => (data ??= ask(new URL("../data/flop-why.json", import.meta.url)).then((r) => (r.ok ? r.json() : Promise.reject(new Error("missing")))).then((j) => j.flops).catch((e) => ((data = undefined), Promise.reject(e))));
const seal = (x) => { let n = 2166136261; for (const c of markOf(x)) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0; return n.toString(36); };
export const knownOf = (rows, flops) => new Map(rows.filter((r) => flops[r.x.id]?.[0] === seal(r.x)).map((r) => {
  const [, ...l] = flops[r.x.id].map((v) => v / 1000);
  const [mine, foe] = [l.slice(2 * r.p, 2 * r.p + 2), l.slice(2 - 2 * r.p, 4 - 2 * r.p)];
  return [r, { edge: mine[0] - foe[0], none: foe[1], swing: l[4], mine: mine[0], foe: foe[0] }];
}));

/** How far these flops have to stand apart in it, on average over the pots. */
export const LEAST = { edge: 0.03, none: 0.04, swing: 0.004 };
/** The play has to go with it on the other flops: correlation inside a pot, on average and with the same sign in so many of the pots. */
export const GOES = { r: 0.15, most: 0.75, flops: 8 };
/** Which way each would push what happens: 1 more of it, more of the other. What is not here says nothing about it. */
export const PUSH = {
  bets: { edge: 1, none: 1, swing: -1 }, often: { edge: 1, none: 1, swing: -1 }, seldom: { edge: -1, none: -1, swing: 1 },
  big: { edge: 1, swing: 1 }, small: { none: 1, swing: -1 }, folds: { none: 1 }, lead: { edge: -1, none: -1 },
};
const SAY = {
  edge: [(a) => (a > 0.02 ? "The raiser's lead in strong hands is bigger there than on other flops." : "The raiser is less far behind in strong hands there than on other flops."),
    (a, b) => (a > 0.02 ? "The raiser's lead in strong hands is smaller there than on other flops." : a > -0.02 && b > 0.02 ? "Both players have about as many strong hands there. On other flops the raiser has more of them." : "The other player has more strong hands there than the raiser.")],
  none: ["The other player has missed more often there: no pair and no draw. Those hands can hardly go on against a bet.", "The other player has a pair or a draw more often there, so a bet makes fewer hands give up."],
  swing: ["The turn card matters a little more there: the chances of the two players move more from card to card.", "The turn card matters a little less there: the chances of the two players move less from card to card."],
};
const pc = (x) => `${Math.round(x * 100)}%`;
const mean = (l, f) => { const w = sum(l.map((r) => r.w)); return w ? sum(l.map((r) => r.w * f(r))) / w : sum(l.map(f)) / l.length; };
const goes = (l, f, g) => {
  const [a, b] = [f, g].map((y) => sum(l.map(y)) / l.length);
  const [s, p, q] = [sum(l.map((r) => (f(r) - a) * (g(r) - b))), sum(l.map((r) => (f(r) - a) ** 2)), sum(l.map((r) => (g(r) - b) ** 2))];
  return p > 1e-12 && q > 1e-12 ? s / Math.sqrt(p * q) : null;
};
/** `pools`: the flops of each pot. `inside`: is it one of these flops? `what`: a key of PUSH, `play`: how much of it happens on a flop, `more`: does more of it happen on these? */
export function reasons(pools, inside, { what, play, more }, known) {
  const both = pools.map((l) => l.filter((r) => known.has(r))).map((l) => [l.filter(inside), l.filter((r) => !inside(r))]).filter(([a, b]) => a.length >= FEW.kind && b.length >= FEW.kind);
  if (both.length < FEW.kind) return [];
  return Object.entries(PUSH[what] || {}).map(([key, push]) => {
    const of = (r) => known.get(r)[key];
    const want = push * (more ? 1 : -1);
    const l = both.map(([a, b]) => [mean(a, of), mean(b, of)]);
    const [a, b] = [0, 1].map((i) => sum(l.map((y) => y[i])) / l.length);
    const right = l.filter(([y, z]) => (y - z) * want > 0).length;
    const r = both.filter(([, z]) => z.length >= GOES.flops).map(([, z]) => goes(z, of, play)).filter((v) => v !== null);
    const with_ = r.length ? (sum(r) / r.length) * push : 0;
    if ((a - b) * want < LEAST[key] || right < GOES.most * l.length || r.length < FEW.kind || with_ < GOES.r || r.filter((v) => v * push > 0).length < GOES.most * r.length) return null;
    const avg = (k, i) => sum(both.map((y) => mean(y[i], (v) => known.get(v)[k]))) / both.length;
    const figures = key === "edge" ? `Good top pair or better: raiser ${pc(avg("mine", 0))}, other player ${pc(avg("foe", 0))}. On the other flops ${pc(avg("mine", 1))} and ${pc(avg("foe", 1))}.`
      : key === "none" ? `Nothing yet: ${pc(a)} of the other player's hands, on the other flops ${pc(b)}.` : `One turn card moves the raiser's chance to win by about ${(a * 100).toFixed(1)} points, on the other flops by ${(b * 100).toFixed(1)}.`;
    return { key, text: ((y) => (typeof y === "function" ? y(a, b) : y))(SAY[key][want > 0 ? 0 : 1]), figures, by: (Math.abs(a - b) / LEAST[key]) * with_ };
  }).filter(Boolean).sort((y, z) => z.by - y.by).slice(0, 2);
}

/** Is the pattern there in these pots, too? Practice deals only some pots, and what holds over all of them need not hold there. `ids`: the pots. */
export function holdsIn(s, rows, ids) {
  const l = [...ids].map((m) => rows.filter((r) => r.x.match === m)).map((p) => [p.filter(s.inside), p.filter((r) => !s.inside(r))]).filter(([a, b]) => a.length >= FEW.kind && b.length >= FEW.kind).map(([a, b]) => (mean(a, s.play) - mean(b, s.play)) * (s.more ? 1 : -1));
  return l.length > 0 && sum(l) / l.length >= HOLDS && l.filter((d) => d > 0).length >= GOES.most * l.length;
}
/** So far at least, on average: half of what is asked over all pots (APART). */
const HOLDS = 0.05;
/** So many different flops a drill needs, or the same ones would come back at once. */
export const ENOUGH = 12;
const POT = { "raised pot": "raised", "3-bet pot": "3bet", "4-bet pot": "4bet", "limped pot": "limped" };
const named = (keys) => FACETS.flatMap(([, l]) => l).filter(([k]) => keys.includes(k)).map(([, n]) => n);
/** `s`: a pattern, `want`: the choices it was found with. */
export function drillOf(s, want) {
  const does = want.does || [];
  // The other player's first bet is no question that Practice asks often enough, and pots of other kinds have no drill.
  if (does.includes("lead") || (want.pot && !POT[want.pot])) return null;
  const def = does.length === 1 && does[0] === "folds";
  // Kinds of one group rule each other out: the pattern's own takes the place of the one chosen.
  const group = FACETS.find(([, l]) => l.some(([k]) => k === s.tex))?.[1].map(([k]) => k) || [];
  const flops = [...new Set([...(want.tex || []).filter((k) => !group.includes(k)), ...(s.tex ? [s.tex] : [])])].sort();
  if (!flops.length) return null;
  const kinds = named(flops).join(", ");
  return { street: "flop", facing: def ? "bet" : "check", name: `${def ? "Facing a bet" : "Bet or check"}: ${kinds.toLowerCase()} flops`.slice(0, 60), ...(want.pot && { pot: [POT[want.pot]] }),
    blurb: def ? "You called before the flop and the raiser bets. The flops are all of this kind." : "You raised before the flop. The flops are all of this kind. One bet or check alone is seldom a mistake here: what counts is how often you bet.",
    study: { flops, role: def ? "def" : "agg", ...(want.seat && { seat: want.seat }) } };
}
