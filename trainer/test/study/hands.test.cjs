// "By hand" in Study and the pattern over the solved flops, in WebKit, on a phone and a desk, black and light.
// NODE_PATH=<playwright>/node_modules URL=http://localhost:8178/ SHOTS=<folder> node trainer/test/study/hands.test.cjs   The server needs TEST_FLOP=1.
const { webkit } = require("playwright");
const path = require("node:path");
const url = process.env.URL || "http://localhost:8123/";
let [passed, failed] = [0, 0];
const ok = (x, what) => (x ? (passed++, console.log("ok   " + what)) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await webkit.launch();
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
    await p.waitForSelector(".lib-says p");
    ok(/What the pattern teaches/.test(await text(".lib-says")), at("the list of flops says what it teaches"));
    ok(/not graded|nothing is graded by size/.test(await text(".lib-main")), at("and that sizes are not graded"));
    ok(await fits(), at("the list fits the screen"));
    await p.waitForFunction(() => /BTN bets more/.test(document.querySelector(".lib-says")?.innerText));
    await shot("flops");
    await tap('.lib-bar button:has-text("By hand")');
    await p.waitForSelector(".hr-row");
    ok((await p.locator(".hr-row").count()) === 13 && (await p.locator('.hr-row[aria-pressed="true"]').count()) === 1, at("thirteen kinds of hands, one picked"));
    ok((await p.locator(".hr-says li").count()) >= 3 && /nearest 5%/.test(await text(".hr-says")), at("what it teaches, and how exact it is"));
    ok(await fits(), at("the raiser's page fits the screen"));
    if (phone) ok(await p.evaluate(() => [...document.querySelectorAll(".hr-row, .hr .seg button, .hr .chip-btn, .hr .rowlink")].every((e) => e.getBoundingClientRect().height >= 40)), at("everything to tap is tall enough"));
    ok(await p.evaluate(() => [...document.querySelectorAll(".hr-row b, .hr-row small, .hr-row .num")].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === "inline")), at("no words are cut off"));
    await shot("bet");

    await tap('.hr .seg button:has-text("vs 75%")');
    ok(/folds/.test(await text('.hr-row[data-kind="low"]')) && /BB checks and BTN bets 75%/.test(await text(".fr-say")), at("the big blind's answers"));
    await tap('.hr-row[data-kind="gut"]');
    ok(/Gutshots, flop by flop/.test(await text(".hr-list h3")) && (await p.locator(".hr-list tbody tr").count()) === 10, at("a kind of hand, flop by flop"));
    const foldsOf = () => p.locator(".hr-list tbody tr td:nth-child(3)").allInnerTexts().then((l) => l.map((t) => (t === "<5%" ? 0 : t === ">95%" ? 100 : parseInt(t))));
    let l = await foldsOf();
    ok(l.every((x, i) => !i || l[i - 1] >= x), at("most folds first"));
    await tap('.hr-list button:has-text("Fold least")');
    l = await foldsOf();
    ok(l.every((x, i) => !i || l[i - 1] <= x), at("and the other way round"));
    await tap(".hr-all");
    ok((await p.locator(".hr-list tbody tr").count()) > 40, at("all of them on request"));
    await shot("answer");
    await tap('.hr .chip-btn[data-k="ace"]');
    ok(/of the \d+ solved flops/.test(await text(".hr-says")) && (await p.locator(".hr-list tbody tr").count()) < 40, at("only ace-high flops"));
    ok(await fits(), at("the answers fit the screen"));
    await tap('.hr .chip-btn[data-k="monotone"]');
    await tap('.hr .chip-btn[data-k="paired"]');
    ok(/No solved flop fits/.test(await text(".hr")), at("no flop fits: it says so"));
    await tap('.hr button:has-text("Clear the filters")');
    await p.waitForSelector(".hr-list tbody tr");
    await tap(".hr-list .rowlink >> nth=0");
    await p.waitForSelector(".study .grid13");
    ok(await p.waitForFunction(() => [...document.querySelectorAll(".study h3")].some((e) => /^BB with/.test(e.innerText)), null, { timeout: 20000 }).then(() => true, () => false), at("a flop opens with such a hand"));
    await p.waitForTimeout(500);
    await shot("opened");
    await p.goBack();
    ok(await p.waitForSelector(".hr-list tbody tr").then(() => true, () => false) && (await p.locator('.hr .seg button[aria-pressed="true"] >> nth=0').innerText()) === "vs 75%", at("back leads to the same place"));

    await open({ mode: "flops", match: "co-btn", view: "groups" });
    await p.waitForSelector(".lib-says p");
    ok(/Rougher than pots the big blind called/.test(await text(".lib-main")) && !(await p.locator('.lib-bar button:has-text("By hand")').count()), at("other pots say they are rougher and have no report by hand"));
    await open({ mode: "flops", match: "btn-sb", view: "groups" });
    await p.waitForSelector(".report tr.few");
    ok(/Too few to average/.test(await text(".report")), at("a kind with few flops gets no average"));
    ok(await fits(), at("by texture fits the screen"));
    await shot("texture");
    // Without its file the report says so, and tries again.
    const p2 = await ctx.newPage();
    await p2.route("**/flop-hands.json", (r) => r.abort());
    await p2.goto(url + "#study");
    await p2.waitForSelector(".study .grid13");
    await p2.evaluate(() => import("/js/app.js").then((m) => m.go("study", { mode: "flops", hands: true, match: "btn-bb" })));
    ok(await p2.waitForSelector('.load button:has-text("Try again")').then(() => true, () => false), at("no connection: it says so"));
    await p2.unroute("**/flop-hands.json");
    await (phone ? p2.tap('.load button:has-text("Try again")') : p2.click('.load button:has-text("Try again")'));
    ok(await p2.waitForSelector(".hr-row").then(() => true, () => false), at("and comes back"));
    ok(!errs.length, at("no errors") + (errs.length ? "\n" + errs.join("\n") : ""));
    await ctx.close();
  }
  await b.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
