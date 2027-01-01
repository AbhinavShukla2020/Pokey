// The three-way flops on which big mistakes are marked.   node --test trainer/test/multiway/marked.test.mjs
// The marks are held against the counted costs of both solutions (counted/*.txt.gz: decision, action, hand, then own and exact cost of solution 1 and 2, then
// the exact cost with the best play on turn and river, of 1 and 2, in % of the pot, "-" where the judge did not look), which were written out by other code than the files of the app. Then every sentence about such a hand.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import { load, stop } from "../tutor/app.mjs";

const [L, C, M, MW, W, D, H, F, Lead, Say, T, G, Tr, V, Rd, Re] = await Promise.all(["multiway-lib", "cards", "model", "multiway", "why", "drills", "how-exact", "tutor-facts", "tutor-lead", "study-say", "tutor-crowd", "guessed-answers", "trust", "plain-multi", "multiway-read", "reasons"].map((f) => load(`${f}.js`)));
after(stop);
await MW.pots;
/** A flop has marks only with its counted costs beside it (counted/write.py). */
const FLOPS = fs.readdirSync(new URL("./counted/", import.meta.url)).filter((f) => f.endsWith(".txt.gz")).map((f) => f.slice(0, 6)).sort();
const ix = await L.multiIndex();
const open = (f) => L.openPot(`btn-sb-bb-${f}`);
const counted = (f) => zlib.gunzipSync(fs.readFileSync(new URL(`./counted/${f}.txt.gz`, import.meta.url))).toString().trim().split("\n");
/** The solver's numbers of the decisions by the way there: it counts a decision before what follows it. */
function ways(lines) {
  const acts = lines.map((l) => l.replace(/^\d+ \[|\]$/g, "").split(", "));
  const out = new Map();
  let id = 0;
  const go = (way, s) => {
    const n = id++;
    out.set(way.join("."), n);
    acts[n].forEach((a, i) => {
      const t = { p: s.p, bet: [...s.bet], in: [...s.in], left: new Set(s.left) };
      t.left.delete(s.p);
      if (a === "Fold") t.in[s.p] = false;
      else if (a === "Call") t.bet[s.p] = Math.max(...s.bet);
      else (t.bet[s.p] = +a.match(/\d+/)[0]), (t.left = new Set([0, 1, 2].filter((q) => q !== s.p && t.in[q] && t.bet[q] < 9750)));
      const next = [1, 2].map((d) => (s.p + d) % 3).find((q) => t.left.has(q) && t.in[q]);
      if (next !== undefined && t.in.filter(Boolean).length > 1) go([...way, i], { ...t, p: next });
    });
  };
  go([], { p: 0, bet: [0, 0, 0], in: [true, true, true], left: new Set([0, 1, 2]) });
  assert.equal(id, lines.length);
  return out;
}

/** Marks by the rule that another solver prices under 1% of the pot, held and free (on the flops it solved only held: that alone), and the sister raises: [flop, choices up to there, choice, hands]. */
const OUT = [
  ["AhJd3d", "0.0.2", { t: "r", to: 19.67 }, "Ad2d Ad4d Ad5d Ad6d Ad7d Ad8d Ad9d AdTd"],
  ["AhJd3d", "0.0.3.0", { t: "c" }, "2cJc 2sJc 2cJh 2dJh 2sJh 8cJc 8hJc 6dJc 6hJc 6sJc 6cJh 6sJh"],
  ["AhTh6s", "0.0.3.0", { t: "c" }, "5c6h 5d6h 6h8c 6h8d 3c6h 3s6h 6cKh"],
  // Js8s4c: under 1% held and in a solve of its own that stopped just short of its target.
  ["Js8s4c", "1.1.2", { t: "c" }, "8hAh"],
  ["Js8s4c", "3.0", { t: "c" }, "9dAs 9hAs 9cAs AsTd AsTh AsTc"],
  ["Js8s4c", "1.1.2.0", { t: "c" }, "6s8d 6s8h 6s8c"],
  ["Js8s4c", "2.1", { t: "r", to: 23.89 }, "AsKs"],
  ["Js8s4c", "0.0.3.0", { t: "c" }, "4hAh AdQs AhQs AcQc"],
  ["Js8s4c", "0.0.2.1", { t: "c" }, "6sJc 6sJd 6sJh"],
  // Nothing in a solve of its own, 7 to 8% held.
  ["AhJd3d", "3", { t: "r", to: 29.05 }, "ThAc ThAs QdAc QdAs QhAs"],
  // Flops without a solve of its own: every mark under 1% held.
  ["JhTh9c", "0.0.1.2.0", { t: "c" }, "KdAc KsAc KdAd KsAd KcAs KdAs KsAs"],
  ["JhTh9c", "0.0.2.0", { t: "c" }, "7dKd 7sKs"],
  ["JhTh9c", "1.2", { t: "c" }, "8hKd 8hKs"],
  ["JhTh9c", "2.0", { t: "r", to: 19.67 }, "9hJc 9hJd 9hJs"],
  ["JhTh9c", "2.1", { t: "c" }, "TcKd TdKd TsKd TcKs TdKs TsKs"],
  ["JhTh9c", "3.0", { t: "c" }, "TcAc"],
  ["Qs9c4c", "0.0.2.1", { t: "r", to: 23.89 }, "8sJs JsKd"],
  ["Qs9c4c", "0.0.3.0", { t: "c" }, "8sTs"],
  ["Qs9c4c", "2.1", { t: "r", to: 23.89 }, "6cAc"],
  ["KhJsTd", "0.0.2.1", { t: "r", to: 23.89 }, "TcJh JhKs"],
  ["KcTc7d", "2.0", { t: "c" }, "2hAc"],
];
/**
 * Bets and raises that the range makes under 3% of the time in one of our two solutions, on the six flops that no solve of another solver's own has cleared: they have no mark,
 * but for the raises of three-back.txt, which all three prices put at least 20% of the pot behind.
 * Worked out by other code than three-flops.mjs. For each flop the marks before this rule and after it (and after OUT), then [choices up to there, the bet or raise to, marks it had, marks it has].
 */
