// NODE_PATH=<playwright>/node_modules node keyboard.test.cjs   The keyboard never loses its place in the shell.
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
  const on = () => p.evaluate(() => { const e = document.activeElement; return { tag: e.tagName, text: e.textContent.trim().slice(0, 40), cls: String(e.className), inMain: !!e.closest("#main") }; });
  await p.goto(url);
  await p.waitForSelector(".ld-play");
  ok((await on()).tag === "BODY", "the first screen leaves the focus alone");
  await p.focus(".ld-play");
  await p.keyboard.press("Enter");
  await p.waitForSelector(".act");
  await p.waitForTimeout(700);
  ok((await on()).inMain && !/\bact\b/.test((await on()).cls), "the button that deals hands the focus on, not to an action");
  await p.focus(".act");
  await p.keyboard.press("Enter");
  await p.waitForSelector(".hm-dock .btn.main");
  await p.waitForTimeout(500);
  ok(/Next hand/.test((await on()).text), "after an answer the focus is on the next step");
  await p.keyboard.press("Enter");
  await p.waitForSelector(".asking .su-game");
  ok(/su-(new|game)/.test((await on()).cls), "the question before the second hand has the focus");
  await p.keyboard.press("Enter");
  await p.focus(".asking .btn.main");
  await p.keyboard.press("Enter");
  await p.waitForSelector("button.act");
  await p.waitForTimeout(700);
  const x = await on();
  ok(x.inMain && !/\bact\b/.test(x.cls), "a new hand never puts the focus on an action " + JSON.stringify(x));
  await p.keyboard.press("1");
  await p.waitForSelector(".hm-dock .btn.main");
  ok(true, "number keys still answer");
  await p.focus(".hm-after .btn");
  await p.waitForTimeout(100);
  await p.evaluate(() => [...document.querySelectorAll(".hm-after .btn")].find((x) => /practi/i.test(x.textContent)).focus());
  await p.keyboard.press("Enter");
  await p.waitForSelector(".screen.practice");
  await p.waitForTimeout(1500);
  ok((await on()).inMain, "a new screen takes the focus along");
  ok(/^Practice/.test(await p.title()), "the page title names the screen");
  // Every screen has one main heading, also in the middle of a run.
  const go = (...x) => p.evaluate(([s, o]) => import("/js/app.js").then((m) => m.go(s, o)), x);
  const heads = () => p.evaluate(() => [...document.querySelectorAll("h1, [role=heading][aria-level='1'], h2[aria-level='1']")].filter((e) => e.offsetParent).length);
  for (const [name, opt, wait] of [["tutor", null, ".thead"], ["study", { mode: "preflop" }, ".grid13"], ["play", { n: 6 }, ".playtable"], ["practice", { drill: "bb-defend" }, ".act"]]) {
    await go(name, opt);
    await p.waitForSelector(".screen " + wait + ", .tutor-host " + wait);
    ok((await heads()) === 1, "one main heading: " + name + " " + (await heads()));
  }
  // A phone on its side: the player's own cards are clear of the buttons, which stand below them or, in Practice, beside the table.
  await p.setViewportSize({ width: 844, height: 390 });
  for (const s of ["practice", "home"]) {
    await go(s, s === "practice" ? { drill: "bb-defend" } : null);
    await p.waitForSelector(".act");
    await p.waitForTimeout(900);
    // On Home the hand comes after the day's main action, so scroll to it as a player would.
    if (s === "home") await p.evaluate(() => document.querySelector(".hm-dock").scrollIntoView({ block: "end" }));
    const m = await p.evaluate(() => ({ up: Math.min(...[...document.querySelectorAll(".seat.hero *")].map((e) => e.getBoundingClientRect().top)), me: Math.max(...[...document.querySelectorAll(".seat.hero, .seat.hero *")].map((e) => e.getBoundingClientRect().bottom)), act: document.querySelector(".act").getBoundingClientRect().top, right: Math.max(...[...document.querySelectorAll(".seat.hero, .seat.hero *")].map((e) => e.getBoundingClientRect().right)), left: document.querySelector(".act").getBoundingClientRect().left, end: document.querySelector(".act").getBoundingClientRect().bottom, h: innerHeight }));
    ok(m.up >= 0 && m.me <= m.h + 1 && (m.me <= m.act + 1 || m.right <= m.left) && m.end <= m.h + 1, "own cards and buttons in view sideways: " + s + " " + JSON.stringify(m));
  }
  ok(!errs.length, "no errors " + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
