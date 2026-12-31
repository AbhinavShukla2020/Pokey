// The full test run: every browser suite, every node test, the server's tests and the WebKit part, as many at once as the Mac takes.
//   PW=<folder with playwright>/node_modules node test/run/all.mjs [OUT]        from trainer/; results go to OUT (default: a new temporary folder)
//   PLAYWRIGHT_BROWSERS_PATH, WEBKIT_BROWSERS_PATH   where the browsers are, if not in the usual place
//   BROWSERS=4 NODES=3   how many of each at once      ONLY=study,node core   suites whose name contains one of these
//   QUICK=1              only what must never break (quickJobs in jobs.mjs), about five minutes
//   PARTS=browser,node   only these kinds              SAVE=1   write the measured times to times.json, by which the next run is ordered
//   CALM=30              the load average past which no further suite is started beside the running ones (default: 3 for each core)
//   QUEUE=<folder>       hold the two places of the shared browser queue (bq.sh) while browser suites run, so that nobody else's run beside them
//   HOLD=<file>          this file is there while the run lasts, for whoever shares the Mac: no new heavy job beside it. Gone at the end, also after a stop
// Longest first. A suite that fails is run once more alone at the end: "passed on second try" says so in the table, with the first FAIL lines.
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { browserJobs, nodeJobs, quickJobs, root, serverJob } from "./jobs.mjs";
import { checksOf } from "./names.mjs";

const { PW, WEBKIT_BROWSERS_PATH, ONLY, PARTS, SAVE, QUEUE, HOLD } = process.env;
const LIMIT = { browser: +process.env.BROWSERS || 4, node: +process.env.NODES || (process.env.QUICK ? 4 : 3) };
const out = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), "tests-")));
fs.mkdirSync(path.join(out, "shots"), { recursive: true });
const timesFile = new URL("times.json", import.meta.url);
const times = fs.existsSync(timesFile) ? JSON.parse(fs.readFileSync(timesFile)) : {};
const t0 = Date.now();
const secs = (ms) => Math.round(ms / 1000);
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => r(port)); }); });
const kids = new Set();
const start = (cmd, args, o) => { const c = spawn(cmd, args, o); kids.add(c); c.on("exit", () => kids.delete(c)); return c; };
const clean = [];
let over = false;
const quit = () => {
  if (over) return;
  over = true;
  for (const k of kids) try { process.kill(k.spawnfile === "/usr/bin/time" ? -k.pid : k.pid); } catch { /* gone */ } clean.forEach((f) => f()); };
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => (quit(), process.exit(130)));
process.on("exit", quit); // an error in here as well
const alive = (pid) => { try { return process.kill(pid, 0); } catch { return false; } };
if (HOLD) {
  // One that a run killed the hard way has left behind is taken over; somebody else's stays theirs.
  if (fs.existsSync(HOLD) && +fs.readFileSync(HOLD, "utf8") && !alive(+fs.readFileSync(HOLD, "utf8"))) fs.rmSync(HOLD);
  try {
    fs.writeFileSync(HOLD, String(process.pid), { flag: "wx" });
    clean.push(() => fs.rmSync(HOLD, { force: true }));
  } catch { console.log(`${HOLD} is there already and stays as it is`); }
}
/** A Mac that is hot slows itself down, and tests fail for no fault of their own. */
const hot = () => (process.platform !== "darwin" ? false : new Promise((r) => execFile("notifyutil", ["-g", "com.apple.system.thermalpressurelevel"], (e, o) => r(!e && +o.trim().split(/\s+/)[1] > 0))));

/** Waits for place `i` of the shared browser queue; it is given back at the end. */
let waited = 0;
async function place(i) {
  if (!QUEUE) return;
  fs.mkdirSync(QUEUE, { recursive: true });
  const from = Date.now();
  for (const f = path.join(QUEUE, String(i)); !over; ) {
    try {
      fs.writeFileSync(f, String(process.pid), { flag: "wx" });
      clean.push(() => fs.rmSync(f, { force: true }));
      break;
    } catch {
      let p = 0;
      try { p = +fs.readFileSync(f, "utf8"); } catch { continue; } // given back this moment
      if (p && !alive(p)) { fs.rmSync(f, { force: true }); continue; }
      await new Promise((r) => setTimeout(r, 200));
      if (![...jobs].some((x) => x.kind === "browser" && !res.has(x))) return; // the other half has done it all
    }
  }
  waited = Math.max(waited, secs(Date.now() - from));
}

