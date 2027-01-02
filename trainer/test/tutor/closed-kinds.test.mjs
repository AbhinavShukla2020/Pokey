// Kinds of decisions without grades (kindOff in model.js): nothing that the tutor is given or told there, and none of the app's own words, holds a verdict, a cost or a wrong reason
// for the missing grade. And where a grade holds, nothing got softer. No model is called.
globalThis.pokeyLate = {}; // turns, rivers and the flops after each opener as the page has them
globalThis.pokeyOpeners = {};
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, decision, drills as D, engine, facts as F, load, model as M, stop } from "./app.mjs";
const [{ weigh }, { why }, lead, { sideBySide }, card, T, S, H, { noVerdict }, { reasons }] = await Promise.all(["preflop-why.js", "why.js", "tutor-lead.js", "tutor-choices.js", "tutor-spotcard.js", "trust.js", "study-tutor.js", "honest.js", "reasons.js", "tutor-why.js"].map(load));
after(stop);
await D.flopsIn;

const pre = async (line, hand, players = 6, stack = 100) => {
  const l = line.split(" ").filter(Boolean);
  const pf = await engine.preflop(l, { players, stack });
  return weigh(M.preflopDecision(pf, l, C.parse(hand), { key: M.preKey(l, stack, players), title: "Spot", drill: "x" }), { players, stack });
};
const ids = (await (await load("tree.js")).libraryIndex()).map((x) => x.id);
/** The first stored flop of a pot, with a hand that does not touch its board. */
const flop = (pot, key, hands = ["AsKd", "AhKc", "QsJd", "AdKh"]) => { const id = ids.find((x) => x.startsWith(`${pot}-`)); return decision(`${id}|${key}`, hands.find((h) => [0, 2].every((i) => !id.includes(h.slice(i, i + 2))))); };
const F4 = "btn-bb4-Kd8c5h";
const LATE = T.lateSay;
/** [name, the decision, the app's reason] */
const CLOSED = [
  ["limper", () => pre("c f", "AhTd"), T.SEVERAL_SAY],
  ["caller", () => pre("f r2.5 c f f", "KhQd"), T.SEVERAL_SAY],
  ["small blind first in", () => pre("f f f f", "Jh7d"), T.aloneSay("chart")],
  ["blind against blind", () => pre("f f f f r3 r9", "KhTd"), T.aloneSay("chart")],
  ["another 3-bet", () => pre("f r2.5 f r7.5 f f", "AhJd"), T.aloneSay("three")],
  ["a raise and a 3-bet", () => pre("r2.5 f r7.5", "AhQd"), T.aloneSay("cold")],
  ["a 4-bet", () => pre("f f f r2.5 f r10 r22", "AhQs"), T.aloneSay("four")],
  ["a table of two", () => pre("", "Qh5d", 2), T.aloneSay("two")],
  ["40 bb", () => pre("f f", "KhTd", 6, 40), T.aloneSay("depth")],
  ["one raise, a seat without a call", () => pre("f r2.5", "AcJd"), T.aloneSay("nocall")],
  ["one raise to another size, outside the big blind", () => pre("f f r2", "AcJd"), T.aloneSay("one")],
  ["one raise to another size, in the big blind", () => pre("f f f r3 f", "KhJd"), T.aloneSay("size")],
  ["a raise over 3.5 bb", () => pre("f f f r5 f", "KhJd"), T.aloneSay("big")],
  ["a table of four", () => pre("f", "KhTd", 4), T.aloneSay("few")],
  ["an extra seat at a table of eight", () => pre("", "AhJd", 8), T.aloneSay("early")],
  ["the button against a 3-bet of the big blind", () => pre("f f f r2.5 f r10", "AhQc"), T.aloneSay("three")],
  ["flop after a raise by CO", () => flop("co-bb", "0"), M.SHUT_SAY],
  ["flop after a raise by UTG", () => flop("utg-bb", "0"), M.SHUT_SAY],
  ["turn, first to bet", () => decision(`${F4}|0.1.1.Qs.0`, "AcKc"), LATE(2, false)],
  ["turn, facing a bet", () => decision(`${F4}|0.1.1.2s.0.1`, "8d6d"), LATE(2, true)],
  ["river, first to bet", () => decision(`${F4}|0.0.2s.0.0.Qh`, "AcQc"), LATE(3, false)],
  ["river, facing a bet", () => decision(`${F4}|0.1.1.2s.0.1.1.3h.0.1`, "AhKh"), LATE(3, true)],
];
const VERDICT = /contradicts itself|a clear difference|a real edge|a settled choice|further behind, by|as good as certain|Say that outright|in doubt here|Why fold, then|still normal|either is fine|often close|too close to call wrong|gives up|giving up|This is close|Too close to count|is worth [^ ]+ bb|\bMargin:|is (?:right|wrong|a mistake) here|probably a mistake/i;
/** The facts without the lines that only tell what not to say, or that quote the app. */
const told = (l) => l.filter((t) => !/^(?:NO GRADE|The app told)/.test(t));

