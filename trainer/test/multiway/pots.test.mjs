// The stored multiway pots and everything read from them.   node --test "trainer/test/multiway/*.test.mjs"
// Runs on the real library in web/data/multi, so it also checks a freshly built one.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";

const L = await load("multiway-lib.js");
L.TURNS.shown = true; // turns are not shown for now (hidden-turns.test.mjs); what is tested here has to hold once they are again
const D = await load("drills.js");
const M = await load("model.js");
const W = await load("why.js");
const MW = await load("multiway.js");
const C = await load("cards.js");
const Live = await load("multiway-live.js");
const { MULTI_LESSONS } = await load("multiway-lessons.js");
const { LESSONS, PARTS } = await load("lessons.js");
after(stop);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const ix = await L.multiIndex();

const PO = await load("playout.js");
test("every decision in a stored pot can be led up to by the hand itself", async () => {
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets) for (const x of s.nodes) {
      const v = pot.node(s.k, x.s);
      const d = { street: v.street, board: v.board, pot: v.pot, seats: L.seatsAt(v), history: L.history(pot, v.k, v.path) };
      const l = PO.playout(d);
      assert.ok(l, `${e.id} ${v.key}: ${d.history.join("; ")} | ${d.pot}`);
      l.at(-1).seats.forEach((q, i) => (near(q.stack, d.seats[i].stack, 0.011, v.key), near(q.bet, d.seats[i].bet, 0.06, v.key)));
    }
  }
});

test("who folded a blind before the flop has paid it", async () => {
  const pot = await L.openPot("co-btn-bb-Kd8c5h");
  const v = pot.node(2);
  const at = L.seatsAt(v);
  assert.deepEqual([at[0].folded, at[0].stack, at[2].stack], [true, 99.5, 100]);
  const l = PO.playout({ street: v.street, board: v.board, pot: v.pot, seats: at, history: L.history(pot, v.k, v.path) });
  assert.deepEqual([l[0].seats[0].stack, l[0].seats[0].bet], [99.5, 0.5], "the hand begins with a blind of 0.5 out of 100");
});

test("a hand is dealt only where betting as a whole can be told from the best play, not only each size of it", () => {
  const v = { acts: [{ t: "x" }, { t: "b", to: 2.5 }, { t: "b", to: 5.6 }], open: [], margin: (_, i) => [0.3, 0.41, 0.44][i] };
  const d = (small) => ({ acts: v.acts, freq: [1, 0, 0], ev: [1.14, small, 0.48], limits: [0.3, 0.41, 0.44], pot: 7.5, street: 3, board: [], multi: {} });
  assert.equal(M.grade(d(0.71), 1, { simple: true }).score < 100, false, "0.43 behind: betting is not called wrong");
  assert.equal(MW.gradable(v, d(0.71)), false, "so the hand is not dealt");
  assert.equal(MW.gradable(v, d(0.69)), true);
});

test("how exact a stored pot is, in the words of its list", async () => {
  // The list says it once for all of them: flops are a rough guide, and so is a street on which nothing is graded; else turns a good one, rivers nearly exact.
  const H = await load("how-exact.js");
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets) {
      const v = pot.node(s.k, []);
      assert.equal(H.howExact(v).id, v.doubt === null ? "rough" : ["", "rough", "good", "near"][v.street], `${e.id} ${s.board} ${v.gain}`);
      assert.doesNotMatch(H.howExact(v).say, /%|bb/);
    }
  }
  const here = { street: 3, solvedHere: true, settled: false, gain: 0.001 };
  assert.equal(H.howExact(here).tag, "First impression");
  assert.equal(H.howExact({ ...here, street: 2, settled: true, held: 0.08 }).id, "rough", "the first figure counts, as in exactness()");
  assert.equal(H.roughest([H.howExact({ ...here, settled: true }), H.howExact(here)]).id, "first");
});

