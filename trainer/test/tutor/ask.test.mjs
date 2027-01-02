// "Ask me": where the hands come from, how the player's words are read, that only sure questions are asked, and what is left at the end.
//   node --test trainer/test/tutor/ask.test.mjs
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
process.env.FLOPS ??= fileURLToPath(new URL("./claims/", import.meta.url));
const { decision, drills, load, model, stop, tutor } = await import("./app.mjs");
after(stop);

const A = await load("tutor-ask.js");
const K = A;
const more = await load("tutor-more.js");
const S = await load("tutor-spotcard.js");
const P = await load("tutor-plan.js");
const B = await load("playbook.js");
const store = await load("store.js");
const { analyse } = await load("leaks.js");
const { why } = await load("why.js");

const bet = { street: 3, pot: 10, acts: [{ t: "x" }, { t: "b", to: 3.3 }, { t: "b", to: 7.5 }, { t: "b", to: 40, allin: true }] };
const face = { street: 1, pot: 10, acts: [{ t: "f" }, { t: "c" }, { t: "r", to: 12 }] };

test("the play is read only where one play can be meant", () => {
  for (const [d, text, want] of [
    [face, "I call, he bluffs a lot", { i: 1 }], [face, "call", { i: 1 }], [face, "I'd fold because I can't call profitably", { i: 0 }], [face, "Raise to 12 bb for value", { i: 2 }],
    [face, "not a call for me, fold", { i: 0 }], [face, "raise because worse hands call", { i: 2 }], [face, "fold or call", null], [face, "he has it", null], [face, "I check", { none: "check" }], [face, "he will fold", null],
    [bet, "bet a third of the pot", { i: 1 }], [bet, "I bet 75% for value", { i: 2 }], [bet, "check, to call later", { i: 0 }], [bet, "I bet", { sizes: [1, 2, 3] }], [bet, "shove", { a: bet.acts[3], i: 3 }], [bet, "bet, better hands fold", { sizes: [1, 2, 3] }],
  ]) assert.deepEqual(A.readPlay(text, d), want, text);
});

test("words about the others or about a reason are no play, and a number is read as the buttons say it", () => {
  for (const [d, text, want] of [
    [face, "weaker aces call", null], [face, "he's a calling station", null], [face, "to make a better hand fold", null], [face, "fold equity", null], [face, "should I call", null], [face, "easy call", { i: 1 }],
    [bet, "I bet a third, he will never shove", { i: 1 }], [bet, "bet 75", { i: 2 }], [bet, "I bet 3.3 bb because he folds", { i: 1 }],
    [{ ...face, acts: [...face.acts, { t: "r", to: 40, allin: true }] }, "I raise to 12 because he'll shove", { i: 2 }],
  ]) assert.deepEqual(A.readPlay(text, d), want, text);
});

/** A chat with an open question that the player can answer. */
async function open(turns = []) {
  const d = await decision("co-bb-TsTd6c|0", "Ac4c", "CO");
  const chat = { turns, ctx: { kind: "topic" } };
  const say = (text) => { const r = more.reply(text, chat); chat.turns.push({ role: "user", text }, ...(r ? [{ role: "assistant", text: r.text, shown: {} }] : [])); return r; };
  say("Ask me about a hand");
  chat.coach.now = { q: S.pack(d), d, ask: "", kind: "", trunk: true };
  return { chat, say, d, w: chat.coach };
}

test("a reason typed after the play was chosen never changes the play, and keeps its words", async () => {
  const a = await open();
  a.say("check");
  a.say("betting folds out worse and only better hands call");
  assert.deepEqual([a.w.steps[0].i, a.w.steps[0].think.text], [0, "betting folds out worse and only better hands call"]);
  a.w.next?.stop.abort();
  const b = await open();
  b.say("I check they bluff a lot");
  assert.equal(b.w.steps[0].think.text, "they bluff a lot");
  b.w.next?.stop.abort();
});

