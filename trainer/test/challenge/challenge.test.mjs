// Challenge a friend: the codes, what a strange code can do, hands that come back the same, and who wins. node --test trainer/test/challenge/challenge.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

process.env.FLOPS = fileURLToPath(new URL("../tutor/claims/", import.meta.url));
globalThis.pokeyAllSpots = false;
const { load, stop } = await import("../tutor/app.mjs");
const [C, D] = [await load("challenge.js"), await load("challenge-deal.js")];
after(stop);

let id;
const hands = Array.from({ length: 10 }, (_, i) => (i % 2 ? { k: "f:f-f-f-r2.5-f-c:100:Ks8h5d|0.1.Ah", d: "turn-barrel", p: "BTN", c: [i, 20 + i], m: "0a1b2c", r: 0 } : { k: "pf|f f r2.5 f f", d: "bb-defend", p: "BB", c: [i, 30 + i], m: "ffffff", r: 2.5 }));
const refuses = (x) => assert.throws(() => C.unpack(x), (e) => e.code === "bad_code" && /^[A-Z]/.test(e.message));

test("a code brings back the very same hands, with and without answers, out of the middle of a message", () => {
  const code = C.pack({ what: "late", hands });
  assert.ok(code.length < 420, String(code.length));
  const x = C.unpack(`Try this!\n${code}\nBye`);
  assert.deepEqual([x.type, x.what, x.hands, x.picks, x.code], ["hands", "late", hands, undefined, code]);
  id = x.id;
  const y = C.unpack(C.pack({ what: "late", hands, picks: "fxcr-fxcr-" }));
  assert.deepEqual([y.picks, y.id, y.code], ["fxcr-fxcr-", id, code]);
  assert.deepEqual(C.unpack("https://x.test/#challenge=" + code).hands, hands);
  assert.deepEqual(C.unpack("I got 5. " + C.packResult({ id, picks: "ffffffffff" })), { type: "result", id, picks: "ffffffffff" });
  assert.match(C.packResult({ id, picks: "ffffffffff" }), /^pokeyr1\.[\w-]{20}$/);
});
test("a cut, changed, foreign or made-up code is refused with a sentence", () => {
  const code = C.pack({ what: "all", hands });
  for (const x of ["", null, undefined, 7, {}, "hello", "pokey1.", "pokey1.AAAAAAAAAAAA", code.slice(0, -1), code.slice(0, 60), "pokey9." + code.slice(7), "pokey1." + "A".repeat(1300), "x".repeat(1e6), C.packResult({ id, picks: "ffffffffff" }).replace("pokeyr1", "pokey1"), code.replace("pokey1", "pokey2")]) refuses(x);
  let through = 0;
  for (let i = 0; i < 3000; i++) {
    const at = 7 + Math.floor(Math.random() * (code.length - 7));
    const y = code.slice(0, at) + "AZaz09-_"[i % 8] + code.slice(at + 1);
    try {
      C.unpack(y);
      through += y !== code;
    } catch (e) {
      assert.equal(e.code, "bad_code");
    }
  }
  assert.ok(through <= 1, String(through)); // spare bits of the last letter
});
test("only hands of the known shapes can be in a code", () => {
  for (const x of [{ k: "pf|<img src=x>|100|6" }, { k: "pf|f f|40|6" }, { k: "mw|1|2" }, { k: "f:f-f-f-r2.5-f-c:100:Ks8h5d|__proto__" }, { d: "constructor" }, { p: "me@example.com" }, { c: [1, 1] }, { c: [1, 52] }, { c: [1.5, 2] }, { m: "zz" }, { r: 2.55 }, { r: NaN }, { r: 99 }]) {
    assert.equal(C.isHand({ ...hands[0], ...x }), false, JSON.stringify(x));
    assert.throws(() => C.pack({ what: "all", hands: [{ ...hands[0], ...x }, ...hands.slice(1)] }));
  }
  assert.throws(() => C.pack({ what: "all", hands: hands.slice(1) }));
  refuses(C.pack({ what: "all", hands: [...hands.slice(0, 9), hands[0]] })); // the same hand twice
});

const ks = (cost) => [{ kind: "fold", cost: 0 }, { kind: "call", cost }];
const mine = (dids, hard = []) => dids.map((did, q) => ({ q, ks: ks(0.1 + q / 100), did, hard: hard.includes(q) }));
test("plain hands decide, hard ones only when those are level, and the dearest difference is the key", () => {
  const a = C.compare(mine([0, 0, 0, 0, 0, 0, 0, 1, 1, 1], [7, 8, 9]), "ccffffffff");
  assert.deepEqual([a.winner, a.by, a.key.q, a.plain, a.hard], ["me", "plain", 1, { n: 7, mine: 7, theirs: 5 }, { n: 3, mine: 0, theirs: 3 }]);
  const b = C.compare(mine([0, 0, 0, 0, 0, 0, 0, 1, 1, 1], [7, 8, 9]), "ffffffffff");
  assert.deepEqual([b.winner, b.by, b.key.q], ["them", "hard", 9]);
  assert.deepEqual([C.compare(mine(Array(10).fill(0)), "ffffffffff").winner, C.compare(mine(Array(10).fill(0)), "ffffffffff").key], ["level", null]);
});
test("a hand that changed for one of them counts for neither, and with too few left nobody wins", () => {
  const h = mine(Array(10).fill(0));
  h[0] = { q: 0, out: true };
  const a = C.compare(h, "c-ccffffff"); // the friend's second was changed for them
  assert.deepEqual([a.left, a.plain, a.winner], [8, { n: 8, mine: 8, theirs: 6 }, "me"]);
  assert.equal(C.picksOf(h), "-fffffffff");
  assert.equal(C.compare(h, "x---ffffff").winner, null); // a check nobody offered is no answer either
  assert.equal(C.compare(h, null).rows[1].theirs, null);
});
test("dealt hands are sure ones, and open again as the same question", { timeout: 600000 }, async () => {
  for (const what of process.env.WHATS?.split(",") || ["pre", "flop"]) {
    const t = Date.now();
    const ten = await D.dealTen(what);
    const code = C.pack({ what, hands: ten.map((x) => x.hand) });
    console.log(what, code.length, "letters", Date.now() - t, "ms", ten.map((x) => `${x.hand.d}${D.isHardHand(x.d, "") ? "*" : ""}`).join(" "));
    const got = C.unpack(code);
    for (const [i, x] of got.hands.entries()) {
      const d = await D.openHand(x);
      assert.ok(d, `${x.k} ${x.d}`);
      assert.deepEqual([d.hero.cards, d.board, C.worthOf(d)], [ten[i].d.hero.cards, ten[i].d.board, C.worthOf(ten[i].d)]);
    }
    assert.equal(await D.openHand({ ...got.hands[0], m: "000000" }), null, "an answer that changed is noticed");
  }
  assert.equal(await D.openHand({ k: "pf|f c r3|100|6", d: "limpers", p: "BB", c: [1, 2], m: "000000", r: 0 }), null, "a spot that is not graded for sure");
});
