// Today's session played in one go, with mistakes in it, on a phone: it ends with what to take from it, the hand that shows it opens and
// leads back, and "Ten hands on exactly this" deals ten hands.
//   URL=http://localhost:PORT/ NODE_PATH=<playwright>/node_modules node trainer/test/practice/day-in-one.test.cjs [screenshots]
const playwright = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const shots = process.argv[2];
let bad = 0;
const ok = (x, t) => { if (!x) bad++; console.log(x ? "ok  " : "FAIL", t); };

(async () => {
  for (const kind of ["chromium", "webkit"]) {
    const browser = await playwright[kind].launch();
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => ok(false, `${kind}: ${e.message}`));
    try {
      await p.goto(url + "#practice");
      await p.waitForSelector(".pr-day");
      await p.evaluate(async () => {
        const [store, U] = await Promise.all(["store", "util"].map((f) => import(`/js/${f}.js`)));
        const ids = ["open", "open", "bb-defend", "open", "bb-defend", "open"];
        store.put("meta", "daily", { kind: "daily", day: U.day(), size: ids.length, todo: ids.map((id) => ({ t: "drill", id })), done: 0, right: 0, ticks: {}, why: [], repeats: 0, past: [] });
        // The last button is pressed each time. The first hand of each kind is one where that is a clear mistake, whatever is dealt after it.
        const { drill } = await import("/js/drills.js");
        for (const id of ["open", "bb-defend"]) {
          const d = drill(id), make = d.make;
          d.make = async (...x) => { for (let i = 0; ; i++) { const s = await make.apply(d, x); if (d.had || i > 60 || (!s.unsure && s.freq.at(-1) < 0.01 && s.freq[0] > 0.95)) return (d.had = true), s; } };
        }
        (await import("/js/app.js")).go("practice", { mode: "daily" });
      });
      const grades = [];
      for (let i = 0; i < 120 && !(await p.locator(".pr-sum").count()); i++) {
        await p.waitForSelector(".th-chips button, .pr-next, .pr-dock .act, .pr-sum");
        await p.waitForTimeout(350);
        const [chips, next, acts] = [".th-chips button", ".pr-next", ".pr-dock .act"].map((q) => p.locator(q));
        if (await chips.count()) await chips.first().click(), await p.locator(".th-go .main").click();
        else if (await next.count()) grades.push(await p.innerText(".pr-grade h3").catch(() => "")), await next.first().click();
        else if (await acts.count()) await acts.last().click();
      }
      await p.waitForSelector(".pr-sum");
      await p.waitForTimeout(500);
      if (shots) await p.screenshot({ path: `${shots}/day-${kind}.png`, fullPage: true });
      console.log(`${kind}: ${grades.join(", ")}`);
      ok(/session is done/.test(await p.innerText(".pr-bar")), `${kind}: the day is done`);
      ok((await p.locator(".co-run").count()) === 1, `${kind}: it ends with what to take from it`);
      ok((await p.locator(".pr-work:not(.pr-habit, .pr-lean)").count()) === 0, `${kind}: and not with the day's own panel beside it`);
      console.log(await p.innerText(".co-run"));
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${kind}: nothing sticks out`);
      await p.locator(".co-idea .pr-list button").first().click();
      await p.waitForSelector(".pr-next");
      await p.waitForTimeout(400);
      await p.click(".pr-next");
      await p.waitForSelector(".co-ten .btn");
      ok(true, `${kind}: the hand opens and leads back`);
      await p.click(".co-ten .btn");
      await p.waitForSelector(".pr-dock .act");
      const bar = (await p.innerText(".pr-bar")).replace(/\s+/g, " ");
      ok(/0 of 10/.test(bar), `${kind}: ten hands are dealt: ${bar.slice(0, 90)}`);
      const day = await p.evaluate(() => import("/js/store.js").then((m) => m.get("meta", "daily")));
      ok(day.done === 6 && !day.todo.length, `${kind}: the day stays done`);
    } catch (e) {
      ok(false, `${kind}: ${String(e).slice(0, 300)}`);
      if (shots) await p.screenshot({ path: `${shots}/day-fail-${kind}.png` });
    }
    await browser.close();
  }
  process.exit(bad ? 1 : 0);
})();
