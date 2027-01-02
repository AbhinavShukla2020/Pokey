// NODE_PATH=<playwright>/node_modules URL=... node phone.test.cjs   Practice in the hand: what an answer shows, one thumb, the sheet, the swipe.
const { chromium } = require("playwright");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [w, h] of [[390, 844], [430, 932], [360, 640], [375, 667], [390, 664], [844, 390]]) {
    const at = `${w}x${h}: `;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    await fake(ctx, url);
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errs.push(e.stack));
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    const play = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", x)), o);
    const see = (q) => p.evaluate((s) => {
      const el = document.querySelector(s);
      const r = el?.getBoundingClientRect();
      if (!r?.height) return null;
      const x = r.left + r.width / 2;
      // Really in sight: nothing lies over its first and last line.
      const free = [r.top + 6, r.bottom - 6].every((y) => y > 0 && y < innerHeight && el.contains(document.elementFromPoint(x, y)));
      return { top: r.top, bottom: r.bottom, free };
    }, q);
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-big");
    ok(await see("#rail"), at + "the tabs are there while choosing");
    for (const drill of ["bb-defend", "vs-cbet"]) {
      await play({ drill });
      await p.waitForSelector(".act");
      await p.waitForTimeout(350);
      ok(!(await see("#rail")), at + "a hand has the screen to itself");
      ok((await see(".pr-dock .acts")).free && (await see(".felt")).top >= 0 && (await see(".pr-wait .pr-how")).free, `${at}table, story and buttons in view (${drill})`);
      await p.locator(".act").first().tap();
      await p.waitForSelector(".pr-next");
      await p.waitForTimeout(350);
      await p.waitForSelector(".co-lead, .co-tip"); // the words take a moment to work out; after a right answer that no habit gets wrong only the rule stands there
      ok((await see(".pr-grade")).free && ((await see(".co-lead")) || (await see(".co-tip"))).free, `${at}verdict and the whole reason in view (${drill})`);
      if (h > 800) ok((await p.evaluate(() => { const e = document.querySelector(".co-low"); return !!e && !e.hidden && !e.closest(".rule-first"); })) ? (await see(".co-low p")).free : (await see(".co-tip")).free, `${at}and what changes at low stakes, or else the rule to remember (${drill})`);
      if (w < 500 && h <= 700) {
        ok((await see(".pr-strip")).free && !(await see(".pr-stage .felt")) && (await see(".pr-strip")).bottom - (await see(".pr-strip")).top >= 44, `${at}the table is folded into one row (${drill})`);
        if (w > 360) ok((await see(".co-tip")).free, `${at}the rule in view as well (${drill})`);
        ok(await p.evaluate(() => { const e = document.querySelector(".co-low:not([hidden])"); return !e || e.getBoundingClientRect().height <= (e.matches(".other") ? 56 : 30); }), `${at}low stakes take one line, or two where the play is another one (${drill})`);
        await p.locator(".pr-strip").tap();
        await p.waitForTimeout(200);
        ok((await see(".pr-stage .felt")).free && (await p.getAttribute(".pr-strip", "aria-expanded")) === "true", `${at}a tap brings the table back (${drill})`);
        await p.locator(".pr-strip").tap();
        await p.waitForTimeout(200);
      }
      if (w < 500) ok(await p.evaluate(() => { const [t, n] = [".co-tip", ".told"].map((q) => document.querySelector(q).getBoundingClientRect()); return t.bottom <= n.top || t.top >= n.top; }), `${at}the rule is not cut in half by the shares (${drill})`);
      ok(await p.evaluate(() => { const y = (q) => document.querySelector(q)?.getBoundingClientRect(); const [g, l, t, plan] = [".pr-grade", document.querySelector(".co-lead") ? ".co-lead" : ".pr-grade", ".co-tip", ".pr-fb .cf:not(:has(>[hidden]))"].map(y); return (g.bottom <= l.top || g.top === l.top) && l.bottom <= t.top && (!plan || plan.top >= t.bottom); }), `${at}verdict, reason, rule, and only then the rest of the hand (${drill})`);
      ok((await see(".pr-next")).free && (await see(".told")).free, `${at}Next and the solver's shares too (${drill})`);
      await p.evaluate(() => [...document.querySelectorAll(".pr-fb .cf")].at(-1).scrollIntoView({ block: "center" }));
      ok((await see(".pr-next")).free, at + "Next stays at the end of the page");
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at + "nothing sideways");
    }

    // Settings: a sheet that leaves the hand where it was.
    await p.locator(".pr-next").tap();
    await p.waitForSelector(".act");
    const was = await see(".felt");
    await p.locator('[aria-label="Practice settings"]').tap();
    ok((await see(".pr-sheet")).bottom <= h + 1 && (await see(".felt")).top === was.top, at + "settings slide over the table");
    await p.touchscreen.tap(w / 2, 6);
    ok(!(await see(".pr-sheet")) && (await p.locator(".pr-next").count()) === 0, at + "a tap beside the sheet closes it and answers nothing");

    // A swipe turns the page after an answer, and only then.
    const swipe = (dx) => p.evaluate((d) => {
      const el = document.querySelector(".pr-spot");
      const y = el.getBoundingClientRect().top + 5;
      for (const [type, x] of [["touchstart", 200], ["touchend", 200 + d]]) {
        const t = new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
        el.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === "touchstart" ? [t] : [], changedTouches: [t] }));
      }
    }, dx);
    await swipe(-150);
    ok(await p.locator(".act").count(), at + "a swipe does not answer");
    await p.waitForTimeout(350);
    await p.locator(".act").first().tap();
    await p.waitForSelector(".pr-next");
    await swipe(150);
    ok(await p.locator(".pr-next").count(), at + "a swipe to the right does nothing");
    await swipe(-150);
    ok(await p.waitForSelector(".act").then(() => true, () => false), at + "a swipe to the left goes on");
    await p.locator(".pr-end").tap();
    await p.waitForSelector(".pr-sum");
    ok(await see("#rail"), at + "the tabs are back with the summary");
    if (w < 500) ok(await p.evaluate(() => { const l = [...document.querySelectorAll(".pr-sum > div")].map((e) => e.getBoundingClientRect()); return l.every((r, i) => r.right <= innerWidth && (!i || (r.left >= l[i - 1].right && r.top < l[0].bottom))); }), at + "its figures stand in one row");
    if (w === 390) {
      // Study: the hand under the finger and what is done with it are in one view.
      await p.evaluate(() => (location.hash = "#study"));
      await p.click(".sf-row:has-text('Preflop')");
      await p.waitForSelector(".study .grid13");
      await p.waitForTimeout(500);
      await p.locator(".study .grid13 button").nth(47).tap();
      ok(await p.waitForFunction(() => {
        const nav = document.querySelector("#rail").getBoundingClientRect().top;
        const t = [...document.querySelectorAll(".wk-acts .tiles b, .wk-acts .tiles .num")];
        return /J6s/.test(document.querySelector(".wk-acts")?.textContent) && t.length && t.every((x) => x.getBoundingClientRect().bottom <= nav);
      }, null, { timeout: 5000 }).then(() => true, () => false), at + "the chosen hand's shares stand above the tabs");
    }
    // The longest name a drill of one's own can have.
    await play({ spec: { name: "W".repeat(60), street: "preflop", hero: ["BB"], villain: ["BTN"], spots: ["vs_open"] } });
    await p.waitForFunction(() => /^W+$/.test(document.querySelector(".pr-name")?.textContent) && document.querySelector(".pr:not(.playing) .pr-dock .act"));
    ok(await p.evaluate((w) => {
      const [name, stats, bar] = [".pr-name", ".pr-stats", ".pr-bar"].map((q) => document.querySelector(q).getBoundingClientRect());
      return name.width > 60 && name.right <= stats.left && stats.right <= bar.right + 1 && stats.right <= w + 1 && name.bottom <= bar.bottom + 1 && [...document.querySelectorAll(".pr-bar > :not(.pr-name)")].every((e) => e.scrollWidth <= e.clientWidth + 1);
    }, w), at + "a very long name of a drill stays inside its bar");
    for (let i = 0; i < 2; i++) {
      await p.waitForSelector(".pr:not(.playing,.done) .pr-dock .act");
      await p.waitForTimeout(400); // a tap right after the change is taken for a double tap
      await p.locator(".pr-dock .act").first().tap();
      await p.waitForSelector(".pr-next");
      await p.waitForTimeout(400);
      if (!i) await p.locator(".pr-next").tap();
    }
    await p.locator(".pr-bar .pr-end").tap();
    await p.waitForSelector(".pr.over .pr-sum");
    await p.waitForTimeout(500);
    const wide = () => p.evaluate((w) => [...document.querySelectorAll("#main button, #main b")].filter((e) => /w{20}/i.test(e.textContent) && e.offsetWidth && (e.getBoundingClientRect().right > w + 1 || e.scrollWidth > e.clientWidth + 1 && e.clientWidth)).length, w);
    ok((await wide()) === 0, at + "and inside the summary");
    await p.evaluate(() => (location.hash = "#home"));
    await p.waitForTimeout(300);
    await play({});
    await p.locator(".morerow[aria-controls]").tap();
    await p.locator(".pr-goals button", { hasText: "Your own drills" }).tap();
    await p.waitForSelector(".pr-line");
    ok((await p.locator(".pr-line", { hasText: /W{20}/ }).count()) === 1 && (await wide()) === 0, at + "and in the list of your own drills");
    await ctx.close();
  }
  ok(!errs.length, "no errors " + errs.slice(0, 3));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
