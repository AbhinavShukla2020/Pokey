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