test("every stored pot adds up", async () => {
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    assert.equal(pot.streets[0].board, e.board);
    for (const s of pot.streets) for (const x of s.nodes) {
      const v = pot.node(s.k, x.s);
      const at = `${e.id} ${v.key}`;
      assert.ok(v.live.length >= 2 && v.in[v.p], at);
      near(v.eq.reduce((t, y) => t + (y ?? 0), 0), 1, 0.01, `${at} equities`);
      near(v.mix.reduce((t, y) => t + y, 0), 1, 0.01, `${at} mix`);
      near(v.toCall, Math.min(v.stacks[v.p], Math.max(...v.bets) - v.bets[v.p]), 0.011, `${at} price`);
      const mix = v.acts.map(() => 0);
      let tot = 0;
      for (const [c, h] of v.hands) {
        near(h.freq.reduce((t, y) => t + y, 0), 1, 1e-6, `${at} shares of a hand`);
        assert.ok(h.eq === null || (h.eq >= 0 && h.eq <= 1), at);
        const f = v.acts.findIndex((a) => a.t === "f");
        // Where big mistakes are marked no value is stored: NaN, so that nothing can be made of it by accident.
        if (v.marked) assert.ok(e.marks && h.ev.every(Number.isNaN) && h.marks.every((i) => i >= 0 && i < v.acts.length), at);
        else if (f >= 0) near(h.ev[f], 0, 0.021, `${at} folding is worth nothing`);
        // Nobody can win more than all chips in play or lose more than their own stack.
        if (!v.marked) assert.ok(h.ev.every((y) => y >= -v.stacks[v.p] - 0.02 && y <= v.pot + v.stacks.reduce((t, z) => t + z, 0)), at);
        const w = v.reach[v.p][c];
        tot += w;
        h.freq.forEach((y, i) => (mix[i] += w * y));
      }
      if (v.odds > 0.02) mix.forEach((y, i) => near(y / tot, v.mix[i], 0.02, `${at} average of the hands`));
      if (x.s.length) {
        const up = pot.node(s.k, x.s.slice(0, -1));
        const a = up.acts[x.s.at(-1)];
        near(v.pot, up.pot + (a.t === "c" ? up.toCall : a.to ? a.to - up.bets[up.p] : 0), 0.011, `${at} pot`);
      }
      assert.ok(v.behind.every((q) => v.in[q] && q !== v.p), at);
    }
  }
});

test("the library covers raised and limped pots, and one opponent to compare with", () => {
  for (const k of ["raised pot", "limped pot", "heads-up"]) assert.ok(ix.some((x) => x.kind === k), k);
  assert.ok(ix.some((x) => x.seats.length > 3), "more than three players");
});

test("later streets follow a line that was played", async () => {
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets.slice(1)) {
      const t = pot.trail(s.k, []);
      assert.equal(t.at(-1).card, s.cards.at(-1));
      assert.ok(pot.has(s.from[0], s.from[1].slice(0, -1)), `${e.id} street ${s.k}`);
      const h = L.history(pot, s.k, []);
      assert.ok(h.includes(`Flop ${C.prettyAll(pot.cards)}`) && h.some((y) => /^Turn /.test(y)));
    }
  }
});

test("an answer is wrong only when it costs clearly more than the solution can be off", async () => {
  const d = { street: 1, pot: 10, freq: [0.02, 0.98], ev: [1, 1.5], limits: [0.6, 0.05], acts: [{ t: "x" }, { t: "b", to: 5 }] };
  assert.equal(M.grade(d, 0).score, 100);
  assert.equal(M.grade(d, 0).grade, "unsure");
  assert.equal(M.grade(d, 1).grade, "unsure", "the answer that came out ahead is not proven either");
  assert.ok(M.grade({ ...d, limits: [0.1, 0.05] }, 0).score < 60);
  assert.ok(M.grade({ ...d, limits: undefined }, 0).score < 60, "heads-up spots are graded as before");
  assert.ok(L.margin(0.2, 0.05) >= 0.5 - 1e-9 && L.margin(0, 0) === 0.05);
});

