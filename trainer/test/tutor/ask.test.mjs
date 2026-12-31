// "Ask me": where the hands come from, how the player's words are read, that only sure questions are asked, and what is left at the end.
//   node --test trainer/test/tutor/ask.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
process.env.FLOPS ??= fileURLToPath(new URL("./claims/", import.meta.url));
const { decision, drills, load, model, stop, tutor } = await import("./app.mjs");
after(stop);

const A = await load("tutor-ask-steps.js");
const K = await load("tutor-ask.js");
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

test("beside a raise that cannot be judged only fold or call is asked", async () => {
  let some = 0;
  for (const hole of ["Kh9c", "Qh8h", "Ks4s", "Jh7h", "Tc6c", "Ad3c", "9s7d", "Qd5c", "Kh2c", "Jc4c"]) {
    const d = await decision("pf|f f f r2.5 f", hole, "BB");
    const l = A.asked(d);
    if (l.length !== 2 || l.length === d.acts.length || !A.sureStep(d, () => true)) continue;
    some++;
    assert.ok(l.includes(model.mainOf(d)) && l.some((i) => model.grade(d, i).score < 100), hole);
    assert.equal(A.sureStep({ ...d, street: 1 }, () => true), false, "after the flop every play has to be sure");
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
