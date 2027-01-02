// The lists of solved flops and multiway pots come late or never: Practice loads and deals before the flop without them, takes them when they
// come, and which spots count as reliable is the same before and after.   node --test trainer/test/practice/stall.test.mjs
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install, stopWorkers } from "../core/shim.mjs";
import { entries } from "../../web/js/stored.js";

install();
after(stopWorkers);
const plain = globalThis.fetch;
const held = [];
globalThis.fetch = (u, o) => (/\/(flops|multi)\/index\.json$/.test(String(u)) ? new Promise((r) => held.push(() => r(plain(u, o)))) : plain(u, o));
const load = (f) => import(new URL(`../../web/js/${f}`, import.meta.url));

const from = Date.now();
const D = await load("drills.js");
const took = Date.now() - from;
const N = await load("mix.js");
const { loosely } = await load("seats.js");
const [flops] = await Promise.all([plain(new URL("../../web/data/flops/index.json", import.meta.url)).then((r) => r.json()).then(entries)]);
// Names of the library beside those in this copy of it: what the solver is sure of, and what it is not.
const NAMES = { "btn-bb": true, "co-bb": true, "hj-bb": true, "utg-bb": true, "co-btn": false, "utg-co": false, "sb-bb": false, "btn-bb5": false, "co-btn5": false, "utg1-bb5": false, "iso-btn-co": false, "btn-bb34": false, "btn-bb3": false, "co-btn3": false, "co-btn4": false, "btn-bb4": false, "sb-bb-limp": false };
const answers = [...Object.keys(NAMES).map((k) => `${k}-Kd8c5h`), ...flops.map((x) => x.id)].map((id) => ({ k: `${id}|0`, s: 1 }));
// Flops of 3-bet pots that several solutions agree on (agree.js) are settled once their verdicts are here; until then they wait.
const SETTLED = new Set(Object.keys(JSON.parse(fs.readFileSync(new URL("../../web/data/agree.json", import.meta.url))).flops || {}));
const settled = (x) => SETTLED.has(x.k.split("|")[0]);
const say = () => JSON.stringify({ sure: answers.filter((x) => !settled(x)).map(D.isSure), wide: answers.filter((x) => !settled(x)).map(D.isWide) });
const before = say();
const offered = D.DRILLS.map((d) => d.id);

test("the modules load while neither list has come", () => assert.ok(took < 4000, `${took} ms`));
test("the name of a stored flop says whether it is reliable", () => {
  for (const [k, sure] of Object.entries(NAMES)) assert.equal(D.isSure({ k: `${k}-Kd8c5h|0` }), sure, k);
});
test("and whether a blind made a 3-bet, whose pots are taken with care", () => {
  for (const [k, wide] of Object.entries({ "btn-bb3": true, "sb-bb3": true, "co-sb3": true, "btn-bb34": true, "btn-bb4": true, "bb-btn3": true, "co-btn3": false, "co-btn4": false, "btn-bb": false, "btn-bb5": false, "sb-bb-limp": false })) assert.equal(D.isWide({ k: `${k}-Kd8c5h|0` }), wide, k);
});
test("a spot before the flop is dealt at once, by a drill, the mix and a question about ranges", async () => {
  const quick = (p) => Promise.race([p, new Promise((_, no) => setTimeout(no, 5000, new Error("waited for a list")))]);
  await D.drill("open").make({}); // the charts themselves
  assert.equal((await quick(D.drill("bb-defend").make({}))).street, 0);
  const stop = new AbortController();
  const m = N.endlessMix({ random: () => 0 }); // a mix that wants to be after the flop
  assert.equal((await quick(m.source({ signal: stop.signal }))).street, 0);
  stop.abort();
  assert.equal((await quick(D.rangeSpot({}))).street, 0);
});
test("the lists are taken when they come, and nothing counts as reliable that did not before", async () => {
  assert.equal(D.flops().length, 0);
  held.splice(0).forEach((f) => f());
  await D.listsIn;
  assert.equal(D.flops().length, flops.length);
  assert.equal(say(), before);
  await new Promise((r) => setTimeout(r, 300));
  if (SETTLED.size >= 12) for (const x of answers.filter(settled)) assert.deepEqual([D.isSure(x), D.isWide(x)], [true, false], x.k);
  assert.ok(D.DRILLS.every((d) => offered.includes(d.id))); // only those without a solved flop to deal from go
  for (const x of flops) assert.deepEqual([D.isSure({ k: `${x.id}|0` }), D.isWide({ k: `${x.id}|0` })], [D.sureEntry(x), loosely(x.line, x.players)], x.id);
  globalThis.pokeyAllSpots = true;
  D.offer();
  assert.ok(D.drill("mw-bet").available && D.drill("mw-bet").quick && D.DRILLS.some((d) => d.multi));
  assert.ok((await D.drill("mw-bet").make({})).multi);
});