const RARE = {
  JhTh9c: [10245, 9738, ["", 9.37, 0], ["0", 5.62, 0], ["0", 9.37, 18], ["0.0", 9.37, 0], ["0.2", 19.67, 293, 153], ["2", 19.67, 444, 362], ["3", 29.05, 470, 349], ["3.0", 29.05, 334, 209]],
  KhJsTd: [7024, 6900, ["", 2.47, 0], ["", 5.62, 0], ["", 9.37, 3], ["0", 2.47, 0], ["0", 5.62, 9], ["0", 9.37, 78], ["0.0", 9.37, 0], ["0.0.2", 19.67, 78, 64], ["0.0.3", 29.05, 81, 63]],
  Js8s4c: [10351, 9977, ["0", 5.62, 0], ["0", 9.37, 2], ["0.0.2.1", 23.89, 311, 229], ["0.0.3.0", 29.05, 160], ["3", 29.05, 434, 322]],
  KcTc7d: [10382, 10381, ["0", 5.62, 0], ["0", 9.37, 0]],
  Qs9c4c: [11376, 10610, ["", 9.37, 0], ["0", 5.62, 0], ["0", 9.37, 20], ["0.0.3.0", 29.05, 407], ["3", 29.05, 392, 225], ["3.0", 29.05, 343, 175]],
  JcTd4c: [10912, 10435, ["0", 5.62, 1], ["0", 9.37, 3], ["0.0.3.0", 29.05, 356], ["3", 29.05, 427, 310]],
  AhTh6s: [10485, 10478], // passed on just these bets in a solve of the other solver's own
  AhJd3d: [12197, 12172], // the same
};
/** The marks on such raises that stay: [flop, choices up to there, raise to, hands]. */
const BACK = fs.readFileSync(new URL("../../three-back.txt", import.meta.url), "utf8").trim().split("\n").map((l) => l.split(" ")).map(([f, way, to, ...hands]) => [f, way, +to / 100, hands]);
const backAt = (f, way, to) => new Set((BACK.find((x) => x[0] === f && x[1] === way && x[2] === to)?.[3] || []).map((h) => C.combo(...C.parse(h))));
const steps = (way) => (way ? way.split(".").map(Number) : []);
test("a bet or raise that the range hardly ever makes has no mark, except on the two flops that were cleared and for the raises that three prices put far behind", async () => {
  assert.deepEqual(Object.keys(RARE).sort(), FLOPS);
  assert.equal(BACK.reduce((t, x) => t + x[3].length, 0), 2461);
  for (const [f, way, to, hands] of BACK) assert.equal(hands.length, RARE[f].slice(2).find((x) => x[0] === way && x[1] === to)[3], `${f} ${way}`);
  for (const [f, [, , ...bets]] of Object.entries(RARE)) {
    const pot = await open(f);
    for (const [way, to] of bets) {
      const stay = backAt(f, way, to);
      const v = pot.node(0, steps(way));
      const a = v.acts.findIndex((x) => x.to === to);
      assert.ok(a >= 0, `${f} ${way} ${to}`);
      assert.ok(v.mix[a] < 0.035, `${f} ${way} ${to}: ${v.mix[a]}`);
      for (const [c, h] of v.hands) {
        assert.equal(h.marks.includes(a), stay.has(c), `${f} ${way} ${to} ${c}`);
        if (c % 40 || stay.has(c)) continue;
        const d = MW.decision(v, [...C.COMBOS[c]], { drill: "mw-flop" });
        const g = M.grade(d, a);
        assert.deepEqual([g.grade, M.labelOf(g), g.loss], ["unsure", "Not marked", null]);
        assert.doesNotMatch(plainOf(W.why(d, a).plain.text), PRAISE);
      }
    }
  }
});
test("the marks taken out one by one have none, and are never called good", async () => {
  let n = 0;
  for (const [f, way, act, hands] of OUT) {
    const v = (await open(f)).node(0, steps(way));
    const a = v.acts.findIndex((x) => x.t === act.t && x.to === act.to);
    assert.ok(a > 0, `${f} ${way}`);
    for (const h of hands.split(" ")) {
      const cards = C.parse(h);
      const c = C.combo(...cards);
      assert.ok(!v.hands.get(c)?.marks.includes(a), `${f} ${h}`);
      const d = MW.decision(v, cards, { drill: "mw-flop" });
      const g = M.grade(d, a);
      assert.deepEqual([g.grade, M.labelOf(g), g.loss], ["unsure", "Not marked", null]);
      assert.doesNotMatch(plainOf(W.why(d, a).plain.text), PRAISE);
      n++;
    }
  }
  assert.equal(n, 78);
});

