// Any line of the table DOUBT (multiway-lib.js) can be set to null, and everything else has to follow: what Practice deals, the drills on
// offer, the lessons, re-tests, words, past answers. Each line is closed here for the length of a test and then put back.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";

const [L, D, M, W, MW, C, G, H, R, X, Live, S, Card, F, Lead, T] = await Promise.all(["multiway-lib", "drills", "model", "why", "multiway", "cards", "guessed-answers", "how-exact", "retest", "crowd", "multiway-live", "lesson-spots", "tutor-spotcard", "tutor-facts", "tutor-lead", "tutor-spot"].map((f) => load(`${f}.js`)));
L.TURNS.shown = true; // turns are not shown for now (hidden-turns.test.mjs); what is tested here has to hold once they are again
const { MULTI_LESSONS } = await load("multiway-lessons.js");
const { LESSONS } = await load("lessons.js");
const { endlessMix } = await load("mix.js");
const { openQuestion } = await load("practice-open.js");
const P = await load("plain-multi.js");
const Crowd = await load("tutor-crowd.js");
const Bot = await load("playbot.js");
after(stop);
// Flops with marks are closed in the table like the others; what is said there instead has its own test (marked.test.mjs).
const ix = (await L.multiIndex()).filter((e) => !e.marks);
await MW.pots;

const stored = (s, ...cols) => cols.map((c) => [L.DOUBT.stored[s], c]);
const CASES = {
  "as it is": [],
  "stored turns, 3 players": stored(2, 3),
  "stored turns, 4 and more": stored(2, 4),
  "all stored turns": stored(2, 3, 4),
  "stored rivers, 3 players": stored(3, 3),
  "stored rivers, 4 and more": stored(3, 4),
  "all stored rivers": stored(3, 3, 4),
  "flops, 2 players": stored(1, 2),
  "everything with 2 players": [...stored(1, 2), ...stored(2, 2), ...stored(3, 2)],
  "every stored turn and river": [...stored(2, 3, 4), ...stored(3, 3, 4)],
  "everything": [1, 2, 3].flatMap((s) => [...stored(s, 2, 3, 4), ...[2, 3, 4].map((c) => [L.DOUBT.device[s], c])]),
};
const JUDGES = /mistake|clearly|very likely|too close to call|the gap|folding (?:is|would be) wrong|is the best|right play|leans? to/i;
// What says that nothing is judged may use such words.
const plain = (t) => t.replace(/Do not call the player's choice right or wrong, name no choice as the better one, and do not read a gap between the EVs as a mistake\./, "");

const id = (e, v) => `${e.id}|${v.key}`;
async function* nodes() {
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets) if (!s.live) for (const x of s.nodes) if (x.acts.length > 1) yield [e, pot.node(s.k, x.s)];
  }
}
const before = new Map();
for await (const [e, v] of nodes()) before.set(id(e, v), v.doubt);

