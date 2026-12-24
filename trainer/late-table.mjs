// The rules of the lessons on the turn and the river, before and after they were measured again:
//
//   node trainer/late-table.mjs [REV]    "before" is what git has in REV (HEAD), "after" what lies in web/data now
//
// It only prints. A rule that fell is named with the sentences to change; claims.test.mjs then fails until they are.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { book, claimsOf, pots } from "./test/learn/late-claims.mjs";

const rev = process.argv[2] || "HEAD";
const here = fileURLToPath(new URL(".", import.meta.url));
const git = (f) => { try { return JSON.parse(execFileSync("git", ["show", `${rev}:./web/data/${f}`], { cwd: here, maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] })); } catch { return null; } };
const say = (x) => (Array.isArray(x) ? x.map(say).join(Array.isArray(x[0]) ? " | " : "/") : x === null ? "-" : typeof x === "number" ? String(Math.round(x * 1000) / 1000) : typeof x === "object" ? JSON.stringify(x) : String(x));
const run = (f) => { try { const [ok, ...figs] = f(); return { ok, figs: figs.map(say).join(", ") }; } catch { return { ok: false, figs: "not measured" }; } };
const all = (b, p) => (b && p ? Object.fromEntries(Object.entries(claimsOf(b, p)).map(([k, f]) => [k, run(f)])) : {});

/** Did a share of spots ("35 of 47") fall by five points or more? */
const weaker = (a, b) => { const l = [a, b].map((t) => [...t.matchAll(/(\d+) of (\d+)/g)].map((m) => m[1] / m[2])); return l[0].length === l[1].length && l[0].some((x, i) => x - l[1][i] >= 0.05); };
/** Lines of the table; "yes, weaker" where the words still hold but a share of spots fell by five points or more. */
export function table(before, after) {
  const cut = (t, n) => (t.length > n ? t.slice(0, n - 2) + ".." : t.padEnd(n));
  const lines = [`${cut("rule", 44)} ${cut("before", 48)} ${cut("after", 48)} still true?`];
  for (const [k, x] of Object.entries(after)) {
    const old = before[k];
    lines.push(`${cut(k.replace(/^late: /, ""), 44)} ${cut(old ? old.figs : "-", 48)} ${cut(x.figs, 48)} ${x.ok ? (old && weaker(old.figs, x.figs) ? "yes, weaker" : "yes") : old && !old.ok && old.figs !== "not measured" ? "NO, nor before" : "NO"}`);
  }
  return lines;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const old = git("late-rules.json");
  const after = all(book, pots);
  console.log(`before: ${old ? `measured ${old.made}, charts ${old.preflop}` : `nothing in ${rev}`}\nafter:  measured ${book.made}, charts ${book.preflop}\n`);
  console.log(table(all(old, git("late-spots.json")), after).join("\n"));
  const ledger = JSON.parse(fs.readFileSync(new URL("./test/learn/ledger.json", import.meta.url)));
  const fell = Object.keys(after).filter((k) => !after[k].ok);
  console.log(fell.length ? `\n${fell.length} of ${Object.keys(after).length} rules do not hold. Change these sentences in web/js/late-lessons.js:` : `\nAll ${Object.keys(after).length} rules hold.`);
  for (const k of fell) for (const [l, x] of Object.entries(ledger)) for (const [t, v] of Object.entries(x)) if ([v].flat().includes("data: " + k)) console.log(`  ${k.replace(/^late: /, "")}: ${l}: ${t}`);
}
