// What the full run consists of. A browser suite in SPLIT runs as several jobs, each with its own settings; the parts must add up to
// the whole suite: `parts(n)` hands out PART=k/n, which the suite itself deals its steps by (part.cjs), so no step can be left out.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../", import.meta.url)); // trainer/
const DIRS = ["speed", "study", "practice", "play", "home", "eight", "multiway", "theme", "progress", "shell", "range", "playbook", "learn", "skill"];
const TUTOR = ["ask", "coach", "more", "teach", "played", "strip", "browser", "ahead", "show"];
const parts = (n) => Array.from({ length: n }, (_, k) => ({ PART: `${k + 1}/${n}` }));

export const SPLIT = { "play-table": 4, "eight-bets": 3 };
/** Node test files whose tests do not lean on each other: each part runs every n-th test (part.mjs). */
export const SPLIT_NODE = { "core/bb-exact.test.mjs": 4 };

const ls = (d, end) => fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith(end)).sort().map((f) => `${d}/${f}`);

export function browserJobs() {
  const l = [
    ...DIRS.flatMap((d) => ls("test/" + d, ".test.cjs").map((file) => ({ name: `${d}-${path.basename(file, ".test.cjs")}`, file }))),
    ...TUTOR.map((t) => ({ name: "tutor-" + t, file: `test/tutor/${t}.cjs`, shots: true })),
    { name: "quick", file: "test/quickfire/browser.cjs" },
    { name: "webkit", file: "test/phone/webkit.test.cjs", webkit: true },
  ];
  return l.flatMap((j) => (SPLIT[j.name] ? parts(SPLIT[j.name]).map((env, k) => ({ ...j, suite: j.name, name: `${j.name}.${k + 1}`, env })) : [{ ...j, suite: j.name, env: {} }])).map((j) => ({ ...j, kind: "browser" }));
}

export function nodeJobs() {
  const files = [
    ...fs.readdirSync(path.join(root, "test"), { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => ls("test/" + d.name, ".test.mjs")),
    ...ls("test", ".test.mjs"),
    ...ls("test/quickfire", ".mjs").filter((f) => !f.endsWith(".test.mjs")), // helpers with checks of their own
  ];
  return files.flatMap((file) => {
    const suite = "node " + file.slice(5).replace(/(\.test)?\.mjs$/, "");
    const n = SPLIT_NODE[file.slice(5)];
    return n ? parts(n).map((env, k) => ({ kind: "node", suite, name: `${suite}.${k + 1}`, file, env })) : [{ kind: "node", suite, name: suite, file, env: {} }];
  });
}

export const serverJob = () => ({ kind: "node", suite: "server", name: "server", server: true, env: {} });

/** QUICK=1: what must never break in a release, in about five minutes. Everything else waits for the full run. */
const GRADING = ["core/bb-exact", "core/close-opens", "practice/sure", "tutor/sure-drills", "core/model", "speed/pack"];
export const quickJobs = () => [
  ...["chromium", "webkit"].map((e) => ({ kind: "browser", suite: "smoke-" + e, name: "smoke-" + e, file: "test/run/smoke.test.cjs", env: { ENGINE: e }, webkit: e === "webkit" })),
  { kind: "browser", suite: "hosted-copy", name: "hosted-copy", script: "test/run/hosted.sh", env: {} },
  ...nodeJobs().filter((j) => GRADING.includes(j.suite.slice(5))),
];
