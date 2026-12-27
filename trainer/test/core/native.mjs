// Do the browser's engine and the same source built for this computer give the same answers?
//   cargo build --release --example ask   (in trainer/engine)
//   node trainer/test/core/native.mjs PATH_OF_ASK
// Not a test of its own, since it needs that build. Rounds are fixed, so both do the same work.
import { spawnSync } from "node:child_process";
import { COMBOS, parse } from "../../web/js/cards.js";
import { rawEngine } from "./shim.mjs";

const range = (board, k) => COMBOS.map((c, i) => [i, c]).filter(([i, c]) => !c.some((x) => parse(board).includes(x)) && (i % 5 === k || i % 7 === k)).map(([i]) => [i, 1 - (i % 3) / 4]);
const asks = [];
for (const [board, sizes, allinSpr, iters] of [
  ["Kd8c5h2sJs", undefined, 1000, 200], ["AcJsTs8s2c", undefined, 1000, 200], ["9d8h6h2h3c", { riverBet: [0.33, 0.75, 1.3] }, 2.5, 200],
  ["Kd8c5h2s", { turnBet: [0.5, 1, 1.5], riverBet: [0.5, 1.3] }, undefined, 60], ["AcJsTs8s", { turnBet: [0.5, 1, 1.5] }, undefined, 60], ["Jh7s4s", undefined, undefined, 8],
]) {
  asks.push({ op: "solve", board, pot: 12, stack: [60, 60], ranges: [range(board, 1), range(board, 3)], ...(sizes && { sizes }), ...(allinSpr && { allinSpr }) });
  asks.push({ op: "more", iters, ms: 1e7 }, { op: "node", steps: [] }, { op: "node", steps: [0] }, { op: "node", steps: [1] });
}
const wasm = rawEngine({ preflop: false });
const one = asks.map((q) => wasm(q));
const r = spawnSync(process.argv[2], { input: asks.map((q) => JSON.stringify(q)).join("\n") + "\n", maxBuffer: 1e9, env: { ...process.env, RAYON_NUM_THREADS: "2" } });
const two = r.stdout.toString().trim().split("\n").map((l) => JSON.parse(l));
let far = 0, count = 0, same = 0;
const walk = (a, b, at) => {
  if (typeof a === "number") {
    count++;
    same += a === b;
    const d = Math.abs(a - b);
    if (!(d <= far)) far = d;
  } else if (a && typeof a === "object") {
    if (JSON.stringify(Object.keys(a)) !== JSON.stringify(Object.keys(b))) throw new Error("another shape at " + at);
    for (const k in a) walk(a[k], b[k], at + "." + k);
  } else if (a !== b) throw new Error(`${at}: ${a} and ${b}`);
};
const failed = one.filter((x) => x.error).length;
one.forEach((x, i) => walk(x, two[i], `answer ${i}`));
console.log(`${asks.length} requests, ${failed} refused; ${count} numbers, ${same} equal to the last digit, largest difference ${far}`);
