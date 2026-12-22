// Builds the prompts and the answer key for the tutor test.
//   node build.mjs OUT [a|b|id,id]     FLOPS=<more solved flops>  WEB=<js folder of the version to test>
// Writes OUT/prompts/<id>.json {messages, tools, facts} and OUT/key/<id>.md. The key never goes to the one answering.
import fs from "node:fs";
import { cards as C, decision, load, model, prompt, stop } from "./app.mjs";
import { CASES } from "./cases.mjs";
import { spot, table } from "./table.mjs";

const [out, which = ""] = process.argv.slice(2);
const want = CASES.filter((c) => !which || c.set === which || which.split(",").includes(c.id));
for (const f of ["prompts", "key"]) fs.mkdirSync(`${out}/${f}`, { recursive: true });
const playbot = await load("playbot.js");
const key = await import("./key.mjs");

for (const x of want) {
  let ctx;
  let q = x.ask;
  let inline = false;
  let keyText;
  if (x.k) {
    const [, seat] = [x, undefined];
    const d = await decision(x.k, x.c, x.seat ?? seat);
    if (d.proxy) throw new Error(x.id + ": this hand never gets there");
    const names = d.acts.map((a) => model.actLabel(a, { pot: d.street ? d.pot : undefined }));
    const chosen = x.chose === null ? undefined : names.findIndex((n) => n.startsWith(x.chose));
    if (chosen === -1) throw new Error(`${x.id}: no ${x.chose} in ${names}`);
    ctx = { kind: "decision", decision: d, chosen };
    if (!q) [q, inline] = ["Explain this decision to me briefly.", true];
    keyText = await key.solved(d, chosen);
  } else if (x.hand) {
    const h = table(x.hand);
    const g = { h, hero: x.hand.hero };
    const n = playbot.note(g, x.hand.did);
    n.why = "Three or more players were in, and no exact solution exists for that.";
    const facts = await spot(n, h);
    ctx = { kind: "topic", title: n.d.title, facts, opener: "How should I think about this decision?" };
    q ||= ctx.opener;
    keyText = await key.unsolved(n, h);
  } else {
    ctx = { kind: "topic", title: "Poker question", facts: [] };
    q = x.topic;
    keyText = "There is no solved hand behind this question. Grade it on sound poker theory. The stand-in had no tools.";
  }
  const p = await prompt(ctx, q, { inline });
  fs.writeFileSync(`${out}/prompts/${x.id}.json`, JSON.stringify({ id: x.id, inline, question: q, ...p }, null, 1));
  fs.writeFileSync(`${out}/key/${x.id}.md`, `# ${x.id}\nQuestion: ${q}\n\n${keyText}\n`);
  console.log(x.id, ctx.title || ctx.decision.title, "|", q.slice(0, 60), "|", p.messages[0].content.length, "chars");
}
await stop();