test("every mark, and only those, is one that both solutions give by the tested rule", async () => {
  for (const f of FLOPS) {
    const lines = counted(f);
    const way = ways(lines.filter((l) => l.startsWith("# ")).map((l) => l.slice(2)));
    const want = new Set();
    const far = new Set(); // at least 20% behind by the judge of both solutions, with the best play later
    let gone = 0;
    for (const l of lines) if (!l.startsWith("#")) {
      const [n, a, c, ...x] = l.split(" ");
      assert.equal(x.length, 6);
      if (x.includes("-") || !(+x[0] > 20 && +x[2] > 20 && +x[1] > 10 && +x[3] > 10)) continue;
      // Far behind only for a player who plays turn and river badly: no mark.
      if (+x[4] > 10 && +x[5] > 10) want.add(`${n} ${a} ${c}`);
      else gone++;
      if (+x[4] >= 20 && +x[5] >= 20) far.add(`${n} ${a} ${c}`);
    }
    const [before, now, ...bets] = RARE[f];
    assert.equal(want.size, before, f);
    const pot = await open(f);
    const nth = (at, to) => pot.node(0, steps(at)).acts.findIndex((x) => x.to === to);
    for (const [at, to, n, stays = 0] of bets) {
      const gone = [...want].filter((k) => k.startsWith(`${way.get(at)} ${nth(at, to)} `));
      assert.equal(gone.length, n, `${f} ${at} ${to}`);
      const stay = backAt(f, at, to);
      assert.equal(stay.size, stays);
      // Only raises of a bet, and not the big blind's after check, check, a bet of 125% and a fold.
      if (stays) assert.ok(pot.node(0, steps(at)).toCall > 0 && at !== "0.0.3.0");
      const left = gone.filter((k) => stay.has(+k.split(" ")[2]));
      assert.equal(left.length, stays, `${f} ${at} ${to}`);
      left.forEach((k) => assert.ok(far.has(k), `${f} ${k}`));
      gone.forEach((k) => left.includes(k) || want.delete(k));
    }
    for (const [g, at, act, hands] of OUT) if (g === f) for (const h of hands.split(" ")) assert.ok(want.delete(`${way.get(at)} ${act.to ? nth(at, act.to) : 1} ${C.combo(...C.parse(h))}`), `${f} ${h} has no mark by the rule`);
    assert.equal(want.size, now, f);
    const got = new Set();
    for (const y of pot.streets[0].nodes) {
      const v = pot.node(0, y.s);
      assert.ok(way.has(v.path.join(".")), v.key);
      // Read from the bytes, hands that the first solution never brings here among them.
      const s = pot.streets[0];
      const l = pot.combos(0, v.p);
      const at = s.at0 + y.off + v.acts.length * l.length;
      l.forEach((c, i) => v.acts.forEach((_, a) => s.data.getInt16(at + 2 * (a * l.length + i), true) && got.add(`${way.get(v.path.join("."))} ${a} ${c}`)));
      for (const [c, h] of v.hands) for (const a of v.acts.keys()) assert.equal(h.marks.includes(a), want.has(`${way.get(v.path.join("."))} ${a} ${c}`), `${f} ${v.key} ${c} ${a}`);
    }
    assert.equal(got.size, want.size, f);
    for (const k of want) assert.ok(got.has(k), `${f} ${k}`);
    assert.ok(want.size > 500);
    assert.ok(gone > 200, `${f}: ${gone}`);
  }
});