for (const [name, lines] of Object.entries(CASES)) test(`closed: ${name}`, async () => {
  const was = lines.map(([row, c]) => row[c]);
  lines.forEach(([row, c]) => (row[c] = null));
  D.offer();
  try {
    // Closed in the table as it is, or for this test.
    const shut = (v, e) => before.get(id(e, v)) === null || lines.some(([row, c]) => row === L.DOUBT.stored[v.street] && c === Math.min(v.many, 4));
    // The spots themselves: nothing graded where the line is closed, everything as before elsewhere.
    let n = 0;
    for await (const [e, v] of nodes()) {
      assert.equal(v.doubt, shut(v, e) ? null : before.get(id(e, v)), id(e, v));
      const a = { s: v.street, k: `mw|${id(e, v)}`, acts: v.acts.map((y) => y.t + (y.to ?? "")), g: "blunder", l: 3, pot: v.pot };
      assert.equal(G.noLonger(a), shut(v, e), `a past answer at ${a.k}`);
      if (!shut(v, e) || n++ % 7) continue;
      const c = [...v.hands.keys()].find((y) => v.reach[v.p][y] > 0.3) ?? [...v.hands.keys()][0];
      const d = MW.decision(v, [...C.COMBOS[c]].reverse());
      assert.match(H.howExact(v).say, /^Rough guide\..*Single plays are not graded here/);
      const q = Card.pack(d);
      const s = await T.findSpot({ kind: "decision", decision: d, chosen: 0 });
      assert.match(T.crowdSay(s), /too rough to grade/);
      assert.equal(T.dealable(s, d.hero.cards, 0), null);
      await assert.rejects(T.provenHands(s, "call", d.hero.cards), /too rough to pick/);
      d.acts.forEach((_, i) => {
        assert.equal(M.grade(d, i).grade, "unsure");
        assert.equal(M.grade(d, i, { simple: true }).grade, "unsure");
        assert.equal(Card.gradeOf(q, i).grade, "unsure");
        const w = W.why(d, i);
        const all = plain([...w.lines, w.tip, w.plain.text, w.plain.tip, W.hint(d), ...d.multi.facts(), ...F.decisionFacts(d, i, d.multi.facts())].join("\n"));
        assert.doesNotMatch(all, JUDGES, `${a.k}: ${JUDGES.exec(all)}`);
        assert.match(w.lines[0], /^Uncertain: with (two|three|four) players on the (flop|turn|river), our solution is too rough/);
        assert.match(Lead.opening({ decision: d, chosen: i }).note, /are not graded, because the solution is too rough/);
      });
      assert.equal(await openQuestion({ q: { a: M.attempt(d, 0), more: {} } }, {}), null, "a question left open there does not come back");
      await assert.rejects(D.similar(M.attempt(d, 0), {}), /not graded/);
    }

    // The drills: each deals only what is graded, or is not there and says so.
    const has = (dr) => ix.some((e) => e.live > 2 && (!dr.plan.kind || e.kind === dr.plan.kind) && (dr.plan.street || []).some((s) => (dr.id !== "mw-late" || s > 1) && L.doubtOf(s, e.live, false, e.kind) !== null));
    for (const dr of MW.MULTI_DRILLS.filter((x) => !x.marked)) {
      assert.equal(dr.available, has(dr), dr.id);
      assert.equal(D.DRILLS.includes(dr), has(dr), `${dr.id} in the list`);
      assert.equal(L.deals(dr.id), has(dr));
      if (!has(dr)) {
        assert.equal(dr.error, MW.NOTHING);
        assert.equal(dr.quick, false);
        const t = performance.now();
        await assert.rejects(dr.make({}), new RegExp(MW.NOTHING));
        assert.ok(performance.now() - t < 500, "at once");
        continue;
      }
      assert.equal(dr.error, undefined);
      for (const s of [1, 2, 3]) if (dr.id !== "mw-late" || s > 1) assert.equal(new RegExp(`only: .*${["", "flop", "turn", "river"][s]}s.* not graded`).test(dr.blurb), !dr.plan.street.includes(s), dr.blurb);
      let [dealt, told] = [0, 0];
      for (const level of [1, 2, 3]) for (const weak of [false, true]) {
        const last = [];
        for (let i = 0; i < 12; i++) {
          const d = await dr.make({ level, weak, avoid: new Set(last) });
          last.push(d.sig);
          assert.notEqual(d.multi.node.doubt, null, d.key);
          assert.ok(!G.noLonger(M.attempt(d, 0)));
          assert.ok(d.acts.some((_, k) => M.counts(M.grade(d, k))), `${d.key} has an answer that is graded`);
          dealt++;
          if (d.acts.some((_, k) => M.grade(d, k).score < 100)) told++;
        }
      }
      assert.ok(told > dealt * 0.8, `${dr.id}: only ${told} of ${dealt} have an answer that is surely wrong`); // the rest are close calls, as before
    }
    // Endless goes on, with or without them.
    const mix = endlessMix({ solve: async () => false });
    for (let i = 0; i < 25; i++) {
      const d = await mix.source({ avoid: new Set(), signal: new AbortController().signal });
      if (d.multi && !d.marks) assert.notEqual(d.multi.node.doubt, null); // every kind of spot is on here, so the flops with marks come up as well
    }

    // Re-tests: none where nothing can be dealt.
    for (const [k, s] of [["flop", 1], ["turn", 2], ["river", 3]]) {
      const l = R.layout(`crowd-facing-fold-${k}`);
      const on = L.gradedStreets({ facing: "bet" }).includes(s);
      assert.equal(!!l, on, k);
      if (!on) assert.equal(R.dueFor({ id: `crowd-facing-fold-${k}`, at: 0 }, [], [], 1e12).shut, true);
      for (const x of l?.drills || []) assert.ok(D.drill(x).available);
    }
    for (const x of R.layout("multi-pair")?.drills || []) assert.ok(D.drill(x).available);
    // The table in Progress.
    const c = X.crowd([]);
    for (const x of c.streets) {
      if (x.drill) assert.ok(L.comesUp(x.drill, x.street) && D.drill(x.drill).available);
      if (x.say === "none") assert.ok(!L.gradedStreets({ street: [x.street] }).length);
    }
    assert.ok(X.crowdSay(c) && X.crowdFacts(c).length);

    // Lessons: every question asked is one with an answer, and a lesson that has none says so.
    for (const l of MULTI_LESSONS) {
      const open = l.prove.some((x) => L.gradedStreets(x.multi).length);
      const used = new Set();
      if (!open) await assert.rejects(S.nextQuestion(l.prove, { used }), (e) => e.shut === true);
      else for (let at = 0; at < 8; at++) {
        const q = await S.nextQuestion(l.prove, { used, at });
        used.add(q.id);
        assert.notEqual(q.d.multi.node.doubt, null, `${l.id} ${q.id}`);
      }
    }
    for (const l of LESSONS) for (const q of l.checks || []) if (q.solver?.multi) {
      const r = await Live.multiQuestion(q.solver).catch((e) => e);
      if (L.DOUBT.stored[(q.solver.multi.street || 0) + 1][3] === null) assert.ok(r.shut && /not graded/.test(r.message), `${l.id}: ${r.message}`);
      else assert.ok(r.good.some((y) => !y) && r.good.some(Boolean));
    }
  } finally {
    lines.forEach(([row, c], i) => (row[c] = was[i]));
    D.offer();
  }
});

