// Two hands on one flop: both sides of the order are grades of today, the reason is true, and the questions stay apart from hands played (bot/eval/HARD-FLOP.md).
//   node --test trainer/test/practice/two-flop.test.mjs
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
globalThis.pokeyAllSpots = false;
const { load, stop } = await import("../tutor/app.mjs");
const [D, T, M, C, B, R, L, Y] = await Promise.all(["drills.js", "two-flop.js", "model.js", "cards.js", "because.js", "range-questions.js", "leaks.js", "late-ready.js"].map(load));
after(stop);
await D.flopsIn;

const text = (d) => d.hero.cards.map(C.pretty).join("");
const same = (x, y) => Math.abs(x - y) < 0.0051;
const share = (t) => +t.replace("%", "") / 100;
const late = fs.existsSync(new URL("../../web/data/late/index.json", import.meta.url));
const LATE = ["turn-probe", "turn-barrel"];
for (const id of ["vs-cbet", "vs-raise", ...LATE]) test(`50 questions of ${id}: right by grade(), wrong by grade(), and a reason that bears checking`, { skip: LATE.includes(id) && !late }, async () => {
  const votes = {};
  for (let i = 0; i < 50; i++) {
    const q = await T.flopQuestion(D.drill(id));
    assert.ok(q, id);
    for (const k of ["over", "small", "ladder"]) (votes[k] ??= []).push(q.about.votes[k]);
    assert.equal(q.d.street, LATE.includes(id) ? 2 : 1);
    assert.equal(new Set(q.options.flatMap((o) => o.cards).concat(q.board)).size, 4 + q.board.length);
    assert.equal(q.board.length, q.d.street + 2);
    const play = ["raise", "bet", "again"].includes(q.about.ask) ? "raise" : "call";
    // Both hands graded again from the stored flop itself, not from what the question carries.
    const at = (c) => D.replay({ k: q.d.key, c, p: q.d.seats[q.d.hero.seat].name });
    const [good, bad] = [await at(q.options[q.right].cards), await at(q.options[1 - q.right].cards)];
    const mark = (d, k) => { const x = M.byKind(d).find((g) => g.kind === k); const g = M.grade(d, x.i, { simple: true }); return M.counts(g) ? g.score === 100 : null; };
    const say = `${q.sig} ${q.after.join(" ")}`;
    assert.equal(mark(good, play), true, say);
    assert.equal(M.kindOf(good.acts[M.mainOf(good)]), play, say);
    assert.equal(mark(bad, play), false, say);
    if (play === "call") assert.ok(mark(good, "fold") === false && mark(bad, "fold") === true, say);
    // The reason, from the figures of both hands.
    const [m, n] = [await B.meet(good), await B.meet(bad)];
    const all = q.after.join(" ");
    assert.ok(all.includes(text(good)) && all.includes(text(bad)) && !/undefined|NaN|null/.test(all), say);
    const draw = (d) => C.read(d.hero.cards, d.board).draws.map((x) => x.k);
    const named = all.match(/(?:still has|to get better:) (.*?)(?:, and .*? does not)?\. /)?.[1];
    if (named) for (const k of ["flush draw", "gutshot"]) if (new RegExp(`(?<!backdoor )(?<!double )${k}`).test(named)) assert.ok(draw(good).includes(k) && !draw(bad).includes(k), say);
    const end = all.match(/By the end \S+ wins (\d+%) of the time, \S+ (\d+%)\. The price asks for (\d+%)/);
    if (end) assert.ok(same(share(end[1]), m.equity) && same(share(end[2]), n.equity) && same(share(end[3]), m.need), say);
    if (q.about.code === "ahead") assert.ok(m.beats > n.beats + 0.09, say);
    if (q.about.code === "become") assert.ok(m.equity > n.equity + 0.03 && named, say);
    const r = R.record(q, q.right, 900);
    assert.equal(r.ok, 1);
    assert.equal(L.flatten([{ hands: [], asks: [r] }]).length, 0);
  }
  // Who sorts draws and pairs in steps is right about half the time. The measure is in bot/eval/HARD-LATE.md, this only catches a mix that has come apart.
  for (const [k, l] of Object.entries(votes)) assert.ok(l.filter((v) => v > 0).length <= 36, `${k} is right in ${l.filter((v) => v > 0).length} of 50`);
});
test("without turns solved ahead there is no question about them", { skip: late }, async () => assert.equal(await T.flopQuestion(D.drill("turn-probe")), null));
test("the turns solved ahead still hold the decisions these questions are made from", { skip: !late }, async () => {
  const l = await Y.readyList();
  const places = (...ids) => new Set(l.filter((x) => x.ids.some((i) => ids.includes(i))).map((x) => `${x.f}|${x.steps.join(".")}`)).size;
  assert.ok(places("turn-probe") >= 100, `${places("turn-probe")} after a checked flop`);
  assert.ok(places("turn-barrel", "turn-again") >= 120, `${places("turn-barrel", "turn-again")} after a called bet`);
});
test("no question where a drill has none, and Endless asks none before the flop", async () => {
  assert.equal(await T.flopQuestion(D.drill("cbet-ip")), null);
  assert.equal(T.flopNow("pre", () => 0), null);
  assert.equal(T.flopNow("post", () => 0), "vs-cbet");
  const often = (hard) => { let n = 0; const had = new Set(); for (let i = 0; i < 4000; i++) ((x) => x && (n++, had.add(x)))(T.flopNow("post", Math.random, hard)); return [n, had.size]; };
  const [[a, k], [b, m]] = [often(false), often(true)];
  assert.ok(k === 4 && m === 4 && b > 1.5 * a);
});