test("only the flops that passed have marks, and the table of what is graded stands as it was", async () => {
  assert.deepEqual(ix.filter((x) => x.marks).map((x) => x.id).sort(), FLOPS.map((f) => `btn-sb-bb-${f}`));
  // Tested and failed, or not finished: none of them may come in.
  for (const f of ["8s6s3s", "Kh7c3s", "JsJh7s", "Th8s2s", "As9h3c", "KhKd7h", "5c3h2s", "9d4s3c", "KsTc2c"]) assert.ok(!ix.some((x) => x.board === f), f);
  assert.equal(L.DOUBT.stored[1][3], null);
  for (const x of ix) {
    const pot = await L.openPot(x.id);
    for (const s of pot.streets) assert.equal(pot.node(s.k).marked, !!x.marks);
    if (x.marks) assert.deepEqual([pot.streets.length, pot.node(0).doubt, x.pot, x.stack, x.full, x.line.join(" ")], [1, null, 7.5, 97.5, 100, "f f f r2.5 c c"]);
  }
});

test("the ranges are those of the app's own charts today", async () => {
  const other = await L.openPot("btn-sb-bb-Kd8c5h");
  for (const f of FLOPS) {
    const pot = await open(f);
    const [a, b] = [pot.start(0), other.start(0)];
    const off = new Set([...pot.cards, ...other.cards]);
    a.forEach((r, q) => r.forEach((w, c) => C.COMBOS[c].some((x) => off.has(x)) || assert.ok(Math.abs(w - b[q][c]) < 2e-4, `${f} ${q} ${c}: ${w} ${b[q][c]}`)));
  }
});

const PRAISE = /\b(correct|right play|good play|well played|best play here|is fine|is right\b(?! or)|best (?:play|choice|move|one)|Better:)/i;
const plainOf = (t) => t.replace(/no solution is proven best|not (?:what is|proof that it is|which one is) right|does not (?:mean|make it) right|Do not call it good, fine or correct|Never call the choice good, fine or correct|behind the best (?:one|play)|Which play is best was not measured, so name none as the best or the better one|do not say which play is best/gi, "");
test("no word about such a hand calls a play right, names a price or a value, or breaks", async () => {
  for (const f of FLOPS) {
    const pot = await open(f);
    for (const y of pot.streets[0].nodes) {
      const v = pot.node(0, y.s);
      const list = [...v.hands.keys()].filter((c) => v.reach[v.p][c] > 0.05).filter((_, i) => i % 23 === 0);
      for (const c of list) {
        const d = MW.decision(v, [...C.COMBOS[c]].reverse(), { drill: "mw-flop" });
        assert.equal(d.ev, null);
        for (const i of v.acts.keys()) {
          const g = M.grade(d, i);
          const marked = d.marks.includes(i);
          assert.deepEqual([g.grade, M.labelOf(g), g.loss], marked ? ["mistake", "Mistake", null] : ["unsure", "Not marked", null]);
          assert.equal(M.doubtful(d, i), !marked);
          const w = W.why(d, i);
          const facts = F.decisionFacts(d, i, T.crowdFacts(d, i));
          const all = [w.plain.text, w.plain.tip, w.tip, ...w.lines, ...MW.facts(d), ...facts, Lead.opening({ decision: d, chosen: i }).note, d.multi.hint(), M.unsureSay(g)].filter(Boolean);
          for (const t of all) {
            assert.doesNotMatch(t, /NaN|undefined|null|Infinity|—/, t);
            assert.doesNotMatch(plainOf(t), PRAISE, t);
          }
          assert.doesNotMatch(all.join(" "), /\bEVs?\b|worth -?\d|costs? about|\d bb behind (?:the|your)/, v.key);
          assert.ok(/big mistake here/.test(w.plain.text) === marked, w.plain.text);
          assert.ok(all.join(" ").includes(H.NO_MARK));
          assert.ok(w.plain.tip);
          assert.match(Re.noVerdict(d, i), /not reasons/);
        }
      }
    }
  }
});

test("without sizes a bet has a mark only when every size has one", () => {
  const d = { street: 1, acts: [{ t: "x" }, { t: "b", to: 2 }, { t: "b", to: 5 }], freq: [1, 0, 0], ev: null, marks: [2] };
  assert.equal(M.grade(d, 2).grade, "mistake");
  assert.equal(M.grade(d, 2, { simple: true }).open, true);
  assert.equal(M.grade({ ...d, marks: [1, 2] }, 1, { simple: true }).grade, "mistake");
  assert.equal(M.grade({ ...d, marks: [1, 2] }, 0, { simple: true }).open, true);
});

