// What the graded flops have to ask, by type (trainer/web/js/choose-flop.js): nice -n 15 node bot/eval/choosing/flops-pool.mjs OUT.json DRILL...
import fs from "node:fs";
const at = (f) => import(new URL(`../../../trainer/${f}`, import.meta.url));
const [out, ...ids] = process.argv.slice(2);
const { install, stopWorkers } = await at("test/core/shim.mjs");
install();
globalThis.pokeyAllSpots = false;
const D = await at("web/js/drills.js");
const { typeOf } = await at("web/js/choose-flop.js");
const { classOf } = await at("web/js/cards.js");
await D.listsIn;
const all = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out)) : {};
for (const id of ids) {
  const d = D.drill(id), m = {}, t0 = Date.now();
  const sides = D.sidesOf(d);
  for (const { entry, p } of sides) {
    const name = entry.base || entry.id;
    for (const x of await D.asksOn(d, entry, p)) {
      const seen = new Map();
      for (const [look, y] of x.looks) { const t = typeOf(look, y.hero.cards, x.n.board); if (t) seen.set(t, (seen.get(t) || new Set()).add(classOf(...y.hero.cards))); }
      for (const [t, s] of seen) { const pot = entry.match + (p ? " last" : " first"); const k = `${pot}|${t}`; (m[k] ??= {})[name] = (m[k][name] || 0) + s.size; }
    }
  }
  all[id] = m;
  console.log(id, sides.length, "flops", Object.keys(m).length, "types", Object.values(m).reduce((a, x) => a + Object.values(x).reduce((p, q) => p + q, 0), 0), "hands", ((Date.now() - t0) / 1000).toFixed(0), "s");
  fs.writeFileSync(out, JSON.stringify(all));
}
await stopWorkers();
process.exit(0);
