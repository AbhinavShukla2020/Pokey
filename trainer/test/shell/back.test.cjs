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
  ok(!errs.length, "no errors " + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));
