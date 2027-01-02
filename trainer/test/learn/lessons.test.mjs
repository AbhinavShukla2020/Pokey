// node --test trainer/test/learn/lessons.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install, stopWorkers } from "../core/shim.mjs";

install();
const { LESSONS, PARTS, lesson, minutes } = await import("../../web/js/lessons.js");
const { TERMS, cut, lookUp } = await import("../../web/js/glossary.js");
const S = await import("../../web/js/lesson-spots.js");
const book = JSON.parse(fs.readFileSync(new URL("../../web/data/lesson-spots.json", import.meta.url)));
const node = (s, b, n) => book.spots.find((x) => x.id === s && x.board === b)?.nodes[n];
test.after(() => stopWorkers());

test("every lesson is on the path once, says what it is for and how long it takes", () => {
  const ids = PARTS.flatMap((p) => p.ids);
  assert.deepEqual([...ids].sort(), LESSONS.map((l) => l.id).sort());
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(LESSONS.map((l) => l.id), ids);
  for (const l of LESSONS) {
    assert.ok(l.can && !/[.]$/.test(l.can), l.id);
    assert.ok(minutes(l) >= 3 && minutes(l) <= 15, `${l.id} ${minutes(l)}`);
    assert.ok(l.checks.length >= 3 && l.checks.every((c) => c.solver || (c.a[c.ok] && c.why)), l.id);
    assert.ok(l.prove || ["adjust", "limped"].includes(l.id), `${l.id} needs something to prove`);
  }
});

test("words are plain: no em dashes, no notation left in the text", () => {
  for (const l of LESSONS) for (const t of JSON.stringify(l).split('","')) assert.doesNotMatch(t, /\u2014/, l.id);
});

test("every example a lesson shows or asks about has been solved", () => {
  for (const l of LESSONS) for (const b of [...l.body, ...(l.prove || [])]) {
    for (const [, s, f, n] of b.live === "rows" ? b.rows : []) assert.ok(node(s, f, n), `${l.id}: ${s} ${f} ${n}`);
    for (const [s, f, n] of b.asks || []) assert.ok(node(s, f, n), `${l.id}: ${s} ${f} ${n}`);
    if (b.live === "sort") assert.ok(node(b.spot, b.board, b.node), `${l.id}: ${b.board} ${b.node}`);
    if (b.live === "order") for (const f of b.boards) assert.ok(node(b.spot, f, b.node), `${l.id}: ${f}`);
    if (b.live === undefined && b.spot) assert.ok(book.spots.some((x) => x.id === b.spot && x.nodes[b.node]), `${l.id}: ${b.spot} ${b.node}`);
  }
});

test("solved examples are sound: shares add up, exactness is stated, values fit the play", () => {
  for (const s of book.spots) for (const [id, n] of Object.entries(s.nodes)) {
    const at = `${s.id} ${s.board} ${id}`;
    assert.ok(Math.abs(n.mix.reduce((a, b) => a + b, 0) - 1) < 0.01, at);
    assert.ok(n.exploit > 0 && n.exploit <= 0.003, `${at} ${n.exploit}`);
    assert.ok(Math.abs(n.groups.reduce((a, g) => a + g[0], 0) - 1) < 0.02, at);
    const u = S.unpack(s, id);
    // What the solver nearly always does with a hand is worth about as much as anything else it could do.
    for (const h of u.hands) for (const [i, f] of h.freq.entries()) if (f > 0.9) assert.ok(Math.max(...h.ev) - h.ev[i] < 0.06 * n.pot, `${at} ${h.c}`);
  }
});

test("a big blind's hand is asked about with its graded plays, and calls and folds come as well as 3-bets", async () => {
  const seen = {};
  const used = new Set();
  const kinds = {};
  for (let i = 0; i < 24; i++) {
    const q = await S.nextQuestion(lesson("blinds").prove, { used, kinds, at: i });
    used.add(q.id);
    kinds[q.kind] = (kinds[q.kind] || 0) + 1;
    seen[q.kind] = (seen[q.kind] || 0) + 1;
    assert.deepEqual([q.acts, q.freq], [q.d.acts, q.d.freq], "what is shown is what is answered");
    assert.equal(q.acts.length < 3, /A 3-bet has no grade here/.test(q.say));
    assert.match(q.say, / to act\.$/);
    assert.ok(q.acts.some((_, k) => q.answer(k).right) && q.acts.some((_, k) => !q.answer(k).right), q.id);
  }
  assert.ok(Object.keys(seen).length === 3 && Math.max(...Object.values(seen)) <= 14, JSON.stringify(seen)); // it was nearly always a 3-bet
});

