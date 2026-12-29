// Every hand of the sure spots before the flop, graded, in the form of nodes.mjs: node trainer/test/skill/charts.mjs OUT.jsonl
import fs from "node:fs";
import { nested } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
nested.cores = 1;
const { load } = await import("../tutor/app.mjs");
const D = await load("drills.js");
const { COMBOS, classCombos, classSize } = await load("cards.js");
const { attempt } = await load("model.js");
const G = await import("../../web/js/skill-deal.js");
const out = [];
for (const id of ["open", "bb-defend"]) {
  const keys = new Map();
  for (let i = 0; i < 60; i++) await D.drill(id).make({ wide: false }).then((d) => keys.set(d.key, attempt(d, 0)));
  for (const [k, a] of keys) {
    const h = [];
    let kinds = null;
    for (let x = 0; x < 169; x++) {
      const c = classCombos(x)[0];
      const d = await D.replay({ ...a, c: [...COMBOS[c]].reverse() }, { background: true }).catch(() => null);
      if (!d) continue;
      kinds ??= G.kindsOf(d);
      const reach = d.view.seats[d.view.seat].reach[x];
      if (reach >= 0.03) h.push([c, 100 * reach * classSize(x), G.bestOf(d), G.costsOf(d)]);
    }
    out.push({ d: id, k, at: k, s: 0, b: [], raiser: false, kinds, h });
    console.log(k, h.length);
  }
}
fs.writeFileSync(process.argv[2], out.map((x) => JSON.stringify(x)).join("\n") + "\n");
process.exit(0);
