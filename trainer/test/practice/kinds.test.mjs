// More of some kinds of spots, never of a right answer: nobody may learn "never fold a river" or "always bet" from what is dealt.
import "../core/late-on.mjs";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, rng, stopWorkers } from "../core/shim.mjs";

install();
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { drill, profile, tuned } = await import("../../web/js/drills.js");
const { read } = await import("../../web/js/cards.js");
const { isAggro } = await import("../../web/js/model.js");
after(stopWorkers);
const often = (n, f) => Array.from({ length: n }, f).filter(Boolean).length / n;

test("a player who folds too much gets rivers without a look at the answer, and other spots as before", () => {
  const pr = { ...profile([], null), tend: { facing: "fold" } };
  assert.equal(often(200, () => tuned(pr, drill("river-call")).tend), 0);
  assert.ok(often(200, () => tuned(pr, drill("turn-defence")).tend) > 0.4);
});

test("only betting into a crowd asks for weak hands, and not always", () => {
  const pr = profile([], null);
  const x = often(400, () => tuned(pr, drill("mw-bet")).weak);
  assert.ok(x > 0.45 && x < 0.75, String(x));
  assert.equal(often(100, () => tuned(pr, drill("mw-face")).weak || tuned(pr, drill("river-call")).weak), 0);
});

test("weak hands asked for are weak, and a bet is not right more often than among the weak hands dealt otherwise", async () => {
  const was = Math.random;
  Math.random = rng(11);
  try {
    const deal = async (weak) => {
      const l = [];
      for (let i = 0; i < 700; i++) l.push(await drill("mw-bet").make({ level: 2, weak }));
      return l;
    };
    const isWeak = (d) => read(d.hero.cards, d.board).group < 2;
    const bet = (l) => l.filter((d) => isAggro(d.acts[d.ev.indexOf(Math.max(...d.ev))])).length / l.length;
    const [asked, usual] = [await deal(true), (await deal(false)).filter(isWeak)];
    assert.ok(asked.every((d) => !d.toCall) && asked.filter(isWeak).length > 0.95 * asked.length, "now and then no weak hand is found");
    const by = 3 * Math.sqrt((0.15 * 0.85) / usual.length + (0.15 * 0.85) / asked.length);
    assert.ok(bet(asked.filter(isWeak)) < bet(usual) + by, `${bet(asked)} against ${bet(usual)}`);
    assert.ok(bet(asked) > 0.04, "and some bluffs are right");
  } finally {
    Math.random = was;
  }
});
