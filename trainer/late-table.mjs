// The rules of the lessons on the turn and the river, before and after they were measured again:
//
//   node trainer/late-table.mjs [REV]           "before" is what git has in REV (HEAD), "after" what lies in web/data now
//   node trainer/late-table.mjs --read "RULE"   somebody has read the sentences of this rule against its new figures and lets them stand ("all": every rule)
//
// It ends with an error when a rule does not hold, and when a share of spots has fallen by ten points or more since its sentences were last
// read (test/learn/late-read.json); late.test.mjs fails for the same reasons. The sentences are named.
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

const shares = (t) => [...t.matchAll(/(\d+) of (\d+)/g)].map((m) => m[1] / m[2]);
/** Did a share of spots ("35 of 47") fall by so much or more? A share that is no longer there counts as fallen. */
const down = (a, b, by) => { const l = [a, b].map(shares); return l[0].length !== l[1].length || l[0].some((x, i) => x - l[1][i] > by - 1e-9); };
const weaker = (a, b) => shares(a).length === shares(b).length && down(a, b, 0.05);
const READ = new URL("./test/learn/late-read.json", import.meta.url);
/** Rules whose sentences have to be read again: {rule: figures at the last reading | null} */
export const unread = (after, read = JSON.parse(fs.readFileSync(READ))) => Object.fromEntries(Object.entries(after).filter(([k, x]) => read[k] === undefined || down(read[k], x.figs, 0.1)).map(([k]) => [k, read[k] ?? null]));
export const current = () => all(book, pots);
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

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === "--read") {
  const now = current();
  const want = process.argv[3];
  const names = Object.keys(now).filter((k) => want === "all" || k.replace(/^late: /, "") === want);
  if (!names.length) throw new Error(`no such rule: ${want}`);
  const old = fs.existsSync(READ) ? JSON.parse(fs.readFileSync(READ)) : {};
  for (const k of names) old[k] = now[k].figs;
  fs.writeFileSync(READ, JSON.stringify(Object.fromEntries(Object.keys(now).filter((k) => old[k] !== undefined).map((k) => [k, old[k]])), null, 1) + "\n");
  console.log(`read: ${names.map((k) => k.replace(/^late: /, "")).join("; ")}`);
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const old = git("late-rules.json");
  const after = current();
  console.log(`before: ${old ? `measured ${old.made}, charts ${old.preflop}` : `nothing in ${rev}`}\nafter:  measured ${book.made}, charts ${book.preflop}\n`);
  console.log(table(all(old, git("late-spots.json")), after).join("\n"));
  const ledger = JSON.parse(fs.readFileSync(new URL("./test/learn/ledger.json", import.meta.url)));
  const sentences = (k) => Object.entries(ledger).flatMap(([l, x]) => Object.entries(x).filter(([, v]) => [v].flat().includes("data: " + k)).map(([t]) => `    ${l}: ${t}`)).join("\n");
  const short = (k) => k.replace(/^late: /, "");
  const fell = Object.keys(after).filter((k) => !after[k].ok);
  console.log(fell.length ? `\n${fell.length} of ${Object.keys(after).length} rules do not hold. Change these sentences in web/js/late-lessons.js:` : `\nAll ${Object.keys(after).length} rules hold.`);
  for (const k of fell) console.log(`  ${short(k)}\n${sentences(k)}`);
  const again = Object.entries(unread(after)).filter(([k]) => after[k].ok);
  if (again.length) console.log("\nTen points or more down since the sentences were last read. Read them again, change them or let them stand with --read \"RULE\":");
  for (const [k, was] of again) console.log(`  ${short(k)}: ${was ?? "never read"}, now ${after[k].figs}\n${sentences(k)}`);
  if (fell.length || again.length) process.exitCode = 1;
}
