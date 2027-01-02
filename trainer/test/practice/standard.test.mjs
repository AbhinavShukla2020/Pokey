// What Practice deals and refuses before the flop by TSolver's chart, as the page has it (sure.test.mjs and alone.test.mjs hold the same for our own charts).   node --test trainer/test/practice/standard.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const { drills: D, load, model: M, stop } = await import("../tutor/app.mjs");
const { ofStandard } = await import("../tutor/standard-claims.mjs");
const T = await load("trust.js");
const S = await load("seats.js");
after(stop);
const words = (l) => l.split(" ").filter(Boolean);

test("the lines that are sure are those with grades, and no other", () => {
  for (const l of ["", "f", "f f", "f f f", "r2.5 f f", "f r2.5 f", "f f r2.5", "r2.5 f f f f", "f f f r2.5 f", "f f f r2.5 f r11", "f f r2.5 r8.5 f f"]) assert.ok(T.sureLine(words(l)), l || "UTG");
  for (const l of ["f f f f", "c", "r2.5", "f r2.5", "r2.5 f", "f f f r2.5", "f f f r2 f", "f f f r3 f", "f f r2", "f f f r2.2 f", "f f f r4 f", "r2.5 c", "r2.5 f f c f", "f f f a f", "f f f f r3", "f f f r2.5 f r10", "f f r2.5 r7.5 f f", "f f f r2.5 r11 f", "f f f r2.5 f r11 r24"]) assert.ok(!T.sureLine(words(l)), l);
  assert.ok(!T.sureLine(["f", "f"], { stack: 40 }) && !T.sureLine(["f"], { n: 5 }));
  assert.ok(T.sureLine(["f", "f"], { n: 8 }) && !T.sureLine([], { n: 8 }) && !T.sureLine(["f"], { n: 8 }));
});

test("every hand dealt has a graded line in the chart's file and a graded main play, and comes back as a sure one", async () => {
  const kinds = new Set();
  for (const id of ["open", "bb-defend", "vs-open", "vs-3bet"]) {
    assert.ok(D.drill(id).available && T.SURE.has(id), id);
    const avoid = new Set();
    for (let k = 0; k < 40; k++) {
      const d = await D.drill(id).make({ level: 2, avoid });
      avoid.add(d.sig);
      assert.ok(ofStandard(d), d.key);
      assert.ok(M.counts(M.grade(d, M.mainOf(d))), d.key);
      assert.ok(D.isSure({ k: d.key, c: d.hero.cards }), d.key);
      kinds.add(d.line.join(" "));
    }
  }
  assert.ok(kinds.size >= 14, `${kinds.size} of 18 lines`);
});

test("at seven and eight seats the same seats are dealt, and no other", async () => {
  for (const seats of [7, 8]) {
    const seen = new Set();
    const d = D.customDrill({ name: "x", street: "preflop", seats, spots: ["rfi"] });
    for (let k = 0; k < 40; k++) {
      const x = await d.make({ level: 2, avoid: new Set() });
      assert.ok(x.seats.length === seats && ofStandard(x) && x.acts.some((_, i) => M.counts(M.grade(x, i))), x.key);
      seen.add(x.seats[x.hero.seat].name);
    }
    assert.ok(seen.size >= 3 && ![...seen].some((s) => ["SB", "BB", ...M.SEATS[seats].slice(2, seats - 4)].includes(s)), [...seen].join());
  }
});

test("drills of hands without grades are closed and say so", () => {
  for (const id of ["blinds", "vs-4bet", "short", "big-opens"]) {
    const d = D.drill(id);
    assert.ok(d.available === false && /^Closed for now/.test(d.error), id);
    assert.ok(![...D.DRILLS, ...D.byName()].includes(d), id);
  }
  const of = (o) => D.validateSpec({ name: "x", street: "preflop", ...o });
  for (const o of [{ spots: ["vs_4bet"] }, { spots: ["bvb"] }, { spots: ["rfi"], hero: ["SB"] }, { spots: ["vs_open"], hero: ["CO"] }, { spots: ["vs_open"], hero: ["SB"] }, { seats: 8, spots: ["rfi"], hero: ["UTG"] }, { stacks: [20, 40] }]) assert.match(of(o).error || "", /^Closed for now/, JSON.stringify(o));
  for (const o of [{ spots: ["rfi"] }, { spots: ["vs_open"], hero: ["BTN"] }, { spots: ["vs_open"], hero: ["BB"] }, { spots: ["vs_3bet"] }, { spots: ["vs_3bet"], hero: ["CO"] }]) assert.ok(of(o).spec && !of(o).error, JSON.stringify(o));
  assert.equal(D.sureOf(of({ spots: ["vs_open"], hero: ["BTN"] }).spec), "all");
});
