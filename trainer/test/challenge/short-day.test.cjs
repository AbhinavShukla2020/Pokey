// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node short-day.test.cjs   A day some of whose ten hands have no grade any more (January 1, 2027): it says so once, counts only the others, and a result made before stays. SHOTS=<folder>
const engine = require("playwright")[process.env.ENGINE || "chromium"];
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await engine.launch();
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    const ctx = await b.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
    await ctx.addInitScript(() => {
      globalThis.pokeyAllSpots = false;
      const Real = Date;
      const shift = new Real(2027, 0, 1, 12).getTime() - Real.now();
      globalThis.Date = class extends Real { constructor(...a) { a.length ? super(...a) : super(Real.now() + shift); } static now() { return Real.now() + shift; } };
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}-${width}.png` });
    const text = () => p.evaluate(() => document.body.innerText);
    const open = () => p.evaluate(() => import("/js/app.js").then((m) => (m.go("practice", { mode: "daily10" }), 0)));
    await p.goto(url + "#practice");
    await p.waitForSelector(".cg-row10");
    await open();
    await p.waitForSelector(".tz-facts");
    await shot("short-front");
    ok(/fewer than ten hands: we are checking our grades for the others again/.test(await text()), `${width}: said before it begins`);
    const n = +/^(\d+) hands? for/m.exec(await text())?.[1];
    ok(n > 0 && n < 10 && new RegExp(`Play ${n} hands?`).test(await text()), `${width}: ${n} hands, and the button says so`);
    await p.getByRole("button", { name: `Play ${n} hand` }).click();
    for (let i = 1; i <= n; i++) {
      await p.waitForFunction((t) => document.querySelector(".pr-stats")?.textContent === t && document.querySelector(".act"), `${i} of ${n}`);
      if (i === 2) await shot("short-run");
      await p.keyboard.press("1");
    }
    await p.waitForSelector(".tz-result");
    await p.waitForTimeout(300);
    await shot("short-result");
    const t = await text();
    ok(new RegExp(`You got \\d of ${n} right`).test(t) && new RegExp(`${10 - n} hands? left out`).test(t), `${width}: the result counts ${n}, the others are named as left out`);
    // A result of before the change: all ten stand.
    const done = await p.evaluate(() => import("/js/store.js").then((s) => {
      const d = s.get("meta", "ten-2027-01-01");
      const one = d.hands.find((x) => x.ks);
      s.put("meta", d.id, { ...d, hands: Array.from({ length: 10 }, (_, q) => d.hands.find((x) => x.q === q && x.ks) || { ...one, q }) });
      return 1;
    }));
    await open();
    await p.waitForFunction(() => /You got \d+ of 10 right/.test(document.body.innerText));
    ok(done && !/left out/.test(await text()), `${width}: a result made before stays as it was`);
    ok(!errs.length, `${width}: no errors ${errs[0] || ""}`);
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
