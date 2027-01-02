// What the tutor teaches with: a whole hand walked through, two actions side by side, a lesson from the player's own
// mistakes, checks on figures, and chats that stay cheap and survive trouble. No page, and Claude is a stand-in.
import "../core/late-on.mjs"; // its subject is graded turns and rivers, also while none are graded
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { cards as C, decision, drills, engine, facts, load, model, stop, tutor } from "./app.mjs";
after(stop);

const S = await load("tutor-spotcard.js");
const W = await load("tutor-walk.js");
const X = await load("tutor-choices.js");
const L = await load("tutor-lesson.js");
const K = await load("tutor-check.js");
const M = await load("tutor-marks.js");
const more = await load("tutor-more.js");
const ai = await load("ai.js");

/* ---------- two actions side by side ---------- */

const say = (s) => Object.fromEntries(s.rows.map((r) => [r.id, r.cells]));
test("side by side: the solver's own numbers, for a bet and for a price", async () => {
  const d = await decision("btn-bb4-Kd8c5h|", "AhQh", "BB").catch(() => null) || await decision("btn-bb4-Kd8c5h|0", "AhQh", "BTN");
  for (const i of d.acts.keys()) for (const j of d.acts.keys()) {
    if (i === j) continue;
    const s = await X.sideBySide(d, i, j);
    const r = say(s);
    assert.deepEqual(r.ev.map((x) => (assert.match(x, / bb$/), parseFloat(x.replace("\u2212", "-")))), [i, j].map((k) => +d.ev[k].toFixed(2)));
    const gap = Math.abs(d.ev[i] - d.ev[j]);
    assert.equal(s.close, gap / d.pot < model.margin(d) || model.doubtful(d, i) || model.doubtful(d, j));
    if (s.close) assert.match(s.verdict, /Too close|in doubt/);
    else assert.match(s.verdict, new RegExp(`worth ${gap.toFixed(2)} bb more`));
    for (const k of [0, 1]) if (d.acts[[i, j][k]].t === "x" && r.fold) assert.equal(r.fold[k], "no bet");
  }
  assert.match(X.trustWords(d), /3-bet and 4-bet pots/);
});
test("side by side: before the flop without values it claims no cost", async () => {
  // The button: only the big blind's call has a measured value (bb-exact.js).
  const d = await decision("pf|f f r2.5", "9d9c"); // the chart calls and raises
  const call = d.acts.findIndex((a) => a.t === "c");
  const j = X.other(d, call);
  assert.notEqual(j, call);
  const s = await X.sideBySide({ ...d, ev: null }, call, j);
  assert.ok(!say(s).ev);
  assert.match(s.verdict, /^The chart .*\. (?:Both are right|\S+(?: to \S+)? is right, .* is a mistake)\. What the difference is worth the chart does not say\.$|About .* there is no verdict: .*\.$|Neither of the two is called right or wrong/);
  assert.doesNotMatch(s.verdict, /solver|neither is a mistake/);
  assert.doesNotMatch(s.verdict, /cost|bb\b/);
  assert.ok(say(s).price && say(s).have);
});
test("side by side by TSolver's chart: the verdict is that of the two grades, for every pair", async () => {
  const seen = new Set();
  for (const [k, h] of [["pf|f f f", "AhAd"], ["pf|f f f", "9c8d"], ["pf|f f", "Ac5h"], ["pf|f r2.5 f", "7s6s"], ["pf|f f f r2.5 f r11", "AhKh"], ["pf|f f f r2.5 f", "Qh4d"]]) {
    const d = await decision(k, h);
    for (const i of d.acts.keys()) for (const j of d.acts.keys()) {
      if (model.kindOf(d.acts[i]) === model.kindOf(d.acts[j])) continue;
      const g = [i, j].map((x) => model.grade(d, x));
      const { verdict } = await X.sideBySide(d, i, j);
      const open = g.filter((x) => x.gap).length;
      const bad = g.filter((x) => !x.gap && x.score < 100).length;
      const say = open === 2 ? /Neither of the two is called right or wrong/ : open ? (bad ? /is a mistake\. About .* there is no verdict/ : /is right\. About .* there is no verdict/) : bad === 2 ? /Both are wrong/ : bad ? /is right, .* is a (?:mistake|small slip)/ : /Both are right/;
      assert.match(verdict, say, `${k} ${h}: ${verdict}`);
      assert.doesNotMatch(verdict, /solver|undefined|null/i);
      seen.add(String(say));
    }
    assert.match(X.trustWords(d), /^Chart: TSolver/);
    assert.doesNotMatch(X.trustWords(d), /self-play|Rougher/);
  }
  assert.ok(seen.size >= 4, [...seen].join("\n"));
});
test("side by side: a first raise that was measured has the cost its grade names", async (t) => {
  globalThis.pokeyTsolver = "off"; // by our own charts, whose measurements this is about
  t.after(() => delete globalThis.pokeyTsolver);
  const d = await decision("pf|f f f", "Ad9c");
  const fold = d.acts.findIndex((a) => a.t === "f");
  const { loss } = model.grade(d, fold);
  assert.ok(!d.ev && loss > 0.05);
  const { verdict } = await X.sideBySide(d, fold, X.other(d, fold));
  assert.ok(verdict.includes(`Folding costs about ${loss.toFixed(2)} bb.`), verdict);
  assert.doesNotMatch(verdict, /not known/);
});
test("side by side: a small gap is never called a loss", () => {
  const d = { street: 1, pot: 10, toCall: 0, ev: [1, 1.03], freq: [0.5, 0.5], acts: [{ t: "x" }, { t: "b", to: 5 }], view: {} };
  assert.ok(X.tooClose(d, 0, 1));
  assert.ok(!X.tooClose({ ...d, ev: [1, 1.2] }, 0, 1));
  assert.ok(X.tooClose({ ...d, ev: [1, 1.2], limits: [0.3, 0.1] }, 0, 1), "with several players every value has its own limit");
});

