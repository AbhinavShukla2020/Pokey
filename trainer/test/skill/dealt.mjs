// Whole tests dealt by the app's own code, one line a hand: node trainer/test/skill/dealt.mjs OUT.jsonl SEED TESTS
import fs from "node:fs";
import { nested, rng } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
nested.cores = 2;
Math.random = rng(+process.argv[3] || 1);
const { load } = await import("../tutor/app.mjs");
const [D, G, T, M] = [await load("drills.js"), await load("skill-deal.js"), await load("skill-test.js"), await load("model.js")];
await D.flopsIn;
for (let n = 0; n < (+process.argv[4] || 1); n++) {
  const order = T.layout();
  const used = { avoid: new Set(), flops: [] };
  for (let part = 0; part < T.PARTS; part++) {
    const deck = new G.Deck(order, order.map((_, i) => i).filter((i) => Math.floor(i / T.PART) === part), used);
    for (;;) {
      const t = Date.now();
      const x = await deck.next();
      if (!x) break;
      const { q, d } = x;
      fs.appendFileSync(process.argv[2], JSON.stringify({ n, q, slot: order[q], got: d?.slot, ms: Date.now() - t, ...(d && { sure: D.isSure({ k: d.key, c: d.hero.cards }), kinds: G.kindsOf(d), best: G.bestOf(d), cost: G.costsOf(d), a: M.byKind(d).map((g) => M.attempt(d, g.i, { sm: 1, slot: d.slot, q })) }) }) + "\n");
    }
    deck.stop();
  }
}
process.exit(0);
