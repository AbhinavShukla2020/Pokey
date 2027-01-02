// Where the app is in doubt about its own answer, the words say so and the grade says nothing else. This holds the two against
// each other for every action of many decisions, and follows an uncertain answer through everything that counts answers.
import "../core/late-on.mjs"; // the closed parts too: words and grade have to agree there as well
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("./claims/", import.meta.url));
process.env.FLOPS = dir;
const { cards: C, decision, drills, engine, load, model: M, stop } = await import("./app.mjs");
const { dice, preSample, showPre, valued } = await import("./pre-claims.mjs");
const { sample, show } = await import("./claims.mjs");
const { why } = await load("why.js");
const { weigh } = await load("preflop-why.js");
const leaks = await load("leaks.js");
const notes = await load("coach-notes.js");
const bot = await load("playbot.js");
const card = await load("tutor-spotcard.js");
after(stop);

const doubts = (d, i) => /take (?:this answer|it) as uncertain/i.test(why(d, i).lines.join(" "));
const compare = (d, bad, say) => {
  let n = 0;
  for (const i of d.acts.keys()) {
    const [text, g] = [doubts(d, i), M.grade(d, i)];
    // Behind by less than the solution can be off: the words name the lean and how far it goes, and an answer is never wrong for it.
    // Between two sizes of a bet only the grade says so (unsureSay): the reasons are about betting as such.
    if (g.near !== undefined && M.kindOf(d.acts[i]) !== M.kindOf(d.acts[M.mainOf(d)]) && !(g.ranges === "late" && (d.ev[M.mainOf(d)] - d.ev[i]) / Math.max(1, d.toCall > 0 ? M.price(d).win : d.pot) >= M.margin(d) ? /Other ranges or more bet sizes could change that/ : g.ranges === "lead" ? /A different answer by the other player could change that/ : g.ranges === true ? /Other good preflop ranges could change that/ : /less than this solution can be off/).test(why(d, i).lines[0])) bad.push(`no lean named (${g.near}): ${why(d, i).lines[0]}\n${say(d)}`);
    // Our own count has the other play ahead: the line under the grade says which (unsureSay), and the long answer that it is uncertain (why.js).
    if (g.behind) {
      if (!text || !M.unsureSay(g).includes(`a ${g.behind} ahead`)) bad.push(`behind by our own count, and not said: ${M.unsureSay(g)}\n${say(d)}`);
      continue;
    }
    // Too close to call is no doubt about the chart: the first words say it, and only where the hand is on the measured list.
    if (g.tied) {
      if (!/^We have not checked a 4-bet here|^(Calling|Folding) is right here\. (?:Nothing shows that a 3-bet is worse|How a 3-bet compares is not known well enough|How a 4-bet compares is not known), so it does not count\.|^(Calling|Folding) is too close to call wrong here|^Our chart mostly 4-bets this hand, but we have not checked that|^Calling is probably a little better here, but folding is too close|^(Raising|Folding) is probably a little better here|^Either way is fine here|^This one is close|^Not sure: a (?:call|fold|raise) is the|^How good a 3-bet is here is not known|^A 3-bet may be fine here too|^A 3-bet probably earns less here|^The (raise|fold) is the play to learn here|^A (?:call|fold|raise) is the usual play on our chart, but our own count puts a|^Our own count puts a (?:call|fold|raise) ahead here/.test(why(d, i).plain?.text || "") || text) bad.push(`close, and not said: ${say(d)}`);
      continue;
    }
    // The price can settle call against fold on a line the solver seldom takes, and leave only the raise open: that is what is said then.
    if (M.byPrice(d) && g.grade === "unsure") {
      if (text || !/Whether a raise does better still is not known\.$/.test(why(d, i).lines[0]) || !/^Calling is better than folding here, that much is sure\. Whether a raise does better still, we cannot say\.|^Folding is better than calling/.test(why(d, i).plain.text)) bad.push(`raise left open, and not said: ${say(d)}`);
      continue;
    }
    // A river play that is made too seldom to be called right (`thin`): the words say that, and are no doubt about the solution.
    if (g.thin) {
      if (text || !/only now and then with this hand/.test(why(d, i).plain.text)) bad.push(`made too seldom to be called right, and not said: ${why(d, i).lines[0]} / ${why(d, i).plain.text}\n${say(d)}`);
      continue;
    }
    // The play is right and only its size is open: the first words are about the play, and the plain ones say what is open.
    if (g.anySize || g.under) {
      if (text || !/Which size is best cannot be told here|smaller sizes is best cannot be told|cannot tell well enough which size is right/.test(why(d, i).plain.text)) bad.push(`size left open, and not said: ${why(d, i).plain.text}\n${say(d)}`);
      continue;
    }
    // Several solutions have to agree here and do not (3-bet and 4-bet pots): the grade says so, and the words have to as well.
    if (g.split) {
      if (!text || ![why(d, i).lines[0], why(d, i).plain.text].every((x) => x.startsWith(M.AGREE_SAY))) bad.push(`other ranges could change it, and not said: ${why(d, i).lines[0]}\n${say(d)}`);
      continue;
    }
    // TSolver's chart gives this play no verdict: both texts say so, and neither has a figure that argues for a side.
    if (g.gap) {
      const w = why(d, i);
      if (!text || !/^Not sure\. The chart /.test(w.plain.text) || w.lines.length > 1 || w.tip || /equity|the price/.test(w.lines[0] + w.plain.text)) bad.push(`no verdict by the chart, and not said: ${w.lines.join(" / ")} / ${w.plain.text}\n${say(d)}`);
      n++;
      continue;
    }
    if (text !== (g.grade === "unsure" && g.near === undefined)) bad.push(`${text ? "text" : "grade"} alone is unsure (${g.grade}, ${d.unsure}): ${why(d, i).lines[0]}\n${say(d)}`);
    n += text;
  }
  return n;
};

