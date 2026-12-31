// NODE_PATH=<playwright>/node_modules node back.test.cjs   Going back with a dialog open: it goes away with its screen.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  p.setDefaultTimeout(60000);
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  await p.goto(url + "#learn");
  await p.waitForSelector(".course");
  await p.evaluate(() => (location.hash = "#study"));
  await p.getByRole("button", { name: "Open a hand" }).first().click();
  await p.waitForSelector("dialog[open]");
  await p.goBack();
  await p.waitForSelector(".course");
  ok((await p.locator("dialog[open]").count()) === 0, "the dialog does not cover the screen gone back to");
  await p.locator(".course-hero").click({ timeout: 5000 }).then(() => ok(true, "which can be used"), () => ok(false, "which can be used"));
  // A run begun from the front of Practice or Quickfire is one step: back leads to that front, not out of it.
  const heading = (t) => p.waitForFunction((t) => [...document.querySelectorAll("#main h1")].some((e) => e.textContent === t && e.offsetParent), t, { timeout: 8000 }).then(() => true, () => false);
  for (const [screen, name, press, there] of [
    ["practice", "Practice", ".pr-day .btn.main", ".pr-dock .act"],
    ["practice", "Practice", ".pr-big", ".pr-dock :is(.act, .btn), .pr-opts .btn"],
    ["practice", "Practice", ".cg-row10", ":text('Daily challenge'):not(b)"],
    ["quickfire", "Quickfire", ".qf-mix", ".qf-ask"],
    ["quickfire", "Quickfire", ".qf-game", ".qf-ask"],
  ]) {
    await p.evaluate(() => (location.hash = "#more"));
    await p.waitForSelector(".mo-hands");
    await p.evaluate(() => (location.hash = "#learn"));
    await p.waitForSelector(".course");
    await p.evaluate((s) => (location.hash = "#" + s), screen);
    await p.locator(press).first().click();
    await p.waitForSelector(there);
    await p.waitForTimeout(500);
    await p.goBack();
    ok(await heading(name), `${press}: back to the front of ${name}`);
    await p.goBack();
    ok(await p.waitForSelector(".course", { timeout: 8000 }).then(() => true, () => false), "and from there to the screen before");
  }
  await p.evaluate(() => (location.hash = "#quickfire"));
  await p.locator(".qf-game").first().click();
  await p.waitForSelector(".qf-ask");
  await p.reload();
  await heading("Quickfire");
  await p.locator(".qf-game").first().click();
  await p.waitForSelector(".qf-ask");
  await p.goBack();
  ok(await heading("Quickfire"), "also after loading the page again in a run");
  ok(!errs.length, "no errors " + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));