for (const x of D.DRILLS.filter((y) => y.multi && !y.marked)) test( // the drill on marks: marked.test.mjs
  `drill ${x.id} deals sound spots`, async () => {
  const seen = new Set();
  let answered = 0;
  for (let i = 0; i < 40; i++) {
    const d = await x.make({ avoid: seen });
    assert.ok(!seen.has(d.sig));
    seen.add(d.sig);
    assert.ok(d.seats.filter((s) => !s.folded).length >= 3, "three players");
    assert.equal(d.seats[d.hero.seat].hero, true);
    const g = d.acts.map((_, k) => M.grade(d, k));
    assert.ok(g.some((y) => y.score === 100));
    g.forEach((y, k) => {
      if (y.score < 100) assert.ok(y.loss > d.limits[k], "wrong only beyond the margin");
      if (d.freq[k] >= 0.15) assert.equal(y.score, 100, `${d.key} calls the solver's own play wrong`);
      const w = W.why(d, k);
      const said = [...w.lines, w.tip, W.hint(d), ...D.rangeSummary(d)].join("\n");
      assert.ok(!/NaN|undefined|null|Infinity/.test(said), said);
      const level = { ...d, ev: d.ev.map(() => 1) };
      assert.ok(!/NaN|undefined|null|Infinity/.test((MW.facts(level)).join(" ")), "all choices worth the same");
      if (d.board.length > 4) assert.ok(!/your outs|cards to come/.test(said), said);
    });
    if (g.some((y) => y.score < 100)) answered++;
    const a = JSON.parse(JSON.stringify(M.attempt(d, 0)));
    const again = await D.replay(a);
    assert.deepEqual(again.freq, d.freq);
    assert.equal(again.key, d.key);
    const like = await D.similar(a, {});
    assert.ok(like.multi);
  }
  assert.ok(answered >= 15, `only ${answered} of 40 spots have a wrong answer`);
});

test("limped pots: flops with three players are not graded and not dealt, later streets go by the table", async () => {
  const pot = await L.openPot("limp3-Kd8c5h");
  for (const s of pot.streets) {
    const v = pot.node(s.k, []);
    assert.equal(v.doubt, v.street === 1 ? null : L.DOUBT.stored[v.street][3]);
    assert.equal(v.notYet, "", "the kind of pot is not what stands in the way");
  }
  const raised = (await L.openPot("btn-sb-bb-Kd8c5h")).node(0);
  assert.equal(raised.doubt, null, "raised ones are not graded either");
  const v = pot.node(0);
  const [c] = [...v.hands].find(([c]) => v.reach[v.p][c] > 0.5);
  const d = MW.decision(v, [...C.COMBOS[c]].reverse());
  d.acts.forEach((_, i) => assert.equal(M.grade(d, i).grade, "unsure"));
  assert.match(W.why(d, 0).lines[0], /^Uncertain: with three players on the flop, our solution is too rough to say which choice is right\. It would/);
  assert.equal(await MW.askMulti({ kind: "x", street: [1] }, { used: new Set(), want: ["f", "up", "c", "x"], rnd: () => 0.5 }), null, "no question of a lesson either");
});

for (const id of ["mw-bet", "mw-limp", "mw-face"]) test(`${id} goes on dealing without flops, at every level`, async () => {
  const x = D.drill(id);
  const turns = L.gradedStreets(x.plan, { here: true }).includes(2) || L.gradedStreets(L.CROWD_DRILLS[id]).includes(2);
  assert.ok(x.available && x.street === (turns ? 2 : 3) && x.blurb.endsWith(turns ? " Turns and rivers only: flops are not graded." : " Rivers only: flops and turns are not graded."), x.blurb);
  for (const level of [1, 2, 3]) {
    const last = []; // practice keeps the latest 60 out
    for (let i = 0; i < 150; i++) {
      const d = await x.make({ level, avoid: new Set(last) });
      assert.ok((id === "mw-face" ? d.toCall > 0 : id === "mw-bet" ? !d.toCall : /^mw\|limp/.test(d.key)) && d.street > 1, d.key);
      assert.ok(d.acts.some((_, k) => M.grade(d, k).score === 100 && M.grade(d, k).grade !== "unsure"));
      last.push(d.sig);
      if (last.length > 60) last.shift();
    }
  }
});

