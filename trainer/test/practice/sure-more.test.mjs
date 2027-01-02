// What practice kept to its reliable spots (web/js/trust.js) does with what comes from elsewhere: custom drills, look-alikes of
// stored hands, re-tests of habits that show only in rougher spots, and answers graded by what they are worth (defend.js).
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
process.env.LISTED = "1";
const { load, stop } = await import("../tutor/app.mjs");
const D = await load("drills.js");
const S = await load("store.js");
const M = await load("model.js");
const T = await load("trust.js");
const R = await load("retest.js");
const P = await load("patterns.js");
const { flatten } = await load("leaks.js");
after(stop);
const all = (on) => (S.put("meta", "settings", { allSpots: on }), D.offer());
const spec = (o) => D.validateSpec({ name: "Mine", ...o }).spec;

test("a custom drill says how much of it is among the reliable spots", () => {
  const is = (o, x) => assert.equal(D.sureOf(spec(o)), x, JSON.stringify(o));
  is({ street: "preflop", hero: ["BB"], villain: ["BTN"], spots: ["vs_open"] }, "all");
  // Closed kinds are left out of a drill (graded-kinds.test.mjs), and one of nothing else is refused with the reason.
  for (const [o, why] of [[{ hero: ["CO"], spots: ["vs_open"] }, /^Closed for now\. Against a raise when you are not/], [{ spots: ["vs_4bet"] }, /^Closed for now\. After a 4-bet/], [{ seats: 8, hero: ["UTG"] }, /^Closed for now\. With one of the first seats/]]) assert.match(D.validateSpec({ name: "Mine", street: "preflop", ...o }).error, why);
  is({ street: "preflop", hero: ["BTN"] }, "all");
  is({ street: "preflop", hero: ["CO"], spots: ["rfi"], stacks: [100, 40] }, "all"); // other depths have no grades, so they are left out (alone.test.mjs)
  is({ street: "preflop", hero: ["CO"], spots: ["vs_3bet"] }, "all"); // graded by TSolver's chart
  is({ street: "preflop", hero: ["BTN"], spots: ["vs_open"] }, "all");
  is({ street: "flop", hero: ["BTN"], villain: ["BB"], pot: ["raised"] }, "all");
  assert.match(D.validateSpec({ name: "Mine", street: "flop", hero: ["CO"], villain: ["BB"], pot: ["raised"] }).error, /^Closed for now\. On these flops/);
  is({ street: "flop", facing: "bet" }, "some");
  is({ street: "river", pot: ["3bet"] }, "none");
  assert.match(D.validateSpec({ name: "Mine", street: "turn", pot: ["raised"], stacks: [60] }).error, /No flop like that is solved yet/); // none is stored for those stacks
});
test("it deals only those, all of it when asked, and all of it with all spots chosen", async () => {
  const s = spec({ street: "flop", facing: "bet" });
  assert.equal(D.customDrill(s, "a").whole, true);
  assert.equal(D.customDrill(spec({ street: "flop", hero: ["BTN", "CO"], villain: ["BB"], pot: ["raised"] }), "a").whole, false, "the rest is closed, so nobody is offered all of it");
  const dealt = async (d, n = 25) => (await Promise.all(Array.from({ length: n }, () => d.make({})))).map((x) => D.isSure({ k: x.key, c: x.hero.cards, acts: x.acts }));
  assert.ok((await dealt(D.customDrill(s, "a"))).every(Boolean));
  assert.ok((await dealt(D.customDrill(s, "a", { everything: true }))).some((x) => !x));
  all(true);
  assert.equal(D.sureSays("none"), "", "nothing to say with all spots");
  assert.ok((await dealt(D.customDrill(s, "a"))).some((x) => !x));
  all(false);
  assert.match(D.sureSays("some"), /Only the spots of this drill that we checked most/);
  // One with nothing reliable in it is dealt as it is: the screen asks first.
  assert.ok((await dealt(D.customDrill(spec({ street: "turn", hero: ["CO"], villain: ["BB"], pot: ["raised"] }), "b"), 5)).every((x) => !x));
});
test("at a table of eight a drill of one's own deals its reliable part, and one without any is refused while the charts are not trained for it", async () => {
  const { bigTables } = await load("seats.js");
  const trained = await bigTables();
  const s = spec({ street: "preflop", seats: 8, hero: ["LJ", "BB"] });
  assert.equal(D.sureOf(s), "all");
  for (const everything of trained ? [false] : [false, true]) for (let i = 0; i < 25; i++) {
    const d = await D.customDrill(s, "c", { everything }).make({});
    assert.ok(d.seats.length === 8 && D.isSure({ k: d.key, c: d.hero.cards }), d.key);
  }
  assert.ok(D.validateSpec({ name: "x", street: "flop", seats: 8, hero: ["BB"], villain: ["BTN"], pot: ["raised"] }).ok);
  if (!trained) for (const o of [{ street: "preflop", hero: ["UTG1"] }, { street: "preflop", hero: ["LJ"], spots: ["vs_open"] }, { street: "flop", pot: ["3bet"] }]) assert.match(D.validateSpec({ name: "x", seats: 8, ...o }).error, /no answers of their own|^Closed for now/);
  assert.match(D.validateSpec({ name: "x", seats: 8, street: "preflop", spots: ["vs_iso"] }).error, /^Closed for now\. With a limper/, "trained or not");
});
test("a stored hand from a rougher pot has look-alikes, though its drill deals none of that kind", async () => {
  globalThis.pokeyOpeners = "on"; // flops of this 4-bet pot have no grades, and no such hand comes back for now (shutPot in menu.js)
  after(() => delete globalThis.pokeyOpeners);
  const f = (await D.replay({ k: "btn-bb4-Kd8c5h|", c: [51, 47], p: "BB", d: "full-hand", s: 1 }));
  const a = { ...M.attempt(f, 0), t: 1 };
  assert.ok(!D.isSure(a));
  // As the page ships, no flop of this pot has a grade: the answer counts for nothing, Practice and its missed hands pass it over (noLonger), and there is nothing to choose look-alikes from.
  const { noLonger } = await load("guessed-answers.js");
  const was = globalThis.pokeyOpeners;
  try {
    globalThis.pokeyOpeners = {};
    assert.ok(noLonger(a));
    // With the grades back, which only a test can say:
    globalThis.pokeyOpeners = "on";
    assert.ok(!noLonger(a));
    const hands = new Set();
    // One hand is over four fifths of them: a dozen are all the same one time in eleven.
    for (let i = 0; i < 80; i++) hands.add(String((await D.similar(a, { now: true })).hero.cards.map((c) => c >> 2)));
    assert.ok(hands.size > 1, `the same hand every time: ${[...hands]}`);
  } finally { globalThis.pokeyOpeners = was; }
});
test("no re-test is offered for a habit that cannot come up", () => {
  for (const id of ["pre-open-call", "area-limped"]) {
    assert.equal(R.layout(id), null, id);
    assert.equal(R.dueFor({ id, at: 1 }, [], [], Date.now()).held, true, id);
    all(true);
    assert.ok(R.layout(id), id);
    all(false);
  }
  assert.ok(R.layout("pre-open-fold") && R.layout("pre-blinds-raise"));
});
test("where an answer is as good as the chart's own, it is no chance to go wrong", async (t) => {
  globalThis.pokeyTsolver = "off"; // by our own charts, where a raise can be worth as much though the chart never makes it
  t.after(() => delete globalThis.pokeyTsolver);
  // Nine-five suited from the big blind: the chart hardly ever raises it, and nobody can show that a raise is worse.
  const line = "pf|f f f r2.5 f";
  let found = 0;
  for (let k = 0; k < 169 && found < 3; k++) {
    const { classCombos, COMBOS } = await load("cards.js");
    const d = await D.replay({ k: line, c: [...COMBOS[classCombos(k)[0]]], p: "BB", d: "bb-defend", s: 0 }).catch(() => null);
    const up = d?.acts.findIndex((a) => a.t === "r" && !a.allin);
    if (!d?.worth || M.doubtful(d) || !(d.freq[up] < 0.04) || !M.fineOf(d).includes(up)) continue;
    found++;
    const a = M.attempt(d, up);
    assert.ok(!M.counts(M.grade(d, up)));
    assert.equal(flatten([{ hands: [{ ...a, t: 1 }] }]).length, 0, "the raise itself counts neither way");
    // Whoever plays the chart's answer has not avoided a mistake.
    const main = M.attempt(d, M.mainOf(d));
    assert.ok(main.fi.includes(up));
    const [h] = flatten([{ hands: [{ ...main, t: 1 }] }]);
    assert.ok(!P.traps(h).some((t) => t.kind === "raise"), "it cannot be a mistake, so it is not counted as one avoided");
    assert.equal(R.worth(P.finding("pre-blinds-raise"), h).tell, 0);
  }
  assert.equal(found, 3);
  // The re-test of that habit asks only where a raise is a mistake.
  const { wants } = R.layout("pre-blinds-raise");
  // Now and then a deal finds none in its twenty tries. The re-test asks three times before it leaves a place out (retestFeed in practice.js), so here too.
  const deal = (left = 2) => D.drill("bb-defend").make({ level: 2, wide: false, tells: wants("tell") }).catch((e) => {
    if (!left || !/No spot came up/.test(e.message)) throw e;
    return deal(left - 1);
  });
  for (let i = 0; i < 25; i++) {
    const d = await deal();
    const up = d.acts.findIndex((a) => a.t === "r" && !a.allin);
    assert.ok(!M.fineOf(d).includes(up) || !d.worth, d.key + " " + d.hero.cards);
  }
});
