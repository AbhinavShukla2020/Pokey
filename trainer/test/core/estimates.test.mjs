// A turn or river after a flop that is not stored: the ranges are an estimate, so nothing there is right or wrong, wherever it is shown or
// counted, and what was kept with a mark from before has none when it is read. And a river play that is seldom made and loses little has no grade.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, nested, stopWorkers } from "./shim.mjs";
install({ library: "bare" });
nested.cores = 2;
after(stopWorkers);
const load = (f) => import(new URL(`../../web/js/${f}`, import.meta.url));
const store = await load("store.js");
store.status.state = "local";
await load("drills.js");
const M = await load("model.js");
const { known, short } = await load("hand-results.js");
const { answersOf, grades, waiting } = await load("own-hands.js");
const { HandSolve, handFacts, howSure, howSureAll, unsure, verdict } = await load("hand-solve.js");
const { blank, fromHistory, toHistory } = await load("hand.js");
const { parse } = await load("cards.js");
const { flatten } = await load("leaks.js");
const { hinted, noLonger } = await load("guessed-answers.js");
const bot = await load("playbot.js");
const { decisionFacts } = await load("tutor-facts.js");
const { opening } = await load("tutor-lead.js");

const seats = [{ name: "BB", stack: 80, bet: 0 }, { name: "BTN", stack: 80, bet: 0 }];
const river = (freq, ev, o = {}) => ({ kind: "postflop", drill: "x", key: "river|", title: "BTN vs BB", street: 3, board: parse("Ks8c5h2s7d"), pot: 20, toCall: 0, seats, hero: { seat: 1, cards: parse("AhKd") }, history: [], acts: [{ t: "x" }, { t: "b", to: 6.6 }, { t: "b", to: 15 }], freq, ev, exploit: 0.0001, ...o });

test("an estimate is never graded, whatever the figures say", () => {
  const d = river([0.98, 0.02, 0], [10, 4, 9.9], { hint: true });
  for (const i of [0, 1, 2]) assert.deepEqual([M.grade(d, i).grade, M.grade(d, i).hint, M.grade(d, i).loss], ["unsure", true, null]);
  assert.equal(M.labelOf(M.grade(d, 1)), "Estimate");
  assert.equal(M.grade({ ...d, hint: undefined }, 1).grade, "blunder", "the same figures after a stored flop");
  assert.equal(M.grade({ ...d, hint: undefined, view: { hint: true } }, 1).grade, "unsure", "the solution may say it as well");
  assert.equal(M.attempt(d, 1).g, "unsure");
  assert.equal(flatten([{ start: 1, hands: [M.attempt(d, 1)] }]).length, 0);
  const facts = decisionFacts(d, 1).join(" ");
  assert.match(facts, /ONLY AN ESTIMATE/);
  assert.match(facts, /Do not call the player's choice right or wrong/);
  assert.doesNotMatch(facts, /Grade: |Solver play/);
});

test("a river play that is seldom made and loses under 1.5% has no grade, and of sizes only those on the turn have one", () => {
  const g = (freq, ev, i) => M.grade(river(freq, ev), i);
  assert.equal(g([0.98, 0.02, 0], [10, 9.8, 5], 1).grade, "unsure", "1% behind");
  assert.ok(Math.abs(g([0.98, 0.02, 0], [10, 9.8, 5], 1).near - 0.2) < 1e-9);
  assert.equal(g([0.98, 0.02, 0], [10, 9.99, 5], 1).grade, "unsure", "a tenth of that as well");
  assert.equal(g([0.98, 0.02, 0], [10, 10, 5], 1).thin, true, "level, but made too seldom to be called right on a river (RIVER_RIGHT)");
  assert.equal(g([0.98, 0.02, 0], [10, 7.2, 5], 1).grade, "blunder", "14% behind");
  assert.equal(g([0.8, 0.2, 0], [10, 9.8, 5], 1).thin, true, "one time in five as well");
  assert.equal(g([0.65, 0.35, 0], [10, 9.8, 5], 1).grade, "good", "made often enough");
  const size = g([0.02, 0.98, 0], [9.99, 10, 7.2], 2);
  assert.deepEqual([size.grade, size.under], ["unsure", "bet"], "a bet is right, but this size earns less than a check: not wrong, since river sizes are not graded, and not right");
  assert.equal(M.grade({ ...river([0.02, 0.98, 0], [9.99, 10, 7.2]), street: 2, board: parse("Ks8c5h2s") }, 2).grade, "blunder", "that of a turn bet is");
  assert.equal(M.grade({ ...river([0.98, 0.02, 0], [10, 9.8, 5]), street: 2, board: parse("Ks8c5h2s") }, 1).grade, "unsure", "a turn by the same line");
  assert.equal(M.grade({ ...river([0.98, 0.02, 0], [10, 9, 5]), street: 2, board: parse("Ks8c5h2s") }, 1).grade, "mistake", "over it as before");
});

const line = { n: 6, hero: 5, cards: parse("AhKd"), acts: ["f", "f", "f", "r5", "f", "c", "x", "b6", "c", "x", "x", "x", "b16", "c"] };
const typed = blank({ ...line, board: parse("Ks8c5h2s7d") });
const spot = (at, street, g, o = {}) => ({ at, street, from: "solver", chosen: 1, g, exploit: 0.0001, why: "", said: { text: "You are ahead.", tip: "Bet good hands." }, d: { street, pot: 21.5, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 16 }], freq: [0.97, 0.03], ev: [10, 9] }, ...o });
const mark = (grade, share) => ({ grade, loss: share * 21.5, share, score: M.GRADES[grade].score });
const keep = (id, spots) => {
  const x = toHistory(typed, { id, when: 5 });
  const h = fromHistory(x).hand;
  const doc = { kind: "solved", v: "3|", over: true, of: JSON.stringify([h.n, h.hero, h.cards, h.board, h.acts, h.stacks.map((q) => Math.round(q * 100))]), spots: spots.map(short) };
  store.put("meta", "hs-" + (x.site + x.id).replace(/[^\w-]/g, ""), doc);
  return { x, h, key: x.site + x.id, doc: JSON.stringify(doc) };
};

