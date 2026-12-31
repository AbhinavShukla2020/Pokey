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

/** Marks by the rule that another solver prices under 1% of the pot, held and free, and the four sister raises: [flop, choices up to there, choice, hands]. */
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
];
/**
 * Bets and raises that the range makes under 3% of the time in one of our two solutions, on the six flops that no solve of another solver's own has cleared: they have no mark.
 * Worked out by other code than three-flops.mjs. For each flop the marks before this rule and after it (and after OUT), then [choices up to there, the bet or raise to, marks it had].
 */
const RARE = {
  JhTh9c: [10245, 8686, ["", 9.37, 0], ["0", 5.62, 0], ["0", 9.37, 18], ["0.0", 9.37, 0], ["0.2", 19.67, 293], ["2", 19.67, 444], ["3", 29.05, 470], ["3.0", 29.05, 334]],
  KhJsTd: [7024, 6775, ["", 2.47, 0], ["", 5.62, 0], ["", 9.37, 3], ["0", 2.47, 0], ["0", 5.62, 9], ["0", 9.37, 78], ["0.0", 9.37, 0], ["0.0.2", 19.67, 78], ["0.0.3", 29.05, 81]],
  Js8s4c: [10351, 9426, ["0", 5.62, 0], ["0", 9.37, 2], ["0.0.2.1", 23.89, 311], ["0.0.3.0", 29.05, 160], ["3", 29.05, 434]],
  KcTc7d: [10382, 10382, ["0", 5.62, 0], ["0", 9.37, 0]],
  Qs9c4c: [11376, 10214, ["", 9.37, 0], ["0", 5.62, 0], ["0", 9.37, 20], ["0.0.3.0", 29.05, 407], ["3", 29.05, 392], ["3.0", 29.05, 343]],
  JcTd4c: [10912, 10125, ["0", 5.62, 1], ["0", 9.37, 3], ["0.0.3.0", 29.05, 356], ["3", 29.05, 427]],
  AhTh6s: [10485, 10478], // passed on just these bets in a solve of the other solver's own
  AhJd3d: [12197, 12177], // the same
};
const steps = (way) => (way ? way.split(".").map(Number) : []);
test("a bet or raise that the range hardly ever makes has no mark, except on the two flops that were cleared", async () => {
  assert.deepEqual(Object.keys(RARE).sort(), FLOPS);
  for (const [f, [, , ...bets]] of Object.entries(RARE)) {
    const pot = await open(f);
    for (const [way, to] of bets) {
      const v = pot.node(0, steps(way));
      const a = v.acts.findIndex((x) => x.to === to);
      assert.ok(a >= 0, `${f} ${way} ${to}`);
      assert.ok(v.mix[a] < 0.035, `${f} ${way} ${to}: ${v.mix[a]}`);
      for (const [c, h] of v.hands) {
        assert.ok(!h.marks.includes(a), `${f} ${way} ${to} ${c}`);
        if (c % 40) continue;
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
  assert.equal(n, 45);
});

test("every mark, and only those, is one that both solutions give by the tested rule", async () => {
  for (const f of FLOPS) {
    const lines = counted(f);
    const way = ways(lines.filter((l) => l.startsWith("# ")).map((l) => l.slice(2)));
    const want = new Set();
    let gone = 0;
    for (const l of lines) if (!l.startsWith("#")) {
      const [n, a, c, ...x] = l.split(" ");
      assert.equal(x.length, 6);
      if (x.includes("-") || !(+x[0] > 20 && +x[2] > 20 && +x[1] > 10 && +x[3] > 10)) continue;
      // Far behind only for a player who plays turn and river badly: no mark.
      if (+x[4] > 10 && +x[5] > 10) want.add(`${n} ${a} ${c}`);
      else gone++;
    }
    const [before, now, ...bets] = RARE[f];
    assert.equal(want.size, before, f);
    const pot = await open(f);
    const nth = (at, to) => pot.node(0, steps(at)).acts.findIndex((x) => x.to === to);
    for (const [at, to, n] of bets) {
      const gone = [...want].filter((k) => k.startsWith(`${way.get(at)} ${nth(at, to)} `));
      assert.equal(gone.length, n, `${f} ${at} ${to}`);
      gone.forEach((k) => want.delete(k));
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
  const PRICE = /^You win (often enough|too seldom) for this price(?:, so a fold gives up too much)?\.$/;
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
          else if (p) see(p[1], p[1] === "too seldom" ? t.eq[0] < t.need + 3 * t.eq[1] : t.eq[0] > t.need - 3 * t.eq[1], s, d);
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
  assert.ok(kinds["often enough"] > 20 && kinds["too seldom"] > 20 && kinds.behind > 5);
});
