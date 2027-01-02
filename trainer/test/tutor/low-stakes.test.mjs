// "At low stakes" (web/js/low-stakes.js): every rule on facts made for it, and over dealt spots that it never touches the grade, never
// excuses a mistake it does not point to, and never says the opposite of the solver's reason. How often the rules point the right way is
// measured by low-measure.mjs and stands in LOW-STAKES.md.
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
process.env.FLOPS ??= fileURLToPath(new URL("./claims/", import.meta.url));
const { load, model, stop } = await import("./app.mjs");
const { deal } = await import("./reasons.mjs");
const low = await load("low-stakes.js");
const { why } = await load("why.js");
const R = await load("reasons.js");
const { setSetting } = await load("settings.js");
const { gather } = await load("tutor-facts.js");
after(stop);

// Dealt before the first test: node:test takes the file for finished where it has to wait between two.
const dealt = [];
for await (const { d } of deal(+process.env.PER || 2, +process.env.SEED || 31)) { await low.meetLow(d); dealt.push(d); }

const a = (k, size = 0) => ({ k, size });
const bet = (i, size, wide, more) => ({ i, size, aim: "value", beats: wide, wide, wideEq: wide, pairs: true, ...more });
const post = (more) => ({ street: 3, group: 2, draw: "", main: 0, facing: false, raised: false, beats: 0.5, mix: [1, 1, 1], ev: [1, 1, 1], acts: [a("check"), a("raise", 0.33), a("raise", 0.75)], own: "your top pair", bets: [null, null, null], ...more });
const face = (more) => post({ facing: true, pot: 10, ev: [0, 0.1, 0], size: 1, need: 0.33, beats2: 0.2, equity2: 0.2, acts: [a("fold"), a("call"), a("raise", 3)], main: 1, ...more });
const pre = (more) => ({ street: 0, hand: "K9o", live: true, big: true, first: false, ups: 0, limps: false, need: 0.35, called: 0.4, main: 1, acts: [a("fold"), a("raise")], freq: [0, 1], play: null, tight: null, light: false, ...more });
const three = { acts: [a("fold"), a("call"), a("raise")], freq: [0, 0, 1], main: 2, ups: 1 };
const crowd = (more) => ({ multi: true, street: 2, foes: 3, ahead: 0.7, main: 1, facing: false, pot: 10, size: 0, acts: [a("check"), a("raise")], freq: [0, 1], ev: [1, 2], worse: 0.7, better: 0.3, own: "your set", ...more });
const RULES = [
  ["bigger", post({ main: 1, bets: [null, bet(1, 0.33, 0.8), bet(2, 0.75, 0.7)] }), 2, /^Bet bigger/],
  ["value", post({ main: 2, bets: [null, bet(1, 0.33, 0.8), bet(2, 0.75, 0.7)] }), 2, /^The same play, and it earns more/],
  ["thin", post({ bets: [null, bet(1, 0.33, 0.7), bet(2, 0.75, 0.5)] }), 1, /for value/],
  ["bluff", post({ main: 2, pot: 20, bets: [null, null, bet(2, 0.75, 0, { aim: "bluff" })] }), 0, /give up.*tight player/],
  ["no bluff", post({ beats: 0.1, bets: [null, null, bet(2, 0.75, 0, { aim: "bluff" })] }), 0, /^The same play, for one more reason/],
  ["raise", face({ group: 6, beats2: 0.9, equity2: 0.9, bets: [null, null, bet(2, 3, 0.8)] }), 2, /^Raise your/],
  ["bluff raise", face({ main: 2, ev: [0, -1, 0.5], bets: [null, null, bet(2, 3, 0, { aim: "bluff" })] }), 0, /^Fold/],
  ["fold to a big bet", face(), 0, /^Fold more often. A big river bet is rarely/],
  ["fold to a raise", face({ raised: true, street: 1, size: 0.4 }), 0, /^Fold more often. A raise on the flop/],
  ["call", face({ equity2: 0.6 }), 1, /But with your [a-z ]+ you still win often enough\./],
  ["fold", face({ main: 0, equity: 0.3 }), 0, /^An even clearer fold/],
  ["fold to a reraiser", face({ street: 1, size: 0.33, tight: 0.25 }), 0, /^Fold your top pair against anybody who seldom reraises/],
  ["fold to a reraiser", face({ street: 1, size: 0.33, tight: 0.25, main: 0, equity: 0.35 }), 0, /^An even clearer fold/],
  ["call a reraiser", face({ street: 1, size: 0.33, tight: 0.5 }), 1, /you still win often enough for this price\./],
  ["raise limpers", pre({ limps: true, called: 0.6 }), 1, /^Raise bigger/],
  ["open less", pre({ first: true, light: true, live: false }), 0, /^With loose callers behind, fold K9o/],
  ["open bigger", pre({ first: true, hand: "AKs" }), 1, /^Raise bigger with AKs, not with more hands/],
  ["defend less", pre({ ...three, freq: [0, 1, 0], main: 1, play: 0.1 }), 0, /^Fold K9o to a bigger raise/],
  ["reraise bigger", pre({ ...three, called: 0.6 }), 2, /^Raise bigger/],
  ["light reraise", pre({ ...three, called: 0.35 }), 0, /^Fold/],
  ["fold to a reraise", pre({ ...three, freq: [0, 1, 0], main: 1, ups: 2, tight: 0.25 }), 0, /^Fold K9o against anybody who seldom/],
  ["fold", pre({ ...three, freq: [1, 0, 0], main: 0, ups: 2, tight: 0.25 }), 0, /^An even clearer fold/],
  ["crowd value", crowd(), 1, /^Bet bigger/],
  ["crowd bluff", crowd({ ahead: 0.2, worse: 0.2, better: 0.8, ev: [1, 1.5] }), 0, /^Check/],
  ["crowd check", crowd({ street: 3, main: 0, ahead: 0.1, freq: [1, 0], ev: [1, 0.5], worse: null, better: null }), 0, /^Even more of a check/],
  ["crowd fold", crowd({ facing: true, size: 0.8, acts: [a("fold"), a("call")], ev: [0, 0.2], worse: null }), 0, /^Fold more often/],
];
test("with three of a kind on the board a bluff raise is not said to meet somebody who holds a pair", () => {
  const f = { main: 2, ev: [0, -1, 0.5], bets: [null, null, bet(2, 3, 0, { aim: "bluff" })] };
  assert.match(low.adviceOf(face(f)).say, /do not fold a pair/);
  assert.match(low.adviceOf(face({ ...f, trips: true })).say, /often call anyway/);
});

