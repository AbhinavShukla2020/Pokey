// The sentences web/js/preflop-why.js can write, each with the check that it is so. See pre-claims.mjs.
import { cards as C, load, model } from "./app.mjs";
import { aloneIs, SINCE, sinceIs } from "./alone-claims.mjs";
import { DOES_HERE, doesHere, ungraded } from "./off-claims.mjs";
import { UNPROVEN, OLD, OLD_TIPS } from "./pre-claims-old.mjs";

const { disorder } = await load("tutor-facts.js");
const pc = (x) => +x / 100;
const near = (a, b, tol = 0.0151) => a !== null && b !== null && a !== undefined && b !== undefined && Math.abs(a - b) <= tol;
const figs = (text) => [...text.matchAll(/(\d+(?:\.\d+)?)%/g)].map((x) => pc(x[1]));
const same = (text, ...want) => { const l = figs(text); return want.every((w, i) => near(l[i], w)); };
/** Equity from ranges with thousands of match-ups is close, not exact, before the flop. */
const TELL = 0.06;
const clear = (t) => !t.odd.length; // an answer out of order must not be explained
const old = (k) => OLD.find((x) => x[0] === k);
const others = (t, d, text) => t.inn.map((s) => d.seats[s].name).filter((x) => x !== t.foe).every((x) => text.includes(x));

