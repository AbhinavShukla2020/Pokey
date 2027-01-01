// "Practise this" from By hand and By seat: what is offered, what is really dealt, and that no answer given by habit does well.
// node --test trainer/test/study/drill.test.mjs
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { library } = await import("../range/flops.mjs");
const { list } = await library();
const at = (f) => import(`../../web/js/${f}.js`);
const [H, O, S, C, K, D, M, F] = await Promise.all(["hands", "openers", "range-score", "cards", "study-kit", "drills", "model", "facing"].map(at));
const { rng, stopWorkers } = await import("../core/shim.mjs");
after(stopWorkers);
await D.flopsIn;
const data = await H.load();
const jobs = (m) => H.jobsOf(list.filter((x) => x.match === m), data);
const job = (m, k) => jobs(m).find((j) => j.key === k);
const wrong = (d, i) => ((g) => M.counts(g) && g.score < 100)(M.grade(d, i));
/** Deals like Practice does: nothing twice, no flop soon again. */
async function play(spec, n) {
  const d = D.customDrill(D.validateSpec(spec).spec);
  const out = [];
  for (let i = 0; i < n; i++) {
    try {
      out.push(await d.make({ avoid: new Set(out.slice(-60).map((x) => x.sig)), flops: out.slice(-8).map((x) => x.flop), level: 2, tend: "call" }));
    } catch (e) {
      return Object.assign(out, { end: e.message });
    }
  }
  return out;
}
const real = Math.random;
const seeded = async (seed, f) => { Math.random = rng(seed); try { return await f(); } finally { Math.random = real; } };
const always = (l) => { const f = l.filter((d) => wrong(d, 0)).length / l.length; const g = l.filter((d) => d.acts.every((_, i) => !i || wrong(d, i))).length / l.length; return [f, g]; };

