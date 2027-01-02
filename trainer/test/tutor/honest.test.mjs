// The tutor is blunt about the play, never about the person, and never surer than the solver: the instructions Claude gets say so everywhere,
// and what the app says without Claude opens with the verdict. What a real model makes of the instructions is not tested here (eval/run.mjs --live).
import "../core/late-on.mjs"; // its subject is graded turns and rivers, also while none are graded
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { app } from "./eval/load.mjs"; // app.js would draw the whole page
const { decision, drills, load, model, stop } = app;
const [H, F, lead, notes, R, { why }] = await Promise.all(["honest.js", "tutor-facts.js", "tutor-lead.js", "coach-notes.js", "tutor-review.js", "why.js"].map(load));
const [Near, card, think, check] = await Promise.all(["close-opens.js", "tutor-spotcard.js", "think.js", "tutor-check.js"].map(load));
after(stop);
/** Of our own charts, which have the say again should TSolver's be taken back. */
const own = (t) => ((globalThis.pokeyTsolver = "off"), t.after(() => delete globalThis.pokeyTsolver));
const C = await load("cards.js");
const at = async (k, c) => { const d = await decision(k, c); await drills.rangeEquity(d); return d; };

test("every talk begins with the rules of honesty", () => {
  const t = F.RULES("live $1/$2");
  assert.ok(t.includes(H.HONEST));
  for (const re of [/Verdict first/, /Call a mistake a mistake/, /"Right\." \(true, and what decides this hand\), "True, but not what matters\.", "Wrong\." or "Can't tell\."/, /A better argument or a fact you did not have changes it: then say that you were wrong/, /A bad play that won is still bad/, /start with the biggest problem/, /small sample or a flat result/, /"Can't tell\." is the verdict/, /never makes an unsure answer sound sure/, /never about the person/]) assert.match(t, re);
  assert.doesNotMatch(t, /kindly|never harsh/);
});

test("no instruction to Claude asks for something nice first, and each request of its own is blunt too", () => {
  const dir = new URL("../../web/js/", import.meta.url);
  const src = (f) => fs.readFileSync(new URL(f, dir), "utf8");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".js"))) assert.doesNotMatch(src(f), /[Nn]ame what went well|What you do well|Went well:|kindly, with the fact|encourag(?:e|ing) the player/, f);
  assert.match(src("coach.js"), /Start with the biggest problem, by what it cost/);
  assert.match(src("tutor-review.js"), /start with the biggest problem: .*No praise and no cushion/);
  assert.match(src("tutor-quiz.js"), /first whether it was right, wrong or, where the grade is uncertain, impossible to tell/);
  assert.match(src("tutor-more.js"), /A mistake is called one/);
  assert.match(src("progress.js"), /starting with the biggest problem and what it costs/);
  assert.match(src("tutor-plan-view.js"), /\$\{BLUNT\}/);
  assert.match(lead.SHORT, /Verdict first, with no cushion.*only for a better argument or a new fact/);
});

