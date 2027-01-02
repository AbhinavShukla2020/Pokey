// Turns and rivers graded only where several sources of starting ranges agree ("agreed" in LATE_PARTS, trust.js): the verdicts are read from the record (`a`, bot/eval/LATE-RANGES.md), go along with their hands, only take grades away, and only such hands are dealt.   node --test trainer/test/practice/late-agreed.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
globalThis.pokeyAllSpots = false;
globalThis.pokeyLate = "agreed";
globalThis.pokeyOpeners = "on"; // the verdicts are of pots after every raiser
const { install, nested, rng, stopWorkers } = await import("../core/shim.mjs"); // after the switch: trust.js reads it while it loads
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
Math.random = rng(5);

/* Made-up verdicts for the stored streets, since there are none yet: the play made most is right, one far behind it is wrong, anything between has no grade, and every third hand has none at all. */
const files = globalThis.fetch;
let R = null;
const kindOf = (a) => ({ f: "fold", x: "check", c: "call" })[a.t] || "raise";
const pretend = (x) => {
  const { nodes } = R.openStreet(x);
  const lists = [0, 1].map((p) => [...new Set(nodes.filter((n) => n.player === p).flatMap((n) => [...n.hands.keys()]))].sort((a, b) => a - b));
  const a = Object.fromEntries(nodes.map((n) => {
    const kinds = [...new Set(n.acts.map(kindOf))];
    return [n.s.join("."), Object.fromEntries(kinds.map((k) => [k, lists[n.player].map((c) => {
      const h = n.hands.get(c);
      if (!h || c % 3 === 0) return "0";
      const of = (f, by) => Math.max(...kinds.map((q) => by(n.acts.map((t, i) => (kindOf(t) === q ? f[i] : null)).filter((y) => y !== null))));
      const mine = (f) => n.acts.map((t, i) => (kindOf(t) === k ? f[i] : null)).filter((y) => y !== null);
      const sum = (l) => l.reduce((y, z) => y + z, 0);
      return sum(mine(h.freq)) >= of(h.freq, sum) - 1e-9 ? "1" : Math.max(...h.ev) - Math.max(...mine(h.ev)) > 0.12 ? "2" : "0";
    }).join("")]))];
  }));
  return { ...x, a };
};
let stored = true; // do the files have verdicts?
globalThis.fetch = async (u, how) => {
  const r = await files(u, how);
  if (!stored || !/data\/late\/\d+\.json$/.test(String(u))) return r;
  const j = await r.json();
  return { ok: true, status: 200, json: async () => (Array.isArray(j) ? j.map(pretend) : { ...j, streets: j.streets.map(pretend) }) };
};
R = await import("../../web/js/late-ready.js");
const D = await import("../../web/js/drills.js");
const M = await import("../../web/js/model.js");
const T = await import("../../web/js/trust.js");
const G = await import("../../web/js/guessed-answers.js");
const Z = await import("../../web/js/size-mark.js");
const S = await import("../../web/js/tutor-spotcard.js");
const { COMBOS, combo } = await import("../../web/js/cards.js");
after(stopWorkers);
await D.flopsIn;
await R.readyList();
D.offer();
const record = (k = 0) => { const j = JSON.parse(fs.readFileSync(new URL("../../web/data/late/0.json", import.meta.url), "utf8")); return (j.streets || j)[k]; };
const with_ = (state, job) => { const was = globalThis.pokeyLate; globalThis.pokeyLate = state; try { return job(); } finally { globalThis.pokeyLate = was; } };

test("verdicts are read in the order of the record's own hands, written back the same, and not believed when they do not fit", () => {
  let wrong = 0;
  for (const k of [0, 5, 20]) {
    const x = pretend(record(k));
    const open = R.openStreet(x);
    const lists = x.h.map((l) => ((t) => l.map((d) => (t += d)))(0));
    for (const n of open.nodes) for (const [c, h] of n.hands) for (const [kind, text] of Object.entries(x.a[n.s.join(".")])) assert.equal(h.agree[kind], { 0: 0, 1: 1, 2: -1 }[text[lists[n.player].indexOf(c)]]);
    assert.deepEqual(R.packStreet({ ...open }).a, x.a, "a street written anew keeps them");
    wrong += Object.values(x.a).flatMap(Object.values).join("").split("2").length - 1;
    const first = x.n[0][0];
    const short = { ...x, a: { ...x.a, [first]: { ...x.a[first], check: x.a[first].check.slice(1) } } };
    for (const bad of [record(k), short, { ...x, a: { ...x.a, "9.9": x.a[first] } }]) assert.ok(R.openStreet(bad).nodes.every((n) => [...n.hands.values()].every((h) => !h.agree)));
    const part = R.openStreet({ ...x, a: { [first]: x.a[first] } });
    assert.ok(part.nodes.every((n) => [...n.hands.values()].every((h) => !!h.agree === (n.s.join(".") === first))), "a decision that is not there has none");
  }
  assert.ok(wrong > 20);
});

test("with other suits every verdict stays with its hand", () => {
  const x = R.readStreet(pretend(record()));
  const tree = () => ({ cache: new Map() });
  const [plain, other] = [tree(), tree()];
  const p = [2, 0, 3, 1];
  R.give(plain, [x], [0, 1, 2, 3]);
  R.give(other, [x], p);
  const [a, b] = [plain, other].map((t) => [...t.given.values()][0]);
  const to = (c) => combo(...COMBOS[c].map((y) => (y & ~3) | p[y & 3]));
  let [n, moved] = [0, 0];
  a.nodes.forEach((node, j) => node.hands.forEach((h, c) => {
    const h2 = b.nodes[j].hands.get(to(c));
    assert.deepEqual([h2.agree, h2.ev, h2.freq], [h.agree, h.ev, h.freq]);
    n++;
    moved += to(c) !== c;
  }));
  assert.ok(n > 300 && moved > n / 2);
});