test("the end comes also when the app is asked twice for it, as without Claude", async () => {
  const { chat, w } = await open();
  w.steps.push({ ...w.now, i: 0, g: model.grade(w.now.d, 0), tip: "" });
  w.now = null;
  const first = more.reply("End this hand", chat);
  assert.match(first.text, /n="end"/);
  assert.deepEqual(more.reply("End this hand", chat), first);
  chat.turns.push({ role: "assistant", text: first.text });
  assert.equal(A.coachAsk("End this hand", chat), null);
});

test("a talk that is loaded again goes on where it was", async () => {
  const { w, d } = await open();
  const src = (n, more = "") => `coach hand="${w.id}" n="${n}"${more}`;
  const said = (n, more, x) => ({ role: "assistant", text: `[[${src(n, more)}]]`, shown: { [src(n, more)]: x } });
  const q = S.pack(d);
  const turns = [said(1, "", { q, trunk: true }), said(1, ' told="1"', { q, a: 0, gave: true }), said(2, "", { say: "A question is being worked out." })];
  const chat = { turns, ctx: { kind: "topic" } };
  assert.deepEqual(A.coachChips(chat), ["End this hand"]);
  assert.deepEqual([chat.coach.n, chat.coach.steps.length, chat.coach.steps[0].gave, chat.coach.over], [2, 1, true, false]);
  assert.match(more.reply("I call because he bluffs", chat).text, /still being worked out/, "nothing for Claude before the question is there");
  const gone = { turns: [said(1, "", { q, trunk: true }), { role: "assistant", text: "Ended before an answer, so nothing was counted." }], ctx: { kind: "topic" } };
  A.coachChips(gone);
  assert.equal(gone.coach.over, true);
});

test("after the flop one play without a verdict is left out and named, two are too many", () => {
  const spot = (ev) => ({ key: "btn-bb-Kd8c5h|0.0.2h", street: 2, pot: 10, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 5 }, { t: "b", to: 10 }, { t: "b", to: 15 }], freq: [1, 0, 0, 0], ev,
    board: [0, 5, 10, 15], hero: { seat: 0, cards: [20, 25] }, seats: [{ name: "BTN" }, { name: "BB" }], view: { exploit: 0 } });
  const yes = () => true;
  assert.equal(A.sureStep(spot([5, 3, 3, 3]), yes), true);
  // 2% of the pot behind: neither right nor wrong on a turn (lateLine in model.js).
  assert.deepEqual(A.asked(spot([5, 4.8, 3, 3])), [0, 2, 3]);
  assert.equal(A.sureStep(spot([5, 4.8, 3, 3]), yes), true);
  assert.equal(A.sureStep(spot([5, 4.8, 4.8, 3]), yes), false);
  const two = spot([5, 4.8]);
  assert.equal(A.sureStep({ ...two, acts: two.acts.slice(0, 2), freq: [1, 0] }, yes), false, "no choice left");
});

test("a right bet whose size cannot be judged is a right play, never the best size and never wrong", () => {
  const g = { grade: "unsure", loss: null, share: null, score: model.GRADES.unsure.score, anySize: true };
  assert.equal(A.isRight(g), true);
  assert.equal(A.isRight({ ...g, anySize: undefined }), false);
  assert.equal(A.overall([{ ok: A.isRight(g), reason: "none given" }]), "The play was right.");
});

test("a flop bet Practice calls too big is no right play for the coach either", () => {
  // The example of test/core/size-flop.test.mjs: a third of the pot is fine, 130% too big, 75% cannot be told.
  const d = { key: "btn-bb-Kd8c5h|0", street: 1, pot: 10, toCall: 0, acts: [{ t: "x" }, { t: "b", to: 3.3 }, { t: "b", to: 7.5 }, { t: "b", to: 13 }], freq: [0.2, 0.7, 0.08, 0.02], ev: [4.9, 5, 4.9, 4.5], view: { exploit: 0.001, source: "library", close: 0.015 } };
  assert.ok(!d.acts.some((_, i) => A.flopSize(d, i)?.is === "big"), "a size is not called wrong today (FLOP_SIZES in trust.js)");
  globalThis.pokeyFlopSizes = { wrong: "on", fine: "on" }; // for the day it comes back
  assert.deepEqual(d.acts.map((_, i) => A.flopSize(d, i)), [null, null, null, { is: "big", better: 1 }]);
  assert.deepEqual(A.flopSize({ ...d, street: 2 }, 3), { is: "big", better: 1 }, "a turn too");
  assert.equal(A.flopSize({ ...d, street: 3 }, 3), null, "no river size has a verdict");
  const q = { k: d.key, s: 1, c: [0, 5], b: [], p: "BTN", pot: 10, call: 0, acts: ["x", "b3.3", "b7.5", "b13"], fr: d.freq, ev: d.ev, f: [20, 70, 8, 2], n: "x", src: "library" };
  const row = (i) => A.rowsOf([{ q, i, g: model.grade(d, i), size: A.flopSize(d, i) }])[0].ok;
  const rows = [1, 2, 3].map(row);
  delete globalThis.pokeyFlopSizes;
  assert.deepEqual(rows, [true, true, false]);
});