test("the request under an answer names the verdict, and leaves an uncertain one open", async () => {
  const note = (d, i) => lead.opening({ decision: d, chosen: i }).note;
  const d = await at("pf|f f f r2.5 f r11", "AhQh");
  assert.match(note(d, 0), /got this wrong\. The first sentence says it outright, as the app does: "Folding is a mistake here\."/);
  const open = await at("pf|f r2.5 f", "7s6s"); // no verdict by the chart: no side is argued for
  assert.match(note(open, 1), /The app gives no grade\. .*Another good chart answers this hand differently.*argue for no side/);
  assert.match(note(await at("pf|f f f", "AhAd"), 1), /got this right: say so in half a sentence, without praise on top/);
  const u = await at("mw|btn-sb-bb-Kd8c5h|0.0.0.1", "Ts8s");
  assert.match(note(u, 1), /are not graded, because the solution is too rough\. .*Do not call the player's choice right or wrong and do not say which choice is better/);
  assert.equal(H.verdict(u, 1), "");
});

test("by TSolver's chart the heading says that it does both, and not that a hand is close: nobody measured that", async () => {
  let [both, one] = [0, 0];
  for (const line of ["f f f", "f f", "f f f r2.5 f", "r2.5 f f f f", "f f r2.5", "f f f r2.5 f r11"]) for (let k = 0; k < 169; k++) {
    const d = await decision(`pf|${line}`, C.names(C.COMBOS[C.classCombos(k)[0]])).catch(() => null);
    for (const i of d?.acts.keys() || []) {
      const g = model.grade(d, i);
      const head = H.headingOf(d, i, g);
      assert.doesNotMatch(head, /close/i, `${line} ${d.hero.cards}`);
      if (head !== "Good, the chart does both") { one++; continue; }
      both++;
      const of = (kind) => d.freq.reduce((s, x, j) => s + (model.kindOf(d.acts[j]) === kind ? x : 0), 0); // an all-in is a raise; in thousandths a hand can add up to 1.001
      const mine = model.kindOf(d.acts[i]);
      assert.ok(g.also && of(mine) >= 0.149 && d.acts.some((a) => model.kindOf(a) !== mine && of(model.kindOf(a)) >= 0.149), `${line} ${d.hero.cards}: ${d.freq}`);
      if (both % 8) continue; // the words of every eighth: they need the other ranges first
      await drills.rangeEquity(d);
      assert.match(why(d, i).plain.text, /^More than one play is right here, so either is fine\./);
    }
  }
  assert.ok(both > 60 && one > 500, `${both} both, ${one} other`);
});

test("the heading says close only where the words do not say that nobody could measure it", async (t) => {
  own(t);
  let [rough, close] = [0, 0];
  for (const line of ["f f f f", "f f f", "f f", "f", "f f f r2.5 f", "f f r2.5 f f", "f r2.5 f f f", "r2.5 f f f f"]) for (let x = 0; x < 13; x++) for (let y = 0; y < 13; y++) {
    const R = "23456789TJQKA";
    const d = await decision(`pf|${line}|100`, x < y ? `${R[y]}h${R[x]}h` : `${R[x]}h${R[y]}d`).catch(() => null);
    for (const i of d?.acts.keys() || []) {
      const g = model.grade(d, i);
      const say = Near.closeness(d, i)?.say || "";
      const head = H.headingOf(d, i, g);
      if (/close/.test(head)) close++, assert.doesNotMatch(say, /Not sure|not sure enough/, `${line} ${d.hero.cards}: ${head}`);
      if (head === "Good, the chart does both") rough++, assert.ok(g.score === 100 && Math.min(d.freq[i], 1 - d.freq[i]) >= 0.15 && /Not sure|not sure enough/.test(say));
    }
  }
  assert.ok(rough > 0 && close > 20, `${rough} rough, ${close} close`);
});

test("without Claude a wrong answer is called wrong first, a right or uncertain one never", async () => {
  let [bad, fine] = [0, 0];
  for (const [k, c] of [["pf|f f f r2.5 f r11", "AhQc"], ["pf|r2.5 f f f f", "Kh7c"], ["pf|f f f", "AhAd"], ["mw|btn-sb-bb-Kd8c5h|0.0.0.1", "Ts8s"], ["btn-bb4-Kd8c5h|0", "AcAh"], ["btn-bb4-Kd8c5h|0.1.1.2s.0.1.1.3h.0.1", "AhKh"]]) {
    const d = await at(k, c);
    for (const i of d.acts.keys()) {
      const text = why(d, i).plain?.text;
      if (!text) continue;
      const g = model.grade(d, i);
      const said = /^(Folding|Checking|Calling|Raising|Betting) is (very likely |probably )?(a (small |big )?mistake|wrong) here/.test(text);
      if (!model.counts(g) || g.score === 100) assert.ok(!said, text), fine++;
      else if (model.kindOf(d.acts[i]) !== model.kindOf(d.acts[model.mainOf(d)])) assert.ok(said, text), bad++;
    }
  }
  assert.ok(bad > 3 && fine > 5, `${bad} wrong, ${fine} not`);
});

test("a whole hand is judged by its decisions, whoever won the pot", () => {
  assert.equal(H.ruling({ bad: 1, judged: 3, lost: 1.25, won: true }), "1 of 3 graded decisions was wrong, and you gave up about 1.25 bb where the cost is known. Winning the pot does not change that.");
  assert.equal(H.ruling({ bad: 0, judged: 3, lost: 0, gone: true }), "No mistakes in 3 graded decisions. Losing the pot does not change that.");
  assert.match(H.ruling({ bad: 0, judged: 0, lost: 0, won: true }), /no verdict on this hand/);
});

test("a short run proves nothing, and says so", () => {
  const e = (i, score) => ({ i, g: { grade: score === 100 ? "best" : "mistake", score, loss: 0 }, d: { acts: [{ t: "f" }, { t: "c" }], freq: [0, 1], toCall: 1, street: 1, drill: "vs-cbet" } });
  const few = notes.review([e(1, 100), e(1, 100), e(1, 100)]);
  assert.deepEqual(few.well, [], "three right answers are no strength");
  assert.match(notes.runFacts([e(1, 100), e(1, 100), e(1, 100)], few)[0].join(" "), /3 graded spots are too few to prove a habit, good or bad/);
  assert.deepEqual(notes.review(Array.from({ length: 12 }, () => e(1, 100))).well, ["Facing bets: 12 of 12 right."]);
  assert.match(R.reviewText({ n: 3, right: 3, lost: 0, worst: [], pattern: null }), /^No mistakes in the 3 decisions of this run\. That is too few to prove/);
});

test("the biggest problem is the one that cost most, not the one with most grade points", () => {
  const e = (acts, freq, i, score, loss) => ({ i, g: { grade: score ? "inaccuracy" : "blunder", score, loss }, d: { acts: acts.map((t) => ({ t })), freq, toCall: acts[0] === "f" ? 3 : 0, street: 2, drill: acts[0] === "f" ? "turn-defence" : "turn-barrel" } });
  const check = (loss) => e(["x", "b"], [0.1, 0.9], 0, 40, loss);
  const run = [check(0.15), check(0.14), e(["f", "c"], [0, 1], 0, 0, 1.26)];
  const r = notes.review(run);
  assert.deepEqual([r.pattern.id, r.pattern.n, r.pattern.lost], ["facing-f", 1, 1.26], "120 points for 0.29 bb against 100 for 1.26 bb");
  assert.match(notes.runFacts(run, r)[0].join(" "), /the pattern that gave up most \(1\.26 bb where the cost is known\)/);
  const none = notes.review([check(null), check(null), e(["f", "c"], [0, 1], 0, 0, null)]);
  assert.equal(none.pattern.id, "first-x", "without a price the grades decide");
});

test("what a run gave up after the flop leaves out the folds before it, which have a price too", () => {
  const e = (street, loss) => ({ i: 0, g: { grade: "blunder", score: 0, loss }, d: { acts: [{ t: "f" }, { t: "r", x: 2.5 }], freq: [0, 1], toCall: 1, street, drill: street ? "vs-cbet" : "open" } });
  const facts = (l) => notes.runFacts(l, notes.review(l))[0][0];
  assert.match(facts([e(0, 9.17), e(1, 0.4), e(3, 0.35)]), /the postflop answers gave up 0\.75 bb in total/);
  assert.doesNotMatch(facts([e(0, 9.17), e(0, null)]), /postflop/, "a run before the flop only");
});

test("a pattern that names a street counts only the spots of that street", () => {
  const e = (street, i, best, size = 5) => ({ i, g: { grade: i === best ? "best" : "mistake", score: i === best ? 100 : 25, loss: 0 }, d: { acts: [{ t: "x" }, { t: "b", to: size }], freq: best ? [0, 1] : [1, 0], toCall: 0, street, drill: "cbet-ip" } });
  const p = notes.review([e(1, 0, 1), e(1, 0, 1), e(1, 1, 1), e(2, 1, 1), e(3, 1, 1), e(3, 0, 0)]).pattern;
  assert.deepEqual([p.text, p.n, p.of], ["checking hands the solver bets on the flop", 2, 3]);
  const all = notes.review([e(1, 0, 1), e(2, 0, 1), e(3, 1, 1)]).pattern;
  assert.deepEqual([all.text, all.n, all.of], ["checking hands the solver bets", 2, 3], "without a street every one of them");
});

test("where the solver itself calls too much, only a wrong call is called wrong outright", async () => {
  // A 3-bet from the small blind (js/seats.js, loosely()).
  for (const c of ["8h8d", "Qc8c", "AhQd"]) {
    const d = await at("pf|f f r2.5 f r11 f", c);
    assert.equal(d.wide, true);
    for (const i of d.acts.keys()) {
      const v = H.verdict(d, i);
      if (v) assert.equal(/probably/.test(v), !(model.kindOf(d.acts[i]) === "call" && model.kindOf(d.acts[model.mainOf(d)]) === "fold"), v);
    }
  }
});

test("the price of a play the solver never makes is said with \"about\", and small is not weighed against ordinary", async () => {
  let [rare, usual] = [0, 0];
  for (const [k, c] of ["AcAh", "Tc9c", "Ac8c", "KhQh", "7h7s", "JhTh"].flatMap((c) => ["|0", "|0.1", "|0.0"].map((l) => ["btn-bb4-Kd8c5h" + l, c]))) {
    const d = await at(k, c).catch(() => null); // not every hand gets everywhere
    if (!d) continue;
    for (const i of d.acts.keys()) {
      const g = model.grade(d, i);
      if (!model.counts(g) || g.score === 100 || !g.loss) continue;
      const own = F.decisionFacts(d, i).find((l) => /The player chose/.test(l));
      if (!/Grade:/.test(own)) continue; // dear and never played: in doubt for another reason
      const none = d.freq[i] < 0.001;
      assert.equal(/giving up about/.test(own), none, own);
      if (none && g.grade !== "blunder") assert.doesNotMatch(lead.opening({ decision: d, chosen: i }).note + H.verdict(d, i), /It costs little|small mistake/);
      none ? rare++ : usual++;
    }
  }
  assert.ok(rare > 1 && usual > 0, `${rare} never played, ${usual} sometimes`);
});

const noted = (d, i) => F.decisionFacts(d, i).join(" ");
/* ---------- opens that were measured to be close ---------- */
const HARD = /\b(?:mistakes?|wrong)\b/i;
/** What is said about a close one may hold "too close to call wrong" and the name of the label, and nothing else of the kind. */
const left = (t) => t.replace(/too close to call wrong|not sure enough to call the \w+ wrong|no proof that a \w+ is wrong here|(?:not measured )?well enough to call (?:it |that )?wrong|not proven wrong|from before that was known|Do not call it wrong|The label (?:on the screen )?(?:is )?(?:Mistake|Inaccuracy)/g, "");

test("a close open is never called a mistake, in no place", async (t) => {
  own(t);
  const { runFacts, review } = notes;
  let n = 0;
  for (const [k, c, i] of [["pf|f f f", "Qc6d", 1], ["pf|f f f", "Jc9d", 0], ["pf|f f", "Qc4d", 1], ["pf|f f", "5c5d", 0], ["pf|f f", "Ah2h", 0], ["pf|", "As2d", 1], ["pf|f f|100|7", "Tc7c", 1], ["pf|f f|100|8", "8c8d", 0]]) {
    const d = await at(k, c);
    const g = model.grade(d, i);
    assert.equal(Near.closeness(d, i)?.v, "close", k + c);
    const label = g.tied === "rough" ? "Not sure" : "Close";
    assert.equal(model.labelOf(g), label);
    n++;
    const v = H.verdict(d, i);
    assert.match(v, label === "Close" ? /next to nothing|^Either way is fine/ : /^Not sure: a |not sure enough to call/);
    const p = why(d, i).plain.text;
    assert.ok(p.startsWith(v), p);
    const a = { ...model.attempt(d, i), t: 1 };
    const e = { d, i, g, a };
    const old = { ...e, g: { grade: "mistake", score: 25, loss: null } }; // answered before such choices went ungraded
    const all = [old, ...Array.from({ length: 5 }, () => ({ ...e, i: 1 - i, g: { grade: "best", score: 100, loss: null } }))];
    const r = review(all);
    const back = R.lookBack([{ ...a, g: "mistake" }]);
    const own = F.decisionFacts(d, i).find((l) => /The player chose/.test(l));
    const said = {
      verdict: v, plain: p, note: lead.opening({ decision: d, chosen: i }).note.match(/The app shows "(?:Close|Not sure)".*?(?:hangs on it|the way it does)\./)[0], facts: own, card: card.costWords(card.unpack(a), i), say: card.spotSay(card.unpack(a), i),
      run: runFacts(all, r)[0].filter((l) => /against the solver/.test(l)).join(" "), text: R.reviewText(back), look: R.reviewFacts(back).filter((l) => !/Biggest/.test(l)).slice(0, 2).join(" "),
      head: ["wrong", "minor", "main"].map((x) => think.headline(x, d, i, {})).join(" ").replace(/your reason is wrong/g, ""), whole: H.ruling({ bad: 0, near: 1, judged: 2, lost: 0 }),
    };
    for (const [where, t] of Object.entries(said)) assert.doesNotMatch(left(t).replace(/^No (?:clear )?mistakes in/, ""), HARD, `${where}: ${t}`);
    assert.deepEqual(back.worst, []);
    assert.equal(check.atOdds(`Your ${i ? "raise" : "fold"} is fine.`, d, i), null);
    assert.equal(check.atOdds(`Your ${i ? "raise" : "fold"} was a mistake.`, d, i), label);
    assert.equal(R.lookBack([a]).n, 0, "a new answer counts for nothing");
    assert.equal(card.gradeOf(card.unpack(a), i).tied, g.tied);
    assert.equal(card.gradeOf(card.unpack({ ...a, g: "mistake" }), i).grade, "mistake", "a stored grade stays");
    assert.doesNotMatch(noted(d, i), /Mistake|Inaccuracy/);
  }
  assert.equal(n, 8);
});

test("by TSolver's chart: what it never plays is a mistake without a price, or a small slip where our own count puts little on it, and what it does both ways is none", async () => {
  const d = await at("pf|f f f", "7c2d");
  assert.equal(H.verdict(d, 1), "Raising is a mistake here.");
  assert.equal(H.verdict(await at("pf|f f f", "AhAd"), 0), "Folding is a mistake here.");
  assert.match(H.verdict(await at("pf|", "Kh7h"), 0), /^Folding is only a small slip here: by our own count it costs about 0\.0\d bb each time\.$/);
  const both = await at("pf|f f f", "9c8d");
  for (const i of [0, 1]) assert.equal(H.verdict(both, i), ""), assert.doesNotMatch([why(both, i).plain.text, lead.opening({ decision: both, chosen: i }).note].join(" ").replace(/Do not call it a mistake/g, ""), /is (?:a |only a )?(?:small |big )?(?:mistake|slip) here/);
});

test("a hand that is clear is graded by what the other play gives up", async (t) => {
  own(t);
  const small = await at("pf|f f", "Kh3h");
  assert.equal(H.verdict(small, 0), "Folding is a small mistake here.");
  assert.match(F.decisionFacts(small, 0).join(" "), /even if a chart shows a fold.* argue for the raise.* giving up about 0\.\d+ bb.*was measured/);
  assert.doesNotMatch(F.decisionFacts(small, 0).join(" "), /solver never/);
  const d = await at("pf|f f f", "7c2d");
  assert.equal(H.verdict(d, 1), "Raising is a mistake here.");
  assert.match(F.decisionFacts(d, 1).join(" "), /Grade: (Mistake|Inaccuracy)/);
  const aces = await at("pf|f f f", "AhAd");
  assert.equal(H.verdict(aces, 0), "Folding is a big mistake here.");
  assert.equal(R.lookBack([{ ...model.attempt(aces, 0), t: 1 }]).worst.length, 1);
  assert.match(R.reviewText(R.lookBack([{ ...model.attempt(aces, 0), t: 1 }])), /^1 of 1 decisions in this run was wrong/);
});

test("in the player's own hands an open is close only at the measured size", async (t) => {
  own(t);
  const [{ judgePreflop }, { preflop }, { cards }] = await Promise.all([load("hhparse.js"), load("engine.js"), import("./app.mjs")]);
  const hand = (to) => ({ n: 6, hero: 4, cards: cards.parse("Qc4d"), stacks: Array(6).fill(100), notes: [], board: [], acts: [{ p: 2, t: "f", s: 0 }, { p: 3, t: "f", s: 0 }, { p: 4, t: "r", to, s: 0 }] });
  const said = async (to) => { const x = await judgePreflop(hand(to), 2, preflop); await drills.rangeEquity(x.decision); return why(x.decision, x.chosen).plain.text; };
  assert.match(await said(2.5), /next to nothing|^Either way is fine/);
  assert.match(await said(3), /^Raising is a mistake here\./);
});

test("a size that is wrong where another would do: both plays in one thought", async () => {
  const d = await at("co-bb4-Qc8c5h|0", "9s9h").catch(() => null) || { street: 1, acts: [{ t: "x" }, { t: "b", to: 2 }, { t: "b", to: 6 }], freq: [0.6, 0.38, 0.02], ev: [1, 0.99, 0.3], pot: 6, toCall: 0, seats: [{ stack: 90, bet: 0 }], hero: { seat: 0, cards: [1, 2] }, view: {} };
  let n = 0;
  for (const i of d.acts.keys()) if (/^This size/.test(H.verdict(d, i))) n++, assert.match(H.verdict(d, i), /^This size is a mistake here\. (A smaller bet|A bigger bet|Another size) is fine, though the solver checks more often\.$/);
  assert.ok(n, "a wrong size");
});
