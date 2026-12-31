// "Find a pattern": which flops fit, and every sentence counted again in another way. node --test trainer/test/study/find.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { library } from "../range/flops.mjs";

const { list } = await library();
const [F, C, K] = await Promise.all(["flop-find", "cards", "study-kit"].map((f) => import(`../../web/js/${f}.js`)));
const { stopWorkers } = await import("../core/shim.mjs");
after(stopWorkers);
const rows = F.rowsOf(list);
const facets = K.FACETS.flatMap(([, l]) => l);
const fitsKind = (k, x) => facets.find(([y]) => y === k)[2](typeof x.board === "string" ? C.parse(x.board) : x.board);

test("the flops found are the ones that fit, and what they do is what the list of flops says", () => {
  assert.ok(rows.length > 1000);
  for (const r of rows) {
    const n = r.p ? r.x.reply : r.x.root;
    const bets = n.mix.filter((_, i) => n.acts[i].t === "b").reduce((a, b) => a + b, 0) / n.mix.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(bets - r.f) < 1e-9, r.x.id);
  }
  for (const does of F.DOES) for (const [k, , fits] of facets) {
    const got = F.find(rows, { does: [does[0]], tex: [k] });
    assert.equal(got.length, rows.filter((r) => does[3](r) && fits(C.parse(r.x.board))).length);
    assert.equal(F.byPot(got, rows).reduce((s, g) => s + g.n, 0), got.length);
  }
});
test("a pattern is told only where the kinds of flops differ that way in most pots", () => {
  const inside = { ...Object.fromEntries(facets.map(([k, , f]) => [k, f])) };
  let said = 0;
  for (const want of [{}, ...facets.map(([k]) => ({ tex: [k] })), ...F.DOES.flatMap((d) => [{ does: [d[0]] }, { does: [d[0]], pot: "3-bet pot" }, { does: [d[0]], seat: "BB" }])]) for (const s of F.patterns(rows, want)) {
    const fits = inside[s.id] || inside[want.tex[0]];
    const f = want.does ? (r) => +F.DOES.find((d) => d[0] === want.does[0])[3](r) : (r) => r.f;
    const pool = rows.filter((r) => (!want.pot || r.pot === want.pot) && (!want.seat || [r.by, r.to].includes(want.seat)));
    let more = 0, less = 0;
    for (const m of new Set(pool.map((r) => r.x.match))) {
      const [a, b] = [true, false].map((yes) => pool.filter((r) => r.x.match === m && fits(C.parse(r.x.board)) === yes));
      if (a.length < 4 || b.length < 4) continue;
      const avg = (l) => l.reduce((t, r) => t + r.w * f(r), 0) / l.reduce((t, r) => t + r.w, 0);
      avg(a) > avg(b) ? more++ : avg(a) < avg(b) && less++;
    }
    assert.ok(s.more ? more >= 3 * less && more >= 3 : less >= 3 * more && less >= 3, `${JSON.stringify(want)} ${s.head}: ${more} and ${less}`);
    const [, k] = /in (\d+) of \d+ pots/.exec(s.text) || [];
    if (k) assert.equal(+k, s.more ? more : less, s.head);
    said++;
  }
  assert.ok(said > 15, `${said}`);
});

test("a reason stands only where these flops differ that way and the play goes with it on the others", async () => {
  const W = await import("../../web/js/flop-why.js");
  const known = W.knownOf(rows, await W.load());
  assert.ok(known.size > 0.95 * rows.length, `${known.size} of ${rows.length} flops have their figures`);
  const fits = Object.fromEntries(facets.map(([k, , f]) => [k, (r) => f(C.parse(r.x.board))]));
  const plain = (s) => { const { why, ...rest } = s; return rest; };
  let said = 0;
  for (const want of [{}, ...facets.map(([k]) => ({ tex: [k] })), ...F.DOES.map((d) => ({ does: [d[0]] }))]) {
    const with_ = F.patterns(rows, want, known);
    assert.deepEqual(with_.map(plain), F.patterns(rows, want).map(plain), "the reasons change nothing else");
    for (const s of with_) for (const w of s.why) {
      const what = want.does?.[0] || "bets";
      const up = (W.PUSH[what][w.key] > 0) === s.more; // is there more of it on these flops, if the reason is right?
      const inside = fits[s.id] || fits[want.tex[0]];
      let [yes, no] = [0, 0];
      for (const m of new Set(rows.map((r) => r.x.match))) {
        const pot = rows.filter((r) => r.x.match === m && known.has(r));
        const [a, b] = [pot.filter(inside), pot.filter((r) => !inside(r))];
        if (a.length < 4 || b.length < 4) continue;
        const avg = (l) => l.reduce((t, r) => t + r.w * known.get(r)[w.key], 0) / l.reduce((t, r) => t + r.w, 0);
        (avg(a) > avg(b)) === up ? yes++ : no++;
      }
      assert.ok(yes >= 3 * no && yes >= 3, `${JSON.stringify(want)} ${s.head}, ${w.key}: ${yes} and ${no}`);
      said++;
    }
  }
  assert.ok(said > 5, `${said}`);
});
test("a pattern is practised on flops of its kind that may be graded, by the side it is about", async () => {
  const W = await import("../../web/js/flop-why.js");
  const D = await import("../../web/js/drills.js");
  assert.equal(W.drillOf({ tex: "ace" }, { does: ["lead"] }), null);
  const heldIn = (id) => W.holdsIn(F.patterns(rows, {}).find((s) => s.id === id), rows, ["btn-bb", "co-bb", "hj-bb", "utg-bb"]);
  assert.ok(heldIn("king") && !heldIn("connected"), "connected flops are bet less over all pots, but not in the four that are practised");
  assert.deepEqual(W.drillOf({ tex: "ace" }, { tex: ["low", "paired"] }).study.flops, ["ace", "paired"], "a high card takes the place of another one");
  for (const [want, facing] of [[{}, "check"], [{ does: ["folds"] }, "bet"]]) {
    const spec = W.drillOf({ tex: "paired" }, want);
    const v = D.validateSpec(spec);
    assert.ok(v.ok, v.error);
    const l = await D.gradable(spec);
    assert.ok(l.length >= W.ENOUGH && l.every((x) => fitsKind("paired", x)));
    const pots = new Set(l.map((x) => x.who.split(" vs ").sort().join()));
    const drill = D.customDrill(spec);
    for (let i = 0; i < 6; i++) {
      const d = await drill.make({});
      assert.ok(fitsKind("paired", { board: d.board.slice(0, 3) }), "the flop is of that kind");
      assert.equal(d.acts.some((a) => a.t === "f"), facing === "bet");
      assert.ok(pots.has(d.title.split(", ")[0].split(" vs ").sort().join()) && /, raised pot$/.test(d.title), `${d.title}: only pots that may be graded`);
    }
  }
});
