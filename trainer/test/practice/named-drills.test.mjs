// What texts and links promise against what is dealt: no page names a drill that does not exist or sends an ordinary player to one that is closed, and the page "What gets a grade" fits the switches in trust.js.
//   node --test trainer/test/practice/named-drills.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
globalThis.pokeyAllSpots = false;
globalThis.pokeyLate = globalThis.pokeyOpeners = {}; // as trust.js has them
const { drills: D, load, stop } = await import("../tutor/app.mjs");
const [T, Q, X, B, C, R] = await Promise.all(["trust", "tutor-quiz", "mix", "beginner", "check", "graded"].map((f) => load(f + ".js")));
await D.flopsIn;
await D.listsIn;
after(stop);
const js = new URL("../../web/js/", import.meta.url);
const files = fs.readdirSync(js).filter((f) => f.endsWith(".js"));
const offered = () => D.DRILLS.map((d) => d.id);

test("every drill a link names exists", () => {
  const other = new Set(["review", "hand", "play", "quickfire", "mixed", "ranges", "which-hand", "other", "full-hand"]); // names of runs and sources, not of drills
  let n = 0;
  for (const f of files) for (const m of fs.readFileSync(new URL(f, js), "utf8").replace(/^\s*(\/\/|\/?\*).*$/gm, "").matchAll(/\bdrill(?::\s*|\()"([a-z0-9-]+)"/g)) {
    if (other.has(m[1]) || m[1].endsWith("-")) continue;
    n++;
    assert.ok(D.drill(m[1]), `${f} names ${m[1]}`);
  }
  assert.ok(n > 15, `only ${n} names found: the pattern no longer fits the code`);
});
test("a closed drill says why, and is offered nowhere", () => {
  const closed = D.closedDrills();
  for (const d of closed) {
    assert.equal(d.available, false, d.id);
    assert.equal(d.error, T.closedSay(d.id), d.id);
    assert.ok(!offered().includes(d.id) && !D.byName().includes(d), d.id);
  }
  for (const id of ["limpers", "blinds", "vs-4bet", "short"]) assert.ok(closed.some((d) => d.id === id), id);
  for (const d of D.DRILLS) assert.equal(T.closedSay(d.id), "", d.id);
});
test("the quiz asks only about ideas that have an open drill", () => {
  for (const t of Q.quizTopics()) assert.ok(t.drills.some((id) => D.drill(id)?.available !== false), t.id);
  assert.ok(Q.quizTopics().length > 8);
});
test("beginner steps and the starting check lead to drills that are dealt", () => {
  for (const s of B.STEPS) for (const id of s.drills || []) assert.ok(offered().includes(id), `step ${s.n}: ${id}`);
  for (const s of C.SPOTS || []) assert.ok(offered().includes(s.drill), s.drill);
});
test("words on buttons and drills name no street that is not dealt", () => {
  const words = [...X.CHOICES.map(([, t]) => t), ...D.DRILLS.flatMap((d) => [d.name, d.blurb])];
  if (!T.lateGraded()) for (const t of words) assert.doesNotMatch(t, /\b(turns?|rivers?|all streets|postflop)\b/i);
});
test("the page on grades names every drill that is dealt and every kind that is closed", () => {
  const { yes, no } = R.gradedLists();
  const [graded, not] = [yes, no].map((l) => l.flat().join(" "));
  const SAID = { open: /Everybody folds to you/, "bb-defend": /in the big blind against one raise/, "vs-open": /on the button or in the big blind against one raise/, "vs-3bet": /you raised first, and the button raises to 8\.5 or the big blind to 11/, "cbet-ip": /bet or check/, "vs-cbet": /facing a bet/, "vs-raise": /check-raise/, draws: /draws/, "3bet-pots": /3-bet and 4-bet pots/, "4bet-pots": /3-bet and 4-bet pots/ };
  for (const id of offered()) assert.ok(SAID[id]?.test(graded), `${id} is dealt and not on the page (js/graded.js)`);
  const SHUT = { limpers: /a limper/, squeeze: /a caller/, "live-pots": /a limper/, blinds: /only the blinds left/, "vs-4bet": /a 4-bet/, "vs-3bet": /a 3-bet/, "vs-open": /a raise when you are not in the big blind/, "big-opens": /more than 3\.5 big blinds/, "cbet-oop": /when you act first after your raise/, short: /stacks other than 100 big blinds each/ };
  for (const d of D.closedDrills()) assert.match(not, SHUT[d.id] || /turns|rivers/i, `${d.id} is closed and not on the page`);
  assert.doesNotMatch(graded, /passed|most reliable/); // before the flop nothing was tested with the ranges of other players
  assert.ok(graded.includes("raises to 2.5") && T.sureLine(["f", "f", "f", "r2.5", "f"]) && [2, 2.2, 3, 3.5].every((x) => !T.sureLine(["f", "f", "f", `r${x}`, "f"])) && /a raise to another size than 2\.5/.test(not), "the sizes of the page are those that count");
  const [on, off] = T.openersBy();
  for (const w of off) assert.ok(no.some(([t]) => /^The flop after a raise/.test(t) && t.includes(w)), w);
  for (const w of on) assert.ok(yes.some(([, t]) => t.startsWith("After a raise") && t.includes(w)), w);
});