test("the drill: only with every kind of spot, only after a bet, always with a mark, folding wrong about as often as going on", async () => {
  assert.ok(!Tr.SURE.has("mw-flop"));
  assert.ok(D.DRILLS.some((x) => x.id === "mw-flop"));
  const was = globalThis.pokeyAllSpots;
  globalThis.pokeyAllSpots = false;
  D.offer();
  assert.ok(!D.DRILLS.some((x) => x.id === "mw-flop") && !D.byName().some((x) => x.id === "mw-flop"));
  globalThis.pokeyAllSpots = was;
  D.offer();
  const n = { f: 0, c: 0, r: 0 };
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const d = await D.drill("mw-flop").make({ avoid: seen });
    assert.ok(!seen.has(d.sig));
    seen.add(d.sig);
    assert.ok(d.marks.length && d.toCall > 0 && d.rough && d.multi.node.marked);
    assert.ok(d.marks.length < d.acts.length);
    const l = d.marks.map((j) => d.acts[j].t);
    n[l.includes("f") ? "f" : l.includes("c") ? "c" : "r"]++;
  }
  assert.ok(n.f > 90 && n.c > 90 && n.r > 5, JSON.stringify(n));
  // The other drills never deal these flops, and a device does not go on from them.
  for (const id of ["mw-late", "mw-bet"]) for (let i = 0; i < 20; i++) assert.ok(!(await D.drill(id).make({})).multi.node.marked);
  const d = await D.drill("mw-flop").make({});
  const again = await D.similar(M.attempt(d, 0), {});
  assert.ok(again.marks.length);
  assert.equal((await D.replay(M.attempt(d, 0))).sig, d.sig);
});

test("Study says what is marked and what a missing mark means, also for the whole range", async () => {
  for (const f of FLOPS) {
    const pot = await open(f);
    const v = pot.streets[0].nodes.map((x) => pot.node(0, x.s)).find((x) => x.toCall > 0);
    assert.match(H.howExact(v).say, /^Rough guide.*Big mistakes are marked here.*about half/);
    assert.match(T.roughAt(v), /only big mistakes are marked/);
    const range = await Say.sayRange({ multi: v });
    assert.match(range.mark, /No mark does not mean right/);
    const c = [...v.hands.keys()].find((x) => v.at(x).marks.length && v.reach[v.p][x] > 0.3);
    const hand = await Say.sayHand({ multi: v }, C.CLASS[c]);
    assert.equal(hand.mark, H.NO_MARK);
    assert.ok(hand.uncertain && !hand.low && !hand.change);
    assert.match(hand.text, /big mistake/);
    const most = +/^Two solutions.* more than ([\d.]+)% of the pot/.exec(L.exactness(v))[1];
    assert.ok(Math.abs(most - 100 * ix.find((x) => x.board === f).worst[0]) < 0.051 && most <= 1.5, `${f} ${most}`);
  }
  assert.ok(!G.UNGRADED.open);
});

test("on every flop the drill has enough hands of each kind left: folding wrong, calling wrong, only raising wrong", async () => {
  for (const f of FLOPS) {
    const pot = await open(f);
    const n = { f: 0, c: 0, r: 0 };
    const places = { f: 0, c: 0, r: 0 };
    for (const y of pot.streets[0].nodes) {
      const v = pot.node(0, y.s);
      if (!(v.toCall > 0) || v.path.some((i, j) => pot.node(0, v.path.slice(0, j)).mix[i] < 0.04)) continue; // as dealMarked() in multiway.js picks them
      const reach = v.reach[v.p];
      const top = Math.max(...reach);
      const here = { f: 0, c: 0, r: 0 };
      for (const [c, h] of v.hands) if (reach[c] > top * 0.1) {
        const l = h.marks.map((i) => v.acts[i].t);
        const k = l.includes("f") ? (l.includes("c") ? "" : "f") : l.includes("c") ? "c" : l.length ? "r" : "";
        if (k) here[k]++;
      }
      for (const k of Object.keys(n)) (n[k] += here[k]), (places[k] += here[k] >= 6);
    }
    if (process.env.SHOW) console.log(f, n, places);
    assert.ok(n.f > 500 && n.c > 1000 && n.r > 200, `${f} ${JSON.stringify(n)}`);
    assert.ok(places.f >= 8 && places.c >= 8 && places.r >= 4, `${f} ${JSON.stringify(places)}`);
  }
});

test("answers on these flops are never kept or counted, and a mark kept with a chat from before the present rule counts no more", async () => {
  const SC = await load("tutor-spotcard.js");
  for (let n = 0; n < 20; n++) {
    const d = await D.drill("mw-flop").make({});
    assert.ok(d.rough, "practice.js keeps no answer to such a decision");
    for (const i of d.acts.keys()) {
      const a = M.attempt(d, i);
      assert.equal(a.l, null);
      assert.ok(G.noLonger(a), "one that came in all the same counts for nothing");
    }
    const q = JSON.parse(JSON.stringify(SC.pack(d)));
    assert.equal(q.mv, 2);
    const { mv, ...old } = q;
    for (const i of d.acts.keys()) {
      assert.equal(SC.gradeOf(q, i).grade, d.marks.includes(i) ? "mistake" : "unsure");
      assert.deepEqual([SC.gradeOf(old, i).grade, SC.gradeOf(old, i).open, SC.gradeOf(old, i).loss], ["unsure", true, null]);
      assert.match(SC.costWords(old, i), /^No mark does not mean right/);
      assert.match(SC.spotSay(old, i), /not marked\. .*Marked here: none/);
    }
  }
});