export const rough = (d) => disorder(d.view) > 0.1;
/** "What speaks against a call": who can still raise, who is in as well and who acts first, all of it as it is at this table. */
const speaks = (said, t, d) => {
  const still = /(\S+|\d+ players) can still raise/.exec(said);
  const o = d.seats.findIndex((s) => s.name === t.foe);
  return (still ? t.behind.length === (+still[1].split(" ")[0] || 1) : !t.behind.length) && (/in as well/.test(said) ? others(t, d, said) : t.inn.length <= 1) && /act first/.test(said) === d.hero.seat < o;
};
/** Equity and price as said, the first below the second, and "a little" only where it is little. */
const shortBy = (said, t) => { const e = t.priced ?? t.equity; return same(said, e, t.need) && e < t.need + 0.002 && (/falls a little short/.test(said) ? t.need - e < 0.037 : t.need - e >= 0.033); };
export const LINES = [
  ["what our solution does, without a grade", DOES_HERE, doesHere],
  ["out of order: uncertain", /^Take this answer as uncertain\. The chart mostly (plays|folds) (\S+) and (plays|folds) (\S+), (a better|a weaker|the same)/, (m, t, d) => {
    const pf = d.view;
    const f = pf.acts.findIndex((a) => a.t === "f");
    const plays = (h) => 1 - pf.grid[C.classFrom(h)][f] >= 0.5;
    const other = m[4].replace(",", "");
    return t.odd.includes(C.classFrom(other)) && plays(m[2]) === (m[1] === "plays") && plays(other) === (m[3] === "plays") && m[1] !== m[3];
  }],
  ["another raise than those checked: uncertain", /^Take this answer as uncertain\. We checked the big blind's answers for raises to 2, 2\.5 and 3 bb, not for this size, so take the chart as a rough guide here\.$/, (m, t, d) => !d.street && d.line.length === d.seats.length - 1 && d.line.filter((x) => x !== "f").length === 1 && !["r2", "r2.5", "r3"].some((x) => d.line.includes(x))],
  ["a limper or a caller: uncertain", /^Take this answer as uncertain\. With a limper or a caller in the pot before the flop, our charts are only a rough guide\. Trained again, our solver often answers differently\. So nothing is graded here\.$/, (m, t, d) => !d.street && d.line.includes("c") && d.line.findIndex((x) => x !== "f") !== d.seats.length - 2],
  ["a grade that rests on our chart alone: uncertain", /^Take this answer as uncertain\. ([^.]*(?:3\.5[^.]*)?, our charts are only a rough guide\.) ([^.]*\.) So nothing is graded here\.$/, (m, t, d) => aloneIs(m[1], d) && SINCE.test(m[2]) && sinceIs(m[2], d)],
  ["another play ahead by our own count: uncertain", /^Take this answer as uncertain\. The chart often (fold|call|raise)s this hand here, but our own count puts a (fold|call|raise) ahead\.$/, (m, t, d) => d.acts.some((a, i) => model.kindOf(a) === m[1] && model.grade(d, i).behind === m[2])],
  ["an odd raiser: uncertain", /^Take this answer as uncertain\. Our small blind raises an odd mix of hands, so take the chart as a rough guide here\.$/, (m, t, d) => !d.street && d.line.length === d.seats.length - 1 && d.line.slice(0, -1).every((x) => x === "f") && /^r/.test(d.line.at(-1))],
  ["rough chart: uncertain", /^Take this answer as uncertain\. Training seldom/, (m, t, d) => disorder(d.view) > 0.1],
  ["folds would pay, yet it folds: uncertain", /^Take this answer as uncertain\. On these charts/, (m, t) => t.does === "f" && same(m.input, t.raise.fold, t.raise.need) && t.raise.fold > t.raise.need],
  ["values against the chart: uncertain", /^Take this answer as uncertain\. The chart prefers/, (m, t) => !!t.ev && t.ev.gap < -TELL],
  ["values: about the same", /are worth about the same here/, (m, t) => !!t.ev && Math.abs(t.ev.gap) <= 2 * TELL + 0.011],
  ["values: a call loses", /^You have .* Yet played to the end a call loses ([\d.]+) bb/, (m, t) => clear(t) && !!t.ev && same(m.input, t.equity, t.need) && t.does === "f" && Math.abs(-t.ev.call - m[1]) < 0.011],
  ["values: a call earns", /^A call earns ([\d.]+) bb when the hand is played to the end, although the price alone falls (?:a little )?short: you have /, (m, t) => clear(t) && !!t.ev && shortBy(m.input, t) && t.does === "c" && Math.abs(t.ev.call - m[1]) < 0.011],
  ["folds pay for a raise", /folds (\d+)% of the time, and (an open|a raise|going all-in) needs \d+% to pay for itself/, (m, t) => clear(t) && t.does === "r" && same(m.input, t.raise.fold, t.raise.need) && t.raise.fold >= t.raise.need - 0.001],
  ["raise for value", /is for value: against the hands that go on, (\S+) has (\d+)% equity/, (m, t) => clear(t) && t.does === "r" && near(pc(m[2]), t.raise.eq) && t.raise.eq >= 0.495],
  ["raise: folds and equity", /works in two ways/, (m, t) => clear(t) && t.does === "r" && same(m.input, t.raise.fold, t.raise.need, t.raise.eq) && t.raise.fold < t.raise.need && t.raise.eq < 0.505 && t.raise.full > -0.05],
  ["raise: neither is enough alone or together", /Together that is not quite enough, so the rest/, (m, t) => clear(t) && t.does === "r" && same(m.input, t.raise.fold, t.raise.need, t.raise.eq) && t.raise.full < 0.05 && (!t.ev) === /do not say/.test(m.input)],
  ["all-in that does not pay: uncertain", /^Take this answer as uncertain\. .*Together that does not pay for going all-in/, (m, t, d) => t.does === "r" && d.acts[t.raise.i].allin && same(m.input, t.raise.fold, t.raise.eq) && t.raise.full < 0],
  ["a call that ends the betting", /^A call ends the betting here/, (m, t) => clear(t) && t.closed && same(m.input, t.equity, t.need) && (t.does === "f" ? t.equity < t.need + 0.025 : t.does === "c" && t.equity > t.need - 0.025) && /close/.test(m.input) === Math.abs(t.equity - t.need) <= 0.02],
  ["against the price at the end: uncertain", /^Take this answer as uncertain\. A call ends the betting here/, (m, t) => t.closed && same(m.input, t.equity, t.need) && (t.does === "f" ? t.equity > t.need + 0.015 : t.does === "c" && t.equity < t.need - 0.015)],
  ["no open", /^An open would win the pot at once/, (m, t) => clear(t) && t.does === "f" && !t.foe && same(m.input, t.raise.fold, t.raise.need, t.raise.eq)],
  ["price: about even", /^You have .* By itself that is about even\. What speaks against a call: /, (m, t, d) => clear(t) && t.does === "f" && same(m.input, t.equity, t.need) && Math.abs(t.equity - t.need) < 0.013 && speaks(m.input, t, d)],
  ["price: fold", /^You have .* That is too little for a call by itself/, (m, t) => clear(t) && t.does === "f" && same(m.input, t.equity, t.need) && t.equity < t.need + 0.002],
  ["price allows, yet it folds", /^You have .* So the price is not the reason to fold/, (m, t, d) => {
    if (!clear(t) || t.closed || t.does !== "f" || !same(m.input, t.equity, t.need) || t.equity < t.need - 0.002) return false;
    return speaks(m.input, t, d) && !(t.ev || d.worth?.[d.acts.findIndex((a) => a.t === "c")] != null) === /do not say/.test(m.input);
  }],
  ["price: call", /^You have [^.]*, and the price asks for \d+%\.(?: A raise would leave the better hands in: against those you have \d+%\.)?$/, (m, t) => clear(t) && t.does === "c" && same(m.input, t.priced ?? t.equity, t.need) && (t.priced ?? t.equity) >= t.need - 0.002 && (!/A raise/.test(m.input) || (near(figs(m.input)[2], t.raise.eq) && t.raise.eq < 0.455 && t.share("r") < 0.151))],
  ["call short of the price, and it pays", /^A call earns more than a fold here, although the price alone falls (?:a little )?short: .* wins enough after the flop to make up for that\.$/, (m, t) => clear(t) && !t.closed && !t.ev && t.does === "c" && t.pays && shortBy(m.input, t)],
  ["call short of the price", /^The price alone falls (?:a little )?short: .* So a call lives on what you win after the flop\./, (m, t) => clear(t) && !t.closed && t.does === "c" && !t.pays && shortBy(m.input, t) && (!/does not say/.test(m.input) || !t.ev)],
  // Whoever reads a fold beside more equity than the price asks for is told why, and only with what is so at this table.
  ["equity is not all won", /^(?:Why fold, then\? Equity|Folding is still normal, (\d+)% of the time: equity|More equity than the price asks for does not settle it: equity) is not all won\. (.*)$/, (m, t, d) => {
    const live = d.seats.map((s, i) => i).filter((i) => !d.seats[i].folded && i !== d.hero.seat);
    const behind = t.behind.filter((i) => d.seats[i].stack > 0.01);
    const still = /^(.*?) can still raise/.exec(m[2])?.[1];
    const named = !still ? 0 : /^(\d+) players$/.exec(still) ? +still.split(" ")[0] : behind.every((i) => still.split(" and ").includes(d.seats[i].name)) ? still.split(" and ").length : -1;
    const left = d.seats[d.hero.seat].stack - d.toCall;
    return !t.closed && left > 0.01 && live.some((i) => d.seats[i].stack > 0.01) && (t.equity ?? t.priced) >= t.need + 0.04 && t.share("f") >= 0.095
      && (!/^Why/.test(m.input) || t.share("f") >= 0.495) && (!m[1] || near(pc(m[1]), t.share("f")))
      && /act first/.test(m[2]) === live.every((i) => d.hero.seat < i) && named === behind.length
      && /more bets follow, and you (may|often) have to give up/i.test(m[2]) && /you may have/.test(m[2]) === left < model.price(d).win + d.toCall;
  }],
  ["free check", /^Checking is free here/, (m, t, d) => clear(t) && t.does === "x" && d.toCall < 0.01 && (!/After a raise/.test(m.input) || same(m.input, t.raise.fold, t.raise.eq))],
  ["your cards block", /^Your own cards help/, (m, t) => t.does === "r" && same(m.input, t.raise.fold, t.raise.fold0) && t.raise.fold - t.raise.fold0 >= 0.019],
  ["others are in", /(is|are) in as well, so your real chance is lower/, (m, t, d) => t.inn.length > 1 && others(t, d, m.input)],
  ["a neighbour does the opposite", /^Take this answer as uncertain: a hand next to it/, (m, t) => t.odd.length > 0],
  ...["what the chart does", "equity and price", "how wide the other player is", "assumed limper", "how many play"].map(old),
  // Sentences that need values. They must not appear without any, and must fit them.
  ["values: worth", /^(?:Folding|Calling|Raising|Checking|Going all-in|All-in|Raise to|Call|Fold|Check)\b.*(?:is worth|loses|costs)|^This is close|^The solver .* in the same solution/, (m, t, d) => {
    // Every amount is what an action is worth, or the gap between two.
    const known = [...d.ev, ...d.ev.flatMap((a) => d.ev.map((b) => a - b))].map(Math.abs);
    return !!t.ev && [...m.input.matchAll(/(\d+\.\d\d)/g)].every((x) => known.some((y) => Math.abs(y - x[1]) < 0.011));
  }],
];
const LIST = (n) => OLD_TIPS.find((x) => x[0] === n);
export const TIPS = [
  ["rule: no rule in an uncertain answer", /^When a solution is not sure of itself/, (m, t, d) => ungraded(d)],
  ["rule: does a raise pay by folds", /^To see whether a raise pays by folds.* Here that is ([\d.]+) bb out of ([\d.]+) bb/, (m, t) => Math.abs(m[1] / m[2] - t.raise.need) < 0.02],
  ["rule: pays by folds alone", /^A raise pays by folds alone/, (m, t) => t.raise.fold > t.raise.need],
  ["rule: raise what is glad of a call", /^Raise with hands that are glad to be called: |^Before you raise, ask which hands go on/, (m, t) => t.does === "r" && t.raise.eq >= 0.495],
  ["rule: win at once or after a call", /^A raise can win at once or after a call/, (m, t) => t.does === "r" && t.raise.fold < t.raise.need && t.raise.eq < 0.505],
  ["rule: equity and price", /^Compare your equity with the price\. A call of ([\d.]+) bb for a final pot of ([\d.]+) bb needs (\d+)%/, (m, t) => near(m[1] / m[2], t.need, 0.02) && near(pc(m[3]), t.need)],
  ["rule: the least, while bets are to come", /^The price is the least a call needs, not enough by itself/, (m, t) => !t.closed && t.share("f") >= 0.095 && (t.equity ?? t.priced) >= t.need + 0.04],
  ["rule: only just the price", /^A call that only just gets its price is a fold/, (m, t) => !t.closed && t.does === "f" && t.equity >= t.need - 0.002 && t.equity < t.need + 0.045],
  ["rule: the price is the least", /^The price is the least a call needs/, (m, t) => t.does === "f" && t.equity >= t.need - 0.002],
  ["rule: a middle hand just calls", /^A raise folds out the hands you beat/, (m, t) => t.does === "c" && t.raise.eq < 0.455],
  ["rule: equity is not all won", /^Equity is what you would win/, (m, t, d) => !!t.ev && t.ev.call < 0 && t.equity >= t.need && d.hero.seat < d.seats.findIndex((s) => s.name === t.foe)],
  ["rule: more than the price", /^Equity and price are only the start: a call can also win more money after the flop, or lose more\.$/, (m, t) => !t.closed && !t.ev && (t.priced ?? t.equity) < t.need + 0.002],
  ["rule: hands that win big", /^Some hands seldom win/, (m, t) => !!t.ev && t.ev.call > 0 && t.equity < t.need],
  ["rule: worth the same", /^When two choices are worth the same/, (m, t) => !!t.ev && Math.abs(t.ev.gap) <= 2 * TELL],
  ["rule: the last bet", /^When a call ends the betting/, (m, t) => t.closed],
  ["rule: free flop", /^A free flop/, (m, t) => t.does === "x"],
  ["idea: how many go on", /goes on with (\d+)% of its hands here|still to act, \S+ plays (\d+)% of hands/, async (m, t, d) => near(pc(m[1] || m[2]), t.playShare)],
  ["idea: blinds, who acts first", /Against (SB|BB) you act (first|last) after the flop/, (m, t) => t.foe === m[1] && t.n > 2 && (m[2] === "last") === (m[1] === "SB")],
  ["idea: trust the pattern", /^When a chart breaks its own pattern|^One odd entry/, (m, t, d) => t.odd.length > 0 || t.raise?.full < 0 || t.closed || disorder(d.view) > 0.1 || (t.ev && t.ev.gap < 0)],
  ["idea: general advice", /^First in, count|^With limpers in, expect a call|^Compare your hand with the hands that raise like this/, () => null],
  ...OLD_TIPS.filter((x) => !["idea: trust the pattern", "idea: acting last or first"].includes(x[0])),
];