test("two records of one street bring their verdicts together, and never to other numbers", () => {
  const full = pretend(record());
  const [first, second] = full.n.map(([s]) => s);
  const some = (s) => R.readStreet({ ...full, a: { [s]: full.a[s] } });
  const tree = { cache: new Map() };
  R.give(tree, [some(first)], [0, 1, 2, 3]);
  R.give(tree, [some(second)], [0, 1, 2, 3]);
  const [g] = tree.given.values();
  assert.ok(g.nodes.every((n) => [...n.hands.values()].every((h) => h.agree)));
  const t2 = { cache: new Map() };
  R.give(t2, [some(first)], [0, 1, 2, 3]);
  const off = some(second);
  for (const n of off.nodes) for (const h of n.hands.values()) h.ev = h.ev.map((e) => e + 0.5);
  R.give(t2, [off], [0, 1, 2, 3]);
  const node = [...t2.given.values()][0].nodes.find((n) => n.s.join(".") === second);
  assert.ok([...node.hands.values()].every((h) => !h.agree));
});

test("a hand is dealt only where the favourite is right by the verdicts; grades follow them, never against our own, and a size has none", { timeout: 300000 }, async () => {
  let [n, no, yes] = [0, 0, 0];
  for (const id of ["turn-barrel", "turn-defence", "turn-probe", "river-bet", "river-thin", "river-call"]) {
    const d0 = D.drill(id);
    assert.ok(d0.packed && d0.available && T.SURE.has(id), id);
    for (let k = 0; k < 4; k++) {
      const d = await d0.make({ level: 2, avoid: new Set() }).catch((e) => assert.fail(`${id}: ${e.message}`));
      assert.ok(d.ready && d.street > 1 && !M.isLate(d));
      const c = combo(...d.hero.cards);
      const top = M.grade(d, M.mainOf(d));
      assert.ok(M.counts(top) && top.score === 100 && M.voted(d, M.mainOf(d)) === 1, id);
      d.acts.forEach((a, i) => {
        const [g, own, v] = [Z.gradeAnswer(d, i), M.grade(d, i, { raw: true, simple: true }), d.view.at(c).agree[M.kindOf(a)]];
        if (v === 0 || !M.counts(own)) { assert.ok(!M.counts(g)); no++; }
        else if ((own.score === 100 ? 1 : -1) === v) { assert.equal(g.score, own.score); yes++; }
        else assert.ok(!M.counts(g));
        assert.ok(!g.wrongSize && g.size?.mark !== "wrong" && g.size?.mark !== "fine");
      });
      const a = M.attempt(d, M.mainOf(d));
      assert.equal(a.av, 1);
      assert.ok(!G.noLonger(a) && D.isSure(a));
      assert.ok(G.noLonger({ ...a, av: undefined }), "an answer from before the verdicts counts for nothing");
      const q = S.pack(d);
      d.acts.forEach((_, i) => assert.equal(S.gradeOf(q, i).grade === "unsure", M.grade(d, i).grade === "unsure", "a card says the same"));
      // Off means off, whatever is stored with it.
      with_("off", () => assert.ok(d.acts.every((_, i) => !M.counts(M.grade(d, i)) && M.grade(d, i).late)));
      const other = { turn: "off", open: "off", facing: "off", [T.partOf(d.street, d.toCall > 0)]: "agreed" };
      with_(other, () => assert.ok(M.counts(M.grade(d, M.mainOf(d)))));
      n++;
    }
  }
  assert.ok(n === 24 && yes > 30 && no > 0, `${n} ${yes} ${no}`);
});

test("a verdict against our own grade takes it away and gives none; without verdicts there is no grade and the words say why", async () => {
  const d = await D.drill("river-call").make({ level: 2, avoid: new Set() });
  const h = d.view.at(combo(...d.hero.cards));
  const was = h.agree;
  const wrong = d.acts.findIndex((_, i) => ((g) => M.counts(g) && g.score < 100)(M.grade(d, i)));
  h.agree = Object.fromEntries(Object.entries(was).map(([k, v]) => [k, -v]));
  for (const i of [M.mainOf(d), wrong]) assert.deepEqual([M.grade(d, i).grade, M.grade(d, i).split], ["unsure", true]);
  delete h.agree;
  assert.ok(M.isLate(d) && d.acts.every((_, i) => M.grade(d, i).late));
  assert.match(M.agreeSay(d), /only been solved with ours, so nothing is graded here/);
  h.agree = was;
  assert.ok(M.counts(M.grade(d, M.mainOf(d))));
});

test("what needs grades on every turn stays as with the switch off", () => {
  assert.equal(D.drill("how-much").available, false); // a verdict says nothing about the size
  assert.ok(["draws", "vs-raise"].every((id) => D.drill(id).plan.street.every((s) => s === 1)));
  const { spec } = D.validateSpec({ name: "x", street: "turn", pot: "raised" });
  assert.equal(D.sureOf(spec), "none");
  assert.match(D.sureSays("none", spec), /^We grade a turn or river only where .* without a grade\.$/);
  assert.equal(T.lateBack(), "");
});

test("files without verdicts: no such hand is dealt, none is solved here instead", async () => {
  stored = false;
  // Six files were read already and stay as they are, so hands are asked for until one of another file comes: it has no verdict and is left out.
  for (let k = 0; k < 12; k++) {
    const d = await D.drill("turn-defence").make({ level: 2, avoid: new Set() }).catch(() => null);
    if (!d) break;
    assert.ok(d.ready && M.counts(M.grade(d, M.mainOf(d))));
  }
  stored = true;
});
