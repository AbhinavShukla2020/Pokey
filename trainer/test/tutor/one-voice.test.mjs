// The heading over an answer and the reason under it speak with one voice: "Best" is never followed by "we are not sure", what has no
// grade says which way it leans and why, and a strong hand or a draw is not left without a reason.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("./claims/", import.meta.url));
process.env.FLOPS = dir;
const { TIPS, judge, sample, seldom } = await import("./claims.mjs");
const { plainPost, voiceFault } = await import("./plain-claims.mjs");
const { load, model: M, stop } = await import("./app.mjs");
const { why } = await load("why.js");
after(stop);

const all = [];
for await (const x of sample(dir, 3)) all.push(x);
const each = function* () { for (const { d, t } of all) for (const i of d.acts.keys()) yield { d, t, i, g: M.grade(d, i), p: why(d, i).plain }; };

test("a graded answer is not doubted by its reason, and one without a grade says so", () => {
  const seen = { graded: 0, open: 0 };
  for (const { d, i, g, p } of each()) {
    assert.equal(voiceFault(p, d, i), "", `${M.labelOf(g)}: ${p.text}`);
    seen[M.counts(g) ? "graded" : "open"]++;
  }
  assert.ok(seen.graded > 300 && seen.open > 50, JSON.stringify(seen));
});

test("the check on that finds the words of before", () => {
  const best = [...each()].find((x) => x.p.code === "lean" && x.g.grade === "best");
  for (const text of ["We are not sure which is better here, checking or betting. If anything, checking.", "This one is close: maybe calling, maybe folding. We cannot say for certain."]) assert.match(voiceFault({ text }, best.d, best.i), /doubt/);
  const open = [...each()].find((x) => x.p.code === "lean" && x.g.near);
  assert.match(voiceFault({ text: "Worse hands will still pay you, so bet and let them." }, open.d, open.i), /no grade/);
});

test("ahead by more than the solution can be off: the solver's play is not called close", () => {
  for (const { d, i, p } of each()) {
    const top = M.mainOf(d);
    const loss = d.ev[top] - Math.max(...d.ev.filter((_, j) => M.kindOf(d.acts[j]) !== M.kindOf(d.acts[top])));
    if (i === top && loss / Math.max(1, d.toCall > 0 ? M.price(d).win : d.pot) >= M.margin(d) && !M.offLine(d)) assert.ok(!["lean", "same", "noise"].includes(p.code), p.text);
  }
});

test("a fold that comes out a little behind: which way it leans, why, and what makes it close", () => {
  const l = [...each()].filter((x) => x.p.code === "lean" && x.d.toCall > 0 && x.d.acts[x.i].t === "f" && x.g.near && x.d.acts[M.mainOf(x.d)].t === "c");
  assert.ok(l.length > 3, String(l.length));
  for (const { p } of l) assert.match(p.text, /^The solver (nearly always calls here, but it gains|leans towards calling, but by) too little to call folding wrong\. \S/);
  assert.ok(l.some(({ p }) => /What makes it close: more bets can follow\.$/.test(p.text)));
});

test("a false word about what the other choice costs is found", () => {
  const { d, t, i } = [...each()].find((x) => x.p.code === "lean" && x.g.grade === "best" && x.t.gap > 0 && M.kindOf(x.d.acts[x.i]) === M.kindOf(x.d.acts[x.t.at]) && x.d.toCall === 0);
  const ok = (text) => plainPost({ text, tip: "" }, t, d, i, { TIPS, judge, seldom })[0].ok;
  const [a, b] = t.does === "x" ? ["Checking", "betting"] : ["Betting", "checking"];
  assert.equal(ok(`${b[0].toUpperCase()}${b.slice(1)} is the solver's play, but ${a.toLowerCase()} costs almost nothing.`), false);
  assert.equal(ok(`The solver leans towards ${a.toLowerCase()}, but by too little to call ${b} wrong.`), false);
});

test("hardly any clear answer stays without a reason", () => {
  const none = all.filter(({ d, t }) => why(d, t.at).plain.code === "none");
  assert.ok(none.length <= 0.01 * all.length, `${none.length} of ${all.length}`);
});
