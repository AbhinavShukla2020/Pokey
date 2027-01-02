// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node after-question.test.cjs   After a question without a dealt hand (two hands, a whole range) Next goes on, also once four spots are played and missed ideas may come back.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", serviceWorkers: "block" })).newPage();
  p.setDefaultTimeout(60000);
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-day");
  await p.evaluate(async () => {
    const T = await import("/js/settings.js");
    T.setSetting("hardness", "hard"), T.setSetting("playOut", false), T.setSetting("setLength", 0), T.setSetting("coach", "off");
  });
  await p.reload();
  await p.waitForSelector(".pr-endless");
  await p.click(".pr-door:has-text('Hard hands')");
  await p.click(".pr-big");
  let [asked, stuck] = [0, 0];
  for (let n = 0; n < 60 && asked < 2 && !stuck; n++) {
    await p.waitForSelector(".pr-dock .act, .pr-opts button");
    const question = !!(await p.$(".pr-opts button"));
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next");
    await p.keyboard.press("Space");
    await p.waitForFunction(() => !document.querySelector(".pr-next"), null, { timeout: 20000 }).catch(() => stuck++);
    if (question && n > 4) asked++;
  }
  ok(asked > 0, `${asked} such questions after the fifth spot`);
  ok(!stuck, "Next went on after every one");
  ok(!errs.length, "no errors " + errs.slice(0, 1));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