const log = (j, again) => path.join(out, `${j.name.replace(/[ /]/g, "_")}${again ? ".try2" : ""}.log`);
async function run(j, again) {
  const env = { ...process.env, ...j.env };
  for (const k of ["PART", "ONLY", "SIZES", "SEATS", "SHOTS", "PARTS"]) if (!(k in j.env)) delete env[k];
  let args, cwd = root;
  if (j.server) (args = ["--disable-warning=ExperimentalWarning", "--test", "--test-reporter=spec", ...fs.readdirSync(path.join(root, "server/test")).filter((f) => f.endsWith(".test.js")).map((f) => "test/" + f)]), (cwd = path.join(root, "server"));
  // A file ends with its last test: timers of the app (a resting solver goes after 90 s) would keep it open.
  else if (j.kind === "node") args = ["--test-force-exit", "--test-reporter=spec", ...(j.env.PART ? ["--import", new URL("part.mjs", import.meta.url).href] : []), j.file];
  else {
    args = [j.script || j.file, ...(j.shots ? [path.join(out, "shots")] : [])];
    Object.assign(env, { NODE_PATH: PW || process.env.NODE_PATH, URL: site, APP: j.name.startsWith("tutor-show") ? gallery : site, PORT: await freePort() });
    if (j.webkit && WEBKIT_BROWSERS_PATH) env.PLAYWRIGHT_BROWSERS_PATH = WEBKIT_BROWSERS_PATH;
  }
  const t = Date.now();
  const fd = fs.openSync(log(j, again), "w");
  const code = await new Promise((r) => { const c = start("/usr/bin/time", ["-p", "nice", "-n", j.kind === "node" ? "12" : "5", j.script ? "bash" : process.execPath, ...args], { cwd, env, stdio: ["ignore", fd, fd], detached: true }); c.on("exit", (c, s) => r(c ?? s)); c.on("error", () => r(127)); });
  fs.closeSync(fd);
  const text = fs.readFileSync(log(j, again), "utf8");
  const node = j.kind === "node";
  const checks = checksOf(text, node).length;
  const told = +(text.match(/^ℹ tests (\d+)$/m)?.[1] ?? -1), failed = +(text.match(/^ℹ (?:fail|cancelled) ([1-9]\d*)$/m)?.[1] || 0);
  // A file that says nothing has not passed: cut off, or no test in it was run.
  const good = code === 0 && !/^FAIL/m.test(text) && (node ? told > 0 && !failed && checks >= told : checks > 0);
  const list = (node && text.split("✖ failing tests:")[1]) || text;
  const bad = list.split("\n").flatMap((l, i, a) => (/^(FAIL|\s*✖ )/.test(l) ? [l, ...a.slice(i + 1, i + 4).filter((x) => /^\s{3,}\S/.test(x))] : [])).slice(0, 24);
  if (!good) bad.push(...text.split("\n").filter((l) => /^\s*(\w*Error\b.*: |Error: )/.test(l) && !bad.includes(l)).slice(0, 3)); // what stopped a suite before it could say FAIL
  if (!good && !bad.length) bad.push(`exit ${code}, ${checks} checks`, ...text.replace(/^(real|user|sys) .*\n/gm, "").trim().split("\n").slice(-6));
  const cpu = Math.round([...text.matchAll(/^(?:user|sys)\s+([\d.]+)$/gm)].slice(-2).reduce((n, m) => n + +m[1], 0));
  return { good, code, checks, cpu, ms: Date.now() - t, bad };
}

