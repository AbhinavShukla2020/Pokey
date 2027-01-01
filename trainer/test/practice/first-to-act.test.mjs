// What kind of hand it is does not give the answer away on turns and rivers; what was missed there comes back as often with the other answer; re-tests find their hands; rivers keep to their share.
// Nothing is solved here. The counts behind it: bot/eval/FIRST-TO-ACT.md, kind-tell.mjs, choice.mjs, choice-back.mjs.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, nested, rng, stopWorkers, workers } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
Math.random = rng(77);
const [D, R, H, L, M, C, X, E] = await Promise.all(["drills", "late-ready", "habits", "leaks", "model", "cards", "mix", "retest"].map((f) => import(`../../web/js/${f}.js`)));
after(stopWorkers);
await D.listsIn;
const list = await R.readyList();
const solves = () => workers.reduce((n, w) => n + w.sent.filter((m) => m.req?.op === "solveTo").length, 0);
const kindOf = (d) => L.handKind({ s: d.street, c: d.hero.cards, b: d.board });
const OWN = ["river-bet", "turn-barrel", "turn-probe"];

test("the list has both answers for every kind of hand with no bet yet", () => {
  for (const id of OWN) {
    const by = {};
    for (const x of R.readyFor(list, id)) {
      const b = C.parse(x.f.slice(-6) + x.steps.filter((s) => typeof s === "string").join(""));
      ((by[L.handKind({ s: b.length - 2, c: C.COMBOS[x.c], b })] ??= { check: 0, raise: 0 })[x.best]++);
    }
    for (const [k, c] of Object.entries(by)) {
      if (id === "turn-probe" && k === "middle and small pairs") continue; // one solved turn has such a hand that bets
      assert.ok(Math.min(c.check, c.raise) >= 0.17 * (c.check + c.raise), `${id}, ${k}: ${JSON.stringify(c)}`);
    }
  }
});

test("dealt, the kind of hand alone is right in no more than about two of three", async () => {
  const before = solves();
  for (const id of OWN) for (const opt of [{ level: 3 }, { hard: true }]) {
    const by = {};
    const avoid = new Set();
    let n = 0;
    for (; n < 50; n++) {
      const d = await D.drill(id).make({ ...opt, avoid, flops: [] });
      assert.ok(d.ready && H.lookOf(d).clear);
      avoid.add(d.sig);
      ((by[kindOf(d)] ??= { check: 0, raise: 0 })[M.kindOf(d.acts[M.mainOf(d)])]++);
    }
    const knows = Object.values(by).reduce((t, c) => t + Math.max(c.check, c.raise), 0) / n; // learnt and tried on the same hands, so a little flattered
    assert.ok(knows <= 0.8, `${id} ${JSON.stringify(opt)}: ${knows} ${JSON.stringify(by)}`);
  }
  assert.equal(solves(), before);
});

test("a hand missed on a turn or river comes back with the other answer about as often, from the hands solved ahead", async () => {
  const quiet = (k) => k === "check" || k === "fold";
  const before = solves();
  let [n, other] = [0, 0];
  for (const id of ["river-call", "river-bet", "turn-defence", "turn-barrel"]) for (let i = 0; i < 12; i++) {
    const d = await D.drill(id).make({ level: 2, avoid: new Set(), flops: [] });
    const wrong = M.byKind(d).find((g) => H.lookOf(d).marks[g.kind] === false).i;
    const y = await D.similar(M.attempt(d, wrong), { avoid: new Set([d.sig]), flops: [d.flop], other: true });
    assert.ok(y.ready && (y.paired || y.wider) && y.street === d.street && !y.toCall === !d.toCall, id);
    assert.ok(H.lookOf(y).clear && y.sig !== d.sig);
    if (y.paired) assert.equal(kindOf(y), kindOf(d));
    n++;
    other += quiet(H.lookOf(y).best) !== quiet(H.lookOf(d).best);
  }
  assert.ok(other > 0.3 * n && other < 0.7 * n, `${other} of ${n}`);
  assert.equal(solves(), before);
});

test("a turn of a 3-bet pot that was played on does not come back as a hand from a raised pot", async () => {
  const d = await D.drill("turn-defence").make({ level: 2, avoid: new Set(), flops: [] });
  const a = { ...M.attempt(d, 0), d: "full-hand" };
  const at = { avoid: new Set([d.sig]), flops: [], other: true };
  assert.ok((await D.similar(a, at)).ready, "in a raised pot there is one");
  const y = await D.similar({ ...a, k: "f:f-f-r2.5-r7.5-f-f-c:100:As2s2d|0.1.2.1.5h.1", p: "CO" }, { ...at, signal: AbortSignal.timeout(1500) }).catch(() => null);
  assert.ok(!y?.ready, y?.title); // one from the list comes at once; a solve is not waited for
});

test("a hand missed in a 3-bet pot comes back as another hand that is graded", async () => {
  const d3 = D.drill("3bet-pots");
  if (!D.DRILLS.includes(d3)) return; // fewer flops than it takes
  let [n, other, none] = [0, 0, 0];
  for (let i = 0; i < 80; i++) {
    const d = await d3.make({ level: 2, avoid: new Set(), flops: [] });
    const l = H.lookOf(d);
    if (!l.clear) continue;
    const y = await D.similar(M.attempt(d, M.byKind(d).find((g) => l.marks[g.kind] === false).i), { avoid: new Set([d.sig]), flops: [], other: true });
    // One hand or two in a hundred have no other like them (K6s on 986, first to act): then it is the very same one, which Practice does not deal again (comeBack).
    if (y.sig === d.sig && !y.near) { none++; continue; }
    assert.ok(y.view.agree && H.lookOf(y).clear && (y.near || y.paired || y.wider));
    assert.notEqual(String([...y.hero.cards].sort()), String([...d.hero.cards].sort()));
    n++;
    other += H.lookOf(y).best !== l.best;
  }
  console.log(`${n} came back, ${other} with another answer, ${none} have no other like them`); // among 16 hands the shares were mostly luck
  assert.ok(none <= 4, `${none} have no other`);
  assert.ok(n > 60 && other > 0.25 * n, `${other} of ${n}`);
});

test("a re-test takes hands solved ahead that say something about the habit", async () => {
  const before = solves();
  for (const id of ["first-check-river", "bluff-check", "facing-fold-river"]) {
    const { wants } = E.layout(id);
    for (const kind of ["tell", "other"]) {
      const w = wants(kind);
      const d = await D.drill(id === "facing-fold-river" ? "river-call" : "river-bet").make({ level: 2, wide: false, avoid: new Set(), flops: [], tells: w });
      const [h] = L.flatten([{ hands: [{ ...M.attempt(d, M.mainOf(d)), t: 1 }] }]);
      assert.ok(d.ready && w(h) > 0, `${id} ${kind}`);
    }
  }
  assert.equal(solves(), before);
});

test("rivers keep to about a third of the new spots after the flop, and a bet on the turn is faced in one of eight", () => {
  const post = D.DRILLS.filter((d) => d.street);
  const pr = D.profile([]);
  const deal = X.dealer(rng(5));
  const c = {};
  const N = 2000;
  for (let i = 0; i < N; i++) {
    const d = deal.after(pr, post);
    deal.note(d);
    c[d.id] = (c[d.id] || 0) + 1 / N;
  }
  const river = post.filter((d) => d.street === 3).reduce((t, d) => t + (c[d.id] || 0), 0);
  assert.ok(river > 0.3 && river < 0.42, `rivers ${river}`);
  assert.ok(c["river-call"] > 0.17 && c["turn-defence"] > 0.09, JSON.stringify(c));
});
