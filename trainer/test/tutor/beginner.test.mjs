// The words of beginner mode (web/js/beginner-words.js). Its simpler sentences claim what those of everybody claim: they are turned back and held
// against the solution by the same rules (plain-claims.mjs), for every choice of clear hands dealt from the app's own flops and charts.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { load, drills as D, model as M, stop } from "./app.mjs";
import { TIPS, judge, seldom, settledPrice, truth } from "./claims.mjs";
import { BANNED, plainPost, plainPre } from "./plain-claims.mjs";
import { preTruth } from "./pre-claims.mjs";
import { seeded } from "./reasons.mjs";
after(stop);
globalThis.pokeyAllSpots = false;

const W = await load("beginner-words.js");
const B = await load("beginner.js");
const { why } = await load("why.js");
const { hint } = await load("hints.js");
await D.flopsIn;

const said = new Set();
const back = (p) => p && { ...p, text: W.turnedBack(W.simply(p.text)), tip: W.turnedBack(W.simply(p.tip)) };
for (const id of ["open", "bb-defend", "vs-cbet"]) test(`${id}: every sentence is true, and a wrong play is called wrong first`, async () => {
  let [n, bad] = [0, 0];
  for (let i = 0; i < 40; i++) {
    seeded(i * 131 + 7);
    const d = await D.drill(id).make({ level: 1, stored: true, clear: B.STEPS[1] });
    await D.rangeEquity(d);
    said.add(W.simply(hint(d)));
    assert.equal(W.turnedBack(W.simply(hint(d))), hint(d));
    const t = d.street ? await truth(d) : await preTruth(d);
    for (const j of d.acts.keys()) {
      const p = why(d, j, { simple: true }).plain;
      assert.ok(p, `${d.key} has words`);
      for (const x of [p.text, p.tip]) said.add(W.simply(x)), assert.equal(W.turnedBack(W.simply(x)), x);
      const text = W.simply(p.text);
      assert.ok(!BANNED.test(text), text);
      const g = M.grade(d, j, { simple: true });
      if (M.counts(g) && g.score < 60) bad++, assert.match(text, /^(Folding|Calling|Raising|Checking|Betting) is (a (small |big )?mistake here|wrong here|(very likely|probably) a mistake here)/, text);
      for (const r of d.street ? plainPost(back(p), t, d, j, { TIPS, judge, seldom, settled: settledPrice }) : plainPre(back(p), t, d, j)) {
        n++;
        assert.ok(r.ok !== false && r.kind !== "unknown", `${r.kind}: ${r.text} (${d.key})`);
      }
    }
  }
  console.log(`# ${id}: ${n} claims checked, ${bad} wrong plays`);
  assert.ok(n > 200 && bad >= 40);
});
test("each simpler phrase stands for one the app really uses, and for nothing else", () => {
  const source = ["plain.js", "hints.js"].map((f) => fs.readFileSync(new URL(`../../web/js/${f}`, import.meta.url), "utf8")).join("\n");
  for (const [x, y] of W.SIMPLER) {
    assert.ok(source.includes(x.replace(/^(one of them|somebody) /, "")) , x);
    assert.ok(!source.includes(y), `${y} would be turned back into something else`);
  }
});
test("words that explain themselves: found once each, meanings without unexplained jargon", () => {
  const words = (t, seen, early) => W.cut(t, seen, early).filter((x) => typeof x !== "string").map((x) => [x.word, x.term.text]);
  assert.deepEqual(words("BTN bets 3 bb and T3o folds. BTN has a gutshot.").map((x) => x[0]), ["BTN", "T3o", "gutshot"]);
  assert.deepEqual(words("You put in 22 bb to win 44.5 bb, 33% or $55.").map((x) => x[0]), [], "amounts are no hands");
  assert.equal(words("KJs")[0][1], "A king and a jack of the same suit. The s is for suited.");
  assert.equal(words("T3o")[0][1], "A ten and a three of different suits. The o is for offsuit.");
  assert.equal(words("66")[0][1], "Two sixes in the hand.");
  assert.equal(words("A8")[0][1], "An ace and an eight.");
  assert.deepEqual(words("Raise or call or fold", new Set(), false), []);
  assert.deepEqual(words("You raise or call or fold", new Set(), true).map((x) => x[0]), ["raise", "call", "fold"]);
  assert.equal(W.cut("CO bets").map((x) => x.word || x).join(""), "CO bets", "no letter is lost");
  for (const t of W.TERMS) assert.ok(t.text.length < 170 && !BANNED.test(t.text) && !/range|equity|\bEV\b|frequency/i.test(t.text), t.term);
  // The explanations themselves only lean on poker words that have one.
  for (const w of ["showdown", "gutshot", "kicker", "bluff", "offsuit", "flush draw"]) assert.ok(W.TERMS.some((t) => t.term === w), w);
  let marked = 0;
  for (const s of said) {
    const l = W.cut(s, new Set(), true);
    assert.equal(l.map((x) => x.word || x).join(""), s);
    marked += l.length > 1;
  }
  assert.ok(said.size > 60 && marked > said.size / 2, `${marked} of ${said.size}`);
});
