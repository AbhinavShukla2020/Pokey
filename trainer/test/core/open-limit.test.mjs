// The opener's answers to a 3-bet hold for opens up to a limit: past it they are not graded, and the range behind them is a guess.
//   node --test trainer/test/core/open-limit.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { install, stopWorkers } from "./shim.mjs";

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "limit-"));
const file = path.join(dir, "open-limit.json");
install({ data: { "open-limit.json": file } });
const { printOf } = await import("../../web/js/seats.js");
const own = JSON.parse(fs.readFileSync(new URL("../../web/data/open-limit.json", import.meta.url)));
fs.writeFileSync(file, JSON.stringify({ ...own, charts: await printOf() })); // whatever charts are here, taken for the measured ones
const { openLimit, tooBig } = await import("../../web/js/open-limit.js");
const { guessed, preflop, sizeDoubt } = await import("../../web/js/engine.js");
const { doubtful, grade, preflopDecision } = await import("../../web/js/model.js");
const { weigh } = await import("../../web/js/preflop-why.js");
const { parse } = await import("../../web/js/cards.js");
after(async () => (await stopWorkers(), fs.rmSync(dir, { recursive: true })));
const L = (s) => s.split(" ");

test("the limit stands in the data file, with its source", async () => {
  assert.equal(await openLimit(), own.most);
  assert.ok(own.source.length > 50);
});

test("which lines it is about", async () => {
  const at = async (l, opt) => ((x) => x && [x.seat, x.asks, x.went])(await tooBig(L(l), opt));
  assert.deepEqual(await at("f f f r5 f r25"), [5, true, false], "the button is to answer");
  assert.deepEqual(await at("f f f r5 f r25 c"), [5, false, true]);
  assert.deepEqual(await at("f f r5 r15 f f c"), [4, false, true]);
  assert.deepEqual(await at("f f f f r5 f r25 f", { players: 8 }), [6, true, false]);
  assert.deepEqual(await at("f f r5 r15"), [4, false, false], "somebody else is to act");
  for (const l of ["f f f r4.4 f r21", "f f f r5 f c", "f f f r5 f", "f f f r2.5 f r12.5 c", "f f f r5 f r25 f", "f f c r5 f f r20"]) assert.equal(await at(l), null, l);
  assert.equal(await at("f f f r5 f r25", { stack: 40 }), null, "not measured there");
});

test("the opener's answer is graded neither way, and a smaller open is as before", async () => {
  const ask = async (l) => {
    const pf = await preflop(L(l));
    const cards = parse("AhQh");
    const d = preflopDecision(pf, L(l), cards, { key: "pf|" + l });
    await weigh(d, {});
    return d;
  };
  const d = await ask("f f f r5 f r25");
  assert.equal(d.unsure, "open too big");
  d.acts.forEach((_, i) => assert.equal(grade(d, i).grade, "unsure"));
  assert.notEqual((await ask("f f f r4.2 f r21")).unsure, "open too big");
  assert.ok(doubtful(d, 0));
  assert.match((await sizeDoubt(L("f f f r5 f r25"))).text, /hold for opens up to 4\.4 bb, not for 5 bb, so this answer is a rough one/);
  assert.match((await sizeDoubt(L("f f f r5 f r25 c"))).text, /so the opener's range here is a rough one/);
  assert.equal(await sizeDoubt(L("f f f r4.2 f r21 c")), null);
});

test("later streets rest on a guess once the opener has gone on", async () => {
  assert.ok((await guessed(L("f f f r5 f r25 c"))).has(5));
  assert.ok(!(await guessed(L("f f f r4.2 f r21 c"))).has(5));
  assert.ok(!(await guessed(L("f f f r5 f c"))).has(5));
});
