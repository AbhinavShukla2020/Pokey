// What was said before the flop until December 2026, with a check for every kind of sentence, so that the old words can be
// measured with the same rules (OLD=1 node pre-claims.mjs in a copy with the old code). Some of them are still in use.
import { cards as C, engine, load, model } from "./app.mjs";

const { acting } = await load("seats.js");
export const UNPROVEN = "unproven";
const TRIVIAL = "trivial";
export const token = (a) => (model.isAggro(a) ? (a.allin ? "a" : "r" + a.to) : a.t);
const shares = new Map();
/** How much of all hands a seat plays: at a line, the part of its range that does not fold. */
export async function plays(line, opt) {
  const key = line.join(" ") + JSON.stringify(opt);
  if (!shares.has(key)) {
    const pf = await engine.preflop(line, opt);
    const f = pf.acts?.findIndex((a) => a.t === "f");
    shares.set(key, pf.over || !pf.grid || !pf.known || f < 0 ? null : { play: 1 - model.preflopMix(pf).mix[f], seat: pf.seat });
  }
  return shares.get(key);
}

const pc = (x) => +x / 100;
const near = (a, b, tol = 0.0151) => a !== null && b !== null && a !== undefined && b !== undefined && Math.abs(a - b) <= tol;
const say = (ok, trivial) => (!ok ? false : trivial ? TRIVIAL : true);
const figs = (text) => [...text.matchAll(/(\d+(?:\.\d+)?)%/g)].map((x) => pc(x[1]));

/** The words before this audit; kept so that the old version can be measured with the same rules. */
export const OLD = [
  ["what the chart does", /^The solver (mixes with|folds|raises|calls|checks|goes|limps)/, (m, t, d) => say(figs(m.input).every((x) => d.freq.some((f) => near(f, x, 0.0051))) && (/ mixes with /.test(m.input) || t.sure > 0.5))],
  ["equity and price", /^It has (\d+)% equity against (\S+)'s range and a call needs (\d+)%/, (m, t) => {
    if (!near(pc(m[1]), t.equity) || !near(pc(m[3]), t.need)) return false;
    return /will not win its full share|has to come from what it wins after the flop/.test(m.input) ? UNPROVEN : true;
  }],
  ["how wide the other player is", /^(\S+) gets here with (\d+)% of hands/, (m, t) => say(m[1] === t.foe && near(pc(m[2]), t.foeShare))],
  ["assumed limper", /^The solver never limps from/, () => true],
  ["your ace blocks", /^Your ace leaves 3 ways/, (m, t) => say(!!t.raise, !t.raise || t.raise.fold - t.raise.fold0 < 0.02)],
  ["how many play", /^With \d+ players? still to act, \S+ plays (\d+)%/, async (m, t, d) => say(near(pc(m[1]), (await plays(d.line, t.opt)).play))],
  ["the chart contradicts itself", /^The chart contradicts itself/, (m, t) => say(t.odd.length > 0)],
  ["values", /^(Folding|Calling|Raising|Checking|This is close|The solver \w+ most often, yet)/, (m, t) => (t.ev ? true : false)],
];
const wider = async (t, d, dir) => {
  // The player's own seat against a raise from every earlier seat: does it go on with more hands the later the raiser sits?
  const names = acting(t.n);
  const me = names.indexOf(d.seats[d.hero.seat].name);
  const list = [];
  for (let i = 0; i < Math.min(me, t.n - 1); i++) {
    const a = Array(i).fill("f");
    const pf = await engine.preflop(a, t.opt);
    const up = pf.acts?.find((x) => x.t === "r" && !x.allin);
    if (!up) continue;
    const x = await plays([...a, token(up), ...Array(me - i - 1).fill("f")], t.opt);
    if (x) list.push([i, x.play]);
  }
  const at = names.indexOf(t.foe);
  const own = list.find((x) => x[0] === at)?.[1];
  if (list.length < 2 || own === undefined) return UNPROVEN;
  return dir > 0 ? list.filter((x) => x[0] < at).every((x) => x[1] <= own + 0.01) && list[0][1] < list.at(-1)[1] : list.filter((x) => x[0] > at).every((x) => x[1] >= own - 0.01) && list[0][1] < list.at(-1)[1];
};
export const OLD_TIPS = [
  ["idea: the later the seat, the more hands", /The later the seat, the more hands you can play/, async (m, t, d) => { if (t.n === 2) return false; const at = acting(t.n).indexOf(d.seats[d.hero.seat].name); const l = []; for (let i = 0; i <= Math.min(at, t.n - 3); i++) l.push((await t.opens(i))?.play); return say(l.length < 2 ? l[0] < (await t.opens(1))?.play : l.every((x, i) => !i || x >= l[i - 1] - 0.01) && l.at(-1) > l[0]); }],
  ["idea: only one player left, you act first", /Only one player is left, but you act first/, (m, t, d) => say(t.n > 2 && t.behind.length === 1 && d.seats[d.hero.seat].name === "SB")],
  ["idea: raise when worse hands call", /Raise with hands that are glad to be called by worse|^Raise limpers with hands that are glad/, (m, t) => say(t.does !== "r" || (t.raise && t.raise.eq >= 0.495))],
  ["idea: playing is not always raising", /Playing does not always mean raising|Against a limp you can also just call/, (m, t) => say(t.does === "c")],
  ["idea: each raise is stronger", /Each further raise stands for stronger hands/, () => true],
  ["idea: earlier raiser, fewer hands", /The earlier the raiser's seat, the fewer hands go on/, (m, t, d) => wider(t, d, -1)],
  ["idea: later raiser, more hands", /The later the raiser's seat, the more hands go on/, (m, t, d) => wider(t, d, 1)],
  ["idea: acting last or first", /act(ing)? (last|first) after the flop/i, () => UNPROVEN],
  ["idea: count players, look at the seat", /^First in, count|^Look at the raiser's seat|^Against a \d-bet, compare|^Blind against blind, one player acts first/, () => null],
  ["idea: trust the pattern", /^When a chart breaks its own pattern/, (m, t) => say(t.odd.length > 0)],
];
