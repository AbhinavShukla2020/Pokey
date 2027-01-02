// Pots whose flops have no grades (FLOP_OPENERS in trust.js), as players have it: "By hand", whole ranges and a hand of one's own say so and call nothing a mistake. On a phone and a desk.
// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ [ENGINE=webkit] [SHOTS=folder] node trainer/test/study/shut.test.cjs
const engine = require("playwright")[process.env.ENGINE || "chromium"];
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await engine.launch();
  for (const [w, h] of [[360, 740], [390, 844], [1280, 860]]) try {
    const phone = w < 700;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone, reducedMotion: "reduce" });
    await ctx.addInitScript(() => Object.defineProperty(window, "pokeyAllSpots", { get: () => false, set() {} }));
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack || e.message));
    const at = (t) => `${t} at ${w}`;
    const go = (n, o) => p.evaluate(([n, o]) => import("/js/app.js").then((m) => m.go(n, o)).then(() => 0), [n, o]);
    const fits = async (t) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at(`${t} fits`));
    const shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/shut-${n}-${w}.png`, fullPage: true });
    await p.goto(url);
    await p.waitForSelector(".ld-play, .hm-hand");
    const say = await p.evaluate(() => import("/js/model.js").then((m) => m.SHUT_SAY));
    for (const [match, shut] of [["co-bb", true], ["btn-bb", false]]) {
      await go("study", { mode: "flops", match, hands: true });
      await p.waitForSelector(".hr-kinds .hr-row");
      for (const n of await p.locator(".hr .fr-bar .seg[aria-label='Which decision'] button").all().then((l) => l.slice(0, 4).keys())) {
        await p.locator(".hr .fr-bar .seg[aria-label='Which decision'] button").nth(n).click();
        await p.waitForSelector(".hr-kinds .hr-row");
        const t = await p.evaluate(() => { const e = document.querySelector(".hr-kinds").closest(".view, main, body"); return e.innerText + [...e.querySelectorAll("[aria-label]")].map((x) => x.getAttribute("aria-label")).join("\n"); });
        if (shut) ok(t.includes(say) && !/mistake|mostly right/i.test(t.replaceAll(say, "")), at(`${match}, view ${n + 1}: no grades, and it says why`));
        else if (!n) ok(!t.includes(say) && /mistake/i.test(t), at(`${match}: the others still say what is a mistake`));
      }
      const whole = p.locator("button", { hasText: "Practise the whole range" });
      ok((await whole.count()) === (shut ? 0 : 1), at(`${match}: the whole range is ${shut ? "not " : ""}offered`));
      await fits(`By hand, ${match}`);
      await shot(`hands-${match}`);
    }
    await go("study", { mode: "flops", match: "btn-bb", seats: true });
    await p.waitForSelector(".os-go");
    ok((await p.innerText(".os-go")).includes(say) && !(await p.locator(".os-go button").count()), at("By seat has no drill, and it says why"));
    await fits("By seat");
    const id = await p.evaluate(async () => (await (await import("/js/tree.js")).libraryIndex()).find((e) => e.match === "co-bb").id);
    await go("range", { id, from: "study" });
    await p.waitForFunction((t) => document.body.innerText.includes(t), say);
    ok(!(await p.locator(".rp-pick .seg button, .rp-kinds li").count()), at("a whole range on such a flop is not asked, and the reason stands there"));
    await fits("the reason");
    await shot("range");
    ok(!errs.length, at("no errors" + (errs.length ? ": " + errs.join("\n") : "")));
    await ctx.close();
  } catch (e) { ok(false, `${w}: ${e.message.split("\n").slice(0, 3).join(" ")}`); }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