test("before the flop, words and grade are in doubt together", async () => {
  const bad = [];
  let [n, unsure] = [0, 0];
  const rnd = dice(4);
  for await (const { d } of preSample({ tables: [2, 6, 8], lines: 1, hands: 2, seed: 12 })) {
    // The grade comes first: it must not depend on the reasons having been worked out.
    const early = d.acts.map((_, i) => M.grade(d, i).grade);
    await drills.rangeEquity(d);
    assert.deepEqual(d.acts.map((_, i) => M.grade(d, i).grade), early, showPre(d));
    unsure += compare(d, bad, showPre) > 0;
    const v = valued(d, rnd);
    delete v.unsure;
    await weigh(v);
    await drills.rangeEquity(v);
    unsure += compare(v, bad, showPre) > 0;
    n++;
  }
  assert.deepEqual([...new Set(bad)], []);
  assert.ok(n > 25 && unsure > 3, `${unsure} of ${n} in doubt`);
});

test("after the flop too", async () => {
  const bad = [];
  let [n, unsure] = [0, 0];
  for await (const { d } of sample(dir, 3)) n++, (unsure += compare(d, bad, show) > 0);
  assert.deepEqual(bad, []);
  assert.ok(n > 100, `${n} decisions, ${unsure} in doubt`);
});

/** A hand out of order on its chart, as Play or an old answer can bring it up. */
async function oddHand() {
  // Of our own charts, which answer where TSolver's has nothing: a raise to 3 bb, say.
  for (const line of ["r2.5", "f r2.5", "f f r2.5", "f f f r2.5", "f r3", "f f r3", "r2.5 f", "r2.5 f f", "f r2.5 f", "f f r2.5 f", "r2.5 f f f", "f r2.5 f f"]) {
    const pf = await engine.preflop(line.split(" ")).catch(() => null);
    if (!pf?.grid || !pf.known) continue;
    const k = pf.grid.findIndex((q, x) => q && pf.seats[pf.seat].reach[x] > 0.1 && M.outOfOrder(pf, x) !== null);
    if (k >= 0) return decision(`pf|${line}`, C.names([...C.COMBOS[C.classCombos(k)[0]]].reverse()));
  }
  return null;
}

test("an uncertain answer counts for nothing", async () => {
  const d = await oddHand();
  assert.ok(d, "a chart with a hand out of order");
  for (const i of d.acts.keys()) assert.deepEqual([M.grade(d, i).grade, M.grade(d, i).loss], ["unsure", null]);
  const a = M.attempt(d, d.freq.indexOf(Math.min(...d.freq)));
  assert.equal(a.g, "unsure");
  assert.equal(M.counts(a.g), false);
  const s = [{ start: 1, drill: "vs-open", hands: Array.from({ length: 30 }, () => ({ ...a })) }];
  assert.equal(leaks.flatten(s).length, 0);
  assert.equal(leaks.flatten(s, { all: true }).length, 30);
  assert.equal(leaks.analyse(s).leaks.length, 0);
  assert.equal(leaks.activity(s, (t) => new Date(t).toISOString().slice(0, 10), a.t).today, 30, "it was played all the same");
  const run = Array.from({ length: 6 }, () => ({ d, i: a.a, g: M.grade(d, a.a) }));
  assert.deepEqual([notes.review(run).n, notes.review(run).pattern], [0, null]);
  assert.deepEqual(bot.worthALook([{ g: { notes: [{ state: "graded", grade: "unsure", loss: null }] } }]), []);
  // The tutor's cards carry the doubt with them.
  const q = JSON.parse(JSON.stringify(card.pack(d)));
  assert.equal(card.gradeOf(q, 0).grade, "unsure");
  assert.match(card.costWords(q, 0), /does not count/);
  assert.match(card.spotSay(q, 0), /Uncertain/);
});

test("an old answer keeps its grade only where the spot has grades", async () => {
  // A raise outside the big blind has none (trust.js), so what was called a mistake there counts for nothing.
  const gone = { ...M.attempt(await oddHand(), 0), g: "mistake", l: null };
  assert.equal(card.gradeOf(card.unpack(gone), 0).grade, "unsure");
  assert.equal(leaks.flatten([{ start: 1, hands: [gone] }]).length, 0);
  const d = await decision("pf|f f f r2.5 f", "As Ac");
  const old = { ...M.attempt(d, 0), g: "mistake", l: null };
  assert.equal(card.gradeOf(card.unpack(old), 0).grade, "mistake");
  assert.equal(leaks.flatten([{ start: 1, hands: [old] }]).length, 1);
});

test("practice does not deal what it would not grade", async () => {
  const x = drills.drill("vs-3bet");
  for (let n = 0; n < 25; n++) {
    const d = await x.make({});
    // One play may be left open, where another good chart disagrees about that one. The chart's own has a verdict.
    assert.ok(M.counts(M.grade(d, M.mainOf(d))) && !M.doubtful(d), showPre(d));
  }
});
