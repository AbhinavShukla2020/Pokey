// The daily challenge on a day without hands, on a phone: node trainer/test/challenge/daily-over.mjs [folder for screenshots]   (NODE_PATH as in daily-screen.mjs)
// COPY=<a copy made by pack.mjs>: there, and also which file of a month is loaded, and what an open page says once a newer version has taken the file away.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const copy = process.env.COPY && path.resolve(process.env.COPY);
const root = copy || fileURLToPath(new URL("../../web", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml" };
let gone = null; // file names that are answered with 404
const asked = [];
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html"));
  asked.push(path.relative(root, f));
  if (!f.startsWith(root + path.sep) || gone?.test(f) || !fs.existsSync(f)) return void r.writeHead(404).end();
  r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(f).pipe(r);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch();
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const dayFiles = () => [...new Set(asked.filter((f) => /data\/day[/.-]/.test(f)))];
const open = async (when) => {
  asked.length = 0;
  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", serviceWorkers: "block" })).newPage();
  p.setDefaultTimeout(60000);
  p.on("pageerror", (e) => ok(false, "error on the page: " + e.message));
  await p.clock.setFixedTime(new Date(when));
  await p.goto(`http://localhost:${server.address().port}/#practice`);
  await p.locator(".cg-row10").waitFor();
  ok(!dayFiles().length, `${when}: no hands of the challenge are loaded at the start`);
  await p.locator(".cg-row10").click();
  await p.waitForSelector(".cg .tz-go");
  return p;
};
const shot = async (p, name) => {
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: nothing sticks out`);
  if (process.argv[2]) fs.mkdirSync(process.argv[2], { recursive: true }), await p.screenshot({ path: `${process.argv[2]}/${name}.png`, fullPage: true });
};
const text = (p) => p.locator("#main").innerText();
try {
  const a = await open("2029-03-01T12:00");
  ok(/No hands for today/.test(await text(a)) && !/friend/i.test(await text(a)), "after the last day it says so, and names no friend");
  await shot(a, "over");
  await a.getByRole("button", { name: "Endless, hard hands" }).click();
  await a.locator(".screen.practice .act").first().waitFor();
  ok(/hard/i.test(await a.locator(".pr-name").first().innerText()), "Endless opens on Hard");
  const b = await open("2029-03-01T12:00");
  await b.getByRole("button", { name: "Today's session" }).click();
  await b.locator(".screen.practice :is(.act, .pr-opts button)").first().waitFor();
  ok(/Today's session/i.test(await b.locator(".pr-name").first().innerText()), "Today's session opens");
  for (const d of ["2026-12-31", "2027-01-31", "2027-02-01", "2027-02-28", "2027-03-01"]) {
    const p = await open(`${d}T12:00`);
    ok(!/No hands/.test(await text(p)), `${d} has its hands`);
    if (copy) ok(dayFiles().length === 1, `  and one file is loaded for it: ${dayFiles().join(", ")}`);
    if (d === "2027-02-28") await shot(p, "day");
    await p.context().close();
  }
  if (copy) {
    gone = /data\/day/;
    const p = await open("2027-01-20T12:00").catch((e) => (ok(false, "a file that is gone: " + e.message.slice(0, 200)), null));
    if (p) {
      ok(/new version of Pokey.*Load the page again/s.test(await text(p)) && (await p.getByRole("button", { name: "Load the page again" }).count()) === 1, "its file gone in a newer version: it says so, with a button");
      await shot(p, "newer");
    }
  }
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
console.log(failed ? `${failed} FAILED` : "all fine");
process.exit(failed ? 1 : 0);
