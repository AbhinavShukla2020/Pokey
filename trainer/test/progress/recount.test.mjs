// Players of the version before 2 January 2027 with their stores (before-recount/, made by make.mjs there), opened by the rules of today: what had a grade and has none any more counts for nothing and stays stored,
// the plan follows with a true reason, nobody is told that they got better or worse by it, and one note says how many answers it was. On the page: recount.test.cjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import "../core/dom.mjs";
const [G, L, K, P, R, B, M, store] = await Promise.all(["guessed-answers", "leaks", "skills", "tutor-plan", "recount", "playbot", "model", "store"].map((f) => import(`../../web/js/${f}.js`)));
const [F, T] = await Promise.all(["finding-words", "top-leaks"].map((f) => import(`../../web/js/${f}.js`)));
const { drillShut } = await import("../../web/js/trust.js");

const WHO = [200, 1000, 5000];
const read = (n) => JSON.parse(gunzipSync(fs.readFileSync(new URL(`before-recount/${n}.json.gz`, import.meta.url))));
const shut = new Set([...["turn-barrel", "turn-defence", "turn-probe", "turn-again", "how-much", "river-bet", "river-bluff", "river-thin", "river-call", "river-catch"].filter(drillShut), "blinds", "vs-3bet", "vs-open", "big-opens", "cbet-oop", "vs-4bet", "short", "limpers", "squeeze", "live-pots"]);
const open = new Set(["open", "bb-defend", "cbet-ip", "vs-cbet", "draws", "vs-raise", "3bet-pots"]);
const known = (S, sessions) => ({ sessions, analysis: L.analyse(sessions), drills: open, byName: new Set(), shut, now: S.now, flops: [], ranges: [] });

