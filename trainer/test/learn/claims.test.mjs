// node --test trainer/test/learn/claims.test.mjs
// Every sentence of the course has a kind in ledger.json, and those that say something about solutions, charts or sums
// are held against them. A changed sentence, a new book of examples or new charts that no longer agree make this fail.
//   rule       a definition, a rule of the game, or what follows from one by reasoning alone
//   advice     general advice, or a rule of thumb; not claimed to be measured
//   opinion    reported as somebody's opinion or as not measured, in the sentence or right beside it
//   show       points at a picture or at where it comes from
//   unchecked  could be measured and has not been; none may be left when this is committed
//   sum: a; b  arithmetic, worked out here; every result must stand in the sentence, except after ==
//   data: name a check in claims.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as claims from "./claims.mjs";
import { advice, sentences } from "./sentences.mjs";
import { load } from "../tutor/app.mjs";

const { LESSONS } = await load("lessons.js");
const { CLEAR } = await load("lesson-spots.js");
const ledger = JSON.parse(fs.readFileSync(new URL("ledger.json", import.meta.url)));
const { TERMS } = await load("glossary.js");
const all = sentences(LESSONS, TERMS);
const kinds = (s) => [ledger[s.lesson]?.[s.text]].flat().filter(Boolean);
test.after(() => claims.stop());

/** "9 / 46 = 19.6%" or "2 < 3": null when it holds, or what is wrong with it. */
export function wrong(sum, text) {
  const m = sum.trim().match(/^([\d.\s+\-x/()^]+?)\s*(==?|<|>)\s*([\d.\s+\-x/()^]+)(%?)$/);
  if (!m) return "cannot be read";
  const v = (t) => Function(`return ${t.replaceAll("x", "*").replaceAll("^", "**")}`)();
  const [a, b] = [v(m[1]) * (m[4] ? 100 : 1), v(m[3])];
  if (/[<>]/.test(m[2])) return (m[2] === "<" ? a < b : a > b) ? null : `${a} is not ${m[2]} ${b}`;
  const digits = m[3].trim().split(".")[1]?.length || 0;
  if (Math.abs(a - b) > 0.501 / 10 ** digits) return `comes to ${a}`;
  return m[2] === "==" || new RegExp(`(?<![\\d.])${m[3].trim().replace(".", "\\.")}(?!\\d|\\.\\d)${m[4]}`).test(text) ? null : `${m[3].trim()}${m[4]} is not in the sentence`;
}

test("every sentence of the course has a kind, and none is left over", () => {
  assert.deepEqual(all.filter((s) => !kinds(s).length).map((s) => `${s.lesson}: ${s.text}`), [], "new or changed sentences: check them and give them a kind in ledger.json");
  const now = new Set(all.map((s) => s.lesson + s.text));
  assert.deepEqual(Object.entries(ledger).flatMap(([l, x]) => Object.keys(x).filter((t) => !now.has(l + t))), [], "no longer in the lessons");
  for (const s of all) for (const k of kinds(s)) assert.match(k, /^(rule|advice|opinion|show|unchecked|sum: .+|data: .+)$/, s.text);
  assert.ok(all.filter((s) => kinds(s).includes("unchecked")).length === 0, "measure it, or say in the lesson that it is general advice");
});

test("the page marks exactly the advice no solution stands behind", async () => {
  const { ADVICE } = await load("lesson-advice.js");
  assert.deepEqual(ADVICE, advice(LESSONS, ledger), "run node trainer/test/learn/sentences.mjs");
});

test("a figure is always worked out or solved", () => {
  for (const s of all) if (/\d%/.test(s.text) && !kinds(s).includes("show")) assert.ok(kinds(s).some((k) => /^(sum|data)/.test(k)), `${s.lesson}: ${s.text}`);
});

test("sums in the text come out", () => {
  const bad = all.flatMap((s) => kinds(s).filter((k) => k.startsWith("sum: ")).flatMap((k) => k.slice(5).split(";").map((x) => [x, wrong(x, s.text)]).filter((x) => x[1]).map((x) => `${s.text} (${x[0]}: ${x[1]})`)));
  assert.deepEqual(bad, []);
  assert.ok(wrong("9 / 46 = 21%", "21%") && wrong("9 / 46 = 20%", "about 19%") && !wrong("9 / 46 = 20%", "about 20%"));
});

const used = new Map();
for (const s of all) for (const k of kinds(s)) if (k.startsWith("data: ")) used.set(k.slice(6), [...(used.get(k.slice(6)) || []), s]);
test("what the lessons say about solutions and charts holds", async (t) => {
  assert.deepEqual([...used.keys()].filter((k) => !claims.CHECKS[k]), [], "no such check");
  assert.deepEqual(claims.names.filter((k) => !used.has(k)), [], "checks no sentence needs");
  for (const [k, list] of used) await t.test(k, async () => {
    const [ok, say] = await claims.CHECKS[k]();
    assert.ok(ok, `${JSON.stringify(say)}\n${list.map((s) => `  ${s.lesson}: ${s.text}`).join("\n")}`);
  });
});

test("questions answered from a solved spot have one clear answer that is not always the same", () => {
  const l = claims.asked(LESSONS);
  assert.ok(l.length >= 5 && new Set(l.map((x) => x.acts[x.good.indexOf(true)].t)).size > 2);
  for (const x of l) {
    assert.ok(x.good.some(Boolean) && x.good.some((g) => !g), `${x.lesson}: ${x.kind}`);
    assert.ok(x.gap >= CLEAR, `${x.lesson}: ${x.kind} on ${x.board} is close (${x.gap})`);
  }
});

test("a book in which the players do the opposite is noticed", async () => {
  const turned = (n) => ({ ...n, mix: [...n.mix].reverse(), groups: n.groups.map(([w, ...f]) => [w, ...f.reverse()]), hopes: Object.fromEntries(Object.entries(n.hopes).map(([k, [w, ...f]]) => [k, [w, ...f.reverse()]])) });
  const real = claims.useBook([]);
  claims.useBook(real.map((s) => ({ ...s, nodes: Object.fromEntries(Object.entries(s.nodes).map(([k, n]) => [k, turned(n)])) })));
  try {
    for (const k of ["flush draws never fold the flop", "raise, call, fold", "UTG checks to BTN", "draws barrel", "facing the probe", "better pairs call more", "top pair by stack"]) assert.ok(!(await claims.CHECKS[k]())[0], k);
  } finally {
    claims.useBook(real);
  }
});