/* ---------- how exact ---------- */

test("rougher pots are described so, plain ones are not", async () => {
  const four = await decision("btn-bb4-Kd8c5h|", "AhQh", "BB").catch(() => null) || await decision("btn-bb4-Kd8c5h|0", "AhQh", "BTN");
  assert.match(facts.exactness(four), /Rougher than usual/);
  assert.match(S.exactWords(S.pack(four)), /Rougher than usual/);
  assert.equal(facts.roughness({ key: "btn-bb-Kd8c5h|", title: "BTN vs BB, raised pot", street: 1 }), "");
  assert.match(facts.roughness({ key: "sb-bb-x|", title: "SB vs BB, limped pot", street: 1 }), /limped pots/);
  assert.match(facts.roughness({ k: "pf|f f f r2.5 f r11", s: 0 }), /3-bet/);
  assert.equal(facts.roughness({ k: "pf|f f f r2.5 f", s: 0 }), "");
});

/* ---------- a whole hand ---------- */

test("walk: what counts as asking for one", () => {
  const ask = (t) => W.walkAsk(t, { turns: [], ctx: {} });
  for (const t of [W.WALK, W.AGAIN, "walk me through a hand", "Can you walk me through a whole hand, street by street?", "play a hand with me", "guide me through an example hand"]) assert.match(ask(t)?.text || "", /\[\[walk hand="\w+" n="1"\]\]/, t);
  for (const t of ["Walk me through this hand", "walk me through a hand where I had aces and lost", "Go on", "How do I play a hand like this?"]) assert.equal(ask(t), null, t);
});
test("walk: a whole hand, decision by decision, with the solver's play after a mistake", async () => {
  const c = new tutor.Chat({ kind: "topic", title: "x", facts: [] });
  await c.send(W.WALK);
  const env = () => { const index = c.turns.length - 1; const src = /\[\[(.*?)\]\]/.exec(c.turns[index].text)[1]; return { chat: c, index, memo: () => c.shownIn(index)?.[src], note: (x) => c.noteShown(index, src, x), alive: () => true, go() {}, args: M.readMark(src).args }; };
  const until = async (f, what) => { for (let i = 0; i < 1500; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 40)); } throw new Error("waited for " + what); };
  let steps = 0;
  let first = null;
  for (; steps < 14; steps++) {
    const e = env();
    const card = await W.walkCard(e.args, {}, e);
    await until(() => e.memo()?.q || e.memo()?.end, "a card");
    if (e.memo().end) break;
    const w = c.walk;
    if (!first) first = w.hand;
    const { d } = w.now;
    assert.doesNotMatch(e.memo().say, /Solver: /, "an open step gives nothing away");
    assert.deepEqual(W.walkAsk("Go on", c).text, "It is your decision first. Pick one of the actions on the card above.");
    // The worst choice, which the hand must not follow after the flop.
    const worst = d.ev ? d.ev.indexOf(Math.min(...d.ev)) : 0;
    const best = model.mainOf(d);
    const i = steps % 2 ? worst : best;
    const buttons = card.el.all("act");
    assert.equal(buttons.length, d.acts.length);
    buttons[i].on.click[0]();
    await until(() => e.memo().lines, "the reasons");
    assert.equal(e.memo().a, i);
    if (d.street) {
      const g = model.grade(d, i);
      assert.equal(e.memo().went, d.freq[i] < 0.05 || g.score < 60 ? best : i);
      assert.match(e.memo().nums[0], /Your equity against/); // a figure, so it stands with the others
    }
    assert.match(e.memo().say, /Solver: /);
    assert.ok(more.chips(c, () => [], "").includes("Go on"));
    assert.ok(more.reply(more.CHOICES, c).about.decision === d);
    await c.send("Go on");
  }
  const end = env().memo().end;
  assert.ok(end, "the hand came to an end");
  assert.equal(end.rows.length, steps);
  assert.ok(c.walk.over);
  assert.deepEqual(more.chips(c, () => [], "off"), [W.AGAIN]);
  assert.ok(first.entry.line.some((t) => t !== "f"));
  // For a player who limped the charts have no decision, so such a hand begins on the flop.
  const limped = first.entry.line.slice(0, first.entry.line.findIndex((t) => String(t)[0] === "r")).includes("c");
  assert.ok(limped || end.rows.some((r) => r.street === "Preflop"), `the hand begins before the flop: ${first.entry.line}`);
  const doc = JSON.stringify(c.turns);
  assert.ok(doc.length < 200000);
  // The same steps draw again from what is stored, without the hand.
  const again = new tutor.Chat({ kind: "topic" }, { id: "z", ...JSON.parse(JSON.stringify({ title: "x", facts: [], turns: c.turns })) });
  const src = Object.keys(again.turns[1].shown)[0];
  const card = await W.walkCard(M.readMark(src).args, {}, { chat: again, index: 1, memo: () => again.shownIn(1)[src], note() {}, go() {} });
  assert.match(card.say, /answered/);
  clearTimeout(c.later);
});
test("walk: leaving while the next step is worked out and coming back shows that step, once", async () => {
  for (let round = 0; round < 3; round++) {
    const c = new tutor.Chat({ kind: "topic", title: "x", facts: [] });
    await c.send(W.WALK);
    const keys = [];
    for (let n = 0; n < 14; n++) {
      const index = c.turns.length - 1;
      const src = /\[\[(.*?)\]\]/.exec(c.turns[index].text)[1];
      const env = { chat: c, index, memo: () => c.shownIn(index)?.[src], note: (x) => c.noteShown(index, src, x), alive: () => true, go() {} };
      const draw = () => W.walkCard(M.readMark(src).args, {}, env);
      await draw(); // left behind
      await new Promise((r) => setTimeout(r, 5));
      const card = await draw();
      const ready = () => (env.memo()?.end ? card.el.all("tm-steps-table").length : card.el.all("act").length);
      for (let i = 0; i < 1500 && !ready(); i++) await new Promise((r) => setTimeout(r, 40));
      assert.ok(ready(), "the card on screen is filled");
      if (env.memo().end) break;
      await new Promise((r) => setTimeout(r, 30));
      const { d } = c.walk.now;
      assert.deepEqual(env.memo().q.c, d.hero.cards, "the hand on the card is the one that is judged");
      assert.ok(!keys.includes(d.key), `the same decision twice: ${d.key}`);
      keys.push(d.key);
      card.el.all("act")[model.mainOf(d)].on.click[0]();
      for (let i = 0; i < 1500 && !env.memo().lines; i++) await new Promise((r) => setTimeout(r, 40));
      await c.send("Go on");
    }
    assert.ok(c.walk.over);
    clearTimeout(c.later);
  }
});
test("walk: the hand goes on after a reload, from an open step and from an answered one", async () => {
  const until = async (f, what) => { for (let i = 0; i < 1500; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 40)); } throw new Error("waited for " + what); };
  const reload = (c) => (clearTimeout(c.later), c.walk?.hand?.stop(), new tutor.Chat({ kind: "topic" }, { id: c.id, ...JSON.parse(JSON.stringify({ title: "x", facts: [], turns: c.turns })) }));
  let late = 0;
  for (let round = 0; round < 4; round++) {
    let c = new tutor.Chat({ kind: "topic", title: "x", facts: [] });
    await c.send(W.WALK);
    const draw = async () => {
      const index = c.turns.length - 1;
      const src = /\[\[(.*?)\]\]/.exec(c.turns[index].text)[1];
      const env = { chat: c, index, memo: () => c.shownIn(index)?.[src], note: (x) => c.noteShown(index, src, x), alive: () => true, go() {} };
      return { env, card: await W.walkCard(M.readMark(src).args, {}, env) };
    };
    const seen = [];
    for (let n = 0; n < 14; n++) {
      let { env, card } = await draw();
      await until(() => env.memo()?.end || card.el.all("act").length, "a card");
      if (env.memo().end) break;
      const was = env.memo().q;
      if ((n + round) % 2) {
        c = reload(c);
        assert.deepEqual(W.walkChips(c), ["End this hand"], "an open step");
        ({ env, card } = await draw());
        await until(() => card.el.all("act").length && c.walk.now, "the same step again");
        for (const k of ["k", "c", "b", "acts", "pot", "h"]) assert.deepEqual(env.memo().q[k], was[k], k);
        late += was.s > 0;
      }
      assert.ok(!seen.some((q) => q.k === was.k), "no decision twice");
      if (seen.length) assert.deepEqual(was.c, seen[0].c, "the same cards to the end");
      if (seen.length) assert.deepEqual(was.b.slice(0, seen.at(-1).b.length), seen.at(-1).b, "the board grows");
      seen.push(was);
      card.el.all("act")[model.mainOf(c.walk.now.d)].on.click[0]();
      await until(() => env.memo().lines, "the reasons");
      if ((n + round) % 2 === 0) {
        c = reload(c);
        assert.ok(W.walkChips(c).includes("Go on"));
        ({ env, card } = await draw());
        await until(() => W.walkSpot(c), "the solution of the answered step");
        assert.equal(W.walkSpot(c).decision.key, was.k);
        late += was.s > 0;
      }
      await c.send("Go on");
    }
    const e = Object.values(c.turns.at(-1).shown)[0].end;
    assert.ok(e && c.walk.over);
    assert.equal(e.rows.length, seen.length);
    if (e.villain) assert.equal(new Set([...e.villain, ...e.mine, ...e.board]).size, 9, "no card twice");
    assert.equal(W.walkChips(reload(c)), null, "a hand that is over is not taken up again");
  }
  assert.ok(late > 0, "it was tried after the flop too");
});
test("walk: a hand ended on purpose, or left before its first decision, is not offered again", () => {
  const src = 'walk hand="ab" n="1"';
  const store = [{ role: "assistant", text: `[[${src}]]`, shown: { [src]: {} } }];
  assert.equal(W.walkAsk("Go on", { ctx: {}, turns: [...store, { role: "assistant", text: "Hand ended before a decision, so nothing was counted." }] }), null);
  assert.match(W.walkAsk("Go on", { ctx: {}, turns: store }).text, /cannot go on/);
});
test("walk: a hand cut short by a reload says so", () => {
  const c = { ctx: {}, turns: [{ role: "assistant", text: '[[walk hand="ab" n="1"]]', shown: { 'walk hand="ab" n="1"': { q: {} } } }] };
  assert.match(W.walkAsk("Go on", c).text, /loaded anew/);
  assert.deepEqual(W.walkChips(c), [W.AGAIN]);
});

