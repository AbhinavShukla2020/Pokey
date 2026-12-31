// The stored rivers of three (or, with a second argument, that many) players with their own ranges, for trainer/engine/examples/riverranges.rs:   node jobs.mjs OUT.json [4]      See ../RIVER-STEADY.md.
import fs from "node:fs";
const T = new URL("../../../trainer/", import.meta.url).href;
const { load, stop } = await import(T + "test/tutor/app.mjs");
const [L, C] = await Promise.all(["multiway-lib", "cards"].map((f) => load(`${f}.js`)));
const jobs = [];
for (const e of (await L.multiIndex()).filter((x) => x.live === (+process.argv[3] || 3))) {
  const pot = await L.openPot(e.id);
  const k = pot.streets.findIndex((x) => x.cards.length === 5);
  if (k < 0) continue;
  const v = pot.node(k, []);
  if (Math.abs(v.pot - e.pot) > 1e-6) throw new Error(`${e.id}: chips went in before the river`);
  jobs.push({ name: e.id, line: pot.line.join(" "), board: v.board.map(C.name).join(""), ranges: Object.fromEntries(pot.seats.map((s, p) => [s, Array.from(v.reach[p])])) });
}
fs.writeFileSync(process.argv[2], JSON.stringify(jobs));
console.log(jobs.map((j) => `${j.name}  ${j.line}  ${j.board}`).join("\n"));
stop();
process.exit();