test("before the flop the hand goes on to a flop of its own pot, with the same two cards", async () => {
  const kinds = {};
  for (const [key, hole, seat] of [["pf|f f f", "Kh9h", "BTN"], ["pf|f f", "AhTc", "CO"], ["pf|f f", "Kc3c", "CO"], ["pf|f f", "AsQs", "CO"], ["pf|f f", "8h8s", "CO"], ["pf|f f f r2.5 f", "Qh8h", "BB"], ["pf|f f r2.5 f f", "Qh8h", "BB"], ["pf|f f r2.5 f f", "KsJd", "BB"]]) {
    const d = await decision(key, hole, seat);
    const x = await A.nextStep([{ d, kind: "", trunk: true }, { d, kind: "near", trunk: false }]);
    kinds[x?.kind] = 1;
    if (x?.kind !== "flop") continue;
    assert.deepEqual([x.d.hero.cards, x.d.seats[x.d.hero.seat].name, x.trunk, x.d.street], [d.hero.cards, seat, true, 1]);
    assert.ok(A.sureStep(x.d, drills.isSure));
    assert.match(x.ask, /^Back to your \S+ \S+\. And if you (?:raise, (?:SB|BB) calls and|call and) the flop is \S+ \S+ \S+\?/);
    assert.doesNotMatch(x.ask, /undefined/);
  }
  assert.ok(kinds.flop, `one hand at least gets to the flop CO against BB that is kept for tests: ${Object.keys(kinds)}`);
});

test("the solver's play is the kind it takes most, not the single size with the highest share", async () => {
  const q = S.pack(await decision("co-bb-TsTd6c|0", "Ac4c", "CO"));
  const kinds = q.acts.map((a) => model.kindOf(model.readAct(a)));
  assert.ok(kinds.filter((k) => k !== "check").length > 1);
  const bets = kinds.filter((k) => k !== "check").length;
  const split = { ...q, fr: kinds.map((k) => (k === "check" ? 0.4 : 0.6 / bets)) };
  assert.ok(0.6 / bets < 0.4);
  assert.notEqual(kinds[A.topOf(split)], "check");
  assert.equal(A.rowsOf([{ q: split, i: 0, g: model.grade(S.thin(split), 0) }])[0].best, S.labels(split)[A.topOf(split)]);
});

test("a reason picked with the answer in sight does not count at the end", async () => {
  const q = S.pack(await decision("co-bb-TsTd6c|0", "Ac4c", "CO"));
  const x = { q, i: 0, g: model.grade(S.thin(q), 0) };
  const rows = A.rowsOf([{ ...x, why: { v: "main", late: 1 } }, { ...x, why: { v: "main" } }, { ...x, gave: true }, x]);
  assert.deepEqual(rows.map((r) => r.reason), ["not judged", "right", "not judged", "none given"]);
  assert.equal(A.overall([rows[0]]), A.overall([{ ...rows[0], reason: "none given" }]), "it is counted neither for nor against the player");
});