test("the words for what is not graded follow the table", () => {
  const was = [2, 3].map((s) => ({ ...L.DOUBT.stored[s] }));
  const set = (s, three, more) => Object.assign(L.DOUBT.stored[s], { 3: three ? 0.05 : null, 4: more ? 0.05 : null });
  try {
    for (const [s, name] of [[2, "turns"], [3, "rivers"]]) {
      set(2, true, true), set(3, true, true);
      assert.deepEqual(L.notGraded(), ["flops"]);
      set(s, false, true);
      assert.deepEqual(L.notGraded(), ["flops", `${name} with three players`]);
      set(s, false, false);
      assert.deepEqual(L.notGraded(), ["flops", name]);
      set(s, true, false);
      assert.deepEqual(L.notGraded(), ["flops", `${name} with four or more players`]);
    }
  } finally {
    [2, 3].forEach((s, i) => Object.assign(L.DOUBT.stored[s], was[i]));
  }
});

test("an answer on a turn solved on the device goes by the device's lines, with the most careful of them where the number of players is not known", () => {
  const a = { s: 2, k: "mw|co-btn-sb-bb-Kd8c5h|0.0.0.0.0~2s.1", acts: ["x", "b4"], g: "best", l: 0, pot: 10 };
  const [row, kept] = [L.DOUBT.device[2], L.DOUBT.stored[2]];
  const was = [{ ...row }, { ...kept }];
  try {
    Object.assign(row, { 3: 0.05, 4: 0.05 }), Object.assign(kept, { 3: 0.05, 4: 0.05 });
    assert.equal(G.noLonger(a), false);
    row[3] = null;
    assert.equal(G.noLonger(a), true);
    assert.equal(G.noLonger({ ...a, np: 4 }), false);
    assert.equal(G.noLonger({ ...a, k: "mw|co-btn-sb-bb-Kd8c5h|1.0" }), false, "a stored turn has its own");
    Object.assign(row, { 3: 0.05, 4: null });
    assert.deepEqual([a, { ...a, np: 3 }, { ...a, np: 4 }].map(G.noLonger), [true, false, true]);
  } finally {
    Object.assign(row, was[0]), Object.assign(kept, was[1]);
  }
});

