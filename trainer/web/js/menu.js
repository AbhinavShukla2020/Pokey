// Which bet sizes a solution of a flop has to have been solved with before the app shows it or grades by it. The one place that says so.
//
// The player would rather have no answer than a poor one. Two kinds of flop solutions are poor:
//
// 1. Those with the simplified tree (`flop_sizes` in engine/src/lib.rs): one bet size on the turn and no raises after the flop. On 6 flops a
//    richer tree changed 7.4% of the right and wrong marks, against 1.6% for noise. They are told by the sizes a solution records
//    (`betting` in the head of a stored file and in the list of flops), never by where it came from. A file that records none is one of them.
// 2. Those of the device's own solver, with whatever sizes: see DEVICE below.
//
// Turns and rivers are solved exactly on the device, from the ranges a flop ends with. So what follows a poor flop is not used either.

import { openerShut, sizeOn } from "./trust.js";
import { agreedOn, hasAgreed } from "./agree.js";

/** Study's sizes until the player chooses others: three bets and a raise on every street, on stacks of any depth. All-in comes on top when it is near. */
export const MENU = Object.freeze({ flopBet: [0.33, 0.75, 1.3], flopRaise: [0.75], turnBet: [0.5, 1, 1.5], turnRaise: [0.75], riverBet: [0.33, 0.75, 1.3], riverRaise: [0.75] });

/** The sizes of a stored flop under the names a Tree uses, or null where the file does not say. */
export const recorded = (betting) => (Array.isArray(betting?.bet) && Array.isArray(betting.raise)
  ? Object.fromEntries(["flop", "turn", "river"].flatMap((s, i) => [[s + "Bet", betting.bet[i] || []], [s + "Raise", betting.raise[i] || []]])) : null);
/** Is a flop solved with these sizes a simplified one? It takes two bets on the turn, one on the river and a raise on both. */
export const simplified = (s) => !(s?.turnBet?.length > 1 && s.turnRaise?.length && s.riverBet?.length && s.riverRaise?.length);

/**
 * How a stored flop is graded (`graded` in model.js):
 *   Sizes do not count for this grade: all bets of a hand are one play and all raises are one. The size of a bet has a mark of its own, sizeMark below.
 *   Right: the hand's favourite play, and one made at least 15% of the time.
 *   No grade, neither right nor wrong: a play made less often than that which loses under this share of the pot, also when it loses next to nothing.
 *   Wrong: such a play when it loses more.
 * With a single bet size on the river the rule was found after the fact on 8 flops solved again with more river sizes. It then had to hold on 60 flops nobody had looked at; that test,
 * with its limits, was written down before them: bot/eval/auto-sizes-plan.md and size-check.mjs.
 * Flops with three sizes on every street keep it with a line of their own, THREE: against four sizes, on four flops, 2.09% of the marks turned with the line at 1%
 * and 1.17% at 1.5% (limit 1.5, fixed before; same plan, "Which rule the three-size files get").
 * Goes by the sizes in the file. No stored flop has two on the river, and none may ship before that is measured too (test/core/full-menu.test.mjs);
 * the sample flop of the tests says it has two, so that the words for graded sizes, which turns and rivers need, are still tried on it.
 */
export const ONE_RIVER = 0.01;
export const THREE = 0.015;
export const oneRiver = (s) => !(s?.riverBet?.length > 1);
export const closeUnder = (s) => (oneRiver(s) ? ONE_RIVER : s.riverBet.length > 2 ? THREE : 0);
/**
 * Three pots have a line of their own for calling a seldom play wrong. Who holds what there differs so much between good preflop charts that with the line above 1.6% of the marks
 * turned (limit 1.5) and 0.32% at a large cost (0.3). With this one 1.21% and 0.18%, on twelve flops nobody had looked at, the rule written down before (27 December, bot/eval/pot-trust.md).
 * The button's raise passes without it. How bad a wrong play is goes by the lines of every other flop.
 */
