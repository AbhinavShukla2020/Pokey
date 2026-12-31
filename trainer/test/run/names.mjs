// node test/run/names.mjs OLD_FOLDER NEW_FOLDER   Are all checks of the old run in the new one? Compares the names of the checks in two
// result folders of all.mjs, with counted figures in them left out. Prints what is missing and what is new; exit code 1 when something is missing.
import fs from "node:fs";
import path from "node:path";
/** "4 hands, 49 tables looked at" is the same check as "4 hands, 51 tables looked at". */
export const plainName = (s) => s.replace(/\d+(?:[.,]\d+)*/g, "#").replace(/\s+/g, " ").trim();
/** A figure that says which check it is stays: a screen size or width at the start or after "at". */
const keep = (s) => s.replace(/\b(\d{3,4})x(\d{3,4})\b/g, (m) => m.replace(/\d/g, (d) => "abcdefghij"[d])).replace(/\b(at|on) (\d{3,4})\b/g, (_, a, n) => `${a} ${n.replace(/\d/g, (d) => "abcdefghij"[d])}`).replace(/\b([2-8]) (seats|players)\b/g, (_, n, w) => `${"abcdefghij"[n]} ${w}`);
export const checksOf = (text, node) =>
  node ? [...text.split("✖ failing tests:")[0].matchAll(/^\s*(?:✔|✖|﹣) (.+?) \([\d.]+ms\)/gm)].map((m) => m[1].trim()) : [...text.matchAll(/^(?:ok|FAIL)\s+(.+)$/gm)].map((m) => plainName(keep(m[1])));
export function read(dir) {
  const m = new Map();
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".log"))) {
    const suite = /^node/.test(f) ? "node" : f.replace(/(\.\d+)?(\.try2)?\.log$/, "");
    if (f.endsWith(".try2.log")) continue;
    for (const c of checksOf(fs.readFileSync(path.join(dir, f), "utf8"), /^(node|server)/.test(f))) {
      const k = `${suite}\t${c}`;
      m.set(k, (m.get(k) || 0) + 1);
    }
  }
  return m;
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [a, b] = process.argv.slice(2, 4).map(read);
  // The same name as often as before, or more often: a check made at six sizes and now at five is missing one.
  const gone = [...a.keys()].filter((k) => (b.get(k) || 0) < a.get(k)), more = [...b.keys()].filter((k) => !a.has(k));
  const all = (m) => [...m.values()].reduce((n, x) => n + x, 0);
  console.log(`${all(a)} checks before, ${all(b)} now, ${gone.length} names missing or less often, ${more.length} new`);
  gone.forEach((k) => console.log(`missing  ${k}  (${a.get(k)} before, ${b.get(k) || 0} now)`));
  more.forEach((k) => console.log("new      " + k));
  process.exit(gone.length ? 1 : 0);
}
