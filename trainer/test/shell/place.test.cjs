// NODE_PATH=<playwright>/node_modules URL=... node place.test.cjs   The app on a phone, ended in the background and opened again:
// it comes back where the player was. And the back gesture inside Practice.
const pw = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await pw[process.env.ENGINE || "chromium"].launch();
  const errs = [];
  const context = async (app) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    if (app) await c.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
    return c;
  };
  const open = async (c, hash = "") => {
    const p = await c.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errs.push(e.stack));
    await p.goto(url + hash);
    await p.waitForSelector("#main .screen > *:visible");
    return p;
  };
  /** Ended and opened anew from its icon, `min` minutes later. */
  const again = async (c, p, min = 1) => {
    await p.waitForTimeout(400);
    await p.evaluate((ms) => {
      dispatchEvent(new Event("pagehide"));
      const x = JSON.parse(localStorage.getItem("pokey-place"));
      if (x) localStorage.setItem("pokey-place", JSON.stringify({ ...x, t: x.t - ms }));
      Storage.prototype.setItem = () => {}; // what the page still writes while it closes would undo that
    }, min * 60000);
    await p.close();
    return open(c);
  };
  const go = (p, name, o) => p.evaluate(([n, x]) => import("/js/app.js").then((m) => m.go(n, x)), [name, o]);
  const at = (p) => p.evaluate(() => location.hash.slice(1));

  const c = await context(true);
  let p = await open(c);
  await go(p, "practice", { drill: "open" });
  await p.waitForSelector(".pr-dock .act");
  const drill = await p.locator(".pr-name").innerText();
  p = await again(c, p);
  await p.waitForSelector(".pr-dock .act");
  ok((await p.locator(".pr-name").innerText()) === drill, `back in the drill: ${drill}`);
  await p.click(".pr-end");
  await p.waitForSelector(".pr-day");
  ok(true, "which can be left for the list of drills");
  p = await again(c, p);
  await p.waitForSelector(".pr-day");
  ok(true, "and the list is what comes back then");

  await go(p, "learn", { lesson: "odds" }).catch(() => {});
  await p.waitForFunction(() => location.hash === "#learn" && history.state?.page); // the lesson is there, later on a busy machine
  await p.waitForTimeout(300);
  const page = await p.evaluate(() => history.state?.page);
  p = await again(c, p);
  ok((await at(p)) === "learn" && (await p.evaluate(() => history.state?.page)) === page, `back in Learn, on the same page (${page})`);

  await go(p, "study", { mode: "preflop", line: ["f", "f", "f", "r2.5"] });
  for (let n = 0; n < 60 && !(await p.evaluate(async () => (await import("/js/store.js")).get("meta", "study")?.recent?.length)); n++) await p.waitForTimeout(250);
  const spot = () => p.evaluate(() => import("/js/store.js").then((s) => JSON.stringify(s.get("meta", "study").recent.map((x) => x.name))));
  const seen = await spot();
  for (const often of ["", ", twice"]) {
    p = await again(c, p);
    const [name, opt] = await p.evaluate(() => { const x = JSON.parse(localStorage.getItem("pokey-place")); return [x.name, JSON.stringify(x.opt?.line)]; });
    ok(name === "study" && /"f","f","f"/.test(opt) && (await spot()) === seen, `back in Study, at the same spot${often}`);
  }

  p = await again(c, p, 45);
  await p.waitForSelector(".hm-plan, .ld-hero");
  ok((await at(p)) === "", "three quarters of an hour later it begins at Home");
  await p.close();
  await c.close();

  // Back, by the phone's gesture or a button: from a run to the list it began from, then to the screen before.
  const d = await context(false);
  p = await open(d);
  await go(p, "practice");
  await p.click(".pr-big");
  await p.waitForSelector(".pr .pr-bar");
  await p.goBack();
  await p.waitForSelector(".pr-day");
  ok((await at(p)) === "practice", "back from a run: the list it began from");
  await p.click(".pr-big");
  await p.waitForSelector(".pr-end");
  await p.click(".pr-end");
  await p.waitForSelector(".pr-day");
  await p.goBack();
  await p.waitForSelector(".hm-plan, .ld-hero");
  ok(true, "and from there Home, without a run in between");
  // A browser tab is no app: it opens where its address says.
  ok((await p.evaluate(() => localStorage.getItem("pokey-place"))) === null, "a browser tab keeps no place");
  await d.close();

  ok(!errs.length, "no errors " + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));
