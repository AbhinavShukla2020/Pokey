// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node line-pair.test.cjs   Two lines on one board, on a phone and a computer. SHOTS=folder keeps pictures.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, height] of [[390, 844], [1280, 800]]) {
    const phone = w < 700;
    const c = await b.newContext({ viewport: { width: w, height }, hasTouch: phone, isMobile: phone });
    const p = await c.newPage();
    const errs = [];
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(e.stack));
    const at = (n) => `${n} at ${w}`;
    const go = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("study", x)), o);
    const tap = (s) => (phone ? p.tap(s) : p.click(s));
    const has = (s, t = 150000) => p.waitForSelector(s, { timeout: t }).then(() => true, () => false);
    const text = (s) => p.locator(s).first().innerText();
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const big = (s) => p.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length).every((e) => e.getBoundingClientRect().height >= 43.5), s);
    const shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/lp-${n}-${w}.png`, fullPage: true });
    await p.goto(url + "#study");
    await has(".sf-find");
    // The checked flop: the flop's own first bet, from the stored answer.
    await go({ mode: "flops", id: "btn-bb-Kh8s7s", steps: [0, 0, "2c"] });
    ok(await has(".lp-link .btn"), at("a turn in the walk offers the other line"));
    await shot("walk");
    await tap(".lp-link .btn");
    ok(await has(".lp .fp-says li"), at("both lines are solved and shown"));
    const heads = await p.locator(".lp .fp-two>section .fp-name").allInnerTexts();
    ok(heads.length >= 2 && /After a checked flop/.test(heads[0]) && /flop bet by BTN/.test(heads[1]), at(`they are named (${heads.slice(0, 2).join(" / ")})`));
    ok(await wide(), at("it fits the screen"));
    await shot("page");
    await tap(".lp .grid13 button.differs");
    ok(await has(".fp-hand .lp-hand", 5000), at(`a hand is explained: ${await text(".fp-hand .lp-hand").catch(() => "")}`));
    if (phone) ok(await big(".lp .btn"), at("buttons are large enough for a finger"));
    await tap('.lp .fp-look .seg button:has-text("Difference")');
    ok((await p.locator(".lp .fp-chart .grid13").count()) === 1, at("one chart of the difference"));
    await shot("gap");
    const n = await p.locator(".lp-on .btn").count();
    ok(n >= 2, at(`other decisions on this card (${n})`));
    await tap('.lp-on .btn[aria-pressed="false"]');
    ok(await p.waitForFunction(() => document.querySelector('.lp-on .btn[aria-pressed="true"]')?.previousElementSibling && document.querySelector(".lp .fp-says li"), null, { timeout: 60000 }).then(() => true, () => false), at("another decision opens at once"));
    await tap('.lp .fp-two [data-side="1"] .btn');
    ok(await has("dialog .lp-way", 10000), at("the line can be changed"));
    await p.waitForTimeout(400);
    await shot("ways");
    await tap("dialog .lp-way:not([disabled]):last-of-type");
    ok(await p.waitForFunction((t) => !document.querySelector("dialog[open]") && document.querySelector('.lp [data-side="1"] .fp-name') && document.querySelector('.lp [data-side="1"] .fp-name').innerText !== t && document.querySelector(".lp .fp-says li, .lp .fp-none"), heads[1], { timeout: 150000 }).then(() => true, () => false), at("and another one takes its place"));
    await tap('.lp .fp-two [data-side="0"] .btn.quiet');
    ok(await has(".wk .st.now .st-head", 30000) && /BTN/.test(await text(".wk .st.now .st-head")) && !(await p.locator(".lp").count()), at("Open goes back to the hand, at this decision")); // with a hand picked it opens on the Hands tab
    ok(!errs.length, at("no errors " + errs.slice(0, 2).join(" | ")));
    await c.close();
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : "all fine");
  process.exit(failed ? 1 : 0);
})();
