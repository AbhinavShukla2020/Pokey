// Flops kept on the device from before the charts changed are gone at the next visit; the others stay.
//   URL=http://localhost:8080/ node trainer/test/eight/oldflops.test.cjs
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const heads = () => new Promise((res, rej) => {
  const q = indexedDB.open("pokey-flops", 1);
  q.onerror = () => rej(q.error);
  q.onsuccess = () => { const r = q.result.transaction("heads").objectStore("heads").getAll(); r.onsuccess = () => (q.result.close(), res(r.result.map((x) => x.entry.board).sort())); };
});
(async () => {
  const b = await chromium.launch();
  try {
    const c = await b.newContext();
    await c.addInitScript(() => (window.pokeyDeviceFlops = true)); // else none of them is used at all (js/menu.js)
    const p = await c.newPage();
    await p.goto(process.env.URL || "http://localhost:8080/");
    await p.evaluate(async () => {
      const F = await import("/js/flop-pool.js");
      const { preflop } = await import("/js/engine.js");
      const { parse } = await import("/js/cards.js");
      await F.opened;
      const line = ["f", "f", "f", "r2.5", "f", "c"];
      const pf = await preflop(line, {});
      const [now, old] = await Promise.all(["Kd8c5h", "Qs7d2c"].map((t) => F.entryFor(line, 100, t).then((e) => ({ ...e, betting: { bet: [[0.75], [0.5, 1], [0.75]], raise: [[0.75], [0.75], [0.75]] } }))));
      const print = (e) => e.seats.map((s) => Math.round(Array.from(pf.seats[s].reach, (w, k) => w * (k + 1)).reduce((x, y) => x + y, 0) * 100)).join("-");
      await new Promise((res, rej) => {
        const q = indexedDB.open("pokey-flops", 1);
        q.onsuccess = () => {
          const t = q.result.transaction(["heads", "files"], "readwrite");
          for (const [e, pr] of [[now, print(now)], [old, "1-1"]]) t.objectStore("heads").put({ key: e.id, entry: e, print: pr, at: 1 }), t.objectStore("files").put(new ArrayBuffer(8), e.id);
          t.oncomplete = () => (q.result.close(), res());
          t.onerror = () => rej(t.error);
        };
      });
    });
    assert.equal((await p.evaluate(heads)).length, 2);
    await p.reload();
    const left = await p.evaluate(async () => { const F = await import("/js/flop-pool.js"); await F.opened; return F.kept().map((e) => e.board); });
    assert.equal(left.length, 1, "one flop is left: " + left);
    assert.equal((await p.evaluate(heads)).length, 1, "the old one is off the disk too");
    console.log("ok   old flops leave with the old charts");
  } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
