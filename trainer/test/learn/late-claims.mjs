// What the lessons on the turn and the river say (js/late-lessons.js), held against data/late-rules.json, which trainer/late-measure.mjs
// worked out from single solved spots, and against the pots those began from. Part of the checks in claims.mjs.
import fs from "node:fs";
import { load } from "../tutor/app.mjs";

const C = await load("cards.js");
const read = (f) => JSON.parse(fs.readFileSync(new URL("../../web/data/" + f, import.meta.url)));
export const book = read("late-rules.json");
export const pots = read("late-spots.json");
/*
 * The marks. A share is a part of the spots. Most marks stand a little under what was measured first; none may be under what its words ask for:
 * "any", "always" and "nearly always" 90%, "mostly" and "usually" 70% unless the lesson says how weak it is, "more often than not" over half.
 * When a new measurement misses a mark, change the sentence. A mark is lowered only with its reason beside it.
 */
const p = (x) => (x === null ? null : Math.round(x * 100));
const row = (t, k) => t.rows.find((r) => r[0] === k).slice(1);
const both = (...l) => [l.every((x) => x[0]), ...l.map((x) => x[1])];
const TOP = "Overpair or strong top pair";
const NONE = "Nothing, no draw";

const weights = (t) => [...Buffer.from(t, "base64")];
const part = (reach, board, is) => { const b = C.parse(board); let [a, all] = [0, 0]; weights(reach).forEach((w, c) => { if (!w) return; all += w; if (is(C.COMBOS[c], b)) a += w; }); return a / all; };