test("three-player turns solved on the device, while their line is closed: a true reason everywhere, no grade, and none is solved or dealt", async () => {
  const row = L.DOUBT.device[2];
  const was = row[3];
  try {
    row[3] = null;
    assert.equal(L.doubtOf(2, 3, true), null);
    assert.equal(L.notYet(2, 3, true), L.CHECKING);
    for (const [s, n, here] of [[2, 3, false], [2, 4, true], [3, 3, true], [2, 2, true], [1, 3, true]]) assert.notEqual(L.notYet(s, n, here), L.CHECKING);
    // A stored turn taken for one solved on the device: the same data, only where it comes from differs.
    let n = 0;
    for (const e of ix.filter((x) => x.live === 3)) {
      const pot = new L.Pot((await L.openPot(e.id)).data.buffer);
      const s = pot.streets.find((x) => x.cards.length === 4);
      if (!s) continue;
      Object.assign(s, { live: true, settled: true });
      const v = pot.node(s.k);
      assert.deepEqual([v.street, v.many, v.solvedHere, v.doubt, v.notYet], [2, 3, true, null, L.CHECKING]);
      const c = [...v.hands.keys()].find((y) => v.reach[v.p][y] > 0.3);
      const d = MW.decision(v, [...C.COMBOS[c]].reverse());
      assert.ok(H.howExact(v).say.endsWith(L.CHECKING));
      assert.ok(Crowd.openLine(d).startsWith(L.CHECKING) && Crowd.roughAt(v).startsWith(L.CHECKING));
      d.acts.forEach((_, i) => {
        assert.equal(M.grade(d, i).grade, "unsure");
        assert.equal(M.grade(d, i, { simple: true }).grade, "unsure");
        const w = W.why(d, i);
        assert.ok(w.lines[0].includes(L.CHECKING) && w.plain.text.startsWith(L.CHECKING), w.plain.text);
        assert.ok(P.plainMulti(d, i).text.startsWith(L.CHECKING));
        const said = plain([...w.lines, w.tip, w.plain.text, w.plain.tip, W.hint(d), ...d.multi.facts()].join("\n"));
        assert.doesNotMatch(said, JUDGES, said);
        assert.doesNotMatch(said, /too rough to say/);
      });
      n++;
    }
    assert.ok(n >= 3, `${n} turns`);
    // Older answers: neither right nor wrong any more, whatever they were graded.
    for (const g of ["best", "good", "mistake", "blunder"]) for (const np of [3, undefined]) assert.equal(G.noLonger({ s: 2, k: "mw|co-btn-bb-Kd8c5h|0.0.0~2s.1", acts: ["x", "b4"], g, l: 3, pot: 10, np }), true);
    // Practice solves ahead rivers only, and deals no such turn.
    const late = D.drill("mw-late");
    assert.deepEqual(L.gradedStreets(late.plan, { saw: [3], here: true }), [3]);
    const signal = new AbortController().signal;
    for (let i = 0; i < 3; i++) await D.stock(late, { signal });
    let here = 0;
    const look = (d) => {
      const v = d.multi?.node;
      if (!v || d.marks) return;
      assert.notEqual(v.doubt, null, d.key);
      if (v.solvedHere) (here++, assert.equal(v.street, 3, d.key));
    };
    for (let i = 0; i < 40; i++) look(await late.make({ level: 1 + (i % 3) }));
    assert.ok(here > 0, "some were solved here");
    const mix = endlessMix({ solve: async () => false });
    for (let i = 0; i < 40; i++) look(await mix.source({ avoid: new Set(), signal }));
    // The bot table: said, and nothing is solved for it.
    const notes = [{ street: 2, at: 0, state: "wait" }];
    let asked = 0;
    await Bot.gradeCrowd({}, { street: 2, from: 0, known: true, seats: [0, 1, 2] }, notes, async () => asked++, 1000);
    assert.deepEqual([asked, notes[0].state, notes[0].why], [0, "none", L.CHECKING]);
  } finally {
    row[3] = was;
  }
});

