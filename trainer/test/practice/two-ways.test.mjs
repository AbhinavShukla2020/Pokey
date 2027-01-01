// A hand solved ahead whose file is slow (drills.js eitherDeal): one is looked for here as well, the first of the two is dealt, and none is dealt twice or lost.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, nested, rng, stopWorkers, workers } from "../core/shim.mjs";
globalThis.pokeyAllSpots = false;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
Math.random = rng(4);
const plain = globalThis.fetch;
let hold = null; // a promise that the files of these hands wait for
let asked = 0;
globalThis.fetch = async (u, how) => {
  if (!/data\/late\/\d+\.json/.test(String(u))) return plain(u, how);
  asked++;
  await hold;
  return plain(u, how);
};
const R = await import("../../web/js/late-ready.js");
const D = await import("../../web/js/drills.js");
after(stopWorkers);
await D.flopsIn;
await R.readyList();
D.PATIENCE.ms = 200;
const solves = () => workers.reduce((n, w) => n + w.sent.filter((m) => /^solve/.test(m.req?.op)).length, 0);
const nameOf = (d) => d.pack.name;
const ID = "river-catch";
const dealt = [];

test("a file that comes at once: nothing is solved here", async () => {
  const before = solves();
  const d = await D.drill(ID).make({ level: 2 });
  assert.ok(d.ready);
  dealt.push(nameOf(d));
  assert.equal(solves(), before);
});

test("a file that does not come: a hand solved here is dealt, and the late file deals nothing more", { timeout: 170000 }, async () => {
  let come;
  hold = new Promise((r) => (come = r));
  // Another file than the one that is here already, so ask until one is wanted.
  let d;
  const was = asked;
  for (let i = 0; i < 30 && asked === was; i++) {
    d = await D.drill(ID).make({ level: 2 });
    if (d.ready) dealt.push(nameOf(d));
  }
  assert.ok(asked > was, "a file was asked for");
  assert.ok(!d.ready && d.acts.length > 1 && d.board.length === 5);
  come();
  hold = null;
  await new Promise((r) => setTimeout(r, 1500));
});

test("a file that comes while one is looked for: it is dealt, and the search stops", { timeout: 170000 }, async () => {
  const id = "turn-barrel"; // a turn takes longer to solve than the file is late
  const was = asked;
  let ready = 0;
  for (let i = 0; i < 40 && asked === was; i++) {
    hold = new Promise((r) => setTimeout(r, 600));
    const d = await D.drill(id).make({ level: 2 });
    if (asked > was) ready = d.ready;
  }
  hold = null;
  assert.ok(asked > was && ready);
  await new Promise((r) => setTimeout(r, 1000));
  const n = solves();
  await new Promise((r) => setTimeout(r, 2000));
  assert.equal(solves(), n, "nothing goes on solving");
});

test("leaving while the file is on its way ends both at once", async () => {
  let come;
  hold = new Promise((r) => (come = r));
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 100);
  const at = Date.now();
  await D.drill("turn-again").make({ level: 2, signal: stop.signal }).then((d) => assert.ok(d.ready), (e) => assert.equal(e.message, "cancelled"));
  assert.ok(Date.now() - at < 5000);
  come();
  hold = null;
  await new Promise((r) => setTimeout(r, 300));
});

test("every hand solved ahead still comes, each once", { timeout: 170000 }, async () => {
  const all = R.readyFor(await R.readyList(), ID);
  while (dealt.length < all.filter((x) => !x.off).length) {
    // As the mix asks, which solves nothing. A drill by itself has another turn solved here before one comes a second time (same-turn.test.mjs).
    const d = await D.drill(ID).make({ level: 2, stored: true });
    assert.ok(d.ready, `${dealt.length} of ${all.length} dealt, and then none was ready`);
    dealt.push(nameOf(d));
  }
  assert.equal(new Set(dealt).size, dealt.length, "none twice");
});
