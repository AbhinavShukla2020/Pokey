// The daily challenge in a real browser: two people with accounts on our own server.
//   NODE_PATH=<folder with playwright>/node_modules node trainer/test/challenge/daily-screen.mjs [folder for screenshots]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { readConfig } from "../../server/src/config.js";
import { createApp } from "../../server/src/app.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-daily-"));
const app = await createApp(readConfig({ DATA_DIR: dir, TUTOR: "off", REQUIRE_ACCOUNT: "1" }), { claude: null });
await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
const url = `http://localhost:${app.server.address().port}/`;
const browser = await chromium.launch();
const errs = [];
const shot = async (p, name) => {
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: nothing sticks out`);
  if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
};
const press = (p, text) => p.getByRole("button", { name: text }).first().click();
async function join(name, size) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, reducedMotion: "reduce", serviceWorkers: "block" });
  // January 1, 2027 has five hands left (short-day.test.cjs); on it the pages are a day ahead, which the server takes from ten in the morning UTC on.
  await ctx.addInitScript(() => {
    const Real = Date;
    const late = new Real() < new Real(2027, 0, 2) ? 864e5 : 0;
    if (late) globalThis.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + late); } static now() { return Real.now() + late; } };
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  p.on("pageerror", (e) => !/^The (solver|charts) could not be fetched/.test(e.message) && errs.push(e.stack));
  p.on("console", (m) => m.type() === "error" && !/401|403/.test(m.text()) && errs.push(m.text()));
  await p.goto(url);
  await p.waitForSelector("form");
  await p.evaluate((email) => fetch("api/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct horse battery", accept: true }) }).then((r) => r.json()), `${name}@example.com`);
  await p.goto(url + "#practice");
  await p.reload();
  await p.waitForSelector(".cg-row10");
  return p;
}
async function play(p, from, to, choose) {
  const slow = [];
  for (let i = from; i < to; i++) {
    const t = Date.now();
    await p.waitForFunction((n) => document.querySelector(".pr-stats")?.textContent.startsWith(n + " of") && document.querySelector(".act"), i + 1);
    slow.push(Date.now() - t);
    await p.keyboard.press(String(choose(i)));
  }
  return Math.max(...slow);
}
const [ana, ben] = [await join("ana", [390, 844]), await join("ben", [1280, 800])];
await shot(ana, "practice");
await ana.locator(".cg-row10").click();
await ana.waitForSelector(".tz-facts");
await shot(ana, "front");
await press(ana, "Play the ten hands");
console.log("longest wait", await play(ana, 0, 4, () => 1), "ms");
await press(ana, "Stop");
await press(ana, "Go on");
console.log("longest wait", await play(ana, 4, 10, () => 1), "ms");
await ana.waitForFunction(() => /Nobody else has played/.test(document.querySelector(".cg")?.textContent));
await shot(ana, "result");
const text = await ana.inputValue(".cg-code");
ok(/^Pokey, daily challenge of .+\n\d+ of 10 right\..+\n([●○■□] ){9}[●○■□]\n/.test(text) && !/http|ana/.test(text), "the text to send: " + JSON.stringify(text));
await ben.locator(".cg-row10").click();
await press(ben, "Play the ten hands");
await play(ben, 0, 10, (i) => (i % 2) + 1);
await press(ben, "ana");
await ben.waitForFunction(() => document.querySelector(".cg-score thead th:nth-child(3)")?.textContent === "ana");
await shot(ben, "with-ana");
await ben.locator(".cg-hand button").nth(4).click();
await ben.waitForSelector(".pr.split.done");
await press(ben, "Back to the daily challenge");
await press(ben, "Back");
await press(ben, "Back");
ok(/Done: \d+ of 10 right/.test(await ben.locator(".cg-row10").textContent()), "the row says that it is done");
await ben.locator(".cg-row10").click();
await ben.waitForSelector(".cg-score");
ok(true, "no second go");
ok(!/"picks"|ana/.test(await ben.evaluate(() => import("/js/store.js").then((m) => JSON.stringify(m.all("meta").filter((d) => d.kind === "ten"))))), "the others' answers are not kept on this side");
ok(!errs.length, "no errors on the pages " + errs.slice(0, 5).join("\n"));
await browser.close();
app.server.closeAllConnections();
await app.close();
fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} FAILED` : "all fine");
process.exit(failed ? 1 : 0);