test("a bet that the range hardly ever makes gets no mark while SELDOM is on, and changes no other grade; off, it changes nothing", async () => {
  const river = async (f) => { for (const e of ix.filter((x) => x.live > 2)) { const pot = await L.openPot(e.id); for (const s of pot.streets) if (s.cards.length === 5) for (const x of s.nodes) if (x.acts.length > 1) f(e, pot.node(s.k, x.s)); } };
  const grades = (v) => [...v.hands].filter((_, k) => k % 23 === 0).map(([c]) => { const d = MW.decision(v, C.COMBOS[c]); return [d, d.acts.map((_, i) => [false, true].map((simple) => { const g = M.grade(d, i, { simple }); return g.grade + (g.close ? "~" : ""); }))]; });
  const off = new Map();
  assert.equal(L.SELDOM.share, 0, "off until somebody has chosen the line");
  await river((e, v) => (assert.deepEqual(v.open, []), off.set(id(e, v), grades(v))));
  let [gone, kept, freed] = [0, 0, 0];
  L.SELDOM.share = 0.01;
  try {
    await river((e, v) => {
      const was = off.get(id(e, v));
      for (const i of v.open) assert.ok(["b", "r"].includes(v.acts[i].t) && v.mix[i] < 0.01);
      grades(v).forEach(([d, g], n) => g.forEach(([full, simple], i) => {
        const [a, b] = was[n][1][i];
        if (v.open.includes(i)) {
          if (d.freq[i] < 0.15) assert.ok(full === "unsure" || /^(best|good)/.test(full), `${id(e, v)} ${full}`);
          if (/^(inacc|mist|blund)/.test(a) && full === "unsure") gone++;
          return;
        }
        // Every other mark stays; an answer that was only in doubt because of such a bet may become clear.
        if (/^(inacc|mist|blund)/.test(a)) assert.equal(full, a, `${id(e, v)} ${i}`);
        if (full === a) kept++; else (assert.ok(a === "unsure" || a.endsWith("~"), `${a} to ${full}`), freed++);
        if (/^(inacc|mist|blund)/.test(b) && simple !== b) assert.ok(v.open.length, `${id(e, v)} ${b} to ${simple}`);
      }));
    });
  } finally {
    L.SELDOM.share = 0;
  }
  console.log(`   ${gone} marks gone, ${kept} answers as before, ${freed} answers clearer`);
  assert.ok(gone > 0 && kept > 1000);
});

// Hands dealt in the tests above may have left rivers solved here in this pot; those have the line for the device.
test("the river of 9s8s6d has a wider line of its own: marks can only go, and no other pot changes", async () => {
  const ID = "btn-sb-bb-9s8s6d";
  const own = L.OWN_DOUBT[ID];
  assert.deepEqual(L.OWN_DOUBT, { [ID]: { 3: 0.06 } });
  const wrong = (v) => [...v.hands].map(([c]) => { const d = MW.decision(v, C.COMBOS[c]); return d.acts.map((_, i) => /^(inacc|mist|blund)/.test(M.grade(d, i).grade)); });
  const all = async (see) => { for (const e of ix) { const pot = await L.openPot(e.id); for (const s of pot.streets) if (!s.live) for (const x of s.nodes) see(e, pot.node(s.k, x.s)); } };
  const river = [];
  await all((e, v) => {
    const table = L.doubtOf(v.street, v.many, false, e.kind, L.faced(v.acts));
    if (e.id === ID && v.street === 3) (assert.equal(v.doubt, 0.06, id(e, v)), v.acts.length > 1 && river.push([v, wrong(v)]));
    else assert.equal(v.doubt, table, id(e, v));
  });
  let [stay, gone] = [0, 0];
  delete L.OWN_DOUBT[ID];
  try {
    for (const [v, now] of river) wrong(v).forEach((was, h) => was.forEach((w, i) => (assert.ok(w || !now[h][i], `${v.key}: a new mark`), w && (now[h][i] ? stay++ : gone++))));
  } finally {
    L.OWN_DOUBT[ID] = own;
  }
  console.log(`   ${stay} marks stay, ${gone} go`);
  assert.ok(stay > 0 && gone > 0);
});

