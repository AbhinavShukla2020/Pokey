// Blind grading sheets.   node sheets.mjs OUT N KEYDIR DIR [DIR...]
// Puts the answers of one or more runs (DIR/answers*.json) for each case under shuffled labels, next to the key.
// Writes OUT/sheet<k>.md for the graders and OUT/labels.json, which says which run each label came from.
//   node sheets.mjs score OUT      adds up OUT/grades*.json by run
import fs from "node:fs";
const [out, n, keyDir, ...runs] = process.argv.slice(2);
const read = (f) => JSON.parse(fs.readFileSync(f));
export const POINTS = ["numbers", "reason", "invented", "lesson", "clarity", "limits", "usable"];
const all = (dir, re) => Object.assign({}, ...fs.readdirSync(dir).filter((f) => re.test(f)).sort().map((f) => read(`${dir}/${f}`)));

if (out === "score") {
  const labels = read(`${n}/labels.json`);
  const by = {};
  for (const [label, g] of Object.entries(all(n, /^grades\d+\.json$/))) {
    const { run, id } = labels[label];
    const r = (by[run] ??= { n: 0, bad: 0, sum: Object.fromEntries(POINTS.map((p) => [p, 0])), full: 0, rows: [] });
    r.n++;
    r.bad += !!g.material_error;
    const t = POINTS.reduce((x, p) => x + g[p], 0);
    POINTS.forEach((p) => (r.sum[p] += g[p]));
    r.full += t === 14;
    r.rows.push([id, t, g.material_error ? "ERROR" : "", g.note]);
  }
  for (const [run, r] of Object.entries(by)) {
    console.log(`\n${run}: ${r.n} answers, mean ${(POINTS.reduce((x, p) => x + r.sum[p], 0) / r.n).toFixed(2)} of 14, ${r.full} without fault, ${r.bad} with a costly error`);
    console.log("  " + POINTS.map((p) => `${p} ${(r.sum[p] / r.n).toFixed(2)}`).join(", "));
    if (process.argv.includes("rows")) r.rows.sort().forEach((x) => console.log("  " + x.join(" | ")));
  }
} else {
  fs.mkdirSync(out, { recursive: true });
  const got = runs.map((r) => all(r, /^answers\d+\.json$/));
  const ids = [...new Set(got.flatMap(Object.keys))].sort();
  const labels = {};
  const sheets = Array.from({ length: +n }, () => []);
  ids.forEach((id, i) => {
    const list = runs.map((run, k) => ({ run, text: got[k][id] })).filter((x) => x.text).map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]);
    sheets[i % +n].push(`${"=".repeat(20)} CASE ${id}\n## TRUTH\n${fs.readFileSync(`${keyDir}/${id}.md`, "utf8")}\n` + list.map(([, x], j) => {
      const label = `${id}-${"PQRS"[j]}`;
      labels[label] = { run: x.run, id };
      return `## ANSWER ${label}\n${x.text}\n`;
    }).join("\n"));
  });
  sheets.forEach((s, k) => fs.writeFileSync(`${out}/sheet${k + 1}.md`, s.join("\n\n")));
  fs.writeFileSync(`${out}/labels.json`, JSON.stringify(labels, null, 1));
}
