// "Turn cards" in Study, in WebKit, on a phone and a desk, black and light.
// NODE_PATH=<playwright>/node_modules URL=http://localhost:8199/ SHOTS=<folder> node trainer/test/study/turns.test.cjs   BROWSER=chromium where WebKit is not installed
const engine = require("playwright")[process.env.BROWSER || "webkit"];
const path = require("node:path");
const url = process.env.URL || "http://localhost:8123/";
let [passed, failed] = [0, 0];
const ok = (x, what) => (x ? (passed++, console.log("ok   " + what)) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await engine.launch();
  for (const [w, h, light] of [[360, 740], [1280, 860], [360, 740, true], [1280, 860, true]]) {
    const phone = w < 700;
    const at = (n) => `${n} at ${w}${light ? ", light" : ""}`;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(e.stack || e.message));
    const open = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("study", x)), o);
    const tap = (s) => (phone ? p.tap(s) : p.click(s));
    const text = (s) => p.locator(s).innerText();
    const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(700), await p.screenshot({ path: path.join(process.env.SHOTS, `${n}-${w}${light ? "-light" : ""}.png`), fullPage: true }));
    await p.goto(url + "#study");
    await p.waitForSelector(".study .grid13");
    if (light) await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("theme", "light")));
    ok(await p.evaluate((l) => +getComputedStyle(document.body).backgroundColor.match(/\d+/)[0] > 200 === !!l, light), at("the theme asked for"));

    await open({ mode: "flops", match: "btn-bb" });
    await tap('.lib-bar button:has-text("Turn cards")');
    await p.waitForSelector(".tr-row");
    ok((await p.locator(".tr-row").count()) === 6 && (await p.locator('.tr-row[aria-pressed="true"]').count()) === 1, at("all cards and five kinds, one picked"));
    ok(/BTN checks back/.test(await text(".fr-say")) && /nearest 5%/.test(await text(".hr-says")) && /all 49 turn cards/.test(await text(".hr-says")), at("what happened, and what the figures rest on"));
    ok((await p.locator(".tr-list tbody tr").count()) >= 8 && (await p.locator(".tr-grid .run:not([disabled])").count()) === 49, at("flop by flop, and 49 cards of one flop"));
    ok(await fits(), at("the page fits the screen"));
    if (phone) ok(await p.evaluate(() => [...document.querySelectorAll(".tr button.hr-row, .tr .seg button, .tr .rowlink, .tr .run")].every((e) => e.getBoundingClientRect().height >= 40)), at("everything to tap is tall enough"));
    ok(await p.evaluate(() => [...document.querySelectorAll(".tr .hr-row b, .tr .hr-row small, .tr .hr-row .num")].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === "inline")), at("no words are cut off"));
    await shot("turns-checked");

    await tap('.tr .seg button:has-text("33% called")');
    ok(/bets 33% of the pot on the flop and BB calls/.test(await text(".fr-say")), at("after a bet and a call"));
    const id = await p.locator(".tr-row:not([disabled])").nth(1).getAttribute("data-kind");
    await tap(`.tr-row[data-kind="${id}"]`);
    ok((await p.getAttribute(`.tr-row[data-kind="${id}"]`, "aria-pressed")) === "true" && (await p.locator(".tr-grid .run.tr-off").count()) > 0, at("one kind of card, the others step back"));
    ok(await fits(), at("it fits the screen"));
    await shot("turns-bet");
    await tap(".tr-list .rowlink >> nth=1");
    const board = await p.getAttribute('.tr-list .rowlink[aria-pressed="true"]', "aria-label");
    ok((await text(".tr-grid h4")).endsWith(board.replace("Turn cards on ", "")), at("another flop, its own cards"));
    const run = p.locator(".tr-grid .run:not([disabled]):not(.tr-off)").first();
    const said = await run.getAttribute("aria-label");
    await (phone ? run.tap() : run.click());
    ok(await p.waitForFunction(() => document.querySelector(".study .grid13") && !document.querySelector(".tr"), null, { timeout: 60000 }).then(() => true, () => false), at(`a card opens that turn (${said})`));
    await p.goBack();
    ok(await p.waitForSelector(".tr-row").then(() => true, () => false) && /33% called/.test(await p.locator('.tr .seg button[aria-pressed="true"]').first().innerText()), at("back leads to the same place"));

    await open({ mode: "flops", turns: true, match: "co-bb" });
    await p.waitForSelector(".tr .load");
    ok(/No turns solved for this pot yet/.test(await text(".tr")) && !(await p.locator(".tr-row").count()), at("a pot without turns says so and shows no figure"));
    await shot("turns-none");
    await tap('.tr .load button');
    ok(await p.waitForSelector(".tr-row").then(() => true, () => false), at("and leads to one that has them"));
    ok(!errs.length, at("no errors") + (errs.length ? ": " + errs[0] : ""));
    await ctx.close();
  }
  await b.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
