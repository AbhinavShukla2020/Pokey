// Turns and rivers as the app asks its solver for them, written down to measure the solver with (device.mjs).
//   node trainer/test/speed/spots.mjs OUT.json
// Every spot is reached by checks from a stored flop with check and three bet sizes. The rivers' ranges come from the turn solved as in the app.
import fs from "node:fs";
import { install, nested, stopWorkers, workers } from "../core/shim.mjs";

install({ library: "bare" });
nested.cores = 2;
const { openFlop } = await import("../../web/js/tree.js");
const FLOPS = [
  ["btn-bb-8c6s3h", "Kd", "2s"], ["utg-bb-As7s7h", "4c", "Jd"], ["co-bb3-Qc8c5c", "2d", "Th"], // for choosing
  ["btn-bb-Ks7c2d", "9h", "4s"], ["sb-bb-AhJsTh", "5h", "8c"], ["co-bb-AdJc2c", "7c", "Qs"], ["btn-bb3-Kd6s3s", "Jh", "3c"], ["btn-bb-Td8c5c", "Ac", "6h"],
];
const out = [];
for (const [i, [id, turn, river]] of FLOPS.entries()) {
  const t = await openFlop(id);
  const check = (v) => v.acts.findIndex((a) => a.t === "x");
  const on = async (steps, card) => {
    const a = check(await t.node(steps));
    const c = check(await t.node([...steps, a]));
    const next = [...steps, a, c, card];
    await t.node(next);
    return next;
  };
  // A stored flop may bring its turns along; the app then solves none, so they are asked for here without them.
  const own = t.stored;
  t.stored = new Map([...own].filter(([k]) => !/[a-z]/.test(k)));
  const bets = (await t.node([check(await t.node([]))])).acts.map((a) => a.to || a.t);
  await on(await on([], turn), river);
  const asked = workers.flatMap((w) => w.sent).filter((m) => m.req?.op === "solveTo").slice(out.length);
  if (asked.length !== 2) throw new Error(`${id}: ${asked.length} solves`);
  for (const { req } of asked) out.push({ name: `${id} ${req.board.slice(6)}`, pick: i < 3, req });
  console.log(id, "flop bets", bets.join(" "), asked.map((m) => m.req.ranges.map((r) => r.length).join("x")).join(" "));
}
fs.writeFileSync(process.argv[2], JSON.stringify(out));
await stopWorkers();
