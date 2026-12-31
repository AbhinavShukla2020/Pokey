// "Solve this flop properly" as a phone does it, in the kind of web view the iPhone app has: one processor, written down as it goes, the page killed
// in the middle as iOS does it, and taken up again. Prints what the page's process held.
//
//   node trainer/ios/mac/long-solve.mjs          some minutes of a solve, cut once
//   FULL=1 node trainer/ios/mac/long-solve.mjs   to its end (that a solve taken up again is the same to the last digit is a test in bot/src/live.rs)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build, launch } from "./driver.mjs";

build();
const data = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-long-"));
const at = (m) => `pokey://app/js/${m}.js`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const AS_PHONE = `Object.defineProperty(navigator, "userAgent", { value: "iPhone", configurable: true });`;
/** The hand of test/home/own-flop.test.cjs: the button opens, the big blind calls, Ks7h3c. */
const ASK = `${AS_PHONE}
  const [own, hand, cards, tree, job] = await Promise.all(["own-flop", "hand", "cards", "tree", "flop-job"].map((m) => import("pokey://app/js/" + m + ".js")));
  const h = hand.blank({ n: 6, hero: 1, cards: cards.parse("Kh9h"), board: cards.parse("Ks7h3c2s9d"), acts: "f f f r2.5 f c x b4.1 c x x b5 c".split(" ") });
  const plan = own.planOf(h, await tree.libraryIndex());
  const req = await own.requestOf(plan, h.board);
  await job.ready();`;
const HOLD = `${AS_PHONE} const job = await import("${at("flop-job")}");`;
const up = (a) => a.until(`return !!document.querySelector("#rail nav a")`);
let a = await launch(data);
try {
  await up(a);
  await pause(4000);
  const idle = (await a.send({ do: "state" })).mb;
  await a.js(`const s = await import("${at("store")}"); s.put("sessions", "before", { start: 1, hands: [1, 2, 3] }); return 1`);
  await a.js(`${ASK} await job.roomFor(plan.id, req); window.id = plan.id; window.req = req; job.begin(plan.id, req); return job.stateOf(plan.id).state`);
  const state = () => a.js(`${HOLD} return job.stateOf(window.id)`);
  await a.until(`${HOLD} const s = job.stateOf(window.id); if (s.state === "failed" || s.state === "no") throw new Error(s.why); return s.ms > 12000`, 300000);
  await a.js(`const s = await import("${at("store")}"); s.put("sessions", "during", { start: 2, hands: [4] }); return 1`);
  await a.until(`${HOLD} return job.stateOf(window.id).saved > 0`, 300000);
  await pause(5000);
  const was = await state();
  const most = (await a.send({ do: "state" })).mostMb;
  console.log(`the page held ${Math.round(idle)} MB before and at most ${Math.round(most)} MB in the solve; ${Math.round(was.ms / 1000)} s in, ${Math.round(was.saved / 1000)} s of it written down; ${was.left?.low !== undefined ? `${was.left.low.toFixed(0)} to ${was.left.high.toFixed(0)}` : "?"} minutes to go`);
  await a.send({ do: "crash" });
  await up(a);
  const now = await a.js(`${AS_PHONE} const [s, job] = await Promise.all([import("${at("store")}"), import("${at("flop-job")}")]); await job.ready(); const h = job.half(); return { hands: ["before", "during"].map((k) => s.get("sessions", k)?.hands.length), note: JSON.parse(localStorage.getItem("pokey-flop-going") || "null"), h: h && { id: h.id, ms: h.ms } }`);
  assert.deepEqual(now.hands, [3, 1], "the history is whole");
  console.log("after the crash:", JSON.stringify({ ...now, note: now.note && { cut: now.note.cut, died: now.note.died, front: now.note.front } }));
  // The page read its note before it was told that this is a phone, so the offer is made here by hand.
  await a.js(`${ASK} window.id = plan.id; window.req = req; job.begin(plan.id, req); return 1`);
  await a.until(`${HOLD} return job.stateOf(window.id).saved > 0`, 60000);
  const then = await state();
  assert.ok(then.ms >= was.saved, `goes on from ${was.saved}, not from ${then.ms}`);
  console.log(`goes on at ${Math.round(then.ms / 1000)} s`);
  if (process.env.FULL) {
    await a.until(`${HOLD} const s = job.stateOf(window.id); if (s.state === "failed") throw new Error(s.why); return s.state === "kept"`, 3 * 3600e3);
    const rec = await a.js(`${HOLD} const r = await job.recordFor(window.id); return { iters: r.iters, exploit: r.exploit, ms: r.ms, mb: r.mb, sum: r.nodes.reduce((s, n) => s + n.freq.reduce((x, y, i) => x + y * (i % 97), 0), 0) }`);
    console.log("solved:", JSON.stringify(rec), `at most ${Math.round((await a.send({ do: "state" })).mostMb)} MB`);
  }
  console.log("ok");
} finally {
  await a.quit();
  fs.rmSync(data, { recursive: true, force: true });
}