export const EARLY = 0.06;
const EARLY_POTS = new Set(["utg-bb", "hj-bb", "co-bb"]);
export const wrongFrom = (match) => (EARLY_POTS.has(match) ? EARLY : 0);
/** The same for the betting before the flop at six to eight seats: tokens "f", "c", "r2.5". */
export const wrongFromLine = (line) => {
  const [l, more] = [line.slice(-6), line.slice(0, -6)];
  const up = l.findIndex((t) => t !== "f");
  const ours = l.length === 6 && more.length < 3 && more.every((t) => t === "f") && up >= 0 && up < 3 && /^r[\d.]+$/.test(l[up]) && +l[up].slice(1) <= 3.5 && l.every((t, i) => t === (i === up ? t : i === 5 ? "c" : "f"));
  return ours ? wrongFrom(["utg-bb", "hj-bb", "co-bb"][up]) : 0;
};
/** The same for the key of an answer: the name of a stored flop ("co-bb-Kd8c5h|0") or its line ("f:f-f-r2.5-f-f-c:100:Kd8c5h|0"), from the bot table with "play-" before it. */
export const wrongFromKey = (key) => {
  const k = String(key || "").replace(/^play-/, "").split("|")[0];
  const [, line] = /^f:([^:]+):100(?:x\d)?:/.exec(k) || [];
  return line ? wrongFromLine(line.split("-")) : wrongFrom(/^([a-z]+-bb)-(?:[2-9TJQKA][cdhs]){3}$/.exec(k)?.[1]);
};
/**
 * The first player's first bet on the flop, where the big blind called the button's raise or somebody other than the big blind called a raise: wrong only from this share of the pot, below it has no grade.
 * What a bet costs that nearly nobody makes there hangs on how the other player answers it. Another solver, with every play followed up well, put most of the marks that turned at this decision, between 1.5 and 2%
 * (bot/eval/OUTSIDE-CHECK.md, fourth part). Decided after those flops were seen, so it is a doubt that takes grades away and no measured line. It touches 0.5 to 1.6% of the questions of these pots.
 * Not in sb-bb, though it has the 1.5% line too: on its flop none of the marks that turned was a first bet, and there it would take grades from the raiser's continuation bet for no reason.
 * LEADS: the pots, with the places of the raise and of the call before the flop (0 is the first of six, 5 the big blind).
 */
export const LEAD = 0.02;
const LEADS = { "btn-bb": [3, 5], "utg-hj": [0, 1], "utg-co": [0, 2], "utg-btn": [0, 3], "utg-sb": [0, 4], "hj-co": [1, 2], "hj-btn": [1, 3], "hj-sb": [1, 4], "co-btn": [2, 3], "co-sb": [2, 4], "btn-sb": [3, 4] };
export const leadFrom = (match) => (Object.hasOwn(LEADS, match ?? "") ? LEAD : 0);
/** The same for the betting before the flop, tokens as in wrongFromLine(). With `seat` (as in SEATS of model.js): 0 unless that player acts first on the flop. */
export const leadFromLine = (line, seat) => {
  const [l, more] = [line.slice(-6), line.slice(0, -6)];
  if (l.length !== 6 || more.length > 2 || more.some((t) => t !== "f")) return 0;
  const pot = Object.values(LEADS).find(([up, call]) => l.every((t, i) => (i === up ? /^r[\d.]+$/.test(t) && +t.slice(1) <= 3.5 : t === (i === call ? "c" : "f"))));
  // Seats are counted from the small blind, tokens from the first to act before the flop. After it the lowest seat acts first.
  return pot && (seat === undefined || seat === Math.min(...pot.map((i) => (more.length + i + 2) % line.length))) ? LEAD : 0;
};
/** The same for the key of an answer. Only the first decision has nothing behind the stroke: "btn-bb-Kd8c5h|". */
export const leadFromKey = (key) => {
  const [k, way] = String(key || "").replace(/^play-/, "").split("|");
  if (way !== "") return 0;
  const [, line] = /^f:([^:]+):100(?:x\d)?:/.exec(k) || [];
  return line ? leadFromLine(line.split("-")) : leadFrom(/^([a-z]+-[a-z]+)-(?:[2-9TJQKA][cdhs]){3}$/.exec(k)?.[1]);
};
/**
 * Pots whose flop has no grade at all, neither right nor wrong, until more is known: every pot of two players that no test has passed. Study shows the solution and says so (SHUT_SAY in model.js).
 * What has grades: one raise and the big blind's call, by who raised (FLOP_OPENERS in trust.js), and flops whose verdicts several solutions agree on (`agreed`, agree.js).
 * hj-bb3: the hijack raises, the big blind 3-bets, the hijack calls. On its one flop that another solver worked out, 0.44% of the marks were wrong at a large cost (limit 0.3%), all of them on raises that the
 * solution almost never makes (31 December 2026, bot/eval/OUTSIDE-CHECK.md, sixth part).
 */