test("a hand kept with a mark from before shows none and counts nowhere; nothing stored is touched", async () => {
  const k = keep("91", [spot(9, 2, mark("mistake", 0.047)), spot(12, 3, mark("blunder", 0.1))]);
  const l = known(k.h, k.key);
  assert.deepEqual(l.map((y) => y.street), [2, 3]);
  for (const y of l) {
    assert.deepEqual([y.g.grade, y.g.loss, y.said, unsure(y)], ["unsure", null, undefined, true]);
    assert.deepEqual(verdict(y), { text: "Estimate", tone: "" });
    assert.match(howSure(y), /This flop is not in our library, so who holds what is only an estimate\. Read this as a hint, not a verdict\./);
    assert.equal(y.d.freq[0], 0.97, "the figures are still there");
  }
  assert.match(howSureAll(l, k.h), /only an estimate/);
  assert.deepEqual((await answersOf(k.x)).list.filter((a) => a.s), [], "no pattern, no Progress");
  assert.deepEqual((await grades(k.x)).filter((g) => g.street), [], "no badge in the list");
  assert.equal(waiting([k.x]).length, 0, "and it is not worked out again for it");
  assert.equal(JSON.stringify({ ...store.get("meta", "hs-" + k.key.replace(/[^\w-]/g, "")), id: undefined, at: undefined }), JSON.stringify({ ...JSON.parse(k.doc), id: undefined, at: undefined }));
});

test("after a stored flop kept marks stay, but for a river play that is seldom made and lost little", async () => {
  const flop = spot(7, 1, mark("best", 0), { from: "library", chosen: 0 });
  const k = keep("92", [flop, spot(9, 2, mark("mistake", 0.047)), spot(12, 3, mark("inaccuracy", 0.012))]);
  assert.deepEqual(known(k.h, k.key).map((y) => y.g.grade), ["best", "mistake", "unsure"]);
  assert.equal(known(k.h, k.key)[2].said, undefined, "nor the reason why it was wrong");
  const river14 = spot(12, 3, mark("mistake", 0.14));
  river14.d.ev = [10, 7]; // 14% behind by its own figures as well
  const j = keep("93", [flop, river14]);
  assert.deepEqual(known(j.h, j.key).map((y) => y.g.grade), ["best", "mistake"]);
});

