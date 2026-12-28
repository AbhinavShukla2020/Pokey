// On a river against one or two opponents the share of the pot is counted, not read from the file, whose figure comes from dealt hands.
// Near the price no sentence says which side of it a dealt figure is on.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { decision, drills, load, model, stop } from "../tutor/app.mjs";
import { truth } from "../tutor/multi-claims.mjs";
const [C, L, M, { why }, crowd] = await Promise.all(["cards.js", "multiway-lib.js", "multiway.js", "why.js", "tutor-crowd.js"].map(load));
after(stop);

test("the hand whose stored figure was five points off", async () => {
  const d = await decision("mw|co-btn-sb-bb-Kd8c5h|2.0.0.0.2.0.1", "QdTc");
  assert.ok(Math.abs(d.multi.hand.eq - 0.1478) < 0.0005, String(d.multi.hand.eq));
  assert.match(why(d, 1).lines.join(" "), /wins about 15% of the time, and the price alone asks for 23%/);
});

test("the count agrees with hands dealt here, against one and against two; against three the stored figure stays", async () => {
  const seen = { 1: 0, 2: 0, 3: 0 };
  for (const e of await L.multiIndex()) {
    const pot = await L.openPot(e.id);
    const k = pot.streets.findIndex((s) => s.cards.length === 5);
    if (k < 0) { assert.ok(e.marks, `${e.id} has a river`); continue; }
    for (const key of [...pot.streets[k].by.keys()].filter((_, i) => i % 5 === 0)) {
      const v = pot.node(k, key ? key.split(".").map(Number) : []);
      const c = [...v.hands.keys()][v.hands.size >> 1];
      const d = await decision(`mw|${e.id}|${v.key}`, C.COMBOS[c].map(C.name).join("")).catch(() => null);
      if (!d || d.multi.hand.eq === null) continue;
      const n = v.live.length - 1;
      assert.equal(!!d.multi.hand.exact, n < 3);
      const { eq } = truth(d);
      assert.ok(Math.abs(d.multi.hand.eq - eq[0]) < 4.5 * eq[1] + (n < 3 ? 0.002 : 0.05), `${d.key}: ${d.multi.hand.eq} here, ${eq[0]} dealt`);
      seen[n]++;
    }
  }
  assert.ok(seen[1] > 3 && seen[2] > 3 && seen[3] > 1, JSON.stringify(seen));
});

test("near the price nothing claims to know the side", async () => {
  let near = 0;
  for (const e of await L.multiIndex()) {
    const pot = await L.openPot(e.id);
    for (const [k, s] of pot.streets.entries()) for (const key of [...s.by.keys()].filter((_, i) => i % 6 === 1)) {
      const v = pot.node(k, key ? key.split(".").map(Number) : []);
      if (!(v.toCall > 0)) continue;
      const need = v.toCall / (v.pot + v.toCall);
      const c = [...v.hands.keys()].find((x) => { const h = v.at(x); return h.eq !== null && !h.exact && Math.abs(h.eq - need) < 0.012; });
      if (c === undefined) continue;
      const d = await decision(`mw|${e.id}|${v.key}`, C.COMBOS[c].map(C.name).join("")).catch(() => null);
      if (!d) continue;
      await drills.rangeEquity(d);
      if (Math.abs(d.multi.hand.eq - model.price(d).need) > 0.02) continue;
      near++;
      assert.equal(M.side(d), 0);
      assert.match(crowd.crowdFacts(d, 0).join(" "), /about the right price.*do not say/);
      for (const i of d.acts.keys()) {
        const w = why(d, i);
        assert.match(w.lines.join(" "), /which is about the same/);
        assert.doesNotMatch(w.plain?.text || "", /you do not get there|even against .* you do\.|against .* you do\.|good price|although the hand wins/);
      }
    }
  }
  assert.ok(near > 10, `${near} decisions near the price`);
});