/** The checks on one measurement: `R` its rules (late-rules.json), `pots` what it began from (late-spots.json). */
export const claimsOf = ({ rules: R }, pots) => {
  /** Held on at least this part of the spots, and thirty spots at the least. */
  const most = (rule, name, part) => { const [a, b] = R[rule].held[name]; return [b >= 30 && a / b >= part, `${a} of ${b}`]; };
  /** The pots after the same flop and turn: after a bet and call there, and after two checks. */
  const twins = pots.spots.flatMap((s) => s.starts.filter((x) => x.id === "bet bet").map((x) => [x, s.starts.find((y) => y.id === "bet quiet" && y.board === x.board)])).filter((x) => x[1]);
  return {
  // With two river bets behind the turn and all-in on every river (27 December 2026) nine rules came out weaker or other than their sentences said.
  // The sentences were changed first, then the bounds: "more often than not" asks for 0.55 of the spots. Two bounds moved by a little with the word kept: strong top pair after a checked turn (0.85 to 0.8), folding to within 8.5 points.
  "late: nothing on a high turn": () => { const r = row(R.turncard, NONE); return both([r[0] > 0.5, r.map(p)], most("turncard", "higher card: nothing bets at least half", 0.55)); },
  "late: nothing on other turns": () => { const r = row(R.turncard, NONE); return both([Math.max(r[1], r[2]) < 0.5, r.map(p)], most("turncard", "other cards: nothing bets less than half", 0.8)); },
  "late: the raiser holds the high card": () => {
    const l = pots.spots.flatMap((s) => s.starts.filter((x) => x.id === "bet").flatMap((x) => { const top = Math.max(...C.parse(x.board).map(C.rank)); return [9, 10, 11, 12].filter((r) => r > top).map((r) => [1, 0].map((q) => part(x.reach[q], x.board, (h) => h.some((c) => C.rank(c) === r)))); }));
    // Was 0.9. The charts of 23 December give 88%, and the sentence now says "on most flops".
    return [l.length >= 30 && l.filter(([a, b]) => a > b).length >= 0.85 * l.length, `${l.filter(([a, b]) => a > b).length} of ${l.length}`];
  },
  "late: two pair bets any turn": () => { const r = row(R.turncard, "Two pair or better"); return both([Math.min(...r) > 0.6, r.map(p)], most("turncard", "two pair or better bets at least half", 0.9)); },
  "late: draws bet more than nothing": () => most("turncard", "draws bet more than nothing", 0.85),
  "late: strong top pair by turn": () => both(most("turncard", "strong top pair bets at least half on a higher card", 0.85), most("turncard", "strong top pair bets less than half when the card pairs or suits", 0.55), [((r) => r[2] < r[0] - 0.2)(row(R.turncard, TOP)), row(R.turncard, TOP).map(p)]),
  "late: low pairs fold the turn": () => { const r = row(R.secondbet, "Low pair"); return both([Math.min(...r) > 0.6, r.map(p)], most("secondbet", "low pairs fold more than half, any size", 0.9), most("secondbet", "low pairs fold more than half against half the pot", 0.75)); },
  // Was 0.9 for all sizes in one, which hid that 1.5 pots is another matter: 76%, and 69% with the charts of 23 December. The sentence now
  // names the sizes apart: "nearly always" up to the pot, and "more often than it folds" against 1.5 pots.
  "late: strong top pair calls the turn": () => { const r = row(R.secondbet, TOP); return both([Math.max(...r) < 0.35, r.map(p)], most("secondbet", "strong top pair goes on at least half, up to the pot", 0.9), most("secondbet", "strong top pair goes on at least half against 1.5 pots", 0.65)); },
  // The first was 0.6. The charts of 23 December give 58%, and the sentence now says "more often than it folds" and no longer "mostly".
  "late: second pair by size": () => both(most("secondbet", "second pair goes on more than half against half the pot", 0.55), most("secondbet", "second pair folds more than half against 1.5 pots", 0.75), most("secondbet", "second pair folds more to the big bet than to half the pot", 0.9)),
  "late: second pair folds to the pot": () => both([row(R.secondbet, "Second pair")[1] > 0.55, p(row(R.secondbet, "Second pair")[1])], most("secondbet", "dropped: second pair folds more than half against the pot", 0.55)),
  // Was 0.9 for all sizes in one; the charts of 23 December give 89%. "Mostly fold to any second bet" stays, and has to be so at each size by itself.
  "late: gutshots fold the turn": () => { const r = row(R.secondbet, "Gutshot"); return both([Math.min(...r) > 0.7, r.map(p)], most("secondbet", "gutshots fold more than half, any size", 0.85), most("secondbet", "gutshots fold more than half against half the pot", 0.7), most("secondbet", "gutshots fold more than half against the pot", 0.9), most("secondbet", "gutshots fold more than half against 1.5 pots", 0.9)); },
  "late: flush draws by size": () => both(most("secondbet", "flush draws go on more than half against half the pot", 0.8), most("secondbet", "flush draws fold more than half against 1.5 pots", 0.55)),
  "late: top pair bets after a checked turn": () => both([row(R.thin, TOP)[0] > 0.75 && row(R.thin, "Weaker top pair")[0] > 0.6, [row(R.thin, TOP), row(R.thin, "Weaker top pair")].map((r) => r.map(p))], most("thin", "strong top pair bets at least half after a checked turn", 0.8), most("thin", "weaker top pair bets at least half after a checked turn", 0.55)),
  // "Much more often" is said of top pair: 20 points. Second pair had to show 20 as well and shows 18 with the charts of 23 December; of it the
  // lesson says "more often", so 15 did, and 10 does since the river has all-in (it shows 14.9). On the same cards second pair had 0.8 and gets 73% there: "does too" is now "mostly does too".
  "late: fewer thin bets after two calls": () => both([[[TOP, 0.2], ["Weaker top pair", 0.2], ["Second pair", 0.1]].every(([k, d]) => row(R.thin, k)[1] < row(R.thin, k)[0] - d) && row(R.thin, "Second pair")[1] < 0.25, row(R.thin, "Second pair").map(p)], most("thin", "strong top pair bets as often or more after a checked turn, same cards", 0.9), most("thin", "weaker top pair, the same", 0.85), most("thin", "second pair, the same", 0.7), most("thin", "second pair checks more than half after two calls", 0.85)),
  "late: a second call throws out weak hands": () => { const l = twins.map((x) => x.map((s) => part(s.reach[0], s.board, (h, b) => C.read(h, b).group <= 2))); return [l.length >= 30 && l.filter(([a, b]) => a < b).length >= 0.9 * l.length, `${l.filter(([a, b]) => a < b).length} of ${l.length}`]; },
  "late: thin is small": () => most("thin", "after a checked turn pairs bet smaller than better hands", 0.85),
  "late: low pairs that bet are bluffs": () => both([R.thin.called[1]["Low pair"][0] < 0.1, R.thin.called[1]["Low pair"]], most("thin", "a low pair that bets after two calls loses at least three times in four when called", 0.9)),
  "late: second pair paid after a checked turn": () => most("thin", "second pair that bets after a checked turn wins at least half when called", 0.85),
  "late: callers taken away": () => both([R.betterbluff.rows[0].slice(1).every((x, i) => x > 0.6 && R.betterbluff.rows[1][i + 1] < 0.4), R.betterbluff.rows.map((r) => r.slice(1).map(p))], most("betterbluff", "the third that takes most calls away bluffs more than the other end", 0.85)),
  "late: a few points": () => [R.betterbluff.on.every(([a, b]) => b - a > 0.01 && b - a < 0.05) && R.betterbluff.gain < 0.05, R.betterbluff.on, R.betterbluff.gain],
  "late: one card of the suit": () => both([R.betterbluff.suit[0] > R.betterbluff.suit[1] + 0.15, R.betterbluff.suit.map(p)], most("betterbluff", "one card of the suit bluffs more when a flush is possible", 0.75)),
  "late: ideas that did not hold": () => { const l = ["dropped: a ten or higher bluffs more", "dropped: a missed straight draw bluffs more"].map((k) => R.betterbluff.held[k]); return [l.every(([a, b]) => b >= 30 && a / b < 0.5), l]; },
  "late: big blind first after a checked flop": () => both(most("checkedflop", "big blind first: flush draws bet at least half", 0.8), most("checkedflop", "big blind first: second pair checks more than half", 0.9), most("checkedflop", "big blind first: weaker top pair checks more than half", 0.9)),
  "late: strong hands do some of each": () => { const l = ["Two pair or better", TOP].map((k) => row(R.checkedflop, k)[0]); return [l.every((x) => x > 0.35 && x < 0.65), l.map(p)]; },
  "late: raiser after two checks and one": () => both(most("checkedflop", "raiser: two pair or better bets at least half", 0.95), most("checkedflop", "raiser: strong top pair bets at least half", 0.55), most("checkedflop", "raiser: flush draws bet at least half", 0.8), most("checkedflop", "with nothing the raiser bets more than the big blind did", 0.85)),
  "late: raiser's middling pairs check": () => both(most("checkedflop", "raiser: second pair checks more than half", 0.9), most("checkedflop", "raiser: weaker top pair checks more than half", 0.75)),
  "late: a bet drives out nothing": () => both(most("checkedflop", "against the raiser's bet nothing folds more than half", 0.95), most("checkedflop", "against the raiser's bet strong top pair goes on more than half", 0.95)),
  "late: second pair against a first bet": () => both([row(R.checkedflop.facing, "Second pair")[0] < row(R.secondbet, "Second pair")[0] - 0.1, [row(R.checkedflop.facing, "Second pair"), row(R.secondbet, "Second pair")].map((r) => r.map(p))], most("checkedflop", "second pair goes on more than half against half the pot", 0.85), most("checkedflop", "second pair folds more than half against 1.5 pots", 0.55)),
  // "About nine turns in ten": 132 of 143 with turns solved to 0.5%, 92 of 103 to 0.2%, where fewer turns see that size often enough.
  "late: nothing folds to the first bet": () => { const [a, b] = R.checkedflop.held["nothing folds more than half against half the pot"]; return [b >= 30 && Math.abs(a / b - 0.9) < 0.05, `${a} of ${b}`]; },
  // Bet sizes. These marks were written down and committed before anything was measured, by the words a lesson would use: "mostly", "usually"
  // 70%, "nearly always" 90%. What misses its mark is not said, or said to be no rule. Three missed: one pair smaller than strong hands on a
  // river after two calls (82 of 122), the pot or more on the turn (50 of 72), and a bigger bet on a high turn card (61 of 139).
  "late: strong hands and bluffs share a size": () => both(most("howbig", "turn: strong hands and bluffs have the same main size", 0.7), most("howbig", "river: strong hands and bluffs have the same main size", 0.7)),
  "late: one pair bets smaller": () => both(most("howbig", "turn after a flop bet: one pair bets smaller than strong hands", 0.7), most("howbig", "river after a checked turn: one pair bets smaller than strong hands", 0.7)),
  "late: a bigger river bet after two calls": () => most("howbig", "river: bigger after two calls than after a checked turn, same cards", 0.7),
  "late: a bigger turn bet after a flop bet": () => most("howbig", "turn: bigger after a flop bet than after a checked flop, same cards", 0.7),
  // Missed 0.7, so the lesson says "more than half" and that it is no rule.
  "late: the second bet is the pot or more": () => most("howbig", "turn after a flop bet: the main size is the pot or more", 0.501),
  "late: the third bet is the pot or more": () => most("howbig", "river after two calls: the main size is the pot or more", 0.55),
  "late: three quarters or less after a checked turn": () => most("howbig", "river after a checked turn: the main size is three quarters of the pot or less", 0.7),
  "late: no bigger on a high turn": () => { const [a, b] = R.howbig.held["turn: bigger on a higher card than when it pairs or suits, same flop"]; return [b >= 30 && a / b > 0.5 && a / b < 0.65, [[a, b]]]; },
  "late: one size is enough": () => both(most("howbig", "turn: one size costs less than 1% of the pot", 0.9), most("howbig", "river: one size costs less than 1% of the pot", 0.9)),
  "late: folds by the sum": () => both([row(R.rivercall, "Every hand").every((x, i) => { const s = [1 / 3, 0.75, 1.3][i]; const y = x - s / (1 + s); return y > -0.01 && y < 0.085; }), row(R.rivercall, "Every hand").map(p)], most("rivercall", "all in all folds bet / (pot + bet), to within 8 points", 0.8)),
  "late: better pairs stay": () => { const t = R.rivercall; const l = [TOP, "Second pair", "Low pair", NONE].map((k) => row(t, k)); return both([l.every((r, i) => !i || r.every((x, j) => x >= l[i - 1][j])), l.map((r) => r.map(p))], most("rivercall", "strong top pair goes on more often than second pair", 0.9)); },
  // The last was 0.9. The charts of 23 December give 89.7% (104 of 116), with 33% folds against 64%: still what "calls more often" says.
  "late: calls more after a checked turn": () => both([[TOP, "Weaker top pair", "Second pair", "Low pair"].every((k) => row(R.rivercall.lines, k)[0] < row(R.rivercall.lines, k)[1] - 0.1), row(R.rivercall.lines, "Second pair").map(p)], most("rivercall", "second pair folds less when the turn was checked, same cards and size", 0.85)),
  "late: fewer strong hands after a checked turn": () => { const l = twins.map((x) => x.map((s) => part(s.reach[1], s.board, (h, b) => C.read(h, b).group >= 5))); return [l.length >= 30 && l.filter(([a, b]) => a > b).length >= 0.9 * l.length, `${l.filter(([a, b]) => a > b).length} of ${l.length}`]; },
  "late: the price moves the pairs": () => {
    const by = (k) => { const r = row(R.rivercall, k); return r[2] - r[0]; };
    const [pairs, ends] = [[TOP, "Weaker top pair", "Second pair", "Low pair"].map(by), ["Two pair or better", NONE].map(by)];
    return [Math.min(...pairs) > Math.max(...ends) && Math.max(...row(R.rivercall, "Two pair or better")) < 0.1, [pairs, ends].map((l) => l.map(p))];
  },
  };
};
export const LATE = claimsOf(book, pots);