const SHUT = new Set(["hj-bb3"]);
export const shutPot = (match, agreed = false) => !!match && (SHUT.has(match) || (!agreed && openerShut(/^(utg|hj|co|btn)-bb$/.exec(match)?.[1] ?? "other")));
/** The name of a pot of two players, as the library has it, from the whole betting before the flop: tokens as in wrongFromLine(), at any table, or null. Seats are counted from the big blind, who is the last to act in the first round. */
export function potName(line) {
  const ups = line.filter((t) => /^r/.test(t)).length;
  const n = line.length - Math.max(0, ups - 1);
  const first = line.slice(0, n);
  const at = first.flatMap((t, i) => (t === "f" ? [] : [i]));
  const who = at.map((i) => ["bb", "sb", "btn", "co", "hj", "utg"][n - 1 - i]);
  if (!ups || ups > 3 || at.length !== 2 || who.includes(undefined) || line.at(-1) !== "c" || !/^r/.test(first[at[0]]) || (ups > 1) !== /^r/.test(first[at[1]])) return null;
  const big = +first[at[0]].slice(1) > 3.5;
  return `${who.join("-")}${ups === 1 ? (big ? "5" : "") : ups === 2 ? (big ? "34" : "3") : "4"}`;
}
/** The same for the betting before the flop, and the cards of the flop. A pot that has no name here was never tested. */
export const shutLine = (line, board = "") => ((m) => (m ? shutPot(m, /\d$/.test(m) && agreedOn(m, board)) : openerShut("other")))(potName(line));
/** After whose raise a pot is that only the big blind called, 100 bb deep and raised to at most 3.5 bb: "utg", "hj", "co" or "btn", else "other". From the key of an answer after the flop, or of a stored flop. */
export const openerOf = (key) => (onePot(key) ? ((k) => /^([a-z]+)-bb-/.exec(k)?.[1] ?? potName(k.split(":")[1].split("-"))?.split("-")[0])(String(key).replace(/^play-/, "").split("|")[0]) : null) ?? "other";
/** The same for the key of an answer on a flop. */
export const shutKey = (key) => {
  const k = String(key || "").replace(/^play-/, "").split("|")[0];
  const [, line, depth, to] = /^f:([^:]+):(\d+)(?:x\d)?:(\w{6})/.exec(k) || [];
  if (line) return depth === "100" ? shutLine(line.split("-"), to) : openerShut("other");
  const [, match, board] = /^([a-z]+(?:-[a-z]+)+\d*)-((?:[2-9TJQKA][cdhs]){3})$/.exec(k) || [];
  return !!match && shutPot(match, /\d$/.test(match) && agreedOn(match, board));
};
/** Is it one that lost its grade on 1 January 2027, and not the one that had none before? */
export const openerKey = (key) => shutKey(key) && !/^(?:play-)?hj-bb3-/.test(String(key)) && potName((/^(?:play-)?f:([^:]+):/.exec(String(key))?.[1] || "").split("-")) !== "hj-bb3";
/**
 * Is the size of a bet right on a stored flop? A mark of its own, beside that for betting at all, which it never changes. Plan, rule and counts: bot/eval/SIZE-FLOP.md.
 *   Wrong: a size the hand gives under 15% of its bets, at least TOO_BIG of the pot behind its best size, and that is a smaller one. A bet that is too small is never called wrong: that did not hold.
 *   Fine: a size the hand gives at least a quarter of its bets.
 *   Unsure: every other size, every raise (there is one size), a hand that should not bet, lines the solver seldom takes, other pots than the four it was tried on, files with other sizes.
 * Both passed two tests on flops nobody had looked at (limits: 1.5% turned, 0.3% at a large cost), 30 and 31 December 2026. With other good preflop ranges, 17 flops: 0.13% of the wrong turned and
 * 1.16% of the fine. With four sizes on every street, a half pot among them, 8 flops: none of either. Held against other ranges without the source that is mostly ours, less is left: FLOP_SIZES in trust.js says what is on.
 * Wrong is rare, 2.5% of the sizes a hand could choose where betting is right: on most flops the size costs little.
 */