test("the wider line of 9s8s6d never makes a play look better than no grade", async () => {
  const ID = "btn-sb-bb-9s8s6d", own = L.OWN_DOUBT[ID];
  const pot = await L.openPot(ID);
  const nodes = pot.streets.filter((s) => !s.live).flatMap((s) => s.nodes.map((x) => pot.node(s.k, x.s))).filter((v) => v?.street === 3 && v.acts.length > 1);
  const marks = (v, opt) => [...v.hands].map(([c]) => { const d = MW.decision(v, C.COMBOS[c]); return d.acts.map((_, i) => M.grade(d, i, opt).grade); });
  const RANK = { blunder: 0, mistake: 1, inaccuracy: 2 };
  assert.equal(nodes.length, 21);
  for (const opt of [{}, { simple: true }]) {
    const now = nodes.map((v) => marks(v, opt));
    delete L.OWN_DOUBT[ID];
    try {
      nodes.forEach((v, n) => marks(v, opt).forEach((was, h) => was.forEach((g, i) => {
        const to = now[n][h][i];
        const ok = to === g || to === "unsure" || (g in RANK && to in RANK && RANK[to] > RANK[g]); // gone, or a step milder and still wrong
        assert.ok(ok, `${v.key} ${i}: ${g} became ${to}`);
      })));
    } finally {
      L.OWN_DOUBT[ID] = own;
    }
  }
});

test("rivers with three or more players: a play that longer solves did not repeat has no grade, and neither the reasons nor the figures call it wrong", async () => {
  const RANK = { blunder: 0, mistake: 1, inaccuracy: 2 };
  let [plays, gone] = [0, 0];
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    const some = pot.streets.some((s) => s.nodes.some((x) => x.wide));
    const three = pot.streets.some((s) => s.cards.length === 5) && e.live > 2;
    assert.equal(some, three, `${e.id}: every river of three or more players was looked at, and no other`);
    for (const s of pot.streets) for (const x of s.nodes) {
      if (!x.wide) continue;
      const v = pot.node(s.k, x.s);
      assert.equal(x.wide.length, x.acts.length);
      for (const [c, h] of v.hands) {
        if (!h.wide) continue;
        const cards = C.COMBOS[c];
        const d = MW.decision(v, cards);
        const now = [{}, { simple: true }].map((opt) => d.acts.map((_, i) => M.grade(d, i, opt)));
        for (const i of h.wide) {
          assert.ok(!M.counts(now[0][i]), `${id(e, v)} ${c} ${i}: ${now[0][i].grade}`);
          assert.ok(!L.judge(d.ev, d.limits, i).sure);
          const say = P.plainMulti(d, i);
          assert.ok(["again", "unseen"].includes(say.code), `${id(e, v)} ${c} ${i}: ${say.code} ${say.text}`);
          assert.ok(!/very likely a mistake|the gap is|probably a mistake/.test(MW.why(d, i).lines.join(" ")));
          plays++;
        }
        const { wide } = h;
        delete h.wide;
        const was = [{}, { simple: true }].map((opt) => { const y = MW.decision(v, cards); return y.acts.map((_, i) => M.grade(y, i, opt)); });
        h.wide = wide;
        was.forEach((l, k) => l.forEach((g, i) => {
          const to = now[k][i].grade;
          assert.ok(to === g.grade || to === "unsure" || (g.grade in RANK && RANK[to] > RANK[g.grade]), `${id(e, v)} ${c} ${i}: ${g.grade} became ${to}`);
          if (to === "unsure" && M.counts(g)) gone++;
        }));
      }
    }
  }
  console.log(`   ${plays} plays with a line of their own, ${gone} grades gone, sizes and kinds counted`);
  assert.ok(gone > 0);
});
