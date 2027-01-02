// Flops after one raise that the big blind called, by who raised (FLOP_OPENERS in trust.js): UTG, HJ and CO have no grades, each with a switch of its own; the button keeps them.   node --test trainer/test/practice/openers.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyOpeners = {}; // none changed: what the page does
globalThis.pokeyAllSpots = false;
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const [T, N, M, G, L, P, W, R, V, PL] = await Promise.all(["trust", "menu", "model", "guessed-answers", "leaks", "flop-pairs", "whole-hand", "play-review", "playbot", "plain"].map((x) => load(`${x}.js`)));
await D.flopsIn;
await D.listsIn;
after(stop);
const LINES = { utg: "r2.5 f f f f c", hj: "f r2.5 f f f c", co: "f f r2.5 f f c", btn: "f f f r2.5 f c" };
const old = (k, x) => ({ t: 1, d: "vs-cbet", k, s: 1, off: 0.001, ac: 0.015, a: 1, acts: ["f", "c2"], f: [100, 0], e: [9, 5], g: "blunder", l: 4, pot: 7, c: [0, 5], b: [40, 22, 9], ...x });

test("three are off and the button is on; each can come back alone", () => {
  assert.deepEqual({ ...T.FLOP_OPENERS }, { utg: "off", hj: "off", co: "off", btn: "on", other: "off" });
  const now = () => Object.keys(LINES).filter((w) => N.shutPot(`${w}-bb`));
  assert.deepEqual(now(), ["utg", "hj", "co"]);
  for (const who of ["utg", "hj", "co"]) {
    globalThis.pokeyOpeners = { [who]: "on" };
    assert.deepEqual(now(), ["utg", "hj", "co"].filter((x) => x !== who));
    assert.ok(T.sureLine(LINES[who].split(" "), { flop: true }) && !N.shutLine(LINES[who].split(" ")));
    globalThis.pokeyOpeners = {};
  }
});
test("told by name, by line and by key, at every table; other pots are not meant", () => {
  for (const [who, l] of Object.entries(LINES)) {
    const shut = who !== "btn";
    const t = l.split(" ");
    for (const line of [t, ["f", ...t], ["f", "f", ...t], t.slice(t.findIndex((x) => x !== "f"))]) assert.equal(N.shutLine(line), shut, line.join(" "));
    for (const k of [`${who}-bb-Jh7s4s|0`, `play-${who}-bb-Jh7s4s|0`, `f:${t.join("-")}:100:Jh7s4s|0`]) assert.deepEqual([N.shutKey(k), N.openerKey(k)], [shut, shut], k);
  }
  for (const m of ["co-btn", "co-bb3", "sb-bb", "utg-hj", "co-bb34", "btn-bb5", "iso-sb-btn"]) assert.ok(N.shutPot(m), m);
  // A flop with verdicts that several solutions agree on counts, in whatever suits and by every name, and no other flop of its pot.
  const e = D.flops().find((x) => x.match === "co-bb3" && D.agreedFlop(x));
  const other = e.board.replace(/[cdhs]/g, (x) => ({ c: "s", d: "h", h: "c", s: "d" })[x]);
  const no = D.flops().find((x) => x.match === "co-bb3" && !D.agreedFlop(x)).board;
  assert.ok(!N.shutPot("co-bb3", true));
  for (const [b, shut] of [[e.board, false], [other, false], [no, true]]) for (const k of [`co-bb3-${b}|0`, `f:f-f-r2.5-f-f-r10-c:100:${b}|0`, `play-f:f-f-f-f-r2.5-f-f-r10-c:100x8:${b}|0.1`]) assert.equal(N.shutKey(k), shut, k);
  assert.ok(N.shutPot("hj-bb3") && !N.openerKey("hj-bb3-Jh7s4s|0") && !N.openerKey("f:f-r2.5-f-f-f-r10-c:100:Jh7s4s|0"), "the one that had none before");
});
test("old answers stay stored and count neither way; totals from before are cleaned of them", () => {
  for (const who of Object.keys(LINES)) for (const k of [`${who}-bb-Jh7s4s|0`, `f:${LINES[who].split(" ").join("-")}:100:Jh7s4s|0`]) {
    const off = who !== "btn";
    assert.equal(G.noLonger(old(k)), off, k);
    assert.equal(L.flatten([{ hands: [old(k)] }]).length, off ? 0 : 1);
  }
  const s = { play: { n: 6, kind: "mix", hands: 1 }, start: 1, hands: [old("play-co-bb-Jh7s4s|0", { d: "play" })] };
  const c = V.cleaned({ hands: 1, graded: 1, ungraded: 0, mistakes: 1, evLost: 4, by: { blunder: 1 }, clean: 6 }, [s], { n: 6, kind: "mix" });
  assert.deepEqual([c.graded, c.mistakes, c.evLost, c.ungraded], [0, 0, 0, 1]);
});
test("nothing that chooses for the player deals such a flop, and every kind of flop still has enough", { timeout: 600000 }, async () => {
  const from = (id) => new Set(D.sidesOf(D.drill(id)).filter((x) => !N.unjudged(x.entry)).map((x) => x.entry.id)).size;
  for (const id of ["cbet-ip", "vs-cbet", "draws", "vs-raise"]) assert.ok(from(id) >= 500, `${id}: ${from(id)}`);
  for (const id of ["3bet-pots", "4bet-pots"]) assert.ok(from(id) >= 40, `${id}: ${from(id)}`);
  for (const id of ["cbet-ip", "vs-cbet", "draws", "vs-raise", "3bet-pots", "4bet-pots"]) for (const hard of [false, true]) {
    const avoid = new Set();
    for (let k = 0; k < 4; k++) {
      const d = await D.drill(id).make({ level: 2, avoid, hard }).catch((e) => (hard ? null : Promise.reject(e)));
      if (!d) continue;
      avoid.add(d.sig);
      assert.ok(!N.shutKey(d.key) && !M.isShut(d) && d.acts.some((_, i) => M.counts(M.grade(d, i, { simple: true }))), d.key);
    }
  }
  for (let k = 0; k < 3; k++) {
    const p = await P.pairOf({});
    assert.ok(!/\b(utg|hj|co)-bb5?-/.test(JSON.stringify([p.a?.key, p.b?.key, p.key, p.keys])));
  }
  for (let k = 0; k < 4; k++) {
    const x = await W.dealWhole();
    while (x.state.decision) {
      const d = x.state.decision;
      if (d.street === 1) assert.ok(!M.isShut(d), d.key);
      await x.act(M.mainOf(d));
    }
    x.stop();
  }
});
test("asked for by name such a flop is not dealt and says why; the page says it once for a session at the table", async () => {
  for (const hero of ["UTG", "HJ", "CO"]) {
    assert.throws(() => D.customDrill({ name: "x", street: "flop", pot: ["raised"], hero: [hero], villain: ["BB"] }, null, { everything: true }), /^Error: Closed for now\. On these flops our answers have not passed our checks/); // said as soon as the drill is made
  }
  assert.match(R.leftSay({ ungraded: 5, rough: 2 }), /only a rough guide\. After it, turns, rivers and many flops get no grade while we check those again\.$/);
});
