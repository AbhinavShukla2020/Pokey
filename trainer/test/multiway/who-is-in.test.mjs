// Before the answer in a pot with several players: who is still in and who acts after the player, worked out again from the history alone.   node --test test/multiway/who-is-in.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = true;
const { load, stop, cards: C } = await import("../tutor/app.mjs");
const [L, MW, R, M] = [await load("multiway-lib.js"), await load("multiway.js"), await load("multiway-read.js"), await load("model.js")];
after(stop);
const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : l[0]);

test("who is in, who acts after the player and who can still raise, as the lines of the history have it", async () => {
  const seen = { only: 0, raise: 0, act: 0, last: 0 };
  for (const e of (await L.multiIndex()).filter((x) => x.live > 2)) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets) for (const y of s.nodes) {
      const v = pot.node(s.k, y.s)?.priced();
      if (!v || v.veiled || v.acts.length < 2) continue;
      const c = [...v.hands.keys()].find((x) => v.reach[v.p][x] > 0.05);
      if (c === undefined) continue;
      const d = MW.decision(v, [...C.COMBOS[c]]);
      const me = d.seats[d.hero.seat].name;
      // Round the table from the small blind; who has acted since the last bet is done.
      const order = ["SB", "BB", ...M.SEATS[d.seats.length].filter((x) => x !== "SB" && x !== "BB")];
      const from = d.history.findLastIndex((t) => /^(Flop|Turn|River) /.test(t));
      const gone = new Set(d.seats.filter((x) => x.folded).map((x) => x.name));
      d.history.forEach((t) => / folds$/.test(t) && assert.ok(gone.has(t.split(" ")[0]), t));
      const done = new Set();
      for (const t of d.history.slice(from + 1)) { if (/ (bets|raises to) /.test(t)) done.clear(); done.add(t.split(" ")[0]); }
      const foes = order.filter((x) => x !== me && !gone.has(x));
      const top = Math.max(...d.seats.map((x) => x.bet || 0));
      const chips = (x) => d.seats.find((q) => q.name === x);
      const round = [...order.slice(order.indexOf(me) + 1), ...order.slice(0, order.indexOf(me))];
      const later = round.filter((x) => foes.includes(x) && !done.has(x) && chips(x).stack > 0.005);
      const can = later.filter((x) => chips(x).stack + chips(x).bet > top + 0.005);
      const [who, then] = R.whoIsIn(d);
      const at = `${pot.id} ${v.key}: ${d.history.slice(from).join(", ")} | ${who} ${then}`;
      assert.equal(who, foes.length === 1 ? `Only ${foes[0]} is still in.` : who, at);
      assert.deepEqual(who.replace(/^Only |^Still in: | is still in\.$|\.$/g, "").split(/, | and /).sort(), [...foes].sort(), at);
      const say = d.toCall > 0 && can.length ? `${and(can)} can still raise after you.` : later.length ? `${and(later)} ${later.length > 1 ? "act" : "acts"} after you.` : "You act last.";
      assert.equal(then, say, at);
      foes.length === 1 && seen.only++;
      seen[/raise/.test(then) ? "raise" : /after you/.test(then) ? "act" : "last"]++;
    }
  }
  assert.ok(Object.values(seen).every((n) => n > 20), JSON.stringify(seen));
});

test("what is said of the player who called, of the one behind and of draws that can still pass is counted from the ranges", async () => {
  const { dice, truth } = await import("../tutor/multi-claims.mjs");
  const { seenSay } = await import("../tutor/plain-multi-claims.mjs");
  const { why } = await load("why.js");
  const rnd = dice(5);
  const NEW = { called: /has already called, and mostly holds/, behind: /still acts after you, but/, draws: /are draws, which can still pass yours/ };
  const n = { called: 0, behind: 0, draws: 0 };
  const bad = [];
  for (const e of (await L.multiIndex()).filter((x) => x.live > 2)) {
    const pot = await L.openPot(e.id);
    for (const s of pot.streets) for (const y of s.nodes) {
      const v = pot.node(s.k, y.s)?.priced();
      if (!v || v.veiled || !(v.toCall > 0) || (v.doubt === null && !v.marked)) continue;
      const hands = [...v.hands.keys()].filter((x) => v.reach[v.p][x] > 0.05).sort(() => rnd() - 0.5).slice(0, 12);
      for (const c of hands) {
        const d = MW.decision(v, [...C.COMBOS[c]].reverse());
        for (const i of d.acts.keys()) for (const t of why(d, i).plain.text.split(/(?<=\.) (?=[A-Z])/)) {
          const k = Object.keys(NEW).find((x) => NEW[x].test(t));
          if (!k || n[k] >= 60) continue;
          n[k]++;
          const x = seenSay(t, d, i, Object.assign(truth(d, rnd), { rnd }));
          x.ok || bad.push(`${x.kind}: ${t} | ${d.key} ${C.prettyAll(d.hero.cards)}`);
        }
      }
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(Object.values(n).every((x) => x > 5), JSON.stringify(n));
});
