// Puts a batch of newly solved flops into the app:  node trainer/add-flops.mjs RUN POT...      e.g. RUN btn-bb3 btn-sb3 co-btn3 sb-bb
//
// RUN holds flops/*.bin and ledger.jsonl, as the solver jobs leave them. It is only read: everything happens on a copy. Each pot goes through
// engine/cloud/accept.mjs; one flop that is not good stops all, before anything is written. Then index.mjs (with hands.mjs), flop-why.mjs and loads.mjs run, and at the
// end the list is held against the one before: no flop twice, every older flop as it was but for its weight. HANDOFF.md, "Adding a batch of flops".
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { key } from "./flop-set.mjs";
import { parse } from "./web/js/cards.js";
import { entries } from "./web/js/stored.js";

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const app = here("./web/data/flops/");
const [run, ...pots] = process.argv.slice(2);
if (!run || !pots.length) throw new Error("give the folder of the run and the pots");
const list = () => entries(JSON.parse(fs.readFileSync(app + "index.json", "utf8")));
const sums = () => new Map(fs.readdirSync(app).filter((f) => f.endsWith(".bin")).map((f) => [f, createHash("sha256").update(fs.readFileSync(app + f)).digest("hex")]));
const node = (f, ...args) => execFileSync(process.execPath, [here(f), ...args], { stdio: "inherit" });
const was = list();
const files = sums();
const has = new Set(was.map((x) => `${x.match} ${key(parse(x.board))}`));

const copy = fs.mkdtempSync(path.join(os.tmpdir(), "add-flops-"));
const good = [];
try {
  fs.cpSync(path.join(run, "flops"), path.join(copy, "flops"), { recursive: true });
  fs.copyFileSync(path.join(run, "ledger.jsonl"), path.join(copy, "ledger.jsonl"));
  for (const pot of pots) {
    console.log(`== ${pot}`);
    node("./engine/cloud/accept.mjs", copy, pot);
    good.push(...fs.readFileSync(path.join(copy, "good.txt"), "utf8").split("\n").filter(Boolean).map((id) => [pot, id]));
  }
  // A flop that the app has already stays as it is, whatever the run says about it.
  const fresh = good.filter(([pot, id]) => !has.has(`${pot} ${key(parse(id.slice(pot.length + 1)))}`));
  for (const [, id] of fresh) fs.copyFileSync(path.join(copy, "flops", `${id}.bin`), `${app}${id}.bin`);
  const others = fs.readdirSync(path.join(copy, "flops")).filter((f) => f.endsWith(".bin") && !pots.some((p) => f.startsWith(p + "-"))).length;
  console.log(`${fresh.length} new flops, ${good.length - fresh.length} were there already${others ? `, ${others} of other pots left out` : ""}`);
  node("./index.mjs");
  node("./flop-why.mjs"); // what the reasons in Study rest on; only the new flops are worked out
  node("./loads.mjs");
  const now = list();
  const wrong = [];
  const by = new Map(now.map((x) => [x.id, x]));
  const plain = ({ w, ...x } = {}) => JSON.stringify(x);
  for (const x of was) if (plain(by.get(x.id)) !== plain(x)) wrong.push(`${x.id} is not what it was in the list`);
  const after = sums();
  for (const [f, s] of files) if (after.get(f) !== s) wrong.push(`${f} is not what it was`);
  if (new Set(now.map((x) => `${x.match} ${key(parse(x.board))}`)).size !== now.length) wrong.push("a flop is in twice");
  for (const [, id] of fresh) if (!by.has(id)) wrong.push(`${id} is not listed`);
  if (now.length !== was.length + fresh.length) wrong.push(`${now.length} flops are listed in place of ${was.length + fresh.length}`);
  if (wrong.length) throw new Error(wrong.slice(0, 20).join("\n"));
  for (const pot of pots) console.log(`${pot}: ${was.filter((x) => x.match === pot).length} before, ${now.filter((x) => x.match === pot).length} now`);
  console.log(`${was.length} flops before, ${now.length} now; the older ones are as they were`);
} finally {
  fs.rmSync(copy, { recursive: true });
}
