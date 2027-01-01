// The same bet reads the same in the history, on the table, in the replay and on the buttons, in dollars of every stakes and in big blinds: over many deals.   node --test test/practice/amounts.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const { seeded } = await import("../tutor/reasons.mjs");
const [P, T, { SURE }, { isAggro }] = [await load("playout.js"), await load("table-money.js"), await load("trust.js"), await load("model.js")];
await D.flopsIn;
after(stop);
const LIVE = ["live $1/$2", "live $1/$3", "live $2/$5"].map((x) => [x, ((b) => T.writer(b.bb, null, T.wholeDollars({ ...b, live: true }) && b))(T.blinds(x))]);
const WRITERS = [["bb", T.writer(0)], ["NL10", T.writer(0.1)], ...LIVE];
const amount = (t) => /^(\S+) (?:bets|raises to) ([\d.]+)/.exec(t);

test("an amount reads the same everywhere", async () => {
  let [bets, earlier, rounded] = [0, 0, 0];
  const all = D.DRILLS.filter((d) => SURE.has(d.id) && d.street);
  for (let k = 0; k < 120; k++) {
    seeded(7919 * k + 11);
    let d;
    try { d = await all[k % all.length].make({ wide: false }); } catch { continue; }
    const lines = P.inFull(d);
    const acts = d.trail ? d.trail.filter((x) => x.a && isAggro(x.a)).map((x) => x.a.to) : null;
    const flop = d.history.findIndex((t) => t.startsWith("Flop"));
    const late = lines.slice(flop).filter(amount).map((t) => +amount(t)[2]);
    for (const [name, w] of WRITERS) {
      const says = (x) => w.chips(x);
      const words = (t) => w.money ? w.text(t) : `${t} bb`;
      const shown = w.money ? lines : d.history;
      // the history against the solution's own line: every street, and what the button of that play said
      if (acts) {
        assert.equal(late.length, acts.length);
        shown.slice(flop).filter(amount).forEach((t, i) => {
          assert.ok(words(t.replace(", all-in", "")).endsWith(says(acts[i])), `${name}: "${words(t)}", on the button ${says(acts[i])}`);
          if (w.money && says(+amount(d.history.slice(flop).filter(amount)[i])[2]) !== says(acts[i])) rounded++;
          bets++;
        });
      }
      // against the chips on the table now
      const now = shown.slice(shown.findLastIndex((t) => /^(Flop|Turn|River) /.test(t)) + 1);
      for (const q of d.seats) {
        const t = now.filter((x) => x.startsWith(`${q.name} `)).at(-1);
        if (t && amount(t)) assert.equal(says(+amount(t)[2]), says(q.bet), `${name}: ${t} and ${q.bet} on the table`);
      }
      // against every table of the replay
      for (const s of P.playout(d) || []) for (const t of s.line) {
        const m = amount(t);
        if (!m) continue;
        const told = shown[d.history.indexOf(t)];
        const same = d.history.filter((x) => x === t).length === 1; // the same words twice: which of them it is cannot be told here
        if (same) assert.equal(says(+amount(told)[2]), says(s.seats.find((q) => q.name === m[1]).bet), `${name}: the replay, ${t}`), earlier++;
      }
    }
  }
  assert.ok(bets > 300 && earlier > 300, `${bets} and ${earlier} amounts`);
  assert.ok(rounded > 0, "some of them would read differently by the rounded lines, or this tests nothing");
  console.log(`${bets} bets, ${rounded} of them would have been told differently before; ${earlier} tables of the replay`);
});

test("words about several decisions keep the amounts of each (the whole hand in one paragraph)", () => {
  const w = LIVE.find(([name]) => name === "live $2/$5")[1];
  const d = (pot, to) => ({ pot, toCall: to, acts: [], hero: { seat: 0 }, seats: [{ stack: 90, bet: 0 }, { stack: 90, bet: to }] });
  const two = [d(12.44, 4.13), d(20.7, 10.26)];
  const t = "You put in 4.1 bb to win 12.4 bb, then 10.3 bb.";
  const [one, both] = [w.text(t, T.amountsOf(two[0])), w.text(t, two.flatMap(T.amountsOf))];
  for (const x of [4.13, 12.44]) for (const s of [one, both]) assert.ok(s.includes(w.chips(x)), `${s}: ${w.chips(x)}`);
  assert.ok(both.includes(w.chips(10.26)), `${both}: ${w.chips(10.26)}`);
});

test("an explanation names the call and the pot as the buttons and the table do", async () => {
  const [{ why }, { price }] = [await load("why.js"), await load("model.js")];
  let [n, other] = [0, 0];
  const all = D.DRILLS.filter((d) => SURE.has(d.id));
  for (let k = 0; k < 200; k++) {
    seeded(104729 * k + 5);
    let d;
    try { d = await all[k % all.length].make({ wide: false }); } catch { continue; }
    if (!(d.toCall > 0)) continue;
    await D.rangeEquity(d).catch(() => null);
    const exact = T.amountsOf(d);
    for (const i of d.acts.keys()) {
      const t = why(d, i, {}).plain?.text || "";
      if (!/put in [\d.]+ bb to win [\d.]+ bb/.test(t)) continue;
      for (const [name, w] of WRITERS) {
        const [, put, win] = /put in (\S+(?: bb)?) to win (\S+(?: bb)?)[,. ]/.exec(w.text(t, exact).replace(/,(?=\d{3})/g, ""));
        const clean = (x) => x.replace(/,(?=\d{3})/g, "");
        assert.deepEqual([put, win.replace(/,$/, "")], [clean(w.chips(d.toCall)), clean(w.chips(price(d).win))], `${name}: ${w.text(t, exact)} (${d.toCall} to win ${price(d).win})`);
        if (w.text(t, exact) !== w.text(t)) other++;
        n++;
      }
    }
  }
  assert.ok(n > 60, `${n} sums`);
  assert.ok(other > 0, "some would read differently without the exact amounts, or this tests nothing");
  console.log(`${n} sums in explanations, ${other} of them told differently before`);
});
