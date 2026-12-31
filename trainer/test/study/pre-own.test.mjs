// "My own chart": what is kept comes back as it was painted, and a difference is named only where the app itself calls the play wrong.
//   node --test trainer/test/study/pre-own.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { load, stop } from "../tutor/app.mjs";
const [O, S, E, M, C, P, store] = await Promise.all(["pre-own.js", "pre-seats.js", "engine.js", "model.js", "cards.js", "rangepicker.js", "store.js"].map(load));
after(stop);
const all = Array.from({ length: 169 }, (_, k) => k);
const learn = Object.fromEntries(await Promise.all([6, 8].map(async (n) => [n, await (await load("opening.js")).openingSheet(n, M.SEATS[n])])));
const spots = [["open", 2.5], ["bb", 2], ["bb", 2.5], ["bb", 3]].flatMap(([what, to]) => [0, 1, 2, 3].map((seat) => ({ what, to, seat })));

test("a chart comes back as it was painted, for its own seat and size only", () => {
  const plays = ["raise", "call", "fold"];
  spots.forEach((at, j) => O.keepChart(at, all.map((k) => plays[(k * 7 + j * 5 + (k >> 3)) % 3])));
  spots.forEach((at, j) => assert.deepEqual(O.ownChart(at), all.map((k) => plays[(k * 7 + j * 5 + (k >> 3)) % 3])));
  O.keepChart(spots[0], all.map(() => "fold"));
  assert.deepEqual(O.ownChart(spots[0]), all.map(() => "fold"), "a chart of folds is a chart");
  O.keepChart(spots[0], null);
  assert.equal(O.ownChart(spots[0]), null);
  assert.ok(O.ownChart(spots[1]));
  assert.ok(store.all("meta").filter((d) => d.kind === "ownchart").every((d) => typeof d.raise === "string" && typeof d.call === "string"));
});

test("our own chart is never different from itself, and is the one of every seat on one chart", async () => {
  for (const n of [6, 8]) for (const at of spots) {
    const ours = await O.oursOf(at, n);
    assert.deepEqual(O.apart(ours.play, ours), { sure: [], open: [] });
    const s = (await S.fourSeats(at.what, n, M.SEATS[n], at.to))[at.seat];
    assert.deepEqual(ours.line, s.line);
    for (const k of all) {
      assert.ok(!ours.wrong(k, ours.play[k]), `${s.name} ${C.className(k)}`);
      if (S.goes(s.does[k]) || s.does[k] === "fold") assert.equal(ours.play[k], s.does[k]);
    }
    if (at.what === "open") assert.deepEqual(all.filter((k) => ours.play[k] === "raise"), all.filter((k) => learn[n][at.seat].learn.has(k)), "the list on the page with the opening hands");
  }
});

test("a named difference is one the app calls wrong, and every other is left open", async () => {
  let [sure, open] = [0, 0];
  for (const at of spots) {
    const ours = await O.oursOf(at);
    const pf = await E.preflop(ours.line, { players: 6, stack: 100 });
    for (const play of at.what === "open" ? ["raise", "fold"] : ["raise", "call", "fold"]) {
      const got = O.apart(all.map(() => play), ours);
      const by = new Map(got.sure.map((x) => [x.k, x]));
      for (const k of all) {
        const d = M.preflopDecision(pf, ours.line, C.COMBOS[C.CLASS.indexOf(k)]);
        const i = d.acts.findIndex((a) => !a.allin && (play === "fold" ? a.t === "f" : play === "call" ? a.t === "c" : M.isAggro(a)));
        const bad = ["inaccuracy", "mistake", "blunder"].includes(M.grade(d, i).grade);
        assert.equal(by.has(k), bad && ours.play[k] !== play, C.className(k));
        assert.equal(got.open.includes(k), !bad && ours.play[k] !== play, C.className(k));
      }
      // Each stands in one group, under the words that fit it.
      const g = O.groups(got.sure, at.what);
      assert.deepEqual(g.flatMap((x) => x.hands).sort((a, b) => a - b), got.sure.map((x) => x.k).sort((a, b) => a - b));
      for (const x of g) for (const k of x.hands) {
        const o = ours.play[k];
        assert.ok({ "You raise, our chart folds": play === "raise" && o === "fold", "You fold, our chart raises": play === "fold" && o === "raise", "You play on, our chart folds": play !== "fold" && o === "fold", "You fold, our chart plays on": play === "fold" && o !== "fold",
          "You 3-bet, our chart calls": play === "raise" && o === "call", "You call, our chart 3-bets": play === "call" && o === "raise" }[x.head], x.head);
      }
      sure += got.sure.length, open += got.open.length;
    }
  }
  console.log({ sure, open });
  assert.ok(sure > 500 && open > 100);
});

test("how many hands both play", async () => {
  const PART = { ten: 0.1, eight: 1 / 8, six: 1 / 6, five: 0.2, four: 0.25, three: 1 / 3 };
  const value = (t) => (/hardly any/.test(t) ? 0.03 : /more than half/.test(t) ? null : t === "about three hands in ten" ? 0.3 : t === "about two hands in five" ? 0.4 : t === "about half of all hands" ? 0.5 : PART[t.match(/^about one hand in (\w+)$/)[1]]);
  const order = [...all].sort((a, b) => (a * 61) % 169 - (b * 61) % 169);
  for (const at of spots) {
    const ours = await O.oursOf(at);
    const share = (l) => all.reduce((t, k) => t + (l[k] === "fold" ? 0 : C.classSize(k)), 0) / 1326;
    for (let m = 0; m <= 169; m += 7) {
      const mine = all.map((k) => (order.indexOf(k) < m ? "raise" : "fold"));
      const [a, b] = [share(mine), share(ours.play)];
      const t = O.howMany(mine, ours.play, at.what);
      const [, how, x, y] = t.match(/ (about as many|more|fewer) hands (?:as|than) our chart here: (.+?)(?:, and ours (.+))?\.$/);
      assert.equal(how, Math.abs(a - b) < 0.05 ? "about as many" : a > b ? "more" : "fewer", t);
      for (const [w, v] of [[x, how === "about as many" ? b : a], [y, b]]) if (w) assert.ok(value(w) === null ? v > 0.57 : Math.abs(value(w) - v) <= (/hardly/.test(w) ? 0.041 : 0.071), `${v}: ${t}`);
    }
  }
});
