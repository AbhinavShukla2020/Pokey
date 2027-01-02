// While only flops are dealt, nearly all of them button against big blind: a week must not turn into one situation, Endless never stops because one drill had nothing, and a missed hand does not bring the same flop back all week.
// What the page ships with, no browser.   node --test trainer/test/practice/one-pot.test.mjs
import test, { after, beforeEach } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
[globalThis.pokeyLate, globalThis.pokeyOpeners] = [{}, {}];
const { load, stop } = await import("../tutor/app.mjs");
const [D, X, C, P, M, store] = await Promise.all(["drills.js", "mix.js", "cards.js", "flop-pool.js", "model.js", "store.js"].map(load));
await D.flopsIn;
after(stop);
const flopOf = (b) => P.canon(b.slice(0, 3).map(C.name).join(""));
const settings = (x) => store.put("meta", "settings", { ...(store.get("meta", "settings") || {}), endless: "both", hardness: "adapts", ...x });
beforeEach(() => settings({}));
function player() {
  const mix = X.endlessMix();
  const [avoid, flops, signal] = [[], [], new AbortController().signal];
  return async () => {
    const d = await mix.source({ avoid: new Set(avoid.slice(-60)), flops, signal, fast: false });
    avoid.push(d.sig);
    if (d.board?.length > 2) flops.push(d.board.slice(0, 3).map(C.name).join(""));
    return d;
  };
}
/** Every drill but those named fails as one does that found nothing. */
async function without(ids, run) {
  const was = D.DRILLS.map((d) => [d, Object.getOwnPropertyDescriptor(d, "make")]);
  for (const [d] of was) if (!ids.includes(d.id)) Object.defineProperty(d, "make", { configurable: true, writable: true, value: async () => { throw new Error("No spot came up. Try again."); } });
  try { return await run(); } finally { for (const [d, m] of was) Object.defineProperty(d, "make", m); }
}

test("Endless: about half before the flop, and a flop bet is faced in two of five hands at most", { timeout: 300000 }, async () => {
  assert.ok(!D.lateOn());
  const next = player();
  const l = [];
  while (l.length < 240) ((d) => d.kind !== "question" && l.push(d))(await next());
  const share = (ok) => l.filter(ok).length / l.length;
  const [pre, faced, first] = [share((d) => !d.street), share((d) => d.street && d.toCall > 0), share((d) => d.street && !(d.toCall > 0))];
  assert.ok(pre > 0.4 && pre < 0.6, `before the flop ${pre}`);
  assert.ok(faced <= 0.4, `facing a bet ${faced}`);
  assert.ok(first > 0.13, `first to bet ${first}`);
});
test("a drill that has nothing is passed over without a word, whatever the choice; only when all have nothing it is said", { timeout: 120000 }, async () => {
  for (const [endless, ids] of [["both", ["open"]], ["both", ["cbet-ip"]], ["post", ["cbet-ip"]], ["pre", ["bb-defend"]]]) {
    settings({ endless });
    // Facing a flop bet or a raise may still come: their pairs are not made by the drill.
    await without(ids, async () => {
      const next = player();
      for (let i = 0; i < 12; i++) {
        const d = await next();
        assert.ok(d.kind === "question" || ids.includes(d.drill) || /^vs-(cbet|raise)$/.test(d.drill), `${endless}: ${d.drill}`);
        assert.ok(X.fits(d.street) || d.kind === "question");
      }
    });
  }
  settings({ endless: "post" });
  await without([], () => assert.rejects(player()(), /No spot came up/));
});
test("a flop that came three times in a week is not brought back by a missed hand, and comes again a week later", { timeout: 120000 }, async () => {
  const d = await D.drill("vs-cbet").make({ level: 2, stored: true });
  const a = M.attempt(d, 0);
  const put = (days) => (store.remove("sessions", "w1"), store.put("sessions", `w${days}`, { start: 1, mode: "endless", hands: Array.from({ length: 3 }, (_, i) => ({ ...a, t: Date.now() - days * 864e5 - i * 1000 })) }));
  const same = async (opt) => {
    let n = 0;
    for (let i = 0; i < 16; i++) ((x) => x?.street && flopOf(x.board) === flopOf(d.board) && n++)(await D.similar(a, { avoid: new Set([d.sig]), flops: [], ...opt }));
    if (process.env.SAY) console.log(opt, n);
    return n;
  };
  try {
    put(1);
    assert.ok((await same({})) > 0, "it would come back");
    assert.equal(await same({ week: true }), 0);
    put(8);
    assert.ok((await same({ week: true })) > 0, "a week later");
  } finally { for (const id of ["w1", "w8"]) store.remove("sessions", id); }
});