test("a typed hand, solved: no verdict where the flop is not stored, one where it is", async () => {
  const run = async (o) => { const s = new HandSolve(blank({ ...line, ...o })); await s.run(); return s; };
  const a = await run({ board: parse("Ks8c5h2s7d") });
  const late = a.spots.filter((x) => x.street > 1);
  assert.deepEqual(late.map((x) => x.state), ["done", "done"], late.map((x) => x.why).join());
  for (const x of late) assert.deepEqual([x.hint, unsure(x), x.g.grade, x.d.view.hint], [true, true, "unsure", true]);
  const told = handFacts(a.hand, a).join(" ");
  assert.match(told, /Do not call the player's choice right or wrong/);
  assert.doesNotMatch(told.slice(told.indexOf(", turn")), /Grade: /);
  // Jh7s4s is stored for this pot in the 605 and in the 606.
  const b = await run({ board: parse("Jh7s4s2c9d"), cards: parse("AhJd"), acts: [...line.acts.slice(0, 3), "r2.5", "f", "c", "x", "b1.81", "c", "x", "x", "x", "b7", "c"] });
  assert.equal(b.spots.find((x) => x.street === 1).from, "library");
  for (const x of b.spots.filter((y) => y.street > 1 && y.state === "done")) assert.ok(!x.hint && !unsure(x), "graded");
  assert.ok(b.spots.some((x) => x.street > 1 && x.state === "done"));
}, { timeout: 120000 });

const old = (o) => ({ t: 1, d: "play", k: "play|Kd8c5h2s", s: 2, c: [51, 46], b: [45, 24, 13, 0], p: "BB", a: 0, acts: ["x", "b4"], f: [2, 98], e: [1, 3], g: "blunder", l: 2, pot: 9, n: "BB vs BTN, raised pot", x: { hand: "h1", line: [], did: "x" }, ...o });
test("answers from the bot table: those from an estimate, and all from before that was noted, count for nothing", () => {
  const known = old({ x: { hand: "h2", did: "x", rg: 1 } });
  const flop = old({ k: "play-btn-bb-Kd8c5h|0", s: 1, off: 0.001, l: 2 });
  assert.deepEqual([old(), known, flop].map(noLonger), [true, false, false]);
  assert.ok(hinted(old()) && !hinted(flop));
  assert.deepEqual(flatten([{ start: 1, hands: [old(), known, flop] }]).map((a) => a.k + a.s).sort(), [flop.k + 1, known.k + 2].sort());
  // Practice, a river from before the line: 1% behind and seldom made. With today's margin noted it keeps what it was given.
  const r = old({ d: "river-bet", k: "btn-bb-Kd8c5h|0.2s.7d", s: 3, l: 0.09, x: undefined, off: 0.0001, g: "inaccuracy" });
  assert.deepEqual([r, { ...r, l: 1.3 }, { ...r, f: [30, 70] }, { ...r, ac: 0.15 }].map(noLonger), [true, false, false, false]);
  assert.deepEqual([{ ...r, s: 2 }, { ...r, s: 2, l: 0.5 }].map(noLonger), [true, false], "a turn too");
});
test("the totals of a table that was cleaned once lose these marks too, and only once", () => {
  const s = [{ start: 1, play: { n: 6, kind: "mix", hands: 5, won: 0, sq: 1, evLost: 3 }, hands: [old(), old({ x: { hand: "h2", did: "x", rg: 1 }, l: 1, g: "mistake" })] }];
  const stats = { hands: 5, won: 0, evLost: 3, graded: 2, mistakes: 2, ungraded: 0, by: { mistake: 1, blunder: 1 }, clean: 1 };
  const now = bot.cleaned(stats, s, { n: 6, kind: "mix" });
  assert.deepEqual([now.graded, now.ungraded, now.evLost, now.mistakes, now.by.blunder, now.by.mistake], [1, 1, 1, 1, 0, 1]);
  assert.equal(bot.cleaned(now, s, { n: 6, kind: "mix" }), now);
});
test("the tutor opens on an estimate without a verdict", () => {
  const d = river([0.98, 0.02, 0], [10, 4, 9.9], { hint: true, eq: null });
  let text = "";
  try { text = opening({ decision: d, chosen: 1 }).note; } catch (e) { assert.fail(e); }
  assert.match(text, /only an estimate/);
  assert.doesNotMatch(text, /got this wrong|got this right/);
});
