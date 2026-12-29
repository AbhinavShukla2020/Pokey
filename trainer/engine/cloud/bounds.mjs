// Can every stored value be true? It lies between losing the stack behind and winning the pot and the other's stack.   node bounds.mjs FOLDER
// Reads the files the way the app does, as opened flops (check.mjs reads them directly). Ends with code 1 if a value cannot be.
import fs from "node:fs";
import { install, each } from "./opened.mjs";
const D = process.argv[2];
const openFlop = await install(D);
let [files, rows, out] = [0, 0, 0];
const bad = new Set();
for (const [id, h] of each(D)) {
  const t = await openFlop(id);
  files++;
  for (const n of h.nodes) {
    const x = await t.node(n.s);
    const room = 0.05 + h.pot / 500; // values are stored rounded
    const [lo, hi] = [-x.stacks[x.player] - room, x.pot + x.stacks[1 - x.player] + room];
    x.reach[x.player].forEach((r, c) => {
      const q = r > 0 && x.at(c);
      if (!q) return;
      rows++;
      for (const v of q.ev) if (!(v >= lo && v <= hi)) (out++, bad.add(id));
    });
  }
}
if (bad.size) console.log([...bad].slice(0, 20).join(", "));
console.log(`${files} files, ${rows} hands at decisions, ${out} values that cannot be, in ${bad.size} files`);
process.exit(out || !files ? 1 : 0);
