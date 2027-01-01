// Bet sizes in the daily challenge, without a server: node trainer/test/challenge/daily-sizes.mjs [folder for screenshots]   (NODE_PATH as in daily-screen.mjs)
// Plays three days with the biggest size, the middle one and the smallest, holds what is stored against the app's own grading, and one day with "Action only".
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("../../web", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml" };
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html"));
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f)) return void r.writeHead(404).end();
  r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(f).pipe(r);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch();
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });
const shot = async (p, name) => {
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: nothing sticks out`);
  if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
const stored = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__ten())));
async function day(when, size, choose, set = {}) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, reducedMotion: "reduce", serviceWorkers: "block" });
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  p.on("pageerror", (e) => ok(false, "error on the page: " + e.message));
  await p.clock.setFixedTime(new Date(`${when}T12:00`));
  await p.goto(`http://localhost:${server.address().port}/#practice`);
  await p.locator(".cg-row10").waitFor();
  await p.evaluate(async (set) => {
    const store = await import("/js/store.js");
    const { setSetting } = await import("/js/settings.js");
    for (const [k, v] of Object.entries(set)) setSetting(k, v);
    window.__ten = () => store.all("meta").find((d) => d.kind === "ten");
  }, set);
  await p.locator(".cg-row10").click();
  await p.waitForSelector(".tz-facts");
  const front = await p.locator(".tz-facts").innerText();
  await p.getByRole("button", { name: "Play the ten hands" }).click();
  const asked = [];
  for (let i = 0; i < 10; i++) {
    await p.waitForFunction((n) => document.querySelector(".pr-stats")?.textContent.startsWith(n + " of") && document.querySelector(".act"), i + 1);
    const acts = await p.locator(".act").allInnerTexts();
    asked.push(acts);
    if (acts.length > 3) await shot(p, `${when}-${i + 1}`);
    await p.clock.runFor(400).catch(() => {});
    await p.keyboard.press(String(choose(acts) + 1));
  }
  await p.waitForSelector(".cg-score");
  await shot(p, `${when}-result`);
  return { p, front, asked, doc: await stored(p), text: await p.locator("#main").innerText() };
}
const raises = (l) => l.map((t, i) => (/^(Bet|Raise|All-in)/i.test(t) ? i : -1)).filter((i) => i >= 0);
const pick = (f) => (l) => { const r = raises(l); return r.length ? f(r) : l.length - 1; };
const DAYS = [["2027-01-12", [390, 844], (r) => r.at(-1)], ["2027-01-05", [1280, 800], (r) => r[r.length >> 1]], ["2027-02-01", [360, 640], (r) => r[0]], ["2027-05-07", [390, 844], (r) => r.at(-1)], ["2027-01-08", [390, 844], (r) => r.at(-1)]];
try {
  const seen = { w: 0, f: 0, u: 0, dc: 0 };
  const one = async ([when, size, how]) => {
    const { p, front, asked, doc, text } = await day(when, size, pick(how));
    ok(/You pick the bet size/.test(front), `${when}: the front page says that sizes are asked`);
    const many = asked.filter((l) => raises(l).length > 1).length;
    ok(many > 0, `  ${many} of 10 hands have more than one size`);
    ok(doc.hands.every((a, q) => a.out || (a.acts.length === asked[q].length && a.ks[a.did].kind === (/^f/.test(a.acts[a.a]) ? "fold" : /^x/.test(a.acts[a.a]) ? "check" : /^c/.test(a.acts[a.a]) ? "call" : "raise"))), "  every action has its button, and the kind that is stored is that of the button");
    ok(doc.hands.every((a) => !a.sz || a.ks[a.did].cost === 0), "  a size is judged only where the play is right");
    const right = doc.hands.filter((a) => a.ks && a.ks[a.did].cost === 0 && !(a.dc > 0)).length;
    ok(text.includes(`${right} of ${doc.hands.filter((a) => a.ks).length} right`), `  the score is that of the plays: ${right}`);
    for (const a of doc.hands) (a.sz && seen[a.sz]++, a.dc > 0 && seen.dc++);
    ok((text.match(/, but not all-in\./g) || []).length === doc.hands.filter((a) => a.dc > 0).length, "  an all-in that is a mistake where a smaller bet is right is told apart");
    const bad = doc.hands.filter((a) => a.sz === "w");
    ok((text.match(/Size: too/g) || []).length === bad.length, `  ${bad.length} wrong sizes are named`);
    const q = [(a) => a.sz === "w", (a) => a.dc > 0, (a) => a.sz].map((f) => doc.hands.findIndex(f)).find((x) => x >= 0) ?? -1;
    if (q >= 0) {
      await p.locator(".cg-hand button").nth(q).click();
      await p.waitForSelector(".pr.split.done");
      const fb = await p.locator(".pr-side").innerText();
      ok(doc.hands[q].dc > 0 ? /mistake|blunder/i.test(fb) : doc.hands[q].sz === "w" ? /Size:\s+too/.test(fb) : doc.hands[q].sz === "u" ? !/too (big|small)/.test(fb) : /Size/.test(fb), "  the hand opened from the result says the same of the size: " + JSON.stringify(fb.slice(0, 160)));
      await shot(p, `${when}-open`);
    }
    const back = p.getByRole("button", { name: "Back to the daily challenge" });
    if (await back.count()) await back.click();
    const save = p.getByRole("button", { name: /^Bring/ });
    if (await save.count()) await save.click(), ok(/come back from tomorrow/.test(await p.locator(".tz-save").innerText()), "  the missed ones can be kept");
    await p.context().close();
  };
  const plain = async () => {
    const s = await day("2027-01-04", [390, 844], pick((r) => r.at(-1)), { simple: true });
    ok(/No bet sizes/.test(s.front) && s.asked.every((l) => raises(l).length < 2) && s.doc.hands.every((a) => a.out || a.sm) && !/Size:|Bet sizes:/.test(s.text), "\"Action only\": no sizes asked, none told");
  };
  // Three pages at a time: each has a solver of its own.
  const jobs = [plain, ...DAYS.map((x) => () => one(x))];
  await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
  console.log("sizes picked:", seen);
  ok(seen.w > 1 && seen.f && seen.u && seen.dc, "every verdict came up: wrong, fine, not graded, and an all-in that is too much");
  console.log("sizes picked:", seen);
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
}
console.log(failed ? `${failed} FAILED` : "all fine");
process.exit(failed ? 1 : 0);