/* ---------- a lesson from the player's own mistakes ---------- */

const NOW = 1.8e12;
const ans = (o) => ({ t: NOW, k: "btn-bb-Kd8c5h|0.1.1.Ts.0", d: "turn-barrel", s: 2, c: C.parse("Ac4c"), b: C.parse("Kd8c5hTs"), p: "BTN", a: 1, acts: ["x", "b5", "b10"], f: [5, 80, 15], e: [1, 1.8, 1.7], g: "best", l: 0, pot: 10, n: "BTN vs BB", ...o });
const pre = (o) => ans({ k: "pf|f f f r2.5 f", d: "bb-defend", s: 0, c: C.parse("Kh7c"), b: [], p: "BB", acts: ["f", "c", "r11"], f: [10, 80, 10], e: null, l: null, pot: 4, n: "BB facing a BTN raise", ...o });
test("lesson: taken from the idea that costs most, with the player's own hands", () => {
  const miss = (o) => ans({ a: 0, g: "blunder", l: 0.8, ...o });
  const l = [pre({ a: 0, g: "mistake" }), pre(), miss({ c: C.parse("QcJc") }), miss({ t: NOW + 1, l: 1.2 }), ans(), ans()];
  assert.equal(L.weakest(l).topic.id, "turn-barrel");
  const { text, shown } = L.lessonOf(l);
  assert.match(text, /Betting again on the turn.*2 of 4 went wrong, 2\.00 bb given up/s);
  assert.match(text, /few hands prove no habit/);
  assert.deepEqual(M.split(text).filter((x) => x.kind).map((x) => x.kind), ["moment", "moment", "lesson", "quiz"]);
  assert.equal(shown['moment n="1"'].a, 0);
  assert.ok(S.sound(shown['moment n="1"'].q));
  assert.match(shown['moment n="1"'].say, /1\.20 bb lost/, "the dearest comes first");
});
test("lesson: nothing to learn from is said plainly", () => {
  assert.match(L.lessonOf([]).text, /no answers of yours/);
  assert.match(L.lessonOf([ans(), ans()]).text, /no mistake to learn from/);
  assert.equal(L.lessonAsk("What is a mistake?"), null);
  assert.ok(L.lessonAsk("teach me from my mistakes"));
});