for (const [name, make, say] of CLOSED) test(`no grade: ${name}`, async () => {
  const d = await make();
  await D.rangeEquity(d);
  assert.equal(M.kindOff(d), say);
  const best = M.mainOf(d);
  const worst = d.freq.indexOf(Math.min(...d.freq));
  for (const i of new Set([best, worst])) {
    assert.ok(!M.counts(M.grade(d, i)));
    const l = F.decisionFacts(d, i, await F.gather(d, i));
    assert.equal(l.filter((t) => t.startsWith("NO GRADE FOR THIS KIND OF DECISION") && t.includes(say)).length, 1, "says once that there is no grade, with the app's own reason");
    for (const t of told(l)) assert.doesNotMatch(t, VERDICT);
    const open = lead.opening({ kind: "decision", decision: d, chosen: i });
    assert.ok(`${open.note}`.includes(say), "the request for the first explanation knows it");
    assert.doesNotMatch(open.note, /Call it a mistake|name the mistake|in doubt here/i);
    const w = why(d, i);
    const own = [...w.lines, w.plain?.text || ""].join(" ");
    assert.ok(own.includes(say.split(". ").at(-1)), own);
    assert.doesNotMatch(own, VERDICT);
    assert.ok(w.plain.text.length <= 400, `${w.plain.text.length} letters`);
    assert.match(noVerdict(d, i), /This kind of decision has no grade/);
    const q = card.pack(d);
    assert.ok(!M.counts(card.gradeOf(q, i)));
    assert.doesNotMatch(card.costWords(q, i), /own answer|Costs/);
  }
  if (d.toCall > 0 && d.acts.some((a) => a.t === "f") && !d.meet.first) assert.match(why(d, best).plain.text, /You put in .* so you need to win .*, whatever they hold\./);
  if (best !== worst) {
    const both = JSON.stringify(await sideBySide(d, best, worst));
    assert.ok(both.includes("Neither of the two is called right or wrong"), both.slice(0, 900));
    assert.doesNotMatch(both, /own answer is in doubt/);
  }
  assert.match(why(d, best).tip, /no rule in it/);
  for (const t of reasons(d)?.lines || []) assert.doesNotMatch(t, VERDICT);
});

test("by our own charts a single hand whose checks disagree has no grade, and says so", async (t) => {
  globalThis.pokeyTsolver = "off"; // by our own charts, whose checks this is about
  t.after(() => delete globalThis.pokeyTsolver);
  const d = await pre("f f", "3h3d");
  await D.rangeEquity(d);
  assert.equal(M.kindOff(d), T.aloneSay("apart"));
  assert.ok(d.acts.every((_, i) => !M.counts(M.grade(d, i))));
  assert.match(why(d, 0).plain.text, /nothing is graded here/);
});
test("by TSolver's chart no lookup of a hand that it grades says that there is none", async () => {
  const look = F.toolsFor({ kind: "topic" }).find((x) => x.name === "preflop_lookup");
  const ask = (line, more = {}) => look.execute({ line, hand: "AQs", players: 6, ...more });
  for (const line of ["", "f f", "f f f r2.5 f", "f f r2.5", "f f f r2.5 f r11"]) assert.equal((await ask(line)).not_graded, undefined, line || "first in");
  for (const line of ["c c c", "f f f f", "f r2.5", "f f r2", "r2.5 f r8.5", "f f f r2.5 f r11 r24"]) assert.match((await ask(line)).not_graded, /^Not graded: /, line);
});
test("every lookup at such a decision says what may be made of it, and one at a graded decision does not", async (t) => {
  globalThis.pokeyTsolver = "off"; // by our own charts, whose checks this is about
  t.after(() => delete globalThis.pokeyTsolver);
  const at = async (d) => {
    const t = F.toolsFor({ kind: "decision", decision: d, chosen: 0 }).find((x) => x.name === "hand_at_this_spot");
    return t.execute({ hand: d.street ? "KhQh" : "AKo" });
  }; // AKo and, below, AQs are in no list of apart.js, so they keep their grade
  assert.match((await at(await pre("c f", "AhTd"))).not_graded, /^Not graded: With a limper/);
  assert.match((await at(await decision(`${F4}|0.1.1.Qs.0`, "AcKc"))).not_graded, /^Not graded: Our grades for turns/);
  assert.equal((await at(await pre("f f", "Kh8d"))).not_graded, undefined);
  const other = F.toolsFor({ kind: "decision", decision: await pre("f f", "Kh8d"), chosen: 0 }).find((x) => x.name === "hand_at_this_spot");
  assert.match((await other.execute({ hand: "33" })).not_graded, /With this hand in this spot/, "a single hand without a grade in a spot that has them");
  const look = F.toolsFor({ kind: "topic" }).find((x) => x.name === "preflop_lookup");
  const ask = (line, more = {}) => look.execute({ line, hand: "AQs", players: 6, ...more });
  for (const line of ["c c c", "f f f f", "f r2.5 f r7.5 f f", "r2.5 f r7.5", "f f f r2.5 f r10 r22"]) assert.match((await ask(line)).not_graded, /^Not graded: /, line);
  assert.match((await ask("f f", { stack: 40 })).not_graded, /stacks much shorter or deeper/);
  for (const line of ["", "f f", "f f f r2.5 f"]) assert.equal((await ask(line)).not_graded, undefined, line || "first in");
  // A hand that was measured by itself and is left out (apart.js): no grade in a question without a hand on the table either, and no word of a play to learn.
  for (const [line, hand] of [["f f", "A9o"], ["", "KJs"], ["f f", "33"], ["f f f r2.5 f", "J7s"]]) {
    const r = await ask(line, { hand });
    assert.match(r.not_graded, /^Not graded: With this hand in this spot/, `${line} ${hand}`);
    assert.match(r.hand.checked, /which of the two is better is not known\.$/, `${line} ${hand}`);
    assert.doesNotMatch(r.hand.checked, /play to learn|clearly|probably/, `${line} ${hand}`);
  }
});