test("every kind of hand is either offered with a drill that holds, or says why not", () => {
  let [yes, no] = [0, 0];
  for (const m of H.POTS) for (const j of jobs(m)) for (const [kind] of S.KINDS) for (const tex of [[], ["dry"], ["king", "paired"]]) {
    const p = H.handDrill(j, { match: m, kind, tex });
    if (!p.spec) { no++; assert.ok(p.say.length > 20 && !/undefined|NaN/.test(p.say)); continue; }
    yes++;
    assert.ok(j.key !== "bet" && p.n >= 12 && p.spec.name.length <= 60 && !/undefined/.test(p.spec.name + p.spec.blurb), p.spec.name);
    const v = D.validateSpec(p.spec);
    assert.ok(v.ok, v.error);
    assert.equal(D.sureOf(v.spec), "all");
    assert.deepEqual(D.validateSpec(v.spec).spec, v.spec); // saved and read again it is the same drill
  }
  console.log(`      ${yes} offered, ${no} not`);
  assert.ok(yes > 200 && no > 100);
});
test("the raiser's own bet has no drill, since there a bet is hardly ever wrong", () => {
  for (const m of H.POTS) {
    const cells = job(m, "bet").flops.flatMap((r) => Object.values(r.by));
    assert.ok(cells.filter((o) => o.aw >= 0.25).length < 0.02 * cells.length, m);
    assert.match(H.handDrill(job(m, "bet"), { match: m, kind: "mid" }).say, /whole range/);
  }
});
test("gutshots facing 75%: that decision, on flops of the filter, and neither habit does well", () => seeded(5, async () => {
  const p = H.handDrill(job("btn-bb", "75"), { match: "btn-bb", kind: "gut", tex: ["rainbow"] });
  const l = await play(p.spec, 60);
  const own = l.filter((d) => S.kindOn(d.hero.cards, d.board) === "gut" && K.fitsFacets(d.board, ["rainbow"]));
  assert.ok(own.length >= 0.45 * l.length && own.length <= 0.85 * l.length, `${own.length} of ${l.length}`);
  for (const d of l) {
    assert.equal(d.title, "BB vs BTN, raised pot");
    assert.equal(F.sizeOf(d.trail.at(-1).a, d.entry).key, "75");
    assert.ok(d.street === 1 && d.toCall > 0 && !d.acts.some((_, i) => M.doubtful(d, i)) && D.sureEntry(d.entry));
    assert.match(d.drill, /^custom-/);
  }
  assert.equal(new Set(l.map((d) => d.sig)).size, l.length, "a hand came twice");
  const [f, g] = always(l);
  assert.ok(f >= 0.2 && g >= 0.2, `fold ${f}, go on ${g}`);
}));
test("the drills with the least room, and one from each pot: both habits fail, and no hand comes twice", () => seeded(9, async () => {
  const low = [];
  for (const m of H.POTS) for (const j of jobs(m).filter((x) => x.key !== "bet")) for (const [kind] of S.KINDS.filter((_, i) => i % 3 === (j.key.length + m.length) % 3)) {
    const p = H.handDrill(j, { match: m, kind });
    if (!p.spec) continue;
    const l = await play(p.spec, 30);
    assert.ok(l.length >= 15, `${p.spec.name}: ${l.length}, ${l.end}`);
    if (l.end) assert.match(l.end, /You have seen/);
    assert.equal(new Set(l.map((d) => d.sig)).size, l.length);
    if (Math.min(...always(l)) < 0.15) low.push(p.spec.name);
  }
  assert.ok(low.length <= 2, low.join("; "));
}));
test("the raiser facing a raise is dealt that raise", () => seeded(3, async () => {
  const l = await play(H.handDrill(job("co-bb", "r33"), { match: "co-bb", kind: "mid" }).spec, 20);
  for (const d of l) assert.ok(d.title.startsWith("CO vs BB") && d.trail.length === 3 && F.sizeOf(d.trail[1].a, d.entry).key === "33");
}));
test("in the pots with a line of their own a hand mixed in is wrong by that line", () => seeded(4, async () => {
  const l = await play(H.handDrill(job("utg-bb", "75"), { match: "utg-bb", kind: "mid" }).spec, 40);
  for (const d of l) d.acts.forEach((_, i) => { const g = M.grade(d, i); if (M.counts(g) && g.score < 100) assert.ok(g.share >= 0.06 - 1e-9 || d.freq[i] >= 0.15, `${g.share}`); });
}));
test("by seat: the big blind, every seat about as often, the same flops, and no habit does well", () => seeded(8, async () => {
  for (const pots of [O.SEATS, ["utg-bb", "btn-bb"]]) {
    const rows = O.sharedBy(list, data, pots);
    const p = H.seatDrill(rows, data);
    const l = await play(p.spec, 80);
    assert.equal(l.length, 80);
    const by = {};
    for (const d of l) {
      by[d.entry.match] = (by[d.entry.match] || 0) + 1;
      assert.ok(d.title.startsWith("BB vs ") && d.toCall > 0 && rows.some((r) => r.seats.some((s) => s.x.id === d.flop)));
    }
    assert.deepEqual(Object.keys(by).sort(), [...pots].sort());
    assert.ok(Math.min(...Object.values(by)) >= (0.5 * 80) / pots.length, JSON.stringify(by));
    const boards = new Map();
    for (const d of l) { const r = rows.find((q) => q.seats.some((s) => s.x.id === d.flop)); boards.set(r.board, new Set([...(boards.get(r.board) || []), d.entry.match])); }
    assert.ok([...boards.values()].filter((s) => s.size > 1).length >= (pots.length > 2 ? 10 : 5), "too few flops came back with another seat"); // two seats share 112 flops: over ten seeds 7 to 15 of them come back in 80 hands
    const [f, g] = always(l);
    assert.ok(f >= 0.25 && g >= 0.25, `fold ${f}, go on ${g}`);
  }
}));
test("by seat: the seat really matters for the hands that are chosen for it", () => {
  const p = H.seatParts(O.sharedBy(list, data), data);
  const by = new Map();
  for (const c of p.own) { const s = F.sizeOf(c.x.reply.acts[c.steps[1]], c.x).key; const r = O.sharedBy(list, data).find((q) => q.seats.some((x) => x.x === c.x)).board; const k = [r, s, c.kind].join(); by.set(k, [...(by.get(k) || []), c.o]); }
  for (const [k, l] of by) assert.ok(l.length > 1 && ["pw", "aw"].some((f) => Math.max(...l.map((o) => o[f])) - Math.min(...l.map((o) => o[f])) >= 0.25), k);
});
test("a filter that leaves too few flops says so, and a broken description is refused", () => {
  assert.match(H.handDrill(job("co-bb", "75"), { match: "co-bb", kind: "low", tex: ["king", "monotone"] }).say, /Too few flops.*filter/);
  assert.match(H.seatDrill(O.sharedBy(list, data).filter((r) => K.fitsFacets(r.cards, ["monotone"])), data, { tex: ["monotone"] }).say, /Too few flops/);
  assert.ok(!D.validateSpec({ name: "x", study: { match: "btn-bb" } }).ok && !D.validateSpec({ name: "x", study: { seats: ["utg-bb"] } }).ok);
});