test("streets with three players or more that are closed: nothing is graded, whatever the pot and whoever has bet, and what is shown says so", async () => {
  const TOLD = /^Uncertain: with (three|four) players on the (flop|turn|river), our solution is too rough to say which choice is right\. It would (fold|check|call|bet|raise) \d+% of the time\.$/;
  let [flops, later, graded] = [0, 0, 0];
  for (const e of ix.filter((x) => x.live > 2 && !x.marks)) { // with marks: marked.test.mjs
    const pot = await L.openPot(e.id);
    for (const s of pot.streets) for (const x of s.nodes) {
      const v = pot.node(s.k, x.s);
      if (!v || x.acts.length < 2) continue;
      const line = v.street === 1 ? null : Math.max(L.DOUBT.stored[v.street][Math.min(v.many, 4)], L.OWN_DOUBT[e.id]?.[v.street] || 0) || null;
      assert.equal(v.doubt, line, `${e.id} ${v.key}`);
      if (line !== null) { graded++; continue; }
      v.street > 1 ? later++ : flops++;
      for (const [c] of [...v.hands].slice(0, v.street > 1 ? 8 : 25)) {
        const d = MW.decision(v, [...C.COMBOS[c]].reverse());
        d.acts.forEach((_, i) => {
          assert.equal(M.grade(d, i).grade, "unsure");
          const w = W.why(d, i);
          assert.match(w.lines[0], TOLD);
          assert.match(w.plain.text, /^Take this answer as uncertain\./);
          assert.doesNotMatch([...w.lines, w.tip, w.plain.text, w.plain.tip].join(" "), /mistake|wrong|too close to call|the gap/i);
        });
      }
    }
  }
  assert.ok(flops > 100 && later + graded > 200 && graded > 50, `${flops} flops, ${later} closed later, ${graded} graded`);
});

test("rivers with four or more players: graded only where every mark was priced exactly", async () => {
  // The line in DOUBT rests on these two and on nothing else. Before another pot is added here its river takes the same check.
  const CHECKED = ["co-btn-sb-bb-Kd8c5h Kd8c5h2sTh", "limp4-Kd8c5h Kd8c5h2sTh"];
  if (L.DOUBT.stored[3][4] === null) return;
  const all = [];
  for (const e of ix.filter((x) => x.live > 3)) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets) if (s.cards.length === 5 && s.nodes.some((x) => pot.node(s.k, x.s)?.many > 3)) all.push(`${e.id} ${s.board}`);
  }
  assert.deepEqual(all.filter((x) => !CHECKED.includes(x)), [], "not checked against exact prices: check it, or close stored rivers with four players");
});

test("two players: a column of their own, with the figures they had", async () => {
  for (const [s, line] of [[1, 0.2], [2, 0.05], [3, 0.04]]) for (const facing of [false, true]) assert.equal(L.doubtOf(s, 2, false, "heads-up", facing), line);
  for (const [s, line] of [[1, null], [2, 0.05], [3, 0.04]]) assert.equal(L.doubtOf(s, 2, true), line);
  const solo = await L.openPot("btn-bb-Kd8c5h");
  assert.ok(solo.streets[0].nodes.every((x) => solo.node(0, x.s)?.doubt === 0.2));
});

test("the proofs of the lessons on several players still find their questions, none on an ungraded spot", async () => {
  const { nextQuestion } = await load("lesson-spots.js");
  for (const l of MULTI_LESSONS.filter((x) => x.prove?.some((p) => p.multi))) for (let round = 0; round < 5; round++) {
    const used = new Set();
    for (let at = 0; at < 8; at++) {
      const q = await nextQuestion(l.prove, { used, at });
      used.add(q.id);
      if (q.d?.multi) assert.notEqual(q.d.multi.node.doubt, null, `${l.id} ${q.id}`);
    }
  }
});

test("lessons: in the course once, and their questions can be answered", async () => {
  assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
  assert.deepEqual(PARTS.flatMap((p) => p.ids), LESSONS.map((l) => l.id));
  for (const l of MULTI_LESSONS) {
    for (const b of l.body) if (b.live) assert.ok(b.live === "crowd" || b.live === "shared" || Live.MULTI_LIVE[b.live], b.live);
    for (const c of l.checks) if (c.solver) {
      const q = await Live.multiQuestion(c.solver);
      assert.ok(q.good.some(Boolean) && !/NaN|undefined/.test(q.why), q.why);
      assert.ok(q.good.some((x) => !x), `${l.id}: ${c.solver.hand} has no wrong answer, pick another hand`);
    } else assert.ok(c.a[c.ok] && c.why);
    assert.ok(l.drills.some((d) => D.DRILLS.some((x) => x.id === d)), `${l.id} leads to a drill`);
  }
  assert.ok((await Live.versions("btn-sb-bb")).length > 0);
});