/* ---------- follow-ups ---------- */

test("follow-ups: taken off every answer and offered as buttons", async () => {
  const { text, next } = M.followUps("Call here.\n\nFollow-ups: What if the turn is an ace? | Why not raise?");
  assert.equal(text, "Call here.");
  assert.equal(next.length, 2);
  assert.equal(M.followUps("Call here.\n\nFollow", true).text, "Call here.");
  const c = { ctx: { kind: "topic" }, turns: [{ role: "user", text: "q" }, { role: "assistant", text, next }] };
  assert.deepEqual(more.chips(c, () => ["Usual"], ""), [...next, "Usual"]);
  c.turns.at(-1).cut = true;
  assert.equal(more.chips(c, () => ["Usual"], "")[0], more.FINISH);
});

/* ---------- figures nobody gave ---------- */

test("figures: invented ones are found, sizes, sums and supposed cases let through", () => {
  const given = ["Solver play: Check 30% (EV 2.10 bb), Bet 33% 45% (EV 2.35 bb), Bet 75% 25% (EV 2.31 bb).", "BB folds 41%."];
  const bad = (t) => K.doubts(t, { given }).loose;
  assert.deepEqual(bad("The big blind folds 57% here."), ["57%"]);
  assert.deepEqual(bad("Betting earns 3.40 bb."), ["3.40 bb"]);
  for (const t of ["BB folds 41%.", "They continue 59% of the time.", "Together the bets make 70%.", "The gap is 0.25 bb.", "A 50% pot bet needs folds 33% of the time.", "If they folded 90% you would bet more.", "They fold about 40%.", "Bet 60% on such cards.", "At 200 bb deep this changes."]) assert.equal(bad(t), undefined, t);
});
test("figures: another hand than the player's is found", () => {
  const o = { hole: C.parse("QhJh"), board: C.parse("Kd8c5h") };
  assert.ok(K.doubts("You have top pair here.", o).misread);
  assert.equal(K.doubts("You have no pair yet.", o).misread, undefined);
});