test("a card kept with a chat keeps only the marks that today's file still has, and has none without the file", async () => {
  const SC = await load("tutor-spotcard.js");
  // As a page opened later finds them: these cards were not dealt in this page, so nothing is known of them before the file is read.
  const card = (f, way, cards, mk) => {
    const q = JSON.parse(JSON.stringify(SC.pack({ ...MW.decision(f.node(0, steps(way)), cards), marks: [] })));
    return { ...q, c: [...cards].reverse(), mk };
  };
  const says = (q, i) => [SC.gradeOf(q, i).grade, /marked as a big mistake/.test(SC.spotSay(q, i)), /^Two separate solutions/.test(SC.costWords(q, i))];
  const [YES, NO] = [["mistake", true, true], ["unsure", false, false]];
  // One that a removal names, on a decision where another play stays marked or not: the lost one goes, whatever stays is what the file has.
  let [lost, kept] = [0, 0];
  for (const [f, way, act, hands] of OUT) {
    const pot = await open(f);
    const v = pot.node(0, steps(way));
    const a = v.acts.findIndex((x) => x.t === act.t && x.to === act.to);
    for (const h of hands.split(" ")) {
      const now = v.at(C.combo(...C.parse(h))).marks;
      const q = card(pot, way, C.parse(h), [...now, a].sort());
      const was = JSON.stringify(q);
      for (const i of v.acts.keys()) assert.deepEqual(says(q, i), NO, `${f} ${h}: not looked up yet`);
      await SC.marksToday(q);
      for (const i of v.acts.keys()) assert.deepEqual(says(q, i), now.includes(i) ? YES : NO, `${f} ${h} ${i}`);
      assert.ok(SC.lostMark(q));
      assert.equal(JSON.stringify(q), was, "the card itself is not changed");
      // What the card did not have is not added.
      const none = { ...q, mk: [a] };
      for (const i of v.acts.keys()) assert.deepEqual(says(none, i), NO);
      lost++, (kept += now.length);
    }
  }
  assert.ok(lost === 78 && kept > 20, `${kept}`);
  // Every mark still there: nothing lost. And no file, or no such decision: none.
  const v = (await open("Js8s4c")).node(0, [3]);
  const [c, x] = [...v.hands].find(([, y]) => y.marks.length === 2);
  const q = card(await open("Js8s4c"), "3", [...C.COMBOS[c]], x.marks);
  await SC.marksToday(q);
  assert.ok(!SC.lostMark(q));
  for (const i of x.marks) assert.deepEqual(says(q, i), YES);
  // The quiz draws a kept question by the same rule, leaves out reasons that speak of a mark that is gone, and tells Claude what the card shows now.
  const Q = await load("tutor-quiz.js");
  const [, , , gone] = OUT.find((x) => x[0] === "KcTc7d");
  const pot = await open("KcTc7d");
  const old = { ...card(pot, "2.0", C.parse(gone), [1]), t: 1 };
  for (const [kept, a, wrong] of [[old, 1, false], [{ ...q, t: 2 }, x.marks[0], true]]) {
    const m = { q: kept, a, lines: ["Calling is a big mistake here."], tip: "", nums: [], say: "as it was" };
    const chat = { turns: [{ role: "assistant", text: '[[quiz topic="mix"]]', shown: { 'quiz topic="mix"': m } }] };
    const r = await Q.quizCard({ topic: "mix" }, {}, { chat, memo: () => m, note() {} });
    assert.equal(/marked as a big mistake/.test(r.say), wrong, r.say);
    assert.equal(r.el.textContent.includes("Calling is a big mistake here."), wrong);
    assert.equal(/Not marked/.test(r.el.textContent), !wrong);
  }
  const warn = console.warn;
  console.warn = () => {};
  for (const k of ["mw|btn-sb-bb-2c2d2h|3", "mw|btn-sb-bb-Js8s4c|9.9.9"]) {
    const y = { ...q, k };
    await SC.marksToday(y);
    assert.ok(SC.lostMark(y));
    for (const i of v.acts.keys()) assert.deepEqual(says(y, i), NO, k);
  }
  console.warn = warn;
});

