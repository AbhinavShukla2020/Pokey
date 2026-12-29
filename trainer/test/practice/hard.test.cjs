// NODE_PATH=<playwright>/node_modules node hard.test.cjs   How hard the hands are: Adapts or Hard, in Endless and in a drill, and what the player sees of it.
// SHOTS=<folder> keeps pictures, light and dark, three widths.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const out = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const open = async (init) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", serviceWorkers: "block" });
    await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false));
    if (init) await ctx.addInitScript(init);
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    p.errs = [];
    p.on("pageerror", (e) => p.errs.push(e.stack));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-endless");
    p.set = (k, v) => p.evaluate(([x, y]) => import("/js/settings.js").then((m) => m.setSetting(x, y)), [k, v]);
    await p.set("playOut", false);
    await p.set("coach", "ask");
    p.hands = () => p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").sort((x, y) => x.start - y.start).flatMap((s) => s.hands)));
    p.go = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", x)), o);
    /** Answer n decisions with the first play. Gives the reasons shown. */
    p.answer = async (n) => {
      const said = [];
      for (let i = 0; i < n; ) {
        await p.waitForSelector(".act, .pr-review");
        if (await p.$(".pr-review")) {
          await p.keyboard.press("Space");
          await p.waitForFunction(() => !document.querySelector(".pr-review"));
          continue;
        }
        const kept = (await p.hands()).length;
        await p.keyboard.press("1");
        await p.waitForSelector(".pr-next");
        // On a line the solver hardly takes, in a hand played on, an answer is not kept and does not count here either.
        if ((await p.hands()).length > kept) said.push((await p.$(".pr-looks")) ? await p.textContent(".pr-looks") : ""), i++;
        if (i === n) break;
        await p.keyboard.press("Space");
        await p.waitForFunction(() => !document.querySelector(".pr-next") || document.querySelector(".pr-review"));
      }
      return said;
    };
    p.wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    return p;
  };
  const pictures = async (p, n, check) => {
    for (const [w, h] of [[360, 640], [390, 844], [1280, 800]]) for (const t of ["light", "dark"]) {
      await p.setViewportSize({ width: w, height: h });
      await p.set("theme", t);
      await p.waitForTimeout(150);
      await check?.(w, t);
      if (out) await p.screenshot({ path: `${out}/hard-${n}-${w}-${t}.png` });
    }
    await p.setViewportSize({ width: 390, height: 844 });
  };

  const p = await open();
  const pressed = () => p.textContent(`.pr-hardrow [aria-label='How hard the hands are'] [aria-pressed=true]`);
  ok((await pressed()) === "Adapts", "Adapts to begin with");
  await p.click(".pr-hardrow button >> text=Hard");
  ok((await p.$(".pr-endless")) && /^Hard hands, with a score of their own/.test(await p.textContent(".pr-big > span:last-child")), "choosing Hard does not start a run, and the card says what comes");
  await pictures(p, "card", async (w, t) => {
    await p.locator(".pr-hardrow").scrollIntoViewIfNeeded();
    const m = await p.evaluate(() => {
      const [row, text, seg] = [".pr-hardrow", ".pr-hardrow > span", ".pr-hardrow .seg"].map((q) => document.querySelector(q).getBoundingClientRect());
      return seg.right <= row.right + 1 && seg.left >= row.left && (text.right <= seg.left || text.bottom <= seg.top) && [...document.querySelectorAll(".pr-hardrow button")].every((x) => x.getBoundingClientRect().height >= 32);
    });
    ok(m && (await p.wide()), `${w} px, ${t}: the choice fits in its row`);
  });
  await p.reload();
  await p.waitForSelector(".pr-endless");
  ok((await pressed()) === "Hard", "the choice is remembered");

  await p.click(".pr-big");
  await p.waitForSelector(".act");
  ok(/hard/.test(await p.textContent(".pr-bar")), "the run says that it is hard");
  const said = await p.answer(14);
  const hard = (await p.hands()).slice(-14);
  ok(hard.length === 14 && !hard[0].x && hard[0].hc === 1 && hard.every((a, i) => a.hc === 1 || a.s > hard[i - 1].s), "14 answers, all kept as chosen hard but the later streets of a hand played on");
  ok(new Set(hard.map((a) => a.k + JSON.stringify(a.c))).size === 14, "no hand twice");
  // Half of the hands are look-alikes, and some reasons are left out: about 5 of 14 have the sentence.
  ok(said.filter(Boolean).length >= 1 && said.filter(Boolean).every((s) => /^Looks like a (fold|check|call|bet|raise)/.test(s)), "why it was hard is said after an answer: " + said.filter(Boolean)[0]);
  if (await p.$(".pr-looks")) await pictures(p, "reason", async (w, t) => ok(await p.wide(), `${w} px, ${t}: the reason fits`));

  // Back to Adapts in the middle of the run.
  await p.click(".pr-bar [aria-label='Practice settings']");
  await p.waitForSelector(".pr-menu:not([hidden])");
  ok(/simple rules get wrong/.test(await p.textContent(".pr-hardsay")) && /plain play is right/.test(await p.textContent(".pr-hardsay")), "the settings say what Hard deals, the look-alikes too");
  await pictures(p, "menu", async (w, t) => ok(await p.wide(), `${w} px, ${t}: the settings fit`));
  await p.click(".pr-menu [aria-label='How hard the hands are'] >> text=Adapts");
  ok(!(await p.isVisible(".pr-hardsay")), "the words go with the choice");
  await p.keyboard.press("Escape");
  await p.evaluate(() => document.activeElement.blur());
  await p.keyboard.press("Space");
  await p.answer(4);
  ok((await p.hands()).slice(-4).every((a) => !a.hc), "after the change no chosen hard hands come");
  ok(!p.errs.length, "no errors " + p.errs.slice(0, 2));

  // A drill with few hard hands: it says that there are no more, and Adapts is one button away.
  await p.set("hardness", "hard");
  await p.evaluate(() => import("/js/drills.js").then(async (m) => {
    const d = m.drill("open");
    const make = d.make;
    d.make = (o) => (o.hard ? make({ ...o, avoid: { has: () => true, add() {}, [Symbol.iterator]: function* () {} } }) : make(o));
  }));
  await p.go({ drill: "open" });
  await p.waitForSelector(".pr-stage >> text=No more hard hands for now");
  ok(!(await p.$(".act")) && (await p.isVisible("text=Switch to Adapts")), "it says so, and deals nothing twice");
  await p.click("text=Switch to Adapts");
  await p.waitForSelector(".act");
  ok(true, "Adapts deals at once");
  ok(!p.errs.length, "no errors " + p.errs.slice(0, 2));
  await p.context().close();

  // Beginner mode has steps of its own.
  const q = await open();
  await q.set("hardness", "hard");
  await q.evaluate(() => import("/js/beginner.js").then((m) => (m.setBeginner ? m.setBeginner(true) : import("/js/settings.js").then((s) => s.setSetting("beginner", true)))));
  await q.reload();
  await q.waitForSelector(".pr-endless");
  ok(await q.evaluate(() => import("/js/beginner.js").then((m) => m.isBeginner())), "beginner mode is on");
  ok(!(await q.$("[aria-label='How hard the hands are']")) && (await q.evaluate(() => import("/js/mix.js").then((m) => m.hardness()))) === "adapts", "no such choice there, and an old one does not count");
  ok(!q.errs.length, "no errors " + q.errs.slice(0, 2));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