test("with one opponent the stored river agrees with the exact two-player solver", async (ctx) => {
  const { Tree, LATE } = await load("tree.js");
  const e = ix.find((x) => x.kind === "heads-up" && x.streets.some(([b]) => b.length === 10));
  const pot = await L.openPot(e.id);
  const s = pot.streets.find((x) => x.cards.length === 5);
  const v = pot.node(s.k, []);
  // The stored pot has no all-in here, so the exact solve gets none either: the same question for both.
  const allinSpr = LATE.river.allinSpr;
  LATE.river.allinSpr = 0;
  ctx.after(() => (LATE.river.allinSpr = allinSpr));
  const t = await new Tree({ board: v.board, ranges: v.reach, pot: v.pot, stacks: v.stacks, rake: "micro", sizes: { riverBet: [0.33, 0.75], riverRaise: [0.75], maxRaises: 2 } }).node([]);
  assert.deepEqual(t.acts.map((a) => a.t), v.acts.map((a) => a.t));
  // Mixed hands may be mixed another way, so what counts is the money: what the stored play is worth here,
  // and what it gives up when the exact solution puts a price on it.
  const sum = { mine: 0, theirs: 0, lost: 0, tot: 0 };
  for (const [c, h] of v.hands) {
    const x = t.at(c);
    const w = v.reach[0][c];
    sum.tot += w;
    h.freq.forEach((f, i) => ((sum.mine += w * f * h.ev[i]), (sum.theirs += w * x.freq[i] * x.ev[i]), (sum.lost += w * f * (Math.max(...x.ev) - x.ev[i]))));
  }
  near(sum.mine / sum.tot, sum.theirs / sum.tot, 0.01 * v.pot, "worth of the range");
  assert.ok(sum.lost / sum.tot < 0.005 * v.pot, `the stored play gives up ${sum.lost / sum.tot} bb`);
});

test("the pots are fetched when opened, not with the app itself", async () => {
  const { statics } = await import("../../server/src/static.js");
  const { fileURLToPath } = await import("node:url");
  const { shell, flops } = JSON.parse(await statics(fileURLToPath(new URL("../../web/", import.meta.url))).precache());
  const has = (l, f) => l.some(([p]) => p === f);
  assert.ok(has(shell, "data/multi/index.json") && ix.every((x) => has(flops, `data/multi/${x.id}.bin`)));
  assert.ok(!shell.some(([p]) => p.endsWith(".bin") && p.includes("multi/")));
});

test("a check that found too little is not believed before the river", async () => {
  assert.equal(L.trusted(0.004, 3), 0.025);
  assert.equal(L.trusted(0.04, 4), 0.04);
  assert.equal(L.trusted(0.0005, 5), 0.0005);
  for (const e of ix) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets) assert.doesNotMatch(L.exactness(pot.node(s.k, [])), /NaN|undefined/);
  }
});

test("a bet whose every size loses more than its own limit is not called right", async () => {
  const { grade } = await import("../../web/js/model.js");
  const at = (check, small, big) => ({ street: 3, pot: 6, toCall: 0, multi: {}, acts: [{ t: "x" }, { t: "b", to: 2 }, { t: "b", to: 4.5 }], freq: [0.6, 0.1, 0.3], ev: [check, small, big], limits: [0.3, 0.41, 0.44] });
  assert.equal(grade(at(1.14, 0.72, 0.48), 2, { simple: true }).grade, "unsure"); // behind by 0.42 and 0.66: under the widest limit, over both of their own
  assert.equal(grade(at(1.14, 0.72, 0.48), 0, { simple: true }).grade, "best");
  assert.equal(grade(at(1.14, 0.8, 0.48), 2, { simple: true }).grade, "unsure"); // one size is within its limit: no size and not the check has a grade then, so the big bet has none either
  assert.equal(grade(at(0.2, 0.8, 0.48), 2, { simple: true }).grade, "good"); // the check is behind by more than it can be off
});