test("a mark has one severity and no price anywhere, so no cost with the own play later is ever shown", async () => {
  for (const f of FLOPS) {
    const pot = await open(f);
    for (const y of pot.streets[0].nodes) {
      const v = pot.node(0, y.s);
      for (const [c, h] of v.hands) {
        assert.ok(h.ev.every(Number.isNaN));
        if (!h.marks.length || c % 7) continue;
        const d = MW.decision(v, [...C.COMBOS[c]].reverse());
        for (const i of h.marks) { const g = M.grade(d, i); assert.deepEqual([g.grade, g.loss, g.share], ["mistake", null, null]); }
      }
    }
  }
});

test("the tutor's cards: two plays side by side, and a decision kept with a chat", async () => {
  const [Ch, SC, M] = await Promise.all(["tutor-choices", "tutor-spotcard", "model"].map((f) => load(f + ".js")));
  const both = new Set();
  for (let n = 0; n < 30; n++) {
    const d = await D.drill("mw-flop").make({});
    for (const i of d.acts.keys()) for (const j of d.acts.keys()) if (i !== j) {
      const s = await Ch.sideBySide(d, i, j);
      const many = [i, j].filter((k) => d.marks.includes(k)).length;
      both.add(many);
      assert.match(s.verdict, [/^Neither of the two is marked\. No mark does not mean right/, /is marked as a big mistake: .* is not marked\. No mark does not mean right/, /^Both are marked as big mistakes/][many]);
      assert.ok(!s.rows.some((r) => r.id === "ev"));
      assert.doesNotMatch(JSON.stringify(s), /NaN|undefined|prefers|better play/);
    }
    const q = JSON.parse(JSON.stringify(SC.pack(d)));
    assert.ok(SC.sound(q));
    for (const i of d.acts.keys()) {
      const wrong = d.marks.includes(i);
      assert.equal(SC.gradeOf(q, i).grade, wrong ? "mistake" : "unsure");
      assert.equal(M.labelOf(SC.gradeOf(q, i)), wrong ? "Mistake" : "Not marked");
      assert.match(SC.costWords(q, i), wrong ? /^Two separate solutions/ : /^No mark does not mean right/);
      assert.match(SC.spotSay(q, i), wrong ? /marked as a big mistake/ : /not marked\. No mark does not mean right/);
      assert.doesNotMatch(SC.spotSay(q, i) + SC.exactWords(q), /NaN|undefined|bb lost|Grade:/);
    }
  }
  assert.deepEqual([...both].sort(), [0, 1, 2]);
});

test("the reasons under a mark are true for the hand, by hands dealt out here", async () => {
  const { dice, truth } = await import("../tutor/multi-claims.mjs");
  const { seenSay, tipSay } = await import("../tutor/plain-multi-claims.mjs");
  const { alone } = await load("third-man.js");
  const rnd = dice(11);
  const bad = new Set();
  const kinds = {};
  const see = (k, ok, s, d) => { kinds[k] = (kinds[k] || 0) + 1; ok || bad.add(`${k}: ${s} | ${d.key} ${C.prettyAll(d.hero.cards)}`); };
  const PRICE = /^(?:Against (both of them|all \w+ of them) y|Y)ou win (often enough|too seldom) for this price(?:(?:, even against (both of them|all \w+ of them))?, so a fold gives up too much)?\.$/;
  // Where the price alone does not speak against a marked play: only that it does not, and that the betting is not over.
  const ALONE = /^The price alone (?:is (a little short|only just about right), but what you can still win later makes up for it|looks (good enough|about right), but more bets can still follow, and with them this call loses too much)\.$/;
  const SAID = /^(?:(?:Folding|Checking|Calling|Betting|Raising) is a big mistake here\.|Marked as a big mistake for this hand: .*|No play is marked as a big mistake for this hand\.)$/;
  for (const f of FLOPS) {
    const pot = await open(f);
    const all = pot.streets[0].nodes.map((x) => pot.node(0, x.s)).filter((v) => v.acts.length > 1);
    for (let n = 0; n < 120; n++) {
      const v = all[Math.floor(rnd() * all.length)];
      const l = [...v.hands.keys()].filter((c) => v.reach[v.p][c] > 0.03);
      if (!l.length) continue;
      const d = MW.decision(v, [...C.COMBOS[l[Math.floor(rnd() * l.length)]]].reverse());
      await alone(d);
      const t = truth(d, rnd);
      for (const i of d.acts.keys()) {
        const { plain } = W.why(d, i);
        for (const s of plain.text.split(/(?<=\.) (?=[A-Z])/)) {
          const p = PRICE.exec(s);
          if (SAID.test(s)) see("verdict", /^Marked|^No play/.test(s) || d.marks.includes(i), s, d);
          else if (p) see(p[2], t.foes.length === (p[1] || p[3] ? 2 : 1) && (p[2] === "too seldom" ? t.eq[0] < t.need + 3 * t.eq[1] : t.eq[0] > t.need - 3 * t.eq[1]), s, d);
          else if (ALONE.test(s)) {
            const [, short, good] = ALONE.exec(s);
            const j = d.acts.findIndex((a) => a.t === (short ? "f" : "c"));
            const off = t.eq[0] - t.need;
            see("price alone", d.marks.includes(j) && !t.over && (/about/.test(s) ? Math.abs(off) < 0.045 + 3 * t.eq[1] : short ? off < 0.01 : off > -0.01), s, d);
          }
          else if (/^A (?:bet|raise) puts more money in with a hand that is usually behind\.$/.test(s)) see("behind", t.x.eq < 0.55, s, d);
          else { const x = seenSay(s, d, i, t); see(x.kind, x.ok, s, d); }
        }
        if (/^The price comes first\./.test(plain.tip)) see("rule: price", t.pay > 0, plain.tip, d);
        else if (plain.tip) { const x = tipSay(plain.tip, d, t); see(x.kind, x.ok, plain.tip, d); }
      }
    }
  }
  if (process.env.SHOW) console.log(kinds);
  assert.deepEqual([...bad], []);
  assert.ok(kinds["often enough"] > 20 && kinds["too seldom"] > 20 && kinds["price alone"] > 0 && kinds.behind > 5);
});