/* ---------- long chats and trouble, over our own server ---------- */

const turnsOf = (n, size) => [{ role: "user", content: "R".repeat(100) + "facts", fixed: 100 }, { role: "user", content: "q0" }, ...Array.from({ length: n }, (_, i) => [{ role: "assistant", content: `a${i} ` + "x".repeat(size) }, { role: "user", content: `q${i + 1}` }]).flat()];
test("long chats: cut back once, then the same beginning is sent again", () => {
  assert.equal(ai.tidy(turnsOf(3, 1000)).length, 7);
  let changes = 0;
  let was = null;
  for (let n = 1; n < 60; n++) {
    const now = ai.tidy(turnsOf(n, 10000));
    assert.ok(now.reduce((s, t) => s + t.content.length, 0) <= 121000);
    now.forEach((t, i) => assert.equal(t.role, i % 2 ? "assistant" : "user"));
    assert.equal(now.at(-1).content.split("\n")[0], `q${n}`);
    if (was && JSON.stringify(now.slice(0, was.length)) !== JSON.stringify(was)) changes++;
    was = now;
  }
  assert.ok(changes > 0 && changes < 14, `${changes} times in 59 questions`);
  assert.match(was[0].content, /left out/);
});
const sse = (l) => new Response(l.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(""), { status: 200 });
/** Answers from a stand-in server; `f(body, n)` gives the events of request n. */
async function served(f, run) {
  const plain = globalThis.fetch;
  const sent = [];
  const store = await load("store.js");
  const was = store.server.info;
  store.server.info = { tutor: true, user: { id: 1 } };
  globalThis.window ??= {};
  if (!navigator.onLine) Object.defineProperty(globalThis, "navigator", { value: { onLine: true, hardwareConcurrency: 4 }, configurable: true });
  globalThis.fetch = async (u, o) => {
    if (!String(u).includes("api/tutor")) return plain(u, o);
    sent.push(JSON.parse(o.body));
    return sse(await f(sent.at(-1), sent.length));
  };
  try { return { out: await run().catch((e) => e), sent }; } finally { globalThis.fetch = plain; store.server.info = was; }
}
const call = (id, name = "look") => ["done", { stop_reason: "tool_use", content: [{ type: "tool_use", id, name, input: {} }] }];
const said = (t, stop = "end_turn") => [["text", { text: t }], ["done", { stop_reason: stop, content: [] }]];
const tool = (execute) => ({ name: "look", description: "", inputSchema: { type: "object" }, execute });