export const TOO_BIG = 0.03;
/** A raise to at most 3.5 bb by one of the four seats before the blinds that only the big blind called, 100 bb deep: told by the key of the decision. */
const onePot = (key) => {
  const k = String(key || "").replace(/^play-/, "").split("|")[0];
  if (/^(utg|hj|co|btn)-bb-(?:[2-9TJQKA][cdhs]){3}$/.test(k)) return true;
  const t = /^f:([^:]+):100(?:x\d)?:/.exec(k)?.[1].split("-") || [];
  const l = t.slice(-6);
  const up = l.findIndex((x) => x !== "f");
  return l.length === 6 && t.length < 9 && t.slice(0, -6).every((x) => x === "f") && up >= 0 && up < 4 && /^r[\d.]+$/.test(l[up]) && +l[up].slice(1) <= 3.5 && l.every((x, i) => i === up || x === (i === 5 ? "c" : "f"));
};
/** Can the size of a bet on this flop be called that ("fine" or "wrong"), by who raised (FLOP_SIZES in trust.js)? */
export function sizeHas(key, mark) {
  if (!onePot(key)) return false;
  const k = String(key).replace(/^play-/, "").split("|")[0];
  return sizeOn(/^([a-z]+)-bb-/.exec(k)?.[1] ?? potName(k.split(":")[1].split("-"))?.split("-")[0], mark);
}
/** {mark: "wrong" | "fine" | "unsure", best: index of the best size, loss: big blinds behind it}; `best` and `loss` are null where nothing can be told. */
export function sizeMark(d, i) {
  const none = { mark: "unsure", best: null, loss: null };
  const v = d.view;
  if (d.street !== 1 || v?.close !== THREE || d.limits || d.marks || d.multi || !d.ev || d.acts[i]?.t !== "b" || !onePot(d.stored || d.key)) return none; // `stored`: which stored flop answered, where the key is that of a hand of the player's own
  if (d.hint || v.hint || d.unsure || v.simple || v.ungraded || d.rough || v.rare < 0.05) return none;
  const all = d.acts.map((_, j) => j).filter((j) => d.acts[j].t === "b");
  const f = all.reduce((a, j) => a + d.freq[j], 0);
  if (all.length < 2 || (f < 0.15 && d.freq.some((x, j) => !all.includes(j) && x > f + 1e-6))) return none;
  const worth = all.reduce((a, j) => (d.ev[j] > d.ev[a] ? j : a));
  const most = all.reduce((a, j) => (d.freq[j] > d.freq[a] ? j : a));
  const on = (mark) => sizeHas(d.stored || d.key, mark);
  if (on("fine") && d.freq[i] >= 0.25 * f) return { mark: "fine", best: most, loss: Math.max(0, d.ev[most] - d.ev[i]) };
  if (!on("wrong") || !(d.freq[i] < 0.15 * f && d.ev[worth] - d.ev[i] >= TOO_BIG * d.pot && d.acts[worth].to < d.acts[i].to)) return none;
  const best = d.acts[most].to < d.acts[i].to && d.ev[most] - d.ev[i] >= TOO_BIG * d.pot ? most : worth; // the one it bets most, where that is as clearly better
  return { mark: "wrong", best, loss: d.ev[best] - d.ev[i] };
}
/** Has the rule passed that test? Without it these flops can be looked at in Study, but nothing is graded by them and Practice does not deal them.
 *  It passed on Dec 27, 2026, on all 60 flops drawn for it, looked at once: 0.99% of the marks turned (limit 1.5), 0.19% by a large mistake (0.3). */