test("the sentence about a bet hardly anybody makes stands only at such bets, and is no verdict", async () => {
  const Ch = await load("tutor-choices.js");
  // Bets that both solutions make under 1% of the time (bot/eval/gtopen-three/rare-bets.txt on the branch gtopen-three), on the flops where such a bet gets no mark.
  // Not Js8s4c and JcTd4c after a check, 9.37: about 1%, and the file has it as 1.0. Not AhTh6s and AhJd3d, where another solver's own solve agreed on such bets.
  const HERE = { JhTh9c: ["0 9.37", "0.0 9.37"], KhJsTd: [" 5.62", " 9.37", "0 5.62", "0 9.37"], Qs9c4c: ["0 9.37"] };
  const SAYS = /[Hh]ardly any hand makes this/;
  let n = 0;
  for (const f of FLOPS) {
    const pot = await open(f);
    for (const y of pot.streets[0].nodes) {
      const v = pot.node(0, y.s);
      const want = v.acts.map((a) => (HERE[f] || []).includes(`${v.path.join(".")} ${a.to}`));
      const name = (a) => L.label(v, a);
      const line = H.rareLine(v, name);
      assert.equal(!!line, want.includes(true), `${f} ${v.key}`);
      if (line) assert.match(line, /^Bet [^.]*: hardly any hand makes this bet here, and what it costs depends on which hands the others think are making it\.$/);
      const c = [...v.hands.keys()].find((x) => v.reach[v.p][x] > 0.05);
      const d = MW.decision(v, [...C.COMBOS[c]]);
      for (const i of v.acts.keys()) {
        assert.equal(SAYS.test(H.rareSay(v, i)), want[i], `${f} ${v.key} ${i}`);
        assert.equal(SAYS.test(T.markLine(d, i)), want[i]);
        // It is about the bet: what the app says of the hand stays "Not marked".
        if (want[i]) n++, assert.ok([...v.hands.values()].every((h) => !h.marks.includes(i))), assert.equal(M.labelOf(M.grade(d, i)), "Not marked");
        const j = (i + 1) % v.acts.length;
        const t = (await Ch.sideBySide(d, i, j)).verdict;
        assert.equal(SAYS.test(t), want[i] || want[j], t);
        assert.doesNotMatch(plainOf(t), PRAISE);
      }
      assert.doesNotMatch(plainOf(T.markLine(d)), SAYS);
    }
  }
  assert.equal(n, 7);
  // No verdict and no advice in the words themselves, for two players either.
  for (const t of [H.rareBet({ t: "b" }), H.rareBet({ t: "r" }, 2)]) assert.doesNotMatch(t, /mistake|wrong|right|good|bad|should|never|avoid|\d/i);
  assert.match(H.rareBet({ t: "r" }, 2), /this raise .* the other player thinks are making it/);
  // Every other stored pot has grades or none at all for another reason: no such sentence.
  for (const x of ix.filter((y) => !y.marks)) { const p = await L.openPot(x.id); for (const s of p.streets) for (const y of s.nodes) { const v = p.node(s.k, y.s); for (const i of v.acts.keys()) assert.equal(H.rareSay(v, i), ""); } }
  // The flops without the sentence are the ones three-flops.mjs clears.
  const cleared = /const CLEARED = new Set\((\[.*?\])\)/;
  const read = (p) => JSON.parse(cleared.exec(fs.readFileSync(new URL(p, import.meta.url), "utf8"))[1]);
  assert.deepEqual(read("../../web/js/how-exact.js"), read("../../three-flops.mjs"));
});
