// "By hand" in Study and the pattern over the solved flops, in WebKit, on a phone and a desk, black and light.
// NODE_PATH=<playwright>/node_modules URL=http://localhost:8178/ SHOTS=<folder> node trainer/test/study/hands.test.cjs   The server needs TEST_FLOP=1.
const webkit = require("playwright")[process.env.ENGINE || "webkit"];
const path = require("node:path");
const url = process.env.URL || "http://localhost:8123/";
let [passed, failed] = [0, 0];
const ok = (x, what) => (x ? (passed++, console.log("ok   " + what)) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await webkit.launch();
  // How many flops all four seats have in common: counted here from the names alone.
  const { entries } = await import("../../web/js/stored.js");
  const { key } = await import("../../flop-set.mjs");
  const { parse } = await import("../../web/js/cards.js");
  const all = entries(JSON.parse(require("fs").readFileSync(path.join(__dirname, "../../web/data/flops/index.json"), "utf8")));
  const of = (m) => new Set(all.filter((x) => x.match === m).map((x) => key(parse(x.board))));
  const [first, ...rest] = ["utg-bb", "hj-bb", "co-bb", "btn-bb"].map(of);
  const shared = [...first].filter((k) => rest.every((s) => s.has(k))).length;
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
    await p.waitForSelector(".sf-find");
    if (light) await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("theme", "light")));
    ok(await p.evaluate((l) => +getComputedStyle(document.body).backgroundColor.match(/\d+/)[0] > 200 === !!l, light), at("the theme asked for"));

    await open({ mode: "flops", match: "btn-bb" });
    await p.waitForSelector(".lib-says p");
    ok(/What the pattern teaches/.test(await text(".lib-says")), at("the list of flops says what it teaches"));
    ok(/not graded|nothing is graded by size/.test(await text(".lib-main")), at("and that sizes are not graded"));
    ok(await fits(), at("the list fits the screen"));
    const cells = () => p.locator(".report tbody tr td:nth-last-child(3)").allInnerTexts();
    const early = await cells();
    await p.waitForSelector(".scatter");
    ok(early.every((t) => /\u2026|%/.test(t)) && (await cells()).every((t) => /^\d+%$/.test(t)), at("equity says that it is being worked out, then fills in"));
    await p.waitForFunction(() => /BTN bets more/.test(document.querySelector(".lib-says")?.innerText));
    await shot("flops");
    await tap('.lib-bar button:has-text("What each hand does")');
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
    ok(/of the \d+ solved flops/.test(await text(".hr-says")) && (await p.locator(".hr-list tbody tr").evaluateAll((l) => l.every((r) => /^\s*A/.test(r.innerText)))), at("only ace-high flops"));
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

    // The raiser's answer to a raise.
    await tap('.hr .seg button:has-text("33% raised")');
    ok(/BB raises/.test(await text(".fr-say")) && /Go on/.test(await text(".hr-key")) && /no raise after it/.test(await text(".hr-says")), at("the answer to a raise, and what the solution leaves out"));
    ok(await fits(), at("it fits the screen"));
    await tap(".hr-list .rowlink >> nth=0");
    await p.waitForSelector(".study .grid13");
    ok(await p.waitForFunction(() => [...document.querySelectorAll(".study h3")].some((e) => /^BTN with/.test(e.innerText)), null, { timeout: 20000 }).then(() => true, () => false), at("and opens on the raiser's hand"));

    await open({ mode: "flops", match: "utg-bb" });
    await p.waitForSelector(".lib-bar");
    await tap('.lib-bar [data-more]');
    await tap('.lib-bar button:has-text("Compare the seats")');
    await p.waitForSelector(".os-one");
    ok((await p.locator(".os-table >> nth=0").locator("tbody tr").count()) === 4 && /for all four seats/.test(await text(".os")), at("four seats side by side"));
    ok((await p.locator(".hr-says li").count()) >= 3, at("what the seat changes"));
    ok(await fits(), at("the seats fit the screen"));
    await shot("seats");
    const was = await text(".os-flop p");
    await tap('.os button:has-text("BTN bets more")');
    await tap(".os-list .rowlink >> nth=0");
    ok((await text(".os-flop p")) !== was && (await p.locator('.os-list tr[aria-selected="true"]').count()) === 1, at("another flop"));
    await tap('.os .chip-btn[data-k="king"]');
    ok(/Too few|too few/.test(await text(".os")) || (await p.locator(".os-table").count()) === 2, at("king-high flops"));
    await tap('.os button:has-text("UTG and BTN")');
    await p.waitForFunction(() => document.querySelector(".os-table tbody").rows.length === 2);
    ok(/Here the seat matters/.test(await text(".hr-says")), at("two seats on more flops, king-high"));
    await tap('.os button:has-text("Ask the tutor")');
    await p.waitForFunction(() => /needs a connection/.test(document.querySelector(".tutor")?.innerText || ""));
    await p.waitForFunction(() => /UTG's raise means better hands/.test(document.querySelector(".tutor .say:not(.you), .tutor")?.innerText || ""));
    ok(/needs a connection/.test(await text(".tutor")) && /On [2-9JQKA10]/.test(await text(".tutor")), at("without Claude the app's own words answer"));
    await p.evaluate(() => document.querySelector(".tutor button[aria-label*=lose]")?.click());
    await tap(".os-one .rowlink >> nth=1");
    await p.waitForSelector(".study .grid13");
    ok(/BTN vs BB/.test(await text(".study .head")), at("the flop opens for a seat"));

    // A new player: no line about a chart where there is none.
    await p.evaluate(() => import("/js/beginner.js").then((m) => m.setBeginner(true)));
    for (const o of [{ hands: true, match: "btn-bb" }, { seats: true, match: "btn-bb" }]) {
      await open({ mode: "flops", ...o });
      await p.waitForSelector(".fr .report");
      ok(!(await p.locator(".bg-how").isVisible()) && (await p.locator(".hr-says li, .os-flop").count()) > 0 && (await fits()), at(`beginner: ${o.hands ? "by hand" : "by seat"}`));
      await shot(`beginner-${o.hands ? "hands" : "seats"}`);
    }
    await p.evaluate(() => import("/js/beginner.js").then((m) => m.setBeginner(false)));

    await open({ mode: "flops", match: "co-btn", view: "groups" });
    await p.waitForSelector(".lib-says p");
    ok(/Rougher than pots the big blind called/.test(await text(".lib-main")) && !(await p.locator('.lib-bar button:has-text("What each hand does")').count()), at("other pots say they are rougher and have no report by hand"));
    await open({ mode: "flops", match: "btn-sb", view: "groups" });
    await p.waitForSelector(".report tr.few");
    ok(/Too few to average/.test(await text(".report")), at("a kind with few flops gets no average"));
    ok(await fits(), at("by texture fits the screen"));
    await shot("texture");
    // With Claude: what is sent is what the page shows.
    const p3 = await ctx.newPage();
    await p3.addInitScript(() => {
      window.sent = [];
      const sample = async (o) => (window.sent.push(JSON.stringify(o.messages ?? o)), { text: "Fine.", truncated: false, modelApplied: o.model });
      sample.limits = async () => ({ tools: { maxCount: 16 } });
      window.claude = { use: (n) => Promise.resolve(n === "sample" ? sample : null) };
    });
    await p3.goto(url + "#study");
    await p3.waitForSelector(".sf-find");
    for (const [o, want] of [[{ hands: true, match: "btn-bb", job: "r33" }, [/answers a raise of the 33% bet/, /Low pairs: fold \d+%, go on \d+%/, /nearest 5%/, /not graded/]], [{ seats: true, match: "btn-bb" }, [new RegExp(`\\b${shared} flops, the same for every seat`), /UTG: strong \d+%, BB strong \d+%/, /good top pair or better/]]]) {
      await p3.evaluate((x) => import("/js/app.js").then((m) => m.go("study", { mode: "flops", ...x })), o);
      await p3.waitForSelector(o.hands ? ".hr-kinds" : ".os-one");
      const n = await p3.evaluate(() => window.sent.length);
      const q = '.hr button:has-text("Ask the tutor")';
      await (phone ? p3.tap(q) : p3.click(q));
      const quiet = await p3.locator(".tutor .say").count();
      await (phone ? p3.tap(".tutor .chip-btn >> nth=0") : p3.click(".tutor .chip-btn >> nth=0"));
      const got = await p3.waitForFunction((n) => window.sent[n], n).then((x) => x.jsonValue());
      ok(!quiet && want.every((re) => re.test(got)), at(`Claude is told what the page shows, ${o.hands ? "by hand" : "by seat"}`));
      if (light && !phone && o.seats) console.log("     sent: " + got.slice(got.indexOf("Facts about"), got.indexOf("Facts about") + 900));
      await p3.evaluate(() => document.querySelector(".tutor button[aria-label*=lose]")?.click());
    }
    // Without its file the report says so, and tries again.
    const p2 = await ctx.newPage();
    await p2.route("**/flop-hands.json", (r) => r.abort());
    await p2.goto(url + "#study");
    await p2.waitForSelector(".sf-find");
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