test("a fold that loses to the bluffs as well gets no word about bluffs, and a call is called closer only where it is", () => {
  assert.equal(low.adviceOf(face({ main: 0, equity: 0.2 })), null);
  assert.equal(low.adviceOf(face({ street: 1, size: 0.33, tight: 0.25, main: 0, equity: 0.25 }))?.rule === "fold to a reraiser", false);
  assert.match(low.adviceOf(face({ equity: 0.65, equity2: 0.6 })).say, /^Still a call, but a closer one\./);
  assert.match(low.adviceOf(face({ equity: 0.6, equity2: 0.6 })).say, /^Still a call\. /);
});
test("a tight reraiser changes nothing for draws, strong hands, clear calls and hands near the price", () => {
  const f = { street: 1, size: 0.33, tight: 0.25 };
  for (const more of [{ draw: "flush draw" }, { group: 6 }, { ev: [0, 2, 0] }, { tight: 0.31 }]) assert.notEqual(low.adviceOf(face({ ...f, ...more }))?.rule, "fold to a reraiser");
});

test("a thin river bet comes with what to do when it is raised, only where that changes something", () => {
  const up = { up: 0.1, upEq: 0.35, upEq2: 0.1 };
  const then = (f) => low.adviceOf(f)?.then || "";
  assert.match(then(post({ bets: [null, bet(1, 0.33, 0.7, up), null] })), /^If they raise, fold: a river raise here is rarely a bluff\.$/);
  assert.match(then(post({ main: 2, bets: [null, null, bet(2, 0.75, 0.75, up)] })), /^If they raise, fold/);
  for (const more of [{ ...up, upEq: 0.1 }, { ...up, upEq2: 0.3 }, { ...up, up: 0.01 }, { up: 0.1, upEq: 0.35, upEq2: null }]) assert.equal(then(post({ bets: [null, bet(1, 0.33, 0.7, more), null] })), "");
  assert.equal(then(post({ street: 2, bets: [null, bet(1, 0.33, 0.7, up), null] })), "", "before the river a raise can still be answered by a better hand");
  assert.equal(then(post({ group: 6, bets: [null, bet(1, 0.33, 0.7, up), null] })), "");
});
for (const [rule, f, to, words] of RULES) test(`the rule "${rule}"${f.street ? "" : " before the flop"}`, () => {
  const x = low.adviceOf(f);
  assert.deepEqual([x?.rule, x?.to], [rule, to]);
  assert.match([x.say, x.but].join(" "), words);
  assert.ok(x.because.length && x.because.every((k) => low.PLAYERS[k]));
});
test("no word about bigger opens where the player has not said that people open bigger", () => {
  for (const f of [pre({ first: true, hand: "AKs", big: false }), pre({ ...three, freq: [0, 1, 0], main: 1, play: 0.1, big: false })]) assert.doesNotMatch(low.adviceOf(f)?.text || "", /bigger/);
});
test("no word where the hand gives no ground for one", () => {
  for (const f of [null, face({ size: 0.33 }), face({ ev: [0, 3, 0] }), post({ main: 2, pot: 20, ev: [0, 5, 9], bets: [null, null, bet(2, 0.75, 0, { aim: "bluff" })] }), pre({ ...three, freq: [0, 1, 0], main: 1, ups: 2, tight: 0.25, hand: "TT" }), post({ street: 2, main: 1, bets: [null, bet(1, 0.5, 0.1, { aim: "bluff" }), null] }), face({ equity2: 0.36 }), pre({ first: true, live: false, big: false, hand: "AA" }), pre({ first: true, called: 0.7 }), post({ main: 1, mix: [1, 1, 0], bets: [null, bet(1, 0.33, 0.5, { aim: "none" }), bet(2, 0.75, 0.9)] })]) assert.equal(low.adviceOf(f), null, JSON.stringify(f));
});
test("every rule and assumption stands in the note", () => {
  const note = fs.readFileSync(new URL("../../LOW-STAKES.md", import.meta.url), "utf8");
  for (const [rule] of RULES) assert.ok(note.includes(`\`${rule}\``), rule);
  for (const k of Object.keys(low.PLAYERS)) assert.ok(note.includes(`\`${k}\``), k);
});