test("the standing rules put the missing grade before verdict, cost and the idea for the table", () => {
  assert.match(H.HONEST, /no verdict to give where the facts say that this kind of decision has no grade/);
  assert.match(F.OFF_RULE, /Do not call any play here right, wrong/);
  assert.match(F.OFF_RULE, /the price/);
  assert.match(F.RULES(""), /call no size a mistake/);
});

test("where a grade holds nothing got softer", async () => {
  const d = await pre("f f f r2.5 f", "Qh4d");
  await D.rangeEquity(d);
  const call = d.acts.findIndex((a) => a.t === "c");
  const l = F.decisionFacts(d, call, await F.gather(d, call));
  assert.equal(M.kindOff(d), "");
  assert.ok(l.some((t) => /a settled choice/.test(t)) && !l.some((t) => /NO GRADE/.test(t)));
  assert.match(why(d, call).plain.text, /mistake/);
  const was = globalThis.pokeyLate;
  globalThis.pokeyLate = "on"; // the same river with its grades
  try {
    const r = await decision(`${F4}|0.1.1.2s.0.1.1.3h.0.1`, "AhKh");
    await D.rangeEquity(r);
    const fold = r.acts.findIndex((a) => a.t === "f");
    const k = F.decisionFacts(r, fold, await F.gather(r, fold));
    assert.ok(k.some((t) => /^Margin: .*(clear|edge)/.test(t)), k.join("\n"));
    assert.ok(M.grade(r, fold).loss > 1 && M.grade(r, fold).score < 60);
  } finally { globalThis.pokeyLate = was; }
});

test("a note made of answers that have lost their grade is not told to the tutor any more", async () => {
  const N = await load("coach-notes.js");
  const hands = (k) => Array.from({ length: 6 }, (_, i) => ({ t: 1000 + i, k, d: "x", s: 0, c: [i, 50], b: [], p: "BB", acts: ["f", "c", "r12"], f: [100, 0, 0], a: 1, g: "blunder", l: 1, pot: 6.5, n: "x" }));
  const note = { id: "pre-c", t: 2000, text: "Calling before the flop where the solver folds or raises: 6 of 20", drill: "x" };
  assert.ok(N.restsOnOdd(note, [{ start: 1, hands: hands("pf|f r2.5 c f f") }]), "with a caller nothing is graded");
  assert.ok(!N.restsOnOdd(note, [{ start: 1, hands: hands("pf|f f f r2.5 f") }]), "against one raise it stands");
});

test("a play that our chart does not make and nothing shows to be wrong: the words say that first, then what speaks for the chart's play", async (t) => {
  globalThis.pokeyTsolver = "off"; // by our own charts, whose checks this is about
  t.after(() => delete globalThis.pokeyTsolver);
  const d = await pre("f f f r2.5 f", "9s7c");
  await D.rangeEquity(d);
  const [fold, call] = ["f", "c"].map((t) => d.acts.findIndex((a) => a.t === t));
  assert.ok(M.grade(d, call).unplayed && M.counts(M.grade(d, fold)));
  assert.match(why(d, call).plain.text, /^Not sure: our chart hardly ever calls this hand here, but nothing shows that it is wrong, so it does not count\./);
  assert.ok(why(d, call).plain.text.length <= 400);
  assert.doesNotMatch(why(d, fold).plain.text, /^Not sure/);
});
