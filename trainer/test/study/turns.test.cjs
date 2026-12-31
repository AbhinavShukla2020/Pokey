// "Turn cards" in Study, on a phone and a desk, black and light.
// NODE_PATH=<playwright>/node_modules URL=http://localhost:8199/ SHOTS=<folder> node trainer/test/study/turns.test.cjs   (ENGINE=chromium for the other browser)
const engine = require("playwright")[process.env.ENGINE || "webkit"];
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
    const files = [];
    p.on("request", (r) => { const f = r.url().match(/data\/turns\/(.*)\.json/); if (f) files.push(f[1]); });
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(e.stack || e.message));
    const open = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("study", x)), o);
    const tap = (s) => (phone ? p.tap(s) : p.click(s));
    const text = (s) => p.locator(s).innerText();
    const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(700), await p.screenshot({ path: path.join(process.env.SHOTS, `${n}-${w}${light ? "-light" : ""}.png`), fullPage: true }));
    await p.goto(url + "#study");
    await p.waitForSelector(".sf-find");
    if (light) await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("theme", "light")));
    ok(await p.evaluate((l) => +getComputedStyle(document.body).backgroundColor.match(/\d+/)[0] > 200 === !!l, light), at("the theme asked for"));

    await open({ mode: "flops", match: "btn-bb" });
    await tap('.lib-bar [data-more]');
    await tap('.lib-bar button:has-text("Turn cards")');
    await p.waitForSelector(".tr-row");
    await p.waitForSelector(".tr-grid .run");
    ok(files.sort().join().replace(/-cards-\d/, "-cards") === "btn-bb,btn-bb-cards,index", at(`opening it takes three files (${files})`));
    ok((await p.locator(".tr-row").count()) === 6 && (await p.locator('.tr-row[aria-pressed="true"]').count()) === 1, at("all cards and five kinds, one picked"));
    ok(/BTN checks back/.test(await text(".fr-say")) && /nearest 5%/.test(await text(".hr-says")) && /all 49 turn cards/.test(await text(".hr-says")), at("what happened, and what the figures rest on"));
    ok((await p.locator(".tr-list tbody tr").count()) >= 8 && (await p.locator(".tr-grid .run:not([disabled])").count()) === 49, at("flop by flop, and 49 cards of one flop"));
    const rows = await p.locator(".tr-list tbody tr").count();
    const every = p.locator(".tr-every");
    const n = +(await every.innerText()).match(/\d+/)[0];
    await (phone ? every.tap() : every.click());
    ok(rows < 15 && n > 80 && (await p.locator(".tr-list tbody tr").count()) === n && !(await every.count()), at(`ten flops first, all ${n} on demand`));
    // A flop far down the list: its cards are in sight below it, and the list stays where it was.
    const far = p.locator(".tr-list .rowlink").nth(n - 5);
    await far.scrollIntoViewIfNeeded();
    const flop = await far.getAttribute("data-flop");
    await (phone ? far.tap() : far.click());
    await p.waitForSelector(".tr-grid .run");
    ok(await p.evaluate((f) => { const a = document.querySelector(`[data-flop="${f}"]`), l = document.querySelector(".tr-list").getBoundingClientRect(), r = a.getBoundingClientRect(); return a.getAttribute("aria-pressed") === "true" && r.top >= l.top - 1 && r.bottom <= l.bottom + 1 && l.height < 600; }, flop), at("a flop far down the list stays in sight, its cards right below"));
    ok((await p.locator(".tr-hands small").allInnerTexts()).every((t) => /, \d+ flops$/.test(t)) && /\d+ flops/.test(await text(".fr-top .report:not(.tr-list)")), at("every average says on how many flops it rests"));
    ok(await fits(), at("the page fits the screen"));
    if (phone) ok(await p.evaluate(() => [...document.querySelectorAll(".tr button.hr-row, .tr .seg button, .tr .rowlink, .tr .run")].every((e) => e.getBoundingClientRect().height >= 40)), at("everything to tap is tall enough"));
    ok(await p.evaluate(() => [...document.querySelectorAll(".tr .hr-row b, .tr .hr-row small, .tr .hr-row .num")].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === "inline")), at("no words are cut off"));
    await shot("turns-checked");

    await tap('.tr .seg button:has-text("33% called")');
    ok(/bets 33% of the pot on the flop and BB calls/.test(await text(".fr-say")), at("after a bet and a call"));
    const id = await p.locator(".tr-row:not([disabled])").nth(1).getAttribute("data-kind");
    await tap(`.tr-row[data-kind="${id}"]`);
    await p.waitForSelector(".tr-grid .run");
    ok((await p.getAttribute(`.tr-row[data-kind="${id}"]`, "aria-pressed")) === "true" && (await p.locator(".tr-grid .run.tr-off").count()) > 0, at("one kind of card, the others step back"));
    ok(await fits(), at("it fits the screen"));
    await shot("turns-bet");
    await tap(".tr-list .rowlink >> nth=1");
    const board = await p.getAttribute('.tr-list .rowlink[aria-pressed="true"]', "aria-label");
    ok((await text(".tr-grid h4")).endsWith(board.replace("Turn cards on ", "")), at("another flop, its own cards"));
    await p.waitForSelector(".tr-grid .run");
    const run = p.locator(".tr-grid .run:not([disabled]):not(.tr-off)").first();
    const said = await run.getAttribute("aria-label");
    await (phone ? run.tap() : run.click());
    ok(await p.waitForFunction(() => document.querySelector(".study .grid13") && !document.querySelector(".tr"), null, { timeout: 60000 }).then(() => true, () => false), at(`a card opens that turn (${said})`));
    await p.goBack();
    ok(await p.waitForSelector(".tr-row").then(() => true, () => false) && /33% called/.test(await p.locator('.tr .seg button[aria-pressed="true"]').first().innerText()), at("back leads to the same place"));

    // Every pot of the list has its own figures.
    for (const m of ["co-bb", "hj-bb", "utg-bb"]) {
      await open({ mode: "flops", turns: true, match: m });
      await p.waitForFunction((m) => document.querySelector(".tr select")?.value === m && document.querySelector(".tr-row"), m);
      ok(new RegExp(`^${m.split("-")[0].toUpperCase()} checks back|BB checks the flop and ${m.split("-")[0].toUpperCase()} `).test(await text(".fr-say")) && (await fits()), at(`${m} has its own page`));
    }
    await shot("turns-utg");

    // The tutor without Claude says what the page says.
    const heads = await p.locator(".hr-says h4").allInnerTexts();
    await tap('.tr button:has-text("Ask the tutor")');
    ok(await p.waitForFunction((t) => document.querySelector(".tutor")?.innerText.includes(t), heads[0]).then(() => true, () => false), at("the tutor says the first lesson of the page"));
    await p.evaluate(() => document.querySelector(".tutor button[aria-label*=lose]")?.click());

    // A pot whose turns are missing, and a file that does not arrive.
    const p2 = await ctx.newPage();
    p2.setDefaultTimeout(60000);
    await p2.route("**/data/turns/index.json", async (r) => { const j = await (await r.fetch()).json(); delete j.pots["co-bb"]; await r.fulfill({ json: j }); });
    await p2.route("**/data/turns/utg-bb.json", (r) => r.abort());
    await p2.goto(url + "#study");
    await p2.waitForSelector(".sf-find");
    const open2 = (m) => p2.evaluate((x) => import("/js/app.js").then((a) => a.go("study", x)), { mode: "flops", turns: true, match: m });
    await open2("utg-bb");
    ok(await p2.waitForFunction(() => /did not arrive/.test(document.querySelector(".study")?.innerText || "")).then(() => true, () => false), at("a file that is lost: the page says so"));
    await p2.unroute("**/data/turns/utg-bb.json");
    await (phone ? p2.tap('button:has-text("Try again")') : p2.click('button:has-text("Try again")'));
    ok(await p2.waitForSelector(".tr-row").then(() => true, () => false), at("and comes when asked again"));
    await p2.route("**/data/turns/btn-bb-cards-*.json", (r) => r.abort());
    await open2("btn-bb");
    await p2.waitForSelector('.tr-grid button:has-text("Try again")');
    ok((await p2.locator(".tr-row").count()) === 6 && /cards did not arrive/.test(await p2.locator(".tr-grid").innerText()), at("without the cards of a flop the rest still stands"));
    await p2.unroute("**/data/turns/btn-bb-cards-*.json");
    await (phone ? p2.tap(".tr-grid button") : p2.click(".tr-grid button"));
    ok(await p2.waitForSelector(".tr-grid .run").then(() => true, () => false), at("and they come when asked again"));
    await open2("co-bb");
    await p2.waitForSelector(".tr .load");
    ok(/No turns solved for this pot yet/.test(await p2.locator(".tr").innerText()) && !(await p2.locator(".tr-row").count()), at("a pot without turns says so and shows no figure"));
    await (phone ? p2.tap(".tr .load button") : p2.click(".tr .load button"));
    ok(await p2.waitForSelector(".tr-row").then(() => true, () => false), at("and leads to one that has them"));
    await p2.close();
    ok(!errs.length, at("no errors") + (errs.length ? ": " + errs[0] : ""));
    await ctx.close();
  }
  await b.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
