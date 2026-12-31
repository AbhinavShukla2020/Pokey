// "Keep all hands on this device" and playing with the line cut, on the accounts server with the whole library.
//   NODE_PATH=<folder with playwright>/node_modules node server/test/offline.mjs [folder for screenshots] [chromium|webkit]
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { readConfig } from "../src/config.js";
import { createApp } from "../src/app.js";

const playwright = createRequire(import.meta.url)("playwright");
const shots = process.argv[2];
const kind = process.argv[3] || "chromium";
if (shots) fs.mkdirSync(shots, { recursive: true });
const top = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-offline-"));
const port = await new Promise((r) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const url = `http://localhost:${port}/`;
let app;
async function up() {
  app = await createApp(readConfig({ DATA_DIR: top, TUTOR: "off", REQUIRE_ACCOUNT: "1" }), { claude: null });
  await new Promise((r) => app.server.listen(port, "127.0.0.1", r));
}
const down = () => (app.server.closeAllConnections(), app.close());
await up();
const browser = await playwright[kind].launch();
const problems = [];
const step = async (name, f) => {
  const at = Date.now();
  await f();
  console.log(`ok  ${kind}: ${name} (${((Date.now() - at) / 1000).toFixed(1)} s)`);
};
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000); // nothing may hang for longer
  let inside = false;
  page.on("pageerror", (e) => inside && problems.push("page error: " + e.message));
  const shot = async (n) => shots && page.screenshot({ path: path.join(shots, `${kind}-${n}.png`), fullPage: true });
  const go = (name, opt) => page.evaluate(([n, o]) => import("/js/app.js").then((m) => m.go(n, o || undefined)), [name, opt]);
  const main = () => page.innerText("#main");
  const says = (re) => page.waitForFunction((s) => new RegExp(s, "i").test(document.getElementById("main")?.innerText || ""), re.source);
  const settings = async () => {
    await go("home");
    await page.waitForTimeout(300);
    await go("more", { page: "settings" });
    await page.locator(".ka").waitFor();
  };
  const small = () => page.locator(".ka small").innerText();
  const button = (name) => page.locator(".ka").getByRole("button", { name, exact: true });

  await page.goto(url);
  await page.getByRole("button", { name: "Create account" }).first().click();
  await page.getByLabel("Email").fill("ana@example.com");
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByLabel(/I understand/).check();
  await page.locator("form button[type=submit]").click();
  await page.locator("#rail").waitFor({ state: "attached" });
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 120000 });
  await page.reload();
  await page.locator("#rail").waitFor({ state: "attached" });
  await page.waitForFunction(async () => {
    const l = await caches.open("pokey-lists");
    return (await l.match(new URL("newest", location.origin).href)) && !(await l.match(new URL("missing", location.origin).href));
  }, null, { timeout: 120000 });
  inside = true;
  const ids = await page.evaluate(async () => (await (await import("/js/tree.js")).libraryIndex()).filter((x) => x.match === "btn-bb").map((x) => x.id));
  const pot = await page.evaluate(async () => (await (await import("/js/multiway-lib.js")).multiIndex())[0].id);

  const turned = await page.evaluate(async () => `btn-bb-${(await (await import("/js/next-card.js")).listed()).pots["btn-bb"][3]}`);

  await step("it is off, and says how much it is", async () => {
    await settings();
    assert.match(await page.locator(".ka b").innerText(), /^Keep all hands on this device for offline play \(about 1\d\d MB\)$/);
    assert.match(await small(), /^Off\./);
    assert.equal(await page.locator(".ka progress").isVisible(), false);
    assert.equal(await button("Keep all").count(), 1);
    await shot("off");
  });

  await down();
  await step("line cut, nothing opened: a flop says what it needs", async () => {
    await go("study", { mode: "flops", id: ids[5] });
    await says(/not on this device yet.*needs a connection/);
    await shot("flop");
  });
  await step("line cut: so do turn cards, the next card and a pot of three", async () => {
    for (const o of [{ mode: "flops", turns: true }, { mode: "flops", next: turned }, { mode: "multi", id: pot }]) {
      await go("home");
      await page.waitForTimeout(200);
      await go("study", o);
      await says(/not on this device yet|connection/).catch(async (e) => { throw new Error(`${JSON.stringify(o)} shows: ${(await main()).slice(0, 400)}`, { cause: e }); });
      console.log("    " + JSON.stringify(o) + ": " + (await main()).replace(/\s+/g, " ").slice(0, 200));
    }
  });
  await step("line cut: a drill after the flop and the daily challenge say so, one before the flop works", async () => {
    await go("practice", { drill: "vs-cbet" });
    await says(/connection/);
    await shot("drill");
    await go("practice", { mode: "daily10" });
    await says(/The hands did not open/);
    assert.match(await main(), /connection/i);
    await go("practice", { drill: "open" });
    await page.waitForSelector(".pr-dock .act");
  });
  await up();

  await step("keeping them shows how far it is, and stops", async () => {
    await settings();
    await button("Keep all").click();
    await page.locator(".ka progress").waitFor();
    await page.waitForFunction(() => +document.querySelector(".ka progress").value > 0.03);
    assert.match(await small(), /^\d+ of 1\d\d MB/);
    await shot("on");
    await button("Stop").click();
    await button("Keep the rest").waitFor();
    assert.match(await small(), /are here\. Any other hand needs a connection/);
    const a = await small();
    await page.waitForTimeout(1500);
    assert.equal(await small(), a, "nothing goes on in the background");
  });
  await down();
  await step("line cut with a part of them: a drill deals from those that are here", async () => {
    await go("practice", { drill: "vs-cbet" });
    await page.waitForSelector(".pr-dock .act");
  });
  await step("line cut while it runs: it says so, and what is here stays", async () => {
    await up();
    await settings();
    await button("Keep the rest").click();
    await page.locator(".ka progress").waitFor();
    await down();
    await says(/The connection broke off\. \d+ of/);
    await up();
  });
  await step("no room is said plainly", async () => {
    await page.evaluate(() => (navigator.storage.estimate = async () => ({ quota: 60e6, usage: 40e6 })));
    await button("Try again").click();
    await says(/This device has no room for them: \d+ MB more are needed and the browser gives 20 MB/);
    await shot("room");
    await page.evaluate(() => delete navigator.storage.estimate);
  });
  await step("all of them", async () => {
    await button("Try again").click();
    await page.waitForFunction(() => /^All are here/.test(document.querySelector(".ka small").textContent), null, { timeout: 400000 });
    await shot("all");
  });
  await down();
  await step("line cut with all of them: flops, turn cards, pots of three and drills open, after a new start too", async () => {
    await page.reload();
    await page.locator("#rail").waitFor({ state: "attached" });
    for (const o of [{ mode: "flops", id: ids[200] }, { mode: "flops", turns: true }, { mode: "flops", next: turned }, { mode: "multi", id: pot }]) {
      await go("study", o);
      await page.waitForTimeout(2500);
      assert.doesNotMatch(await main(), /connection|not on this device|did not/i, JSON.stringify(o));
      assert.ok((await main()).length > 100);
    }
    await go("practice", { mode: "daily10" });
    await page.getByRole("button", { name: "Play the ten hands" }).waitFor();
    for (const d of ["vs-cbet", "mw-face"]) {
      await go("practice", { drill: d });
      await page.waitForSelector(".pr-dock .act");
      await go("home");
      await page.waitForTimeout(300);
    }
  });
  await step("removed from the device", async () => {
    await settings();
    assert.match(await small(), /^All are here/);
    await button("Remove from this device").click();
    await button("Keep all").waitFor();
    assert.match(await small(), /^Off\./);
    assert.equal(await button("Remove from this device").count(), 0);
    await go("study", { mode: "flops", id: ids[300] });
    await says(/not on this device yet/);
  });
  await up();
  await step("not there on claude.ai", async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const p = await c.newPage();
    await p.addInitScript(() => (window.claude = { use: async () => null }));
    await p.goto(url);
    await p.locator("#rail").waitFor({ state: "attached" });
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("more", { page: "settings" })));
    await p.getByRole("heading", { name: "Settings" }).waitFor();
    await p.waitForTimeout(800);
    assert.equal(await p.locator(".ka").count(), 0);
    await c.close();
  });
  if (problems.length) console.log("Problems:\n" + [...new Set(problems)].join("\n"));
  process.exitCode = problems.length ? 1 : 0;
} finally {
  await browser.close();
  await down().catch?.(() => {});
  fs.rmSync(top, { recursive: true, force: true });
}