test("a hand of the running live session is not dealt in a later question either; after it has ended it may be", async () => {
  const N = await load("notes.js");
  const { classOf } = await load("cards.js");
  const d = await decision("pf|f f f", "Kh9c", "BTN");
  const steps = [{ d, kind: "", trunk: true }];
  const free = await A.nextStep(steps);
  assert.notDeepEqual(free.d.hero.cards, d.hero.cards);
  const id = N.saveSession({ start: Date.now(), sb: 1, bb: 2, n: 6, in: 200 });
  const note = N.saveNote({ cards: [...free.d.hero.cards], when: Date.now(), session: id });
  const x = await A.nextStep(steps);
  assert.notEqual(x && classOf(...x.d.hero.cards), classOf(...free.d.hero.cards));
  N.saveSession({ ...N.sessions()[0], end: Date.now(), out: 0 });
  assert.deepEqual((await A.nextStep(steps)).d.hero.cards, free.d.hero.cards);
  N.dropNote(note);
  N.dropSession(id);
});

test("the question about another hand says only which hand it is, whether the answer turns or not", async () => {
  const kinds = new Set();
  for (const [key, hole, seat] of [["pf|f f f", "Kh9c", "BTN"], ["pf|f f f", "Ad8c", "BTN"], ["pf|f f", "Qs9s", "CO"]]) {
    const steps = [{ d: await decision(key, hole, seat), kind: "", trunk: true }];
    for (let x; steps.length < A.MOST && (x = await A.nextStep(steps)); steps.push(x)) {
      if (!["near", "same"].includes(x.kind)) continue;
      kinds.add(x.kind);
      assert.match(x.ask, x.d.street ? /^Same spot, but you hold \S+ \S+\. What now\?$/ : /^Same seat, but you hold [2-9TJQKA]{2}[so]?\. What now\?$/);
    }
  }
  assert.deepEqual([...kinds].sort(), ["near", "same"], "both kinds of question were seen");
});

test("the hand comes from the kept plan first, then from what is proven, and nothing twice", () => {
  const plan = { ...P.makePlan({ analysis: analyse([]), sessions: [] }), topic: "facing-cbet", leak: "x", early: false };
  const leak = (drill, title) => ({ drill, drills: [drill], title });
  const m = { d: "river-call", k: "x" };
  const l = A.sources({ plan, analysis: { leaks: [leak("river-call", "You fold rivers"), leak("vs-cbet", "The same as the plan")], mistakes: [m] }, thinking: { lead: { title: "You call because the hand looks good", proof: [{ a: { d: "turn-defence" } }] } } });
  assert.deepEqual(l.map((x) => [x.id, x.drill || x.hand.d]), [["plan", P.soundPlan(plan) && "vs-cbet"], ["leak", "river-call"], ["reason", "turn-defence"], ["mistake", "river-call"]]);
  assert.deepEqual(A.sources({ plan: { ...plan, leak: null }, analysis: analyse([]) }), [], "a plan without a proven weakness is none");
  assert.deepEqual(A.sources({ analysis: analyse([]) }), []);
});

test("spots the solver is not sure of are never asked", async () => {
  const d = await decision("co-bb-TsTd6c|0", "Ac4c", "CO");
  const yes = () => true;
  assert.equal(A.sureStep(d, () => false), false);
  for (const more of [{ rough: true }, { proxy: [1, 2] }, { hint: true }, { marks: [1] }, { multi: {} }, { doubt: "x" }]) assert.equal(A.sureStep({ ...d, ...more }, yes), false, Object.keys(more)[0]);
});

test("beside a raise that cannot be judged only fold or call is asked", async (t) => {
  globalThis.pokeyTsolver = "off"; // by our own charts, whose measurements this is about
  t.after(() => delete globalThis.pokeyTsolver);
  let some = 0;
  for (const hole of ["Kh9c", "Qh8h", "Ks4s", "Jh7h", "Tc6c", "Ad3c", "9s7d", "Qd5c", "Kh2c", "Jc4c"]) {
    const d = await decision("pf|f f f r2.5 f", hole, "BB");
    const l = A.asked(d);
    if (l.length !== 2 || l.length === d.acts.length || !A.sureStep(d, () => true)) continue;
    some++;
    assert.ok(l.includes(model.mainOf(d)) && l.some((i) => model.grade(d, i).score < 100), hole);
    const chat = { turns: [], ctx: { kind: "topic" } };
    more.reply("Ask me about a hand", chat);
    chat.coach.now = { q: S.pack(d), d, ask: "", kind: "", trunk: true };
    assert.match(more.reply("I raise to put him to the test", chat).text, /^The solver has no sure verdict on a raise here\. So this question is only: fold or call\?$/);
  }
  assert.ok(some > 0);
});

