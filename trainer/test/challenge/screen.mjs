// Challenge a friend in real browsers: two people with accounts on our own server, and two without who send each other codes.
//   NODE_PATH=<folder with playwright>/node_modules node trainer/test/challenge/screen.mjs [folder for screenshots]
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
const dirs = [];
async function up(env) {
  dirs.push(fs.mkdtempSync(path.join(os.tmpdir(), "pokey-challenge-")));
  const app = await createApp(readConfig({ DATA_DIR: dirs.at(-1), TUTOR: "off", ...env }), { claude: null });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  return { url: `http://localhost:${app.server.address().port}/`, end: () => (app.server.closeAllConnections(), app.close()) };
}
const browser = await chromium.launch();
const errs = [];
async function person(url, size = [390, 844]) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, reducedMotion: "reduce", serviceWorkers: "block" });
  const p = await ctx.newPage();
  p.setDefaultTimeout(120000);
  p.on("pageerror", (e) => !/^The (solver|charts) could not be fetched/.test(e.message) && errs.push(e.stack));
  p.on("console", (m) => m.type() === "error" && !/401|403/.test(m.text()) && errs.push(m.text()));
  await p.goto(url);
  return p;
}
const shot = async (p, name, wide = true) => {
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: nothing sticks out`);
  if (!shots) return;
  await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  if (!wide) return;
  const was = p.viewportSize();
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.screenshot({ path: `${shots}/${name}-wide.png`, fullPage: true });
  await p.setViewportSize(was);
};
const press = (p, text) => p.getByRole("button", { name: text }).first().click();
const kindOf = (p, name) => p.locator(".cg-kinds button").filter({ has: p.locator("b", { hasText: new RegExp(`^${name}$`) }) }).click();
/** Ten answers, each the button at that place. */
async function play(p, choose, name) {
  for (let i = 0; i < 10; i++) {
    await p.waitForFunction((n) => document.querySelector(".pr-stats")?.textContent.startsWith(n + " of") && document.querySelector(".act"), i + 1);
    if (i === 4 && name) await shot(p, name);
    if (await p.$(".pr-next, .verdict")) ok(false, "something was said about an answer");
    await p.keyboard.press(String(choose(i)));
  }
  await p.waitForSelector(".cg-score");
}

/* ---------- without accounts ---------- */
const open = await up({});
const a = await person(open.url + "#practice");
await a.click(".pr-door:has-text('Whole hands')");
await a.locator(".cg-row").click();
await a.waitForSelector(".cg-kinds");
await shot(a, "front");
await a.fill("textarea", "pokey1.<img src=x onerror=alert(1)>");
await press(a, "Open it");
ok(await a.locator(".bad").isVisible(), "a bad code is refused on the page");
await kindOf(a, "Flop");
await press(a, "Deal ten hands");
await a.waitForSelector(".cg-code");
await shot(a, "ready");
await press(a, "Play the ten hands");
await play(a, () => 1, "hand");
await shot(a, "alone");
const sent = await a.inputValue(".cg-code");
const link = sent.match(/http\S+/)[0];
ok(/#challenge=pokey2\./.test(link), "after playing, the link has the answers in it");
const b = await person(link);
await b.waitForSelector(".tz-facts");
ok(!b.url().includes("pokey2"), "the code is out of the address");
ok(/has played them/.test(await b.textContent(".tz-facts")), "it says that the friend has played, and no more");
await press(b, "Play the ten hands");
await play(b, (i) => (i % 2) + 1);
await shot(b, "both");
const back = await b.locator(".cg-code").first().inputValue();
ok(/pokeyr1\.[\w-]{20}$/.test(back), "a short code comes back");
await press(a, "New challenge");
await a.fill("textarea", back);
await press(a, "Open it");
await a.waitForSelector(".cg-score thead th:nth-child(3)");
const [x, y] = [await a.textContent(".cg-score tbody"), await b.textContent(".cg-score tbody")];
const nums = (s) => [...s.matchAll(/(\d+) of \d+(\d+) of/g)].map((m) => m.slice(1));
ok(JSON.stringify(nums(x)) === JSON.stringify(nums(y).map((l) => l.reverse())), `both see the same two results: ${nums(x)} and ${nums(y)}`);
await a.locator(".cg-hand button").first().click();
await a.waitForSelector(".pr.split.done");
await press(a, "Back to the challenge");
await a.waitForSelector(".cg-score");
await b.goto("about:blank");
await b.goto(link);
await b.waitForSelector(".cg-score");
ok(true, "the same link again opens the result, not a second go");
ok((await a.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").length))) === 0, "nothing of it is in the usual results");
await open.end();

/* ---------- with accounts ---------- */
const door = await up({ REQUIRE_ACCOUNT: "1" });
const join = async (name, size) => {
  const p = await person(door.url, size);
  await p.waitForSelector("form");
  await p.evaluate((email) => fetch("api/signup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "correct horse battery", accept: true }) }).then((r) => r.json()), `${name}@example.com`);
  await p.goto(door.url + "#practice");
  await p.reload();
  await p.click(".pr-door:has-text('Whole hands')");
  await p.waitForSelector(".cg-row");
  return p;
};
const [ana, ben] = [await join("ana"), await join("ben", [1280, 800])];
await ana.click(".pr-door:has-text('Whole hands')");
await ana.locator(".cg-row").click();
await kindOf(ana, "Preflop");
await press(ana, "Deal ten hands");
await press(ana, "ben");
await ana.waitForFunction(() => /Sent to ben/.test(document.querySelector(".cg")?.textContent));
await shot(ana, "sent", false);
await press(ana, "Play the ten hands");
await play(ana, () => 1);
await ana.waitForFunction(() => /ben has not accepted yet/.test(document.querySelector(".cg")?.textContent));
await ben.goto(door.url + "#home");
await ben.reload();
await ben.getByRole("button", { name: "ana challenges you" }).waitFor();
await shot(ben, "home", false);
await ben.setViewportSize({ width: 390, height: 844 });
await shot(ben, "home-phone", false);
await ben.setViewportSize({ width: 1280, height: 800 });
await press(ben, "ana challenges you");
await ben.waitForSelector(".cg-in");
await shot(ben, "asked", false);
await press(ben, "Accept");
await press(ben, "Play the ten hands");
await play(ben, (i) => (i % 2) + 1);
await ben.waitForFunction(() => document.querySelector(".cg-score thead th:nth-child(3)")?.textContent === "ana");
await shot(ben, "named", false);
await press(ana, "New challenge");
await ana.waitForFunction(() => /won|Level|Too few/.test(document.querySelector(".cg-line")?.textContent));
await shot(ana, "list", false);
await ana.locator(".cg-line").first().click();
await ana.waitForFunction(() => document.querySelector(".cg-score thead th:nth-child(3)")?.textContent === "ben");
const kept = await ben.evaluate(() => import("/js/store.js").then((m) => JSON.stringify(m.all("meta").filter((d) => d.kind === "challenge"))));
ok(!/"theirs"/.test(kept) && !/ana/.test(kept), "a friend's answers and name are not kept on this side");
await door.end();

ok(!errs.length, "no errors on the pages " + errs.slice(0, 5).join("\n"));
await browser.close();
dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
console.log(failed ? `${failed} FAILED` : "all fine");
process.exit(failed ? 1 : 0);