test("server: the standing instructions travel as a block of their own", async () => {
  const { sent } = await served(() => said("Yes."), () => ai.ask(turnsOf(1, 10)));
  const [a, b] = sent[0].messages[0].content;
  assert.equal(a.text, "R".repeat(100));
  assert.match(b.text, /facts/);
});
test("server: a broken tool call goes back to Claude as words", async () => {
  const { out, sent } = await served((_, n) => (n === 1 ? [call("1", "nonsense")] : n === 2 ? [call("2")] : said("Done.")), () => ai.ask([{ role: "user", content: "q" }], { tools: [tool(async () => { throw new Error("No such card."); })] }));
  assert.equal(out.text, "Done.");
  assert.match(sent[1].messages.at(-1).content[0].content, /no tool with that name/);
  assert.match(sent[2].messages.at(-1).content[0].content, /No such card/);
});
test("server: after the last lookup Claude is asked to answer", async () => {
  const { out, sent } = await served((b) => (JSON.stringify(b.messages.at(-1)).includes("last lookup") ? said("With what I have: call.") : [call("x" + b.messages.length)]), () => ai.ask([{ role: "user", content: "q" }], { tools: [tool(async () => "1")] }));
  assert.equal(out.text, "With what I have: call.");
  assert.equal(sent.length, 6);
});
test("server: Stop works while a lookup runs", async () => {
  const c = new AbortController();
  const t = Date.now();
  const { out } = await served(() => [call("1")], () => ai.ask([{ role: "user", content: "q" }], { signal: c.signal, tools: [tool(() => (setTimeout(() => c.abort(), 30), new Promise(() => {})))] }));
  assert.equal(out.code, "cancelled");
  assert.ok(Date.now() - t < 3000);
});

/* ---------- the chat around it ---------- */

test("chat: what the app added stays in the history, is not stored, and doubts are kept with the answer", async () => {
  const c = new tutor.Chat({ kind: "topic", title: "x", facts: ["BB folds 41%."] });
  const { sent } = await served((_, n) => said(n === 1 ? "BB folds 88% here.\n\nFollow-ups: Why so many? | What if I bet big?" : "Sorry, 41%.", n === 1 ? "max_tokens" : "end_turn"), async () => {
    await c.send("How often?", { note: "[From the app: be brief.]", lookups: false });
    await c.send("Sure?", { lookups: false });
  });
  assert.deepEqual(c.turns[1].loose, ["88%"]);
  assert.equal(c.turns[1].cut, true);
  assert.deepEqual(c.turns[1].next, ["Why so many?", "What if I bet big?"]);
  assert.doesNotMatch(c.turns[1].text, /Follow-ups/);
  const [a, b] = sent.map((x) => x.messages);
  assert.deepEqual(b.slice(0, 1), a, "the second question begins with exactly what the first one sent");
  assert.match(b.at(-1).content, /did not find these figures.*88%/);
  assert.equal(c.turns[3].loose, undefined);
  const store = await load("store.js");
  assert.doesNotMatch(JSON.stringify(store.get("chats", c.id)), /be brief/);
});
