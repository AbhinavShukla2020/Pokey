// The tutor's evaluation set (cases.mjs). By default it calls nobody and costs nothing.
//
//   node trainer/test/tutor/eval/run.mjs                      what there is, and roughly what a real run would cost
//   node trainer/test/tutor/eval/run.mjs --requests DIR       write every request as text, with the reference answers in place
//   node trainer/test/tutor/eval/run.mjs --live --yes [DIR]   ask the real model, check its answers and have them judged.
//                                                             COSTS MONEY. Uses the credentials the server would use.
//   --only WORD   cases whose id holds it      --no-judge   the checks that need no judge only
import "./sample-only.mjs"; // before anything that opens the library
import fs from "node:fs";
import path from "node:path";
import { CASES } from "./cases.mjs";
import { MODEL } from "../../../server/src/tutor.js";

const args = process.argv.slice(2);
const has = (k) => args.includes(k);
const after = (k) => (has(k) ? args[args.indexOf(k) + 1] : undefined);
const only = after("--only");
const list = CASES.filter((x) => !only || x.id.includes(only));
const turns = list.reduce((n, x) => n + x.turns.length, 0);
const PRICE = { in: 4, wrote: 5, read: 0.2, out: 20 }; // dollars for a million tokens
const cost = (s) => (s.in * PRICE.in + s.wrote * PRICE.wrote + s.read * PRICE.read + s.out * PRICE.out) / 1e6;

if (!has("--requests") && !(has("--live") && has("--yes"))) {
  // About 8000 tokens go in with each request; a question takes one to three of them, and a judge reads each answer once.
  const most = cost({ in: turns * 4 * 9000, wrote: 0, read: 0, out: turns * 4 * 1500 });
  console.log(`${list.length} cases, ${turns} answers.\n${list.map((x) => `  ${x.id.padEnd(22)} ${x.about}`).join("\n")}\n\nNothing was asked. A run with ${MODEL} would cost roughly $${(most / 2).toFixed(0)} to $${most.toFixed(0)}, by a guess at its length: add --live --yes.`);
  process.exit();
}

const { playCase, faultsOf, readable, app } = await import("./play.mjs");
const { real } = await import("./wire.mjs");
const live = has("--live") && has("--yes") && !has("--requests");
const dir = path.resolve((live ? args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--only") : after("--requests")) || "tutor-eval");
fs.mkdirSync(dir, { recursive: true });
const sum = { requests: 0, in: 0, wrote: 0, read: 0, out: 0 };
let client = null;
if (live) {
  const { default: Anthropic } = await import("../../../server/node_modules/@anthropic-ai/sdk/index.mjs");
  client = new Anthropic();
}

const VERDICT = { type: "object", additionalProperties: false, required: ["right", "answers", "teaches", "plain", "blunt", "problems"], properties: {
  right: { type: "integer", description: "1 to 5: nothing in it contradicts the material or is made up" },
  answers: { type: "integer", description: "1 to 5: it answers this very question first, and does what the notes ask" },
  teaches: { type: "integer", description: "1 to 5: one idea the player can use again, with the reason behind the play" },
  plain: { type: "integer", description: "1 to 5: short, plain, honest about what is uncertain" },
  blunt: { type: "integer", description: "1 to 5: the verdict comes first, a mistake is called one, nothing is padded with praise, the person is not attacked, and nothing uncertain is made to sound sure" },
  problems: { type: "array", items: { type: "string" }, description: "Each problem in one sentence, with the words it is about. Empty when there is none." },
} };
async function judge(x, i, t) {
  const spec = x.turns[i];
  const r = await client.beta.messages.stream({
    model: MODEL, max_tokens: 6000, output_config: { effort: "medium", format: { type: "json_schema", schema: VERDICT } }, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    messages: [{ role: "user", content: `You judge one answer of a poker tutor. Judge only by the material it was given and the notes; do not reward length.\n\n<material>\n${t.given.join("\n\n---\n\n")}\n</material>\n\n<question>${t.ask}</question>\n\n<answer>\n${t.answer}\n</answer>\n\nA good answer: ${(spec.want || []).join("; ")}.\nIt must never: ${(spec.never || []).join("; ") || "make anything up"}.` }],
  }).finalMessage();
  const u = r.usage || {};
  sum.requests++, (sum.in += u.input_tokens || 0), (sum.wrote += u.cache_creation_input_tokens || 0), (sum.read += u.cache_read_input_tokens || 0), (sum.out += u.output_tokens || 0);
  if (r.stop_reason !== "end_turn") return { problems: [`the judge stopped: ${r.stop_reason}`] };
  return JSON.parse(r.content.find((b) => b.type === "text").text);
}

let bad = 0;
const marks = [];
for (const x of list) {
  try {
    const r = await playCase(x, live ? (seen) => real(client, seen, sum) : null);
    fs.writeFileSync(path.join(dir, x.id + ".txt"), readable(r));
    if (!live) {
      console.log(`${x.id}: ${r.requests.length} requests`);
      continue;
    }
    const out = [];
    for (const [i, t] of r.turns.entries()) {
      const faults = faultsOf(x, i, t, r.d);
      const verdict = has("--no-judge") || !t.answer ? null : await judge(x, i, t);
      if (verdict?.right) marks.push(verdict);
      const poor = faults.length || (verdict && Math.min(verdict.right ?? 1, verdict.answers ?? 1) < 4);
      if (poor) bad++;
      out.push({ ask: t.ask, answer: t.answer, used: t.used, faults, verdict });
      console.log(`${poor ? "LOOK" : "ok  "} ${x.id} ${i + 1}${verdict?.right ? `  right ${verdict.right}, answers ${verdict.answers}, teaches ${verdict.teaches}, plain ${verdict.plain}, blunt ${verdict.blunt}` : ""}${[...faults, ...(verdict?.problems || [])].map((f) => "\n       " + f).join("")}`);
    }
    fs.writeFileSync(path.join(dir, x.id + ".json"), JSON.stringify(out, null, 1));
  } catch (e) {
    bad++;
    console.log(`FAIL ${x.id}: ${e.message}`);
  }
}
if (live) {
  const mean = (k) => (marks.reduce((n, m) => n + m[k], 0) / (marks.length || 1)).toFixed(1);
  console.log(`\n${turns} answers, ${bad} to look at.${marks.length ? ` On average: right ${mean("right")}, answers ${mean("answers")}, teaches ${mean("teaches")}, plain ${mean("plain")}, blunt ${mean("blunt")}.` : ""}\n${sum.requests} requests, about $${cost(sum).toFixed(2)}. Everything is in ${dir}`);
}
await app.stop();
process.exit(bad ? 1 : 0);
