// "Practise this" from Turn cards, River cards and Every turn card: the description is kept as it is, and what is dealt is that line and that kind of card.
// node --test trainer/test/study/line-drill.test.mjs   (DEALS=6 deals more of each; SHOW=1 prints them). Turns are solved here, so it takes a few minutes.
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { load, stop } = await import("../tutor/app.mjs");
const [D, L, M, C, T] = await Promise.all(["drills", "study-line", "model", "cards", "turns"].map((f) => load(`${f}.js`)));
after(stop);
await D.flopsIn;
const DEALS = +process.env.DEALS || 2;
const base = { match: "btn-bb", who: "BTN", foe: "BB" };
const JOBS = [
  { ...base, street: 2, line: "0.2.1", kind: "pair", side: "bet" }, { ...base, street: 2, line: "0.1.1", kind: "over", side: "answer" }, { ...base, street: 2, line: "0.0", side: "bet" },
  { ...base, street: 3, line: "0.1.1", way: "x", kind: "flush", side: "bet" }, { ...base, street: 3, line: "0.2.1", way: "b", kind: "over", side: "answer" }, { ...base, street: 3, line: "0.0", way: "b", kind: "straight", side: "bet" },
];

test("a description is read again as it was written, and a broken one is refused", () => {
  for (const match of ["btn-bb", "co-bb", "hj-bb", "utg-bb"]) for (const street of [2, 3]) for (const line of ["0.0", "0.1.1", "0.2.1"]) for (const way of street > 2 ? ["x", "b"] : [undefined]) for (const kind of [undefined, ...T.CARDS.map(([k]) => k)]) for (const side of ["bet", "answer"]) {
    const o = { match, who: match.split("-")[0].toUpperCase(), foe: "BB", street, line, way, kind, side }, spec = L.lineSpec(o), v = D.validateSpec(spec);
    assert.ok(v.ok, v.error);
    assert.deepEqual(D.validateSpec(v.spec).spec, v.spec);
    assert.deepEqual(v.spec.study, spec.study);
    assert.ok(spec.name.length < 60 && spec.blurb.length < 200, spec.blurb);
    assert.doesNotMatch(`${spec.name} ${spec.blurb} ${L.keepInMind(o)}`, /undefined|NaN|null|  /);
    assert.equal(D.sureOf(v.spec), "all", "only pots Practice is sure of");
    assert.equal(D.customDrill(v.spec, "t").whole, false, "and no way to the rest");
  }
  const ok = L.lineSpec(JOBS[3]);
  for (const bad of [{ line: "0.9.1" }, { way: "z" }, { kind: "ace" }, { match: "../x" }, { flop: "AhAh2c" }, { card: "2c" }]) assert.ok(!D.validateSpec({ ...ok, study: { ...ok.study, ...bad } }).ok, JSON.stringify(bad));
});

for (const o of JOBS) test(`dealt: ${L.lineSpec(o).name}, ${o.side}`, async () => {
  const drill = D.customDrill(D.validateSpec(L.lineSpec(o)).spec, "t"), l = [];
  for (let i = 0; i < DEALS; i++) l.push(await drill.make({ avoid: new Set(l.map((d) => d.sig)), flops: l.map((d) => d.flop), level: 2 }));
  for (const d of l) {
    const on = d.board.slice(0, -1), last = d.board.at(-1), acts = d.trail.filter((x) => x.street && x.a).map((x) => `${x.street}${x.a.t}`);
    assert.equal(d.street, o.street);
    if (o.kind) assert.equal(T.cardKind(last, on), o.kind);
    assert.equal(d.toCall > 0, o.side === "answer");
    assert.match(d.title, o.side === "answer" ? /^BB vs BTN/ : /^BTN vs BB/);
    const flop = o.line === "0.0" ? ["1x", "1x"] : ["1x", "1b", "1c"], turn = o.street < 3 ? [] : o.way === "x" ? ["2x", "2x"] : ["2x", "2b", "2c"];
    assert.deepEqual(acts, [...flop, ...turn, `${o.street}x`, ...(o.side === "answer" ? [`${o.street}b`] : [])]);
    assert.ok(!d.acts.some((_, i) => M.doubtful(d, i)) && !M.turnDoubt(d) && D.sureEntry(d.entry), "Practice may grade it");
    assert.ok(d.acts.some((_, i) => M.counts(M.grade(d, i))), "and does");
    if (process.env.SHOW) console.log(`   ${C.prettyAll(d.board)} ${C.prettyAll(d.hero.cards)} ${acts.join(" ")} ${d.acts.map((a, i) => `${a.t}${a.to ? Math.round((100 * a.to) / d.pot) : ""} ${M.grade(d, i).score}`).join(", ")}`);
  }
  assert.equal(new Set(l.map((d) => d.sig)).size, l.length);
});

test("one card of one flop: the very cards of the page, with different hands", async () => {
  const flop = D.flops().find((x) => x.match === "btn-bb" && x.reply?.mix[1] > 0.2 && new Set(C.parse(x.board).map((c) => c >> 2)).size === 3).board;
  const card = C.name(C.deckWithout(C.parse(flop)).find((c) => T.cardKind(c, C.parse(flop)) === "blank"));
  const v = D.validateSpec(L.lineSpec({ ...base, street: 2, line: "0.1.1", side: "bet", flop, card }));
  assert.ok(v.ok, `${v.error} ${flop} ${card}`);
  const drill = D.customDrill(v.spec, "t"), a = await drill.make({ level: 2 });
  const b = await drill.make({ level: 2, avoid: new Set([a.sig]) });
  for (const d of [a, b]) assert.equal(d.board.map(C.name).join(""), C.parse(flop).map(C.name).join("") + card);
  assert.notEqual(a.sig, b.sig);
});

test("neither habit is dealt for: hands to give up and hands to go on with come in turns", () => {
  const look = (best, marks) => ({ best, marks, clear: marks[best] === true && Object.values(marks).includes(false) });
  const l = [...Array(9).fill(look("check", { check: true, raise: false })), look("raise", { check: false, raise: true }), look("check", { check: true, raise: true }), look("check", { check: true, raise: null })];
  const b = L.bothSides(), n = { check: 0, raise: 0, any: 0 };
  for (let i = 0; i < 400; i++) { const k = b.pick(l); if (!k) { n.any++; continue; } assert.ok(!k[10] && !k[11]); const x = l[k.indexOf(true)]; n[x.best]++; b.saw(x); }
  assert.ok(Math.abs(n.check - n.raise) <= 2 && n.any > 20 && n.any < 110, JSON.stringify(n));
  assert.equal(L.bothSides(() => 0.9).pick(l.slice(10)), null);
});