export const ONE_RIVER_PASSED = true;
export const ungraded = (s) => oneRiver(s) && !(globalThis.pokeyOneRiver ?? ONE_RIVER_PASSED); // tests look at both
/** Has the flop of an entry in the list no grades, for its sizes or for its pot? */
export const unjudged = (e) => ungraded(recorded(e.betting)) || shutPot(e.match, hasAgreed(e.base || e.id));

/**
 * May a flop solved on the device be shown and graded by? Its solver (bot/src/live.rs) deals only some rivers and groups the hands on them, and
 * how exact it is it can only estimate. The rule was fixed before anything was measured: with the sizes of a stored flop, at most one point more
 * changed marks than when the exact solver repeats itself, and a true loss of at most 0.3% of the pot.
 * It misses that: on 8 flops 8.6% of the marks changed, against 1.3% for the repeat. Showing only the plays, without grades, was tried twice with rules
 * of their own (test/flops/typed-flops.json) and missed twice. Its own estimate can be badly wrong: on one flop it said 0.12% of the pot and the true
 * loss was 1.0%, on a line that it hardly ever takes itself. So nothing may rest on that figure.
 */
export const DEVICE = false;
export const deviceFlops = () => globalThis.pokeyDeviceFlops ?? DEVICE; // tests look at both
/** Said where a flop was asked for that is not stored. */
export const NOT_STORED = "This flop is not among the solved ones, and this device cannot solve a flop well enough to go by.";
export const OLD_FLOP = "This flop was solved with too few bet sizes to go by, so it is not used any more.";
export const GONE = "This flop is not among the solved ones any more.";
/** Said by a page that was open while a new version arrived, when a file of its own is no longer there. Errors about that have `newer: true`. */
export const NEWER = "There is a new version of Pokey. Load the page again to go on. Your answers so far are safe.";
/** An error whose words are for the player; `unsolved` tells it from a fault. */
/** Said on our own server without a connection about something that was never opened on this device. */
export const notHere = (what) => `${what} is not on this device yet. Opening it for the first time needs a connection.`;
/** The same for a page of figures; elsewhere (claude.ai) what was always said. */
export const TRY = "Check your connection and try again.";
export const connect = (what) => (globalThis.window?.claude || globalThis.window?.pokeyData ? TRY : globalThis.navigator?.onLine === false || globalThis.navigator?.serviceWorker?.controller ? notHere(what) : TRY);
export const noFlop = (text = NOT_STORED) => Object.assign(new Error(text), { unsolved: true });

/** A place in Study is kept as the choices that lead to it, by number. Are the bets on that way other ones by now? `was` and `now`: the line in words, as `sub` has it. */
export const otherBets = (was, now) => ((f) => f(was) !== f(now))((x) => String(String(x || "").match(/\b(?:bets|to) [\d.]*\d/g)));
