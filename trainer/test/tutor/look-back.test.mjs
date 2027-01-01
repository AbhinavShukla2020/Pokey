// The look back at the end of a session (review() in coach-notes.js): made-up players over real hands. Who plays right is accused of nothing, a habit is named first,
// who picks blindly is neither praised nor told a habit, and the ten hands are ones the solver is sure of.
//   SHOW=1 node --test trainer/test/tutor/look-back.test.mjs    prints what each of them would read
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
process.env.FLOPS ??= fileURLToPath(new URL("./claims/", import.meta.url));
const { drills, load, model: M, stop } = await import("./app.mjs");
after(stop);
const N = await load("coach-notes.js");
const R = await load("reasons.js");
const { onceOf } = await load("reasoning.js");

// (A generator with a long way round: the one before came back to its start after 10,466 numbers, about 110 sessions.)
const rand = ((s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; })(7);
const deck = [];
async function deal(ids, n, to) {
  for (const id of ids) for (let k = 0; k < n; k++) {
    const d = await drills.drill(id).make({}).catch(() => null);
    if (d?.street) await drills.rangeEquity(d); // the reasons are judged by the ranges that met
    if (d) to.push(d);
  }
}
const fill = async (l) => (await deal(["open", "bb-defend", "vs-3bet", "cbet-ip"], 14, l), await deal(["vs-cbet"], 40, l), l);
const decks = async (n) => { const out = []; while (out.length < n) out.push(await fill([])); return out; };
await fill(deck);
const best = (d) => M.mainOf(d);
const of = (d, kind) => d.acts.findIndex((a) => M.kindOf(a) === kind);
const facing = (d) => d.street > 0 && d.toCall > 0.001;
/** One answer: the play, and the reason somebody gives for it. */
const answer = (d, i, id) => {
  const j = id && R.judge(d, i, id);
  const why = id ? { r: [{ i: id, v: j.v, q: "", s: j.say || "" }], v: j.v } : undefined;
  return { d, i, g: M.grade(d, i), a: { ...M.attempt(d, i), ...(why && { why }) } };
};
const session = (play, reason, l = deck) => l.map((d) => { const i = play(d); return answer(d, i, reason?.(d, i)); });
const show = (name, r) => {
  if (!process.env.SHOW) return;
  console.log(`\n### ${name}: ${r.good} of ${r.n} right`, r.both ? `\n${r.both}` : "");
  for (const x of r.ideas) {
    const ten = N.tenFor(x, drills);
    console.log(`- ${x.text} [${x.id}] ${x.truth} ASK ${x.ask}\n  ${x.n} of ${x.of}, wrong ${x.wrong}, cost ${x.cost.toFixed(2)}, lost ${x.lost}; hand ${x.hand.d.title}, ${M.kindOf(x.hand.d.acts[x.hand.i])}; said ${x.said?.s}\n  TEN ${JSON.stringify(ten)}`);
  }
  console.log("  well:", r.well.join(" | "), "\n  sure:", N.howSure(r));
};

test("there are hands to look at", () => assert.ok(deck.length > 50 && deck.filter(facing).length > 8, `${deck.length}, ${deck.filter(facing).length}`));

test("all right: nothing is named, and what is praised was right", () => {
  const r = N.review(session(best));
  show("all right", r);
  assert.deepEqual([r.ideas, r.both], [[], ""]);
  assert.ok(r.well.length > 0);
});

test("one habit comes first, with a hand of it and ten hands on it", () => {
  const all = session((d) => (facing(d) && of(d, "call") >= 0 ? of(d, "call") : best(d)));
  const r = N.review(all);
  show("calls every bet", r);
  assert.match(r.ideas[0].id, /^facing-c/);
  assert.ok(r.ideas[0].hand.g.score < 100 && all.includes(r.ideas[0].hand));
  assert.equal(r.both, "");
  assert.ok(!r.well.some((t) => /^Facing bets/.test(t)));
  const ten = N.tenFor(r.ideas[0], drills);
  assert.ok(ten.spec ? drills.validateSpec(ten.spec).ok && drills.sureOf(ten.spec) !== "none" && ten.spec.facing === "bet" : drills.drill(ten.drill));
  const pre = N.review(session((d) => (!d.street ? of(d, "fold") : best(d))));
  show("folds everything before the flop", pre);
  assert.equal(pre.ideas[0].id, "pre-f");
  const more = N.tenFor(pre.ideas[0], drills); // a drill of the app where no description of the spot is sure enough
  assert.equal(more.spec ? more.spec.street : drills.drill(more.drill).street, more.spec ? "preflop" : 0);
});

test("a wrong reason behind the wrong plays is the idea, not the play a second time", () => {
  // Calls wherever the reason for it is wrong, and plays the rest right.
  const reason = (d) => (facing(d) && of(d, "call") >= 0 && ["price", "worse-bets", "ahead"].find((id) => R.judge(d, of(d, "call"), id).v === "wrong")) || null;
  const r = N.review(session((d) => (reason(d) ? of(d, "call") : best(d)), reason));
  show("calls every bet for the price", r);
  const x = r.ideas.find((y) => y.id === "light");
  assert.ok(x?.reason && x.said.v === "wrong");
  assert.equal(r.ideas.filter((y) => /^facing-c/.test(y.id)).length, 0);
  const both = r.ideas.flatMap((y) => y.es);
  assert.equal(new Set(both).size, both.length, "no hand is counted for two ideas");
});

test("random answers: no habit is claimed, no praise", async () => {
  // How far guessing gets hangs on the deck: with many spots where two plays are fine it is praised four times as often as on average. So several decks, each judged over many
  // sessions: praise in at most three sessions of a hundred overall, which is what two standard deviations allow (beatsGuessing() in coach-notes.js), and on no single deck more than one in ten.
  const SESSIONS = 200;
  const shares = [];
  let both = 0;
  for (const l of [deck, ...(await decks(4))]) {
    let praised = 0;
    for (let k = 0; k < SESSIONS; k++) {
      const r = N.review(session((d) => Math.floor(rand() * d.acts.length), null, l));
      if (!k && l === deck) show("random", r);
      praised += r.well.length > 0;
      both += !!r.both;
    }
    shares.push(praised / SESSIONS);
  }
  const mean = shares.reduce((a, b) => a + b, 0) / shares.length;
  const said = `praised ${shares.map((x) => `${(100 * x).toFixed(1)}%`).join(", ")} of the sessions on each deck, ${(100 * mean).toFixed(1)}% in all`;
  if (process.env.SHOW) console.log(`random: ${said}; both directions said in ${both} of ${SESSIONS * shares.length}`);
  assert.ok(mean <= 0.03, said);
  assert.ok(Math.max(...shares) <= 0.1, said);
  assert.ok(both >= 0.3 * SESSIONS * shares.length, `${both} told that it goes in both directions`);
});

test("a few hands say little, and that is said", () => {
  const r = N.review(session((d) => (facing(d) ? of(d, "fold") : best(d)), null, deck.slice(-6)));
  show("six hands", r);
  assert.match(N.howSure(r), /not how you play/);
  assert.deepEqual(r.well, []);
});

test("every idea has short words of its own", () => {
  for (const [play, id] of [["raise", "protect"], ["raise", "better-fold"], ["raise", "worse-call"], ["call", "draw"], ["call", "price"], ["fold", "behind"], ["check", "trap"], ["raise", "position"]]) {
    const x = onceOf(play, id);
    assert.ok(x.text.length <= 60 && x.truth && x.ask, x.id);
  }
  assert.equal(onceOf("raise", "no such reason"), null);
});
