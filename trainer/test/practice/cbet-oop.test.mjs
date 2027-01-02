// Flop bet, acting first: the flops named in drills.js are those where a hand has to bet, its answers are open on Hard, and a missed hand comes back with the other one (bot/eval/CBET-OOP.md).
//   node --test trainer/test/practice/cbet-oop.test.mjs
//   DEALS=200 BACK=12 SEED=9 for a count instead of a short check
import "../core/late-on.mjs"; // the drill is closed now
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = true; // the drill is not among the sure ones: only who asked for all spots has it
const { load, stop } = await import("../tutor/app.mjs");
const [D, C, H, M] = await Promise.all(["drills.js", "cards.js", "habits.js", "model.js"].map(load));
const { seeded } = await import("../tutor/reasons.mjs");
after(stop);
await D.flopsIn;
const N = +process.env.DEALS || 60;
const BACK = +process.env.BACK || 4;
const SEED = +process.env.SEED || 3;
const ID = "cbet-oop";
const bets = (d) => H.lookOf(d).best === "raise";

/** Is there a hand on this flop for which only a bet is right? */
async function wantsBet(e) {
  let d = null;
  for (let c = 0; c < 1326 && !d; c += 7) if (!C.COMBOS[c].some((x) => e.board.includes(x))) d = await D.replay({ k: `${e.id}|`, c: C.COMBOS[c] }).catch(() => null);
  const top = Math.max(...d.view.reach[d.view.player]);
  return [...d.view.hands].some(([c, x]) => {
    if (d.view.reach[d.view.player][c] <= top * 0.06) return false;
    const t = x.freq.reduce((a, b) => a + b, 0) || 1;
    const l = H.lookOf({ ...d, hero: { ...d.hero, cards: C.COMBOS[c] }, freq: x.freq.map((y) => y / t), ev: x.ev, sig: undefined, meet: undefined, look: undefined });
    return l.clear && l.best === "raise";
  });
}
test("the flops named are the ones with a clear bet", async () => {
  const at = new Set();
  for (const { entry } of D.sidesOf(D.drill(ID))) if (await wantsBet(entry)) at.add(entry.id);
  assert.deepEqual([...D.betFlops()].sort(), [...at].sort());
});

test("on Hard no answer and no look wins, and a missed hand comes back with the other answer about as often", async () => {
  const l = [];
  const avoid = new Set();
  const flops = [];
  for (let i = 0; i < N; i++) {
    seeded(i * 104729 + SEED);
    const d = await D.drill(ID).make({ stored: true, hard: true, avoid, flops: flops.slice(-8) }).catch((e) => { if (!e.spent) throw e; });
    if (!d) break;
    avoid.add(d.sig);
    flops.push(d.flop);
    assert.ok(H.lookOf(d).clear && !M.doubtful(d, M.mainOf(d)));
    l.push(d);
  }
  const share = (f) => l.filter(f).length / l.length;
  const seems = (d) => H.lookOf(d).say.filter((x) => x.kind === "raise").length * 2 > H.lookOf(d).n;
  const right = { check: share((d) => !bets(d)), bet: share(bets), look: share((d) => seems(d) === bets(d)), against: share((d) => seems(d) !== bets(d)) };
  console.log({ hands: l.length, flops: new Set(flops).size, hard: share((d) => H.lookOf(d).hard), ...right });
  const top = N < 150 ? 0.75 : 0.65; // a short check only sees a mix that has come apart
  for (const [k, x] of Object.entries(right)) assert.ok(x <= top, `${k} is right in ${x}`);

  const of = { bet: [0, 0], check: [0, 0] };
  let same = 0;
  let ms = 0;
  const wide = { near: 0, paired: 0, wider: 0 };
  for (const [i, d] of l.slice(0, N < 150 ? 24 : 60).entries()) for (let t = 0; t < BACK; t++) {
    seeded(i * 31 + t * 7919 + SEED + 77);
    const t0 = performance.now();
    const x = await D.similar({ ...M.attempt(d, 0), d: ID }, { other: true, hard: true, avoid: new Set([d.sig]) });
    ms += performance.now() - t0;
    const how = ["near", "paired", "wider"].find((k) => x[k]);
    if (!how) { same++; continue; } // the very same hand: Practice drops it
    wide[how]++;
    assert.ok(H.lookOf(x).clear && !M.doubtful(x, M.mainOf(x)));
    const o = of[bets(d) ? "bet" : "check"];
    o[1]++;
    o[0] += bets(x) !== bets(d);
  }
  const [turned, all] = [of.bet[0] + of.check[0], of.bet[1] + of.check[1]];
  console.log({ back: all, "nothing found": same, turned: turned / all, "after a check": of.check, "after a bet": of.bet, ...wide, ms: Math.round(ms / (all + same)) });
  assert.ok(turned / all >= 0.4 && turned / all <= 0.65, `${turned} of ${all}`);
  assert.ok(same <= 0.1 * all);
});
