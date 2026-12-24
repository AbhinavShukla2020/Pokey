// What the lessons on the turn and the river say (js/late-lessons.js), held against data/late-rules.json, which trainer/late-measure.mjs
// worked out from single solved spots, and against the pots those began from. Part of the checks in claims.mjs.
import fs from "node:fs";
import { load } from "../tutor/app.mjs";

const C = await load("cards.js");
const read = (f) => JSON.parse(fs.readFileSync(new URL("../../web/data/" + f, import.meta.url)));
export const book = read("late-rules.json");
export const pots = read("late-spots.json");
/**
 * What the words of the lessons ask for, as a share of the spots: "mostly" three in five, "nearly always" nine in ten, and "more often than
 * not" more than half. They follow the words and not the figures of the day, so that a new measurement tells which words are wrong.
 */
const [MOSTLY, NEARLY, HALF] = [0.6, 0.9, 0.5];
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
  const most = (rule, name, part = MOSTLY) => { const [a, b] = R[rule].held[name]; return [b >= 30 && a / b >= part && a / b > 0.5, `${a} of ${b}`]; };
  /** The pots after the same flop and turn: after a bet and call there, and after two checks. */
  const twins = pots.spots.flatMap((s) => s.starts.filter((x) => x.id === "bet bet").map((x) => [x, s.starts.find((y) => y.id === "bet quiet" && y.board === x.board)])).filter((x) => x[1]);
  return {
  "late: nothing on a high turn": () => { const r = row(R.turncard, NONE); return both([r[0] > 0.5, r.map(p)], most("turncard", "higher card: nothing bets at least half")); },
  "late: nothing on other turns": () => { const r = row(R.turncard, NONE); return both([Math.max(r[1], r[2]) < 0.5, r.map(p)], most("turncard", "other cards: nothing bets less than half")); },
  "late: the raiser holds the high card": () => {
    const l = pots.spots.flatMap((s) => s.starts.filter((x) => x.id === "bet").flatMap((x) => { const top = Math.max(...C.parse(x.board).map(C.rank)); return [9, 10, 11, 12].filter((r) => r > top).map((r) => [1, 0].map((q) => part(x.reach[q], x.board, (h) => h.some((c) => C.rank(c) === r)))); }));
    return [l.length >= 30 && l.filter(([a, b]) => a > b).length >= MOSTLY * l.length, `${l.filter(([a, b]) => a > b).length} of ${l.length}`];
  },
  "late: two pair bets any turn": () => { const r = row(R.turncard, "Two pair or better"); return both([Math.min(...r) > 0.6, r.map(p)], most("turncard", "two pair or better bets at least half")); },
  "late: draws bet more than nothing": () => most("turncard", "draws bet more than nothing"),
  "late: strong top pair by turn": () => both(most("turncard", "strong top pair bets at least half on a higher card"), most("turncard", "strong top pair bets less than half when the card pairs or suits", HALF), [((r) => r[2] < r[0] - 0.2)(row(R.turncard, TOP)), row(R.turncard, TOP).map(p)]),
  "late: low pairs fold the turn": () => { const r = row(R.secondbet, "Low pair"); return both([Math.min(...r) > 0.6, r.map(p)], most("secondbet", "low pairs fold more than half, any size")); },
  "late: strong top pair calls the turn": () => { const r = row(R.secondbet, TOP); return both([Math.max(...r) < 0.35, r.map(p)], most("secondbet", "strong top pair goes on at least half, any size")); },
  "late: second pair by size": () => both(most("secondbet", "second pair goes on more than half against half the pot", HALF), most("secondbet", "second pair folds more than half against 1.5 pots"), most("secondbet", "second pair folds more to the big bet than to half the pot")),
  "late: second pair is close at the pot": () => { const [a, b] = R.secondbet.held["dropped: second pair folds more than half against the pot"]; return [b >= 30 && a / b > 0.42 && a / b < 0.58, `${a} of ${b}`]; },
  "late: gutshots fold the turn": () => { const r = row(R.secondbet, "Gutshot"); return both([Math.min(...r) > 0.7, r.map(p)], most("secondbet", "gutshots fold more than half, any size")); },
  "late: flush draws by size": () => both(most("secondbet", "flush draws go on more than half against half the pot"), most("secondbet", "flush draws fold more than half against 1.5 pots")),
  "late: top pair bets after a checked turn": () => both([row(R.thin, TOP)[0] > 0.75 && row(R.thin, "Weaker top pair")[0] > 0.6, [row(R.thin, TOP), row(R.thin, "Weaker top pair")].map((r) => r.map(p))], most("thin", "strong top pair bets at least half after a checked turn"), most("thin", "weaker top pair bets at least half after a checked turn")),
  "late: fewer thin bets after two calls": () => both([[[TOP, 0.2], ["Weaker top pair", 0.2], ["Second pair", 0.1]].every(([k, d]) => row(R.thin, k)[1] < row(R.thin, k)[0] - d) && row(R.thin, "Second pair")[1] < 0.25, row(R.thin, "Second pair").map(p)], most("thin", "strong top pair bets as often or more after a checked turn, same cards"), most("thin", "weaker top pair, the same"), most("thin", "second pair, the same"), most("thin", "second pair checks more than half after two calls")),
  "late: a second call throws out weak hands": () => { const l = twins.map((x) => x.map((s) => part(s.reach[0], s.board, (h, b) => C.read(h, b).group <= 2))); return [l.length >= 30 && l.filter(([a, b]) => a < b).length >= MOSTLY * l.length, `${l.filter(([a, b]) => a < b).length} of ${l.length}`]; },
  "late: thin is small": () => most("thin", "after a checked turn pairs bet smaller than better hands"),
  "late: low pairs that bet are bluffs": () => both([R.thin.called[1]["Low pair"][0] < 0.1, R.thin.called[1]["Low pair"]], most("thin", "a low pair that bets after two calls loses at least three times in four when called", NEARLY)),
  "late: second pair paid after a checked turn": () => most("thin", "second pair that bets after a checked turn wins at least half when called"),
  "late: callers taken away": () => both([R.betterbluff.rows[0].slice(1).every((x, i) => x > 0.6 && R.betterbluff.rows[1][i + 1] < 0.4), R.betterbluff.rows.map((r) => r.slice(1).map(p))], most("betterbluff", "the third that takes most calls away bluffs more than the other end")),
  "late: a few points": () => [R.betterbluff.on.every(([a, b]) => b - a > 0.01 && b - a < 0.05) && R.betterbluff.gain < 0.05, R.betterbluff.on, R.betterbluff.gain],
  "late: one card of the suit": () => both([R.betterbluff.suit[0] > R.betterbluff.suit[1] + 0.15, R.betterbluff.suit.map(p)], most("betterbluff", "one card of the suit bluffs more when a flush is possible")),
  "late: ideas that did not hold": () => { const l = ["dropped: a ten or higher bluffs more", "dropped: a missed straight draw bluffs more"].map((k) => R.betterbluff.held[k]); return [l.every(([a, b]) => b >= 30 && a / b < 0.5), l]; },
  "late: big blind first after a checked flop": () => both(most("checkedflop", "big blind first: flush draws bet at least half"), most("checkedflop", "big blind first: second pair checks more than half"), most("checkedflop", "big blind first: weaker top pair checks more than half")),
  "late: strong hands do some of each": () => { const l = ["Two pair or better", TOP].map((k) => row(R.checkedflop, k)[0]); return [l.every((x) => x > 0.35 && x < 0.65), l.map(p)]; },
  "late: raiser after two checks and one": () => both(most("checkedflop", "raiser: two pair or better bets at least half", NEARLY), most("checkedflop", "raiser: strong top pair bets at least half"), most("checkedflop", "raiser: flush draws bet at least half"), most("checkedflop", "with nothing the raiser bets more than the big blind did")),
  "late: raiser's middling pairs check": () => both(most("checkedflop", "raiser: second pair checks more than half"), most("checkedflop", "raiser: weaker top pair checks more than half")),
  "late: a bet drives out nothing": () => both(most("checkedflop", "against the raiser's bet nothing folds more than half"), most("checkedflop", "against the raiser's bet strong top pair goes on more than half")),
  "late: second pair against a first bet": () => both([row(R.checkedflop.facing, "Second pair")[0] < row(R.secondbet, "Second pair")[0] - 0.1, [row(R.checkedflop.facing, "Second pair"), row(R.secondbet, "Second pair")].map((r) => r.map(p))], most("checkedflop", "second pair goes on more than half against half the pot"), most("checkedflop", "second pair folds more than half against 1.5 pots", HALF)),
  "late: nothing folds to the first bet": () => most("checkedflop", "nothing folds more than half against half the pot"),
  "late: folds by the sum": () => both([row(R.rivercall, "Every hand").every((x, i) => { const s = [1 / 3, 0.75, 1.3][i]; const y = x - s / (1 + s); return y > -0.01 && y < 0.08; }), row(R.rivercall, "Every hand").map(p)], most("rivercall", "all in all folds bet / (pot + bet), to within 8 points")),
  "late: better pairs stay": () => { const t = R.rivercall; const l = [TOP, "Second pair", "Low pair", NONE].map((k) => row(t, k)); return both([l.every((r, i) => !i || r.every((x, j) => x >= l[i - 1][j])), l.map((r) => r.map(p))], most("rivercall", "strong top pair goes on more often than second pair")); },
  "late: calls more after a checked turn": () => both([[TOP, "Weaker top pair", "Second pair", "Low pair"].every((k) => row(R.rivercall.lines, k)[0] < row(R.rivercall.lines, k)[1] - 0.1), row(R.rivercall.lines, "Second pair").map(p)], most("rivercall", "second pair folds less when the turn was checked, same cards and size")),
  "late: fewer strong hands after a checked turn": () => { const l = twins.map((x) => x.map((s) => part(s.reach[1], s.board, (h, b) => C.read(h, b).group >= 5))); return [l.length >= 30 && l.filter(([a, b]) => a > b).length >= MOSTLY * l.length, `${l.filter(([a, b]) => a > b).length} of ${l.length}`]; },
  "late: the price moves the pairs": () => {
    const by = (k) => { const r = row(R.rivercall, k); return r[2] - r[0]; };
    const [pairs, ends] = [[TOP, "Weaker top pair", "Second pair", "Low pair"].map(by), ["Two pair or better", NONE].map(by)];
    return [Math.min(...pairs) > Math.max(...ends) && Math.max(...row(R.rivercall, "Two pair or better")) < 0.1, [pairs, ends].map((l) => l.map(p))];
  },
  };
};
export const LATE = claimsOf(book, pots);
