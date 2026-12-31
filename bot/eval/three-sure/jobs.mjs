// Rivers of the stored three-player pots with the ranges of other charts:   node jobs.mjs RANGES.json OUT_DIR
// RANGES.json from trainer/engine/examples/ranges.rs, preflop.bin among the charts. Writes OUT_DIR/<source>.json for examples/riverranges.rs. See ../THREE-SURE.md.
import fs from "node:fs";
const T = new URL("../../../trainer/", import.meta.url).href;
const { load, stop } = await import(T + "test/tutor/app.mjs");
const [L, C] = await Promise.all(["multiway-lib", "cards"].map((f) => load(`${f}.js`)));
const LINES = { "btn-sb-bb": "f f f r2.5 c c", "co-btn-bb": "f f r2.5 c f c", "utg-btn-bb": "r2.5 f f c f c" };
export const RIVERS = ["btn-sb-bb-9s8s6d", "btn-sb-bb-Kd8c5h", "co-btn-bb-Kd8c5h", "utg-btn-bb-Kd8c5h"];
const all = JSON.parse(fs.readFileSync(process.argv[2]));
const key = (k) => Object.keys(all).find((x) => x.includes(k));
const [app, src] = [all[key("preflop.bin")], { app: null, dec23: all[key("final.bp")], next: all[key("blueprint-next")], night4: all[key("night4")] }];
for (const [name, s] of Object.entries(src)) {
  const jobs = [];
  for (const id of RIVERS) {
    const m = id.replace(/-[^-]+$/, "");
    const pot = await L.openPot(id);
    const k = pot.streets.findIndex((x) => x.cards.length === 5);
    const v = pot.node(k, []);
    const e = (await L.multiIndex()).find((x) => x.id === id);
    if (Math.abs(v.pot - e.pot) > 1e-6) throw new Error(`${id}: chips went in before the river`);
    const ranges = {};
    pot.seats.forEach((seat, p) => {
      if (s && (!s[m].known || String(s[m].live) !== String(app[m].live))) throw new Error(`${name} ${m}`);
      const at = app[m].live.indexOf(seat);
      let [kept, was] = [0, 0];
      const r = Array.from(v.reach[p], (w, c) => {
        if (!(w > 0) || !s) return w;
        const h = C.classOf(...C.COMBOS[c]);
        const [a, b] = [app[m].ranges[at][h], s[m].ranges[at][h]];
        if (!(a > 0)) throw new Error(`${id} ${seat} ${C.className(h)} is not in the app's range`);
        return w * Math.max(b, 0.002) / a;
      });
      const top = Math.max(...r);
      ranges[seat] = r.map((x) => x / top);
      const [x, y] = [ranges[seat], v.reach[p]].map((l) => { const t = l.reduce((q, z) => q + z, 0); return Array.from(l, (z) => z / t); });
      console.log(name.padEnd(7), id.padEnd(20), "seat", seat, `the same as the app's: ${Math.round(100 * x.reduce((t, z, i) => t + Math.min(z, y[i]), 0))}%`);
    });
    jobs.push({ name: id, line: LINES[m], board: v.board.map(C.name).join(""), ranges });
  }
  fs.writeFileSync(`${process.argv[3]}/${name}.json`, JSON.stringify(jobs));
}
stop();
process.exit();