test("over dealt spots: nothing contradicts the grade or the solver's reason, and nothing is given as a fact", () => {
  let n = 0;
  for (const d of dealt) d.acts.forEach((_, i) => {
    const was = JSON.stringify([model.grade(d, i), d.freq, d.ev]);
    const x = low.lowStakes(d, i);
    assert.equal(JSON.stringify([model.grade(d, i), d.freq, d.ev]), was, "the grade stays");
    if (!x) return;
    n++;
    const at = `${d.title} ${d.hero.cards} ${d.board}: ${x.text}`;
    const g = model.grade(d, i);
    const k = model.kindOf(d.acts[i]);
    assert.ok(!d.proxy && !model.doubtful(d, i), at);
    assert.match(x.text, /often|usual|rarely|seldom|mostly|too much/i, at);
    assert.doesNotMatch(x.text, /[—–]|\d ?%|undefined|NaN|solver (?:is|was) wrong/, at);
    assert.ok(x.text.length < 230, at);
    if (x.same) assert.match(x.text, /^(?:The same play, (?:and it earns more|for one more reason)|An even clearer fold|Still a call(?:, but a closer one)?|Even more of a check|Here it does matter: (?:bet|check|call|fold|raise))\./, at);
    // "It does matter" is for two plays that are worth about the same to the solver.
    if (/^Here it does matter/.test(x.text)) assert.ok(d.acts.some((a, j) => model.kindOf(a) !== model.kindOf(d.acts[model.mainOf(d)]) && d.ev[model.mainOf(d)] - d.ev[j] < 0.0101 * d.pot), at);
    // "Fine" only for a wrong play, always with the word that it is wrong first.
    if (/\bfine\b/.test(x.text)) assert.ok(model.counts(g) && g.score < 100 && /^\w+(?: this big)? is (?:probably )?wrong against good players, but fine/.test(x.text), at);
    // A wrong play that the advice asks for must not be told so without the word "wrong".
    if (model.counts(g) && g.score < 100 && k === "fold" && /^Fold/.test(x.text)) assert.match(x.text, /wrong/, at);
    const lead = why(d, model.mainOf(d)).lines.join(" ");
    if (["bluff", "bluff raise"].includes(x.rule)) assert.doesNotMatch(lead, /bet here is for value|raise is for value/, at);
    if (["value", "bigger"].includes(x.rule)) assert.doesNotMatch(lead, /is a bluff\b/, at);
  });
  assert.ok(n > 20, `${n} answers with a word`);
});
test("a bluff excused by nobody: a reason about the players is true for them and never the solver's", () => {
  let n = 0;
  for (const d of dealt) d.acts.forEach((_, i) => {
    assert.ok(!R.offered(d, i).some((x) => /^pool-/.test(x.id)), "never offered");
    for (const id of ["pool-calls", "pool-bluffs"]) {
      assert.ok(R.catalogue(d, i).includes(id));
      const x = R.judge(d, i, id);
      if (x.v === "unknown") continue;
      n++;
      assert.equal(x.v, "minor");
      assert.match(x.say, /often true at low stakes, but /);
      if (id === "pool-calls" && d.meet?.bets?.[i]?.aim === "bluff") assert.match(x.say, /speaks against this bluff/);
    }
  });
  assert.ok(n > 50);
});
test("Claude is told the same, as a judgement, and nothing of it when it is hidden", async () => {
  const d = dealt.find((x) => low.lowStakes(x, model.mainOf(x)));
  const i = model.mainOf(d);
  const told = () => gather(d, i).then((l) => l.filter((x) => /^At low stakes/.test(x)));
  const [line] = await told();
  assert.match(line, /not a solver result/);
  assert.ok(line.includes(low.lowStakes(d, i).text));
  setSetting("lowStakes", false);
  assert.deepEqual(await told(), []);
  setSetting("lowStakes", true);
});
