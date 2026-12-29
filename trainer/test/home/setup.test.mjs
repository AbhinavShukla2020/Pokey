// Run: node --test trainer/test/home/setup.test.mjs   Amounts in the player's own unit, and the size of opens in practice.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
after(stop);

const store = await load("store.js");
const M = await load("table-money.js");
const D = await load("drills.js");
const { RAKE } = await load("dealer.js");
const { prettyAll, parse, className, classFrom } = await load("cards.js");
store.status.state = "local";

test("stakes to blinds", () => {
  assert.deepEqual(M.blinds("live $1/$2"), { sb: 1, bb: 2 });
  assert.deepEqual(M.blinds("live $2/$5"), { sb: 2, bb: 5 });
  assert.deepEqual(M.blinds("NL10"), { sb: 0.05, bb: 0.1 });
  // As the sites post them: half of five or of twenty-five cents is no coin.
  assert.deepEqual([M.blinds("NL5"), M.blinds("NL25")], [{ sb: 0.02, bb: 0.05 }, { sb: 0.1, bb: 0.25 }]);
  assert.equal(M.blinds("something"), null);
});
test("amounts and actions in dollars", () => {
  const w = M.writer(5);
  assert.equal(w.say(2.5), "$12.50");
  assert.equal(w.say(4), "$20");
  assert.equal(w.say(-0.4), "\u2212$2");
  assert.equal(w.act({ t: "r", to: 4 }), "Raise to $20");
  assert.equal(w.act({ t: "b", to: 3 }), "Bet $15");
  assert.equal(w.act({ t: "f" }), "Fold");
});
test("the solver's rake against a card room's: more from small pots, less from big ones", () => {
  assert.match(M.rakeWords(2), /5% of the pot, up to 4 bb \(\$8\).*below \$140 and less from bigger/);
  assert.match(M.rakeWords(5), /\(\$20\).*below \$140/);
  assert.match(M.rakeWords(1), /from every pot/);
  assert.equal(M.rakeWords(0), "The solver takes 5% of the pot, up to 4 bb.");
  // The sum behind it, with the table's own rake.
  const own = (pot, big) => Math.min(RAKE.pct * pot, (RAKE.cap / 100) * big);
  const room = (pot) => Math.min(0.1 * pot, 7);
  for (const big of [2, 5]) for (const pot of [20, 60, 100, 139]) assert.ok(room(pot) > own(pot, big), `${big} ${pot}`);
  for (const big of [2, 5]) for (const pot of [141, 200, 500]) assert.ok(room(pot) < own(pot, big), `${big} ${pot}`);
});
test("sentences: amounts change, shares, counts, rates and depths do not", () => {
  const w = M.writer(2);
  const same = (t) => assert.equal(w.text(t), t);
  assert.equal(w.text("Calling costs 3 bb to win 7.5"), "Calling costs $6 to win $15");
  assert.equal(w.text("BTN raises to 2.5"), "BTN raises to $5");
  assert.equal(w.text("UTG opens to 4 bb"), "UTG opens to $8");
  assert.equal(w.text("It bets 6."), "It bets $12.");
  assert.equal(w.text("a pot of 12"), "a pot of $24");
  same("The solver raises 40% of the time");
  same("It bets 33% of the pot");
  same("It raises 3 times in ten");
  same("4.3 bb per 100 spots");
  same("Stacks are 100 bb deep");
  same("Holding ATs you win 45%");
});
test("big blinds stay exactly as they were", () => {
  const w = M.writer(0);
  assert.equal(w.say(2.5), "2.5 bb");
  assert.equal(w.text("BTN raises to 2.5"), "BTN raises to 2.5");
});
test("a single card reads 10, a hand's name and typed cards keep the T", () => {
  assert.equal(prettyAll(parse("ThTd")), "10\u2665 10\u2666");
  assert.deepEqual(parse("10\u2665 10\u2666"), parse("ThTd"));
  assert.equal(className(classFrom("ATs")), "ATs");
});
test("opens in practice follow the player's table, and only where the charts were trained for it", async () => {
  const sizes = async (id, n = 14) => {
    const out = [];
    for (let i = 0; i < n; i++) {
      const d = await D.drill(id).make({});
      if ((d.stackSize || 100) < 100) continue; // the charts know no big opens at short stacks
      const line = d.line || d.key.slice(3).split("|")[0].split(" ");
      const i0 = line.findIndex((t) => t[0] === "r");
      if (i0 >= 0) out.push({ to: +line[i0].slice(1), limp: line.slice(0, i0).includes("c") });
    }
    return out;
  };
  store.put("meta", "settings", { opens: 4 });
  const big = await sizes("bb-defend");
  assert.ok(big.length && big.every((x) => x.to === 4 || x.to === 5), JSON.stringify(big));
  store.put("meta", "settings", { opens: 5 });
  assert.ok((await sizes("bb-defend", 6)).every((x) => x.to === 5));
  store.put("meta", "settings", {});
  assert.ok((await sizes("bb-defend")).every((x) => x.to <= 3.5));
});
test("every drill has a place under More ways to practise", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../../web/js/practice.js", import.meta.url), "utf8");
  const named = new Set([...src.slice(src.indexOf("const GOALS"), src.indexOf("function picker")).matchAll(/"([\w-]+)"/g)].map((m) => m[1]));
  for (const d of D.DRILLS) assert.ok(d.multi || d.group === "Preflop" || named.has(d.id), d.id);
});

test("no game takes big opens for granted: that is for the player to say", async () => {
  const S = await import("../../web/js/setup.js");
  assert.deepEqual(S.GAMES.filter((g) => g.set.opens).map((g) => g.id), []);
});
