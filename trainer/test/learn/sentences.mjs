// Every statement of the course as single sentences: [{lesson, at, text}]. `at` says where it stands.
//   node trainer/test/learn/sentences.mjs     writes web/js/lesson-advice.js again after a change to the ledger or the text
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { cut } from "../../web/js/lesson-advice.js";
export function sentences(lessons, terms = []) {
  const out = [];
  for (const l of lessons) {
    const add = (at, t) => t && cut(t).forEach((text) => out.push({ lesson: l.id, at, text }));
    for (const b of l.body) {
      if (typeof b === "string") add("text", b);
      else if (b.intro) add("intro", b.intro);
    }
    for (const c of l.checks) if (!c.solver) out.push({ lesson: l.id, at: "question", text: asked(c) });
    for (const f of l.facts) add("fact", f);
  }
  // The glossary is one more chapter; each sentence stands under the word it explains.
  for (const t of terms) cut(t.text).forEach((text) => out.push({ lesson: "glossary", at: t.term, text: `${t.term}: ${text}` }));
  return out;
}
const asked = (c) => `${c.q} ${c.a[c.ok]}. ${c.why}`;

/** A paragraph with such words in it says by itself that nothing was measured. */
const SAYS = /general advice|coach|not a measurement|no measured|no good count|popular/i;
/** What the app marks as general advice: {lesson: {steps: {step: [numbers of its sentences]}, asks: [numbers of questions]}} */
export function advice(lessons, ledger) {
  const out = {};
  for (const l of lessons) {
    const kinds = (t) => [ledger[l.id]?.[t]].flat();
    const loose = (t) => kinds(t).some((k) => k === "advice" || k === "opinion") && !kinds(t).some((k) => /^data/.test(k));
    const steps = {};
    let [step, n] = [0, 0];
    for (const b of l.body) {
      if (b.h) [step, n] = [step + 1, 0];
      if (typeof b !== "string") continue;
      for (const t of cut(b)) {
        if (loose(t) && !SAYS.test(b)) (steps[step] ??= []).push(n);
        n++;
      }
    }
    const asks = l.checks.flatMap((c, i) => (!c.solver && loose(asked(c)) && !SAYS.test(c.why) ? [i] : []));
    if (Object.keys(steps).length || asks.length) out[l.id] = { steps, asks };
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { load, stop } = await import("../tutor/app.mjs");
  const { LESSONS } = await load("lessons.js");
  const got = advice(LESSONS, JSON.parse(fs.readFileSync(new URL("ledger.json", import.meta.url))));
  const file = new URL("../../web/js/lesson-advice.js", import.meta.url);
  const list = Object.entries(got).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join("\n");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(/export const ADVICE = \{[^]*?\n\};/, () => `export const ADVICE = {\n${list}\n};`));
  await stop();
}