const want = (j) => (!PARTS || PARTS.split(",").includes(j.kind)) && (!ONLY || ONLY.split(",").some((x) => j.name.includes(x)));
const jobs = (process.env.QUICK ? quickJobs() : [...browserJobs(), ...nodeJobs(), serverJob()]).filter(want).sort((a, b) => (times[b.name] ?? 60) - (times[a.name] ?? 60));
const free = await freePort();
const site = `http://localhost:${free}/`;
let gallery = "";
start(process.execPath, ["dev.mjs", String(free)], { cwd: root, env: { ...process.env, TEST_FLOP: "1" }, stdio: "ignore" });
if (jobs.some((j) => j.name.startsWith("tutor-show"))) {
  const p = await freePort();
  gallery = `http://localhost:${p}/`;
  start(process.execPath, ["test/tutor/gallery.mjs", String(p)], { cwd: root, stdio: "ignore" });
}
const load = () => os.loadavg()[0].toFixed(0);
const loads = [load()];
const watch = setInterval(() => loads.push(load()), 60000);
console.log(`${jobs.length} jobs, ${LIMIT.browser} browser and ${LIMIT.node} node at once, results in ${out}`);
const res = new Map();
// On a Mac that others use as well, one more browser only makes every page slower, until loading one takes longer than a suite waits for it. So
// past CALM (load average) a lane rests instead of taking its next suite; one job of each kind always goes on.
const CALM = +process.env.CALM || 3 * os.cpus().length;
const running = { browser: 0, node: 0 };
let rested = 0;
const lane = async (kind) => {
  for (let j; (j = jobs.find((x) => x.kind === kind && !res.has(x)));) {
    if ((running[kind] && os.loadavg()[0] > CALM) || (await hot())) { rested += 5; await new Promise((r) => setTimeout(r, 5000)); continue; }
    if (res.has(j)) continue; // taken by another lane meanwhile
    running[kind]++;
    res.set(j, {});
    const r = await run(j);
    running[kind]--;
    res.set(j, r);
    if (!r.good) console.log(`failed: ${j.name}, runs once more at the end`);
  }
};
const fleet = (kind, n = LIMIT[kind]) => Promise.all(Array.from({ length: n }, () => lane(kind)));
// Half of the browser lanes start with each place of the shared queue, so that one long job of somebody else does not stop everything.
const browsers = () => Promise.all([1, 2].map((i) => place(i).then(() => fleet("browser", i === 1 ? Math.ceil(LIMIT.browser / 2) : Math.floor(LIMIT.browser / 2)))));
let browsersDone = 0;
await Promise.all([browsers().then(() => { browsersDone = Date.now() - t0; }), fleet("node")]);
const first = Date.now() - t0;
for (const [j, r] of res) if (!r.good) r.second = await run(j, true);
clearInterval(watch);
quit();

const row = ([j, r]) => `${j.name.padEnd(34)} ${String(secs(r.ms)).padStart(5)} ${String(r.cpu).padStart(5)} ${String(r.checks).padStart(6)}  ${r.good ? "ok" : r.second.good ? "passed on second try" : "FAILED twice"}`;
const all = [...res].sort((a, b) => b[1].ms - a[1].ms);
const table = [`${"suite".padEnd(34)} ${"sec".padStart(5)} ${"cpu".padStart(5)} ${"checks".padStart(6)}  result`, ...all.map(row)];
const bad = all.filter(([, r]) => !r.good);
for (const [j, r] of bad) table.push(`\n${j.name}, first try${r.second.good ? " (the second passed)" : ""}:`, ...r.bad, ...(r.second.good ? [] : ["second try:", ...r.second.bad]));
const lost = bad.filter(([, r]) => !r.second.good).length;
table.push(`\n${all.length} suites, ${all.reduce((n, [, r]) => n + r.checks, 0)} checks, ${lost} failed, ${bad.length - lost} passed on second try. ${(first / 60000).toFixed(1)} min (browser part ${(browsersDone / 60000).toFixed(1)}), with second tries ${((Date.now() - t0) / 60000).toFixed(1)} min.`);
if (waited > 5) table.push(`Half of the browser part waited ${waited} s for a browser job of somebody else.`);
table.push(`Load of the Mac, minute by minute: ${loads.join(" ")}${rested ? `; lanes rested ${rested} s in all because it was over ${CALM} or the Mac hot` : ""}`);
console.log(table.join("\n"));
fs.writeFileSync(path.join(out, "table.txt"), table.join("\n") + "\n");
if (SAVE) fs.writeFileSync(timesFile, JSON.stringify({ ...(fs.existsSync(timesFile) ? JSON.parse(fs.readFileSync(timesFile)) : {}), ...Object.fromEntries(all.map(([j, r]) => [j.name, secs(r.ms)])) }, null, 1) + "\n");
process.exit(lost ? 1 : 0);
