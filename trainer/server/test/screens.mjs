// Every screen of this version on the accounts server, on a phone, by somebody signed in: does each file it asks for arrive, and does anything go wrong?
//   NODE_PATH=<folder with playwright>/node_modules node server/test/screens.mjs [folder for screenshots] [chromium|webkit]
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { readConfig } from "../src/config.js";
import { createApp } from "../src/app.js";

const playwright = createRequire(import.meta.url)("playwright");
const shots = process.argv[2];
const kind = process.argv[3] || "chromium";
if (shots) fs.mkdirSync(shots, { recursive: true });
const top = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-screens-"));
const app = await createApp(readConfig({ DATA_DIR: top, TUTOR: "off", REQUIRE_ACCOUNT: "1" }), { claude: null });
await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
const url = `http://localhost:${app.server.address().port}/`;
const browser = await playwright[kind].launch();
const seen = new Set();
const bad = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: "block" }); // so that every request is seen here
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  let inside = false;
  const outside = []; // what the page asks for at the door, before it knows that there is one: refused, and asked for afresh by the page that loads once somebody is in
  page.on("pageerror", (e) => inside && bad.push("page error: " + e.message));
  page.on("response", (r) => {
    const p = new URL(r.url()).pathname.slice(1);
    if (!r.url().startsWith(url)) return;
    if (!inside) return void (r.status() >= 400 && outside.push(p));
    if (r.ok()) seen.add(p);
    if (r.status() >= 400) bad.push(`${r.status()} ${p}`);
  });
  await page.goto(url);
  await page.getByRole("button", { name: "Create account" }).first().click();
  await page.getByLabel("Email").fill("ana@example.com");
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByLabel(/I understand/).check();
  page.once("framenavigated", () => (inside = true));
  await page.locator("form button[type=submit]").click();
  await page.locator("#rail").waitFor({ state: "attached" });
  const go = (name, opt) => page.evaluate(([n, o]) => import("/js/app.js").then((m) => m.go(n, o || undefined)), [name, opt]);
  const step = async (name, f) => {
    await f();
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(400);
    assert.equal(await page.getByRole("button", { name: "Try again" }).count(), 0, name + ": something could not be opened");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name + ": wider than the screen");
    if (shots) await page.screenshot({ path: path.join(shots, `${kind}-${name.replace(/\W+/g, "-")}.png`) });
    console.log(`ok  ${kind}: ${name}`);
  };
  for (const n of ["home", "practice", "study", "learn", "tutor", "progress", "quickfire", "play", "playbook", "opening", "range", "more"]) await step(n, () => go(n));
  const list = async (name) => {
    await go("home");
    await page.waitForTimeout(200);
    await go("study");
    const b = page.getByRole("button", { name: new RegExp("^" + name) }).first();
    if (!(await b.isVisible().catch(() => false))) for (const s of await page.locator("details:not([open]) > summary").all()) await s.click().catch(() => {});
    await b.click();
  };
  for (const n of ["Solved flops", "Turn cards", "River cards", "Multiway", "Custom solver"]) await step(n, () => list(n));
  await step("every list of solved spots opens", () => page.evaluate(async () => {
    const ready = await import("/js/late-ready.js");
    const l = await ready.readyList();
    if (!l.length) throw new Error("no turn or river hands");
    await ready.readyStreets(l[0]);
    await (await import("/js/rivers.js")).load();
    const next = await (await import("/js/next-card.js")).listed();
    if (!Object.keys(next.pots).length) throw new Error("no next cards");
    if (!Object.keys((await (await import("/js/turns.js")).listed()).pots).length) throw new Error("no turns");
  }));
  await step("a hand is dealt, played and looked at", async () => {
    await page.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("setLength", 5)));
    await go("practice", { drill: "vs-cbet" });
    for (let i = 0; i < 200 && !(await page.locator(".co-run, .pr-sum").count()); i++) {
      await page.waitForSelector(".th-chips button, .pr-next, .pr-dock .act, .co-run, .pr-sum");
      await page.waitForTimeout(300);
      const [chips, next, acts] = [".th-chips button", ".pr-next", ".pr-dock .act"].map((q) => page.locator(q));
      if (await chips.count()) await chips.first().click(), await page.locator(".th-go .main").click();
      else if (await next.count()) await next.first().click();
      else if (await acts.count()) await acts.first().click();
    }
    await page.waitForSelector(".pr-sum");
  });
  const need = ["data/rivers.json", "data/engine.wasm", "data/preflop.bin", "data/late/index.json", "data/next/index.json", "data/turns/index.json"];
  assert.deepEqual(need.filter((f) => !seen.has(f)), [], "asked for on the way");
  assert.deepEqual(outside.filter((f) => f.startsWith("data/") && !seen.has(f)), [], "refused at the door and never asked for again");
  console.log(`${seen.size} files asked for, ${[...seen].filter((x) => x.startsWith("data/")).length} of them solved spots and charts`);
  if (bad.length) console.log("Problems:\n" + [...new Set(bad)].join("\n"));
  process.exitCode = bad.length ? 1 : 0;
} finally {
  await browser.close();
  await app.close();
  fs.rmSync(top, { recursive: true, force: true });
}