test("thin bets on the river are asked with checks among them, not bets alone", async () => {
  let seed = 9;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const n = { up: 0, x: 0 };
  for (let round = 0; round < 4; round++) {
    const [used, kinds] = [new Set(), {}];
    for (let at = 0; at < S.PROOF.of; at++) {
      const q = await S.nextQuestion(lesson("thinriver").prove, { used, kinds, rnd, at });
      used.add(q.id);
      kinds[q.kind] = (kinds[q.kind] || 0) + 1;
      n[q.kind]++;
    }
  }
  assert.ok(n.x >= 8, JSON.stringify(n)); // it was one in eight, so "bet" every time proved the lesson
});

test("each lesson deals a full round of different questions, clear ones, that no single answer passes", async () => {
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const l of LESSONS.filter((x) => x.prove)) {
    let same = 0;
    for (let round = 0; round < 3; round++) {
      const used = new Set();
      const kinds = {};
      const always = new Map();
      for (let i = 0; i < S.PROOF.of; i++) {
        const q = await S.nextQuestion(l.prove, { used, kinds, rnd, at: i });
        assert.ok(!used.has(q.id), l.id);
        used.add(q.id);
        kinds[q.kind] = (kinds[q.kind] || 0) + 1;
        const all = (q.options || q.acts).map((_, k) => q.answer(k));
        assert.ok(all.some((r) => r.right), `${l.id}: ${q.id} has no right answer`);
        assert.ok(all.some((r) => !r.right), `${l.id}: ${q.id} cannot be wrong`);
        for (const r of all) assert.doesNotMatch(r.why, /undefined|NaN|\u2014/, l.id);
        // The size of a bet is not asked, so both sizes are one answer.
        for (const k of new Set(all.flatMap((r, k) => (r.right ? [q.options ? k : q.acts[k].t] : [])))) always.set(k, (always.get(k) || 0) + 1);
      }
      same += Math.max(...always.values()) >= S.PROOF.pass;
    }
    assert.ok(same < 3, `${l.id}: always giving one answer passes`);
  }
});

test("sums in the questions", async () => {
  const seen = { price: 0, ways: 0 };
  for (let i = 0; i < 60; i++) {
    const q = await S.nextQuestion([{ price: true }]);
    const [, bet, pot] = q.ask.match(/(\d+) into (?:a pot of )?(\d+)|xx/) || q.ask.match(/bet of (\d+) into a pot of (\d+)/);
    const [b, p] = [+bet, +pot];
    const want = /equity does/.test(q.ask) ? b / (p + 2 * b) : /fold for you/.test(q.ask) ? b / (p + b) : p / (p + b);
    assert.equal(q.options[q.options.findIndex((_, k) => q.answer(k).right)], Math.round(want * 100) + "%", q.ask);
    seen.price++;
    const w = await S.nextQuestion([{ ways: true }]);
    assert.ok(new Set(w.options).size === w.options.length && w.options.length === 3);
    seen.ways++;
  }
  assert.deepEqual(seen, { price: 60, ways: 60 });
});

test("the glossary knows its words and links each once", () => {
  assert.equal(new Set(TERMS.map((t) => t.term.toLowerCase())).size, TERMS.length);
  for (const t of TERMS) {
    assert.ok(t.text.endsWith("."), t.term);
    if (t.lesson) assert.ok(lesson(t.lesson), `${t.term} points to ${t.lesson}`);
  }
  assert.equal(lookUp("Pot odds").term, "pot odds");
  const parts = cut("Pot odds and equity: a range with more equity bets.");
  assert.deepEqual(parts.filter((x) => typeof x !== "string").map((x) => x.word), ["Pot odds", "equity", "range"]);
  assert.equal(parts.map((x) => x.word || x).join(""), "Pot odds and equity: a range with more equity bets.");
  assert.equal(cut("range advantage")[0].term.term, "range advantage");
  assert.equal(cut("You 3-bet and they c-bet").filter((x) => x.word).length, 2);
});
