// Clearly more equity than the price asks for, and folding is still a normal answer: a learner will ask why anybody folds then.
// Wherever the app sets the two figures side by side it has to say it, before and after the flop, in the walk, the coach, the
// two actions side by side and the facts Claude gets. What it says is checked by pre-rules.mjs and claims.mjs.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

process.env.FLOPS = fileURLToPath(new URL("./claims/", import.meta.url));
const { sample, show } = await import("./claims.mjs");
const { preSample, showPre } = await import("./pre-claims.mjs");
const { decision, drills, load, model, stop } = await import("./app.mjs");
const { why } = await load("why.js");
const { firstLines, foldsAnyway, notAllWon } = await load("realise.js");
const { sideBySide } = await load("tutor-choices.js");
const { reasons } = await load("tutor-why.js");
const { pack, roughLine } = await load("tutor-spotcard.js");
after(stop);

/** Equity beside the price, in one line. */
const FIGURES = /equity.*(?:price asks|call needs)|(?:price asks|call needs).*(?:equity|win)|win .*price asks/;
const TOLD = /[Ee]quity is not all won|more bets are coming|with betting still to come|later bets counted|bets still to come take away|played to the end a call loses/;
const NAKED = /^(?:Compare (?:your equity|how often)|A call does not have to win)/;

/** Its own reading of the spot, not the app's: more equity than the price, folding normal, and betting can go on after a call. */
const trap = (d, equity, need) => {
  const f = d.acts.findIndex((a) => a.t === "f");
  const left = d.seats[d.hero.seat].stack - d.toCall;
  return f >= 0 && d.toCall > 0 && d.street < 3 && equity > need + 0.055 && d.freq[f] > 0.105 && left > 0.02 && d.seats.some((s, i) => i !== d.hero.seat && !s.folded && s.stack > 0.02);
};
function check(d, name) {
  for (const i of d.acts.keys()) {
    const { lines, tip } = why(d, i);
    assert.ok(lines.length <= 4, name);
    if (!lines.some((t) => FIGURES.test(t))) continue;
    assert.match(lines.join(" "), TOLD, name);
    // A card shows the first lines only: the reason has to be among them.
    if (firstLines(lines).some((t) => FIGURES.test(t))) assert.match(firstLines(lines).join(" "), TOLD, name);
    if (/equity is not all won/i.test(lines.join(" "))) assert.doesNotMatch(tip, NAKED, name);
  }
}

test("before the flop: more equity than the price never stands alone where folding is normal", async () => {
  let [n, both, facts] = [0, 0, 0];
  const kinds = new Set();
  for await (const { spot, d } of preSample({ tables: [6, 8], lines: 2, hands: 4, seed: 11 })) {
    await drills.rangeEquity(d);
    const equity = d.eq?.hand ?? d.meet?.equity ?? null;
    if (equity === null || !(d.toCall > 0) || !trap(d, equity, model.price(d).need)) continue;
    n++, kinds.add(spot);
    check(d, showPre(d));
    const [f, c] = ["f", "c"].map((k) => d.acts.findIndex((a) => a.t === k));
    const s = await sideBySide(d, f, c);
    // Where the two rows stand below each other, the reason stands with them.
    if (s.rows.filter((r) => /^Equity/.test(r.label ?? r[0])).length > 1) both++, assert.match(s.reason, /quity is not all won/, showPre(d));
    const told = (await reasons(d)).lines.join(" ");
    // First in there is no range to have equity against, so Claude gets no such pair of figures.
    if (d.eq?.hand != null) facts++, assert.match(told, /Never say that the price makes it a call/, showPre(d));
  }
  assert.ok(n > 15 && both > 5 && facts > 10 && kinds.size > 2, `${n} of them, ${both} side by side, in ${[...kinds]}`);
});

test("after the flop: the same, with what a call really gets back", async () => {
  let n = 0;
  for await (const { d, t } of sample(process.env.FLOPS, 2)) {
    if (!d.toCall || !trap(d, t.equity, t.need) || !(t.call?.kept < t.equity - 0.03)) continue;
    n++;
    check(d, show(d));
  }
  assert.ok(n > 0, "none came up");
});

test("nothing of the kind where a call really is only a matter of the price", async () => {
  const d = await decision("pf|f f f r2.5 f", "AhAd");
  await drills.rangeEquity(d);
  assert.equal(notAllWon(d), "", "aces never fold");
  // All-in: nothing is left to bet, so equity is all won.
  const all = { ...d, seats: d.seats.map((s) => ({ ...s, stack: s.folded ? s.stack : d.toCall })), freq: d.freq.map((_, i) => (d.acts[i].t === "f" ? 1 : 0)), eq: { hand: 0.6 } };
  assert.equal(foldsAnyway(all), null);
});

test("the step from the picture: A6s in the small blind against a 3-bet", async (t) => {
  globalThis.pokeyTsolver = "off"; // by our own charts, whose measurements this is about
  t.after(() => delete globalThis.pokeyTsolver);
  const d = await decision("pf|f f f f r3 r9", "Ah6h");
  await drills.rangeEquity(d);
  const { need } = model.price(d);
  assert.ok(d.eq.hand > need + 0.1 && d.freq[0] > 0.2);
  const { lines, tip } = why(d, 0);
  assert.match(firstLines(lines).join(" "), /quity is not all won.*you act first after the flop, more bets follow, and you often have to give up/i);
  assert.doesNotMatch(tip, NAKED);
  // And the pot says that it is rough, above the solver's shares and not only under the reasons.
  const { readFile } = await import("node:fs/promises");
  const walk = await readFile(new URL("../../web/js/tutor-walk.js", import.meta.url), "utf8");
  assert.ok(walk.indexOf("rough: roughLine(q)") > 0, "the walk puts it first");
  const { exactWords } = await load("tutor-spotcard.js");
  assert.match(exactWords(pack(d)), /Blind against blind before the flop, our charts are only a rough guide/);
  assert.equal(typeof roughLine, "function");
});