test("a hand of several questions: each is sure, none comes twice, the hand itself goes on, and it ends with a sentence and a drill", { timeout: 6e5 }, async () => {
  for (const [key, hole, seat] of [["co-bb-TsTd6c|0.1", "Ah6h", "BB"], ["pf|f f f", "Kh9c", "BTN"], ["pf|f f f r2.5 f", "Qh8h", "BB"]]) {
    const d = await decision(key, hole, seat).catch(() => null);
    if (!d) continue;
    const steps = [{ d, kind: "", trunk: true }];
    for (;;) {
      const s = steps.at(-1);
      await drills.rangeEquity(s.d);
      s.i = s.d.freq.indexOf(Math.min(...s.d.freq));
      s.g = model.grade(s.d, s.i);
      s.tip = why(s.d, s.i).plain.tip;
      const x = steps.length < 3 ? await A.nextStep(steps) : null;
      if (!x) break;
      assert.ok(A.sureStep(x.d, drills.isSure), x.ask);
      assert.match(x.ask, /^[A-Z].*[?.]$/);
      assert.doesNotMatch(x.ask, /undefined|NaN|null/);
      if (x.trunk) assert.deepEqual(x.d.hero.cards, d.hero.cards);
      if (["suit", "kicker", "near", "same"].includes(x.kind)) assert.notDeepEqual(x.d.hero.cards, d.hero.cards);
      steps.push(x);
    }
    assert.ok(steps.length > 1, key);
    assert.equal(new Set(steps.map((x) => `${x.d.key} ${x.d.hero.cards}`)).size, steps.length);
    const last = A.sentence(steps);
    assert.ok(last.text);
    const drill = await A.drillFor(last.step);
    assert.ok(drill.drill || drills.validateSpec(drill.spec).ok);
  }
});

test("the talk: a play without a reason is asked back, questions are left to the talk, the end counts honestly", async () => {
  const d = await decision("co-bb-TsTd6c|0", "Ac4c", "CO");
  const chat = { turns: [], ctx: { kind: "topic" }, shown: {} };
  assert.match(more.reply("Ask me about a hand", chat).text, /^\[\[coach hand="\w+" n="1"\]\]$/);
  const w = chat.coach;
  assert.match(more.reply("fold", chat)?.text || "worked out", /worked out/);
  w.now = { q: S.pack(d), d, ask: "", kind: "", trunk: true };
  assert.equal(more.reply("what is the pot?", chat), null);
  assert.match(more.reply("hmm", chat).text, /^First the play: check or bet\./);
  assert.match(more.reply("I call", chat).text, /^You cannot call here/);
  assert.match(more.reply("check", chat).text, /^And why\?/);
  assert.match(more.reply("they never fold", chat).text, /told="1"/);
  assert.deepEqual([w.steps.length, w.steps[0].i, w.steps[0].think.text, w.now], [1, 0, "they never fold", null]);
  w.next?.stop.abort();
  assert.match(more.reply("End this hand", chat).text, /n="end"/);
  assert.equal(K.overall([{ ok: true, reason: "wrong" }, { ok: false, reason: "right" }, { ok: false, reason: "none given" }]), "1 of 3 plays were right. 1 of 2 reasons I could check named what matters.");
  assert.equal(K.overall([{ ok: false, reason: "none given" }]), "The play was wrong.");
  assert.ok(tutor.Chat);
});

test("a sentence is kept once in the playbook and is no plan", () => {
  const id = B.keepRule({ text: "Name the worse hands that call.", from: "BTN vs BB, river" });
  assert.equal(B.keepRule({ text: "Name the worse hands that call." }), id);
  assert.equal(B.rules().length, 1);
  assert.equal(B.plans().length, 0);
  B.dropRule(id);
  assert.equal(B.rules().length, 0);
  assert.ok(store);
});