for (const n of WHO) {
  const S = read(n);
  const sessions = Object.values(S.sessions);
  const was = JSON.stringify(sessions);
  const x = known(S, sessions);
  const plan = S.meta.plan.plan;

  test(`${n} answers: what the note counts is what the results leave out, and nothing stored is touched`, () => {
    const c = R.recounted(sessions);
    const old = G.guessedIn(sessions, 5);
    const graded = sessions.flatMap((s) => s.hands).filter((a) => M.GRADES[a.g] && M.counts(a.g));
    assert.ok(c.n > 0.3 * c.of && c.n < c.of, `${c.n} of ${c.of}`);
    assert.equal(c.of, graded.filter((a) => !old(a)).length);
    assert.equal(L.flatten(sessions).filter((a) => a.s > 1 && !/^mw/.test(a.k)).length, 0, "no turn or river of two players counts");
    assert.ok(x.analysis.hands >= c.of - c.n && x.analysis.gone >= c.n);
    assert.match(L.analysisFacts(x.analysis).join("\n"), /count for nothing: the app took the grades of such spots back/, "the tutor knows it");
    assert.equal(JSON.stringify(sessions), was);
  });
  test(`${n} answers: no verdict by the recount, and the days played stay`, () => {
    const d = K.direction(L.flatten(sessions));
    assert.ok(d.say === "same" || d.say === "few", d.say);
    const dayOf = (t) => new Date(t).toDateString();
    assert.equal(Object.values(L.activity(sessions, dayOf, S.now).days).reduce((a, b) => a + b, 0), sessions.flatMap((s) => s.hands).length);
  });
  test(`${n} answers: the week's plan changes once, says why, and leads to no closed drill`, () => {
    const why = P.outdated(plan, x);
    assert.match(why, /did not pass our check/);
    assert.doesNotMatch(why, /chance|fixed it|got better/);
    const next = P.nextPlan(plan, x, why, false);
    assert.ok(!next.steps.some((s) => shut.has(s.drill)), next.steps.map((s) => s.drill).join());
    assert.doesNotMatch(next.why, /river you folded/);
    if (/set the spots in Practice to All/.test(next.why)) assert.match(next.why, /three or more players in/, "only those can be had that way");
    assert.equal(P.outdated(next, x), null, "and not again at the next look");
    const p = P.progress(next, x);
    if (next.topic === plan.topic) assert.equal(p.done, P.progress(plan, x).done, "work done stays done");
    else assert.doesNotMatch(next.past[0].end, /got worse|not played any/);
  });
  test(`${n} answers: no habit is named broader than what it rests on, and none without a drill comes first`, () => {
    const a = x.analysis;
    for (const l of [...a.leaks, ...a.signs]) {
      const falls = F.examples(l.id, L.flatten(sessions), 900);
      assert.ok(falls.length, l.id);
      if (falls.every((h) => /^mw/.test(h.k))) assert.match(l.title, /three or more players|several players/, l.title);
      if (l.focus.street > 1) assert.ok(l.focus.pot === "multi" && l.topic === "multiway" && !l.drills.some((d) => shut.has(d)), `${l.title}: ${l.drills}`);
      assert.match(F.plainly(l.id, falls).what, l.focus.pot === "multi" ? /several|three or more/ : /./);
    }
    const idle = a.leaks.map((l) => !!l.idle);
    assert.deepEqual(idle, [...idle].sort(), "those practice can train first");
    const lead = T.leadOf(T.topLeaks(a, L.flatten(sessions)));
    assert.ok(!lead || lead.lean || [lead.leak.drill, ...lead.leak.drills].some((d) => open.has(d)));
    for (const s of a.byStreet.filter((y) => y.id > 1)) assert.match(s.name, /with three or more players$/);
  });
  test(`${n} answers: the totals of the bot table lose the same ones, once`, () => {
    const t = S.meta.play;
    const c = B.cleaned(t.stats, sessions, t.cfg);
    assert.ok(c.graded < t.stats.graded && c.graded + c.ungraded === t.stats.graded + t.stats.ungraded);
    assert.equal(B.cleaned(c, sessions, t.cfg), c);
  });
}
test("when the grades come back the answers count again", () => {
  const sessions = Object.values(read(1000).sessions);
  const now = L.flatten(sessions).length;
  globalThis.pokeyLate = "on";
  const then = L.flatten(sessions).length;
  delete globalThis.pokeyLate;
  assert.ok(then > now + 200, `${now} and ${then}`);
});
test("the note is for players who had such answers, until they close it", () => {
  assert.equal(R.recountNote(), false, "nobody new");
  store.put("sessions", "new", { start: 1, hands: [{ t: Date.now(), k: "pf|f f", d: "open", s: 0, c: [51, 47], b: [], p: "CO", a: 1, acts: ["f", "r2.5"], f: [0, 100], g: "best", l: null }] });
  assert.equal(R.recountNote(), false, "nor somebody whose answers all count");
  const S = read(200);
  for (const [id, s] of Object.entries(S.sessions)) store.put("sessions", id, s);
  assert.ok(R.recountNote());
  store.put("meta", "recounted", { kind: "recounted", n: 1, of: 2, start: 1 });
  assert.equal(R.recountNote(), false);
});
test("a copy saved before the update and read in after it holds everything, and a hand that is closed waits without coming up", async () => {
  const S = read(1000);
  S.sessions = Object.fromEntries(Object.values(S.sessions).map((s) => ["copy-" + s.id, { ...s, id: "copy-" + s.id }])); // a deletion is later than the copy, so none of these may have been deleted here
  for (const k of ["sessions", "cards", "meta"]) for (const d of store.all(k)) store.remove(k, d.id);
  store.copyIn(JSON.stringify({ app: "pokey", saved: "2027-01-01T20:00:00Z", sessions: Object.values(S.sessions), cards: Object.values(S.cards), chats: [], meta: Object.values(S.meta) }));
  const all = (x) => x.flatMap((s) => s.hands).length;
  assert.equal(all(store.all("sessions")), all(Object.values(S.sessions)));
  assert.equal(store.all("cards").length, Object.keys(S.cards).length);
  const out = JSON.parse(store.copyOut());
  assert.equal(all(out.sessions), all(Object.values(S.sessions)), "and it can be saved again");
  assert.ok(R.recountNote(), "the note is there for who reads in such a copy on a new device");
  const shutCards = store.all("cards").filter((c) => G.noLonger(c.attempt));
  assert.ok(shutCards.length > 20 && shutCards.length < store.all("cards").length);
});

test("which ones: the note asks the switches, and says no more than that earlier answers may count again", () => {
  const all = R.takenBack();
  assert.equal(all, "Turns and rivers against one player, most flops except after a raise from BTN, and before the flop everything but opening the pot and defending the big blind against one raise, at tables of six or more. Where we called only the size of your bet wrong, that no longer counts either.");
  globalThis.pokeyLate = { turn: "on", open: "on", facing: "agreed" };
  globalThis.pokeyOpeners = { co: "on", other: "on" };
  assert.match(R.takenBack(), /^Most rivers facing a bet against one player, flops after a raise from UTG or HJ/);
  globalThis.pokeyLate = "agreed";
  globalThis.pokeyOpeners = "on";
  assert.match(R.takenBack(), /^Most turns and rivers against one player and before the flop everything but/);
  delete globalThis.pokeyLate;
  delete globalThis.pokeyOpeners;
});
test("a goal waits where practice deals none of it: before the flop, flops bet first or in limped pots, turns and rivers", () => {
  const at = (o) => K.shutPlace({ street: 1, pot: "raised", side: "ip", act: "bet", ...o }, shut);
  for (const o of [{ street: 0, spot: "vs3bet" }, { street: 0, spot: "vsopen" }, { side: "oop" }, { pot: "limped" }, { street: 2 }, { street: 3, act: "face" }]) assert.equal(at(o), true, JSON.stringify(o));
  for (const o of [{ street: 0, spot: "open" }, { street: 0, spot: "bb" }, {}, { act: "face", side: "oop" }, { pot: "3bet", side: "oop" }]) assert.equal(at(o), false, JSON.stringify(o));
});
