// The day's session played badly: a missed idea comes back before the session is over whenever the app said so, also where its own drill has no new spot left; the last hands promise nothing.
// The end names one thing to work on, its ten hands are in sight without scrolling, and the list of drills names the same thing. The chart of a range question has the key for gray.
//   URL=http://localhost:PORT/ NODE_PATH=<playwright>/node_modules node trainer/test/practice/day-end.test.cjs [screenshots]
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const shots = process.argv[2];
let bad = 0;
const ok = (x, t) => { if (!x) bad++; console.log(x ? "ok  " : "FAIL", t); };
(async () => {
  const b = await chromium.launch();
  for (const [w, height] of [[390, 844], [1280, 800], [360, 640]]) {
    const at = `at ${w}x${height}`;
    const ctx = await b.newContext({ viewport: { width: w, height }, reducedMotion: "reduce" });
    await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false));
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => ok(false, `${at}: ${e.message}`));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    await p.evaluate(async () => {
      const [store, U, { drill }, set, { lookOf }, { grade, counts }] = await Promise.all(["store", "util", "drills", "settings", "habits", "model"].map((f) => import(`/js/${f}.js`)));
      set.setSetting("coach", "ask");
      // One opening hand, the rest in the big blind: the opening drill has no spot left when its idea is due. Hands where the last button is a clear mistake, and not ones that everybody folds: those have no look-alike that asks anything.
      const ids = ["open", ...Array(10).fill("bb-defend")];
      store.put("meta", "daily", { kind: "daily", day: U.day(), size: 12, todo: [{ t: "ask", id: "ranges" }, ...ids.map((id) => ({ t: "drill", id }))], done: 0, right: 0, ticks: {}, why: [], repeats: 0, past: [] });
      for (const id of ["open", "bb-defend"]) {
        const d = drill(id), make = d.make;
        d.make = async (...x) => { for (let i = 0; ; i++) { const s = await make.apply(d, x); const g = grade(s, s.acts.length - 1); if (i > 1000 || (counts(g) && g.score < 60 && !lookOf(s).trivial)) return s; } };
      }
      (await import("/js/app.js")).go("practice", { mode: "daily" });
    });
    let [said, back, n, last] = [0, 0, 0, ""];
    const ago = [];
    while (!(await p.locator(".pr.over").count()) && n < 40) {
      await p.waitForSelector(".pr-next, .pr-dock .act, .pr-opts .btn, .pr.over");
      await p.waitForTimeout(350);
      if (await p.locator(".pr-next").count()) {
        n++;
        if (await p.locator(".pr-fb .grid13").count() && !(await p.locator(".told").count())) ok(await p.locator(".pr-key .pr-not").count() === 1 && /Not in range here/.test(await p.innerText(".pr-key")), `the chart of a range question says what gray means ${at}`);
        last = await p.innerText(".pr-side");
        const soon = await p.locator(".pr-soon").count() ? await p.innerText(".pr-soon") : "";
        if (soon) back++, ago.push(+/(\d+) hand/.exec(soon)[1]);
        if (/comes back in a few hands/.test(last)) said++;
        await p.locator(".pr-next").first().click();
      } else if (await p.locator(".pr-opts .btn").count()) await p.locator(".pr-opts .btn").first().click();
      else if (await p.locator(".pr-dock .act").count()) await p.locator(".pr-dock .act").last().click();
    }
    ok(said > 0 && back === said, `what was said to come back came back: ${said} said, ${back} came, after ${ago.join(", ")} hands ${at}`);
    ok(ago.every((x) => x >= 3), `never at once ${at}`);
    ok(!/in a few hands/.test(last), `the last hand promises nothing in this session ${at}`);
    await p.waitForTimeout(700);
    if (shots) await p.screenshot({ path: `${shots}/end-${w}.png` });
    const ten = await p.evaluate(() => { const r = document.querySelector(".pr-ten")?.getBoundingClientRect(); return r && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".pr-ten") && r.bottom <= innerHeight; });
    ok(ten, `the ten hands are in sight without scrolling ${at}`);
    ok((await p.locator(".btn", { hasText: "Ten hands on exactly this" }).count()) === 1, `and offered once ${at}`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `nothing sticks out ${at}`);
    const idea = (await p.innerText(".co-idea .co-tip")).replace(/\s+/g, " ").replace(/^What cost most: /, "").split(". ")[0];
    await p.locator(".pr-dock .btn", { hasText: "All drills" }).click();
    await p.waitForSelector(".pr-day");
    const day = (await p.innerText(".pr-day")).replace(/\s+/g, " ");
    ok(day.toLowerCase().includes(idea.toLowerCase()), `the list of drills names the same thing ${at}: ${idea}`);
    await p.locator(".pr-day .btn", { hasText: "Ten hands on exactly this" }).click();
    await p.waitForSelector(".pr-dock .act");
    ok(/0 of 10/.test((await p.innerText(".pr-bar")).replace(/\s+/g, " ")), `with the same ten hands ${at}`);
    await ctx.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
