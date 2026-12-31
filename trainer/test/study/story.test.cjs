// NODE_PATH=<playwright>/node_modules URL=... [SHOTS=dir] node story.test.cjs   Custom solver: what happened before the turn or river. And words that explain themselves on a tap.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const shots = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[390, 844], [1280, 800]]) {
    const at = (t) => `${t} at ${w}`;
    const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1.5, reducedMotion: "reduce" })).newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => ok(false, at(e.stack)));
    const open = (o, s = "study") => p.evaluate(([s, o]) => import("/js/app.js").then((m) => m.go(s, o)), [s, o]);
    const shot = (n, f) => shots && p.waitForTimeout(700).then(() => p.screenshot({ path: `${shots}/${w}-${n}.png`, fullPage: !!f }));
    const ready = () => p.waitForSelector(".solve-bar .btn.main:not([disabled])");
    const pot = () => p.locator(".set-note").innerText();
    await p.goto(url + "#study");
    await p.waitForSelector(".sf-flops button");
    await open({ mode: "solver" });
    await p.waitForSelector(".set-past select");
    await ready();
    ok(/^5\.5 bb/.test(await pot()), at("nobody bet: the pot from before the flop"));
    ok(/They come from the solved flop/.test(await p.locator(".set-past").innerText()), at("and it says where the hands come from"));
    await shot("example");
    await shot("example-full", true);
    await p.click(".set-note .link");
    ok(await p.evaluate(() => document.activeElement === document.querySelector(".set-past select")), at("the line about it at the top leads there"));
    await shot("changed");
    await p.selectOption(".set-past select", { label: "BTN bet a third of the pot, BB called" });
    await p.waitForFunction(() => /^9\./.test(document.querySelector(".set-note").innerText));
    await ready();
    ok(true, at("a bet and a call: a bigger pot"));
    await shot("bet");
    await p.click(".solve-bar .btn.main");
    await p.locator('.wk-more .tabs button', { hasText: "More" }).click({ timeout: 150000 });
    await p.waitForFunction(() => /Solved here just now/.test(document.querySelector(".wk-more")?.textContent), null, { timeout: 150000 });
    ok((await p.locator(".strip").innerText()).includes("Flop"), at("the strip has the flop in it"));
    ok(await p.locator(".strip").evaluate((e) => [...e.querySelectorAll(".st-act[aria-pressed=true]")].some((x) => /BTN: Bet 33%/.test(x.getAttribute("aria-label")))), at("with the bet that was told"));
    await shot("answer");
    // Kept and opened again, as from a saved spot: the same hands, suit by suit.
    const kept = { mode: "solver", solve: true, board: "Ks8c3dJh", pot: 1, stacks: [1, 1], ranges: ["AA", "KK"], names: ["BB", "BTN"], title: "BTN vs BB, raised pot", rake: true, story: { flop: [0, 1, 1] } };
    const was = await p.locator(".wk-acts").innerText();
    await open(kept);
    await p.locator('.wk-more .tabs button', { hasText: "More" }).click({ timeout: 150000 });
    await p.waitForFunction(() => /Solved here just now/.test(document.querySelector(".wk-more")?.textContent), null, { timeout: 150000 });
    ok((await p.locator(".wk-acts").innerText()).slice(0, 60) === was.slice(0, 60), at("a kept spot reads its hands off the stored flop again"));
    await p.click(".back");
    await p.waitForSelector(".set-past select");
    await ready();
    ok(/^9\./.test(await pot()), at("back in the form, the story stays"));
    await p.click(".set-past .btn.quiet");
    await p.locator('.wk-more .tabs button', { hasText: "More" }).click({ timeout: 150000 });
    await p.waitForFunction(() => /Solved here just now/.test(document.querySelector(".wk-more")?.textContent), null, { timeout: 150000 });
    ok(await p.locator('.st.dealt[aria-label^="Flop"]').count() > 0, at("the walk opens at this turn card"));
    await shot("walk");
    // A river: the turn is worked out first.
    await open({ mode: "solver", board: "Ks8c3dJh5s" });
    await p.waitForFunction(() => document.querySelectorAll(".set-past select").length === 2, null, { timeout: 150000 });
    await ready();
    ok(/worked out just now/.test(await p.locator(".set-past").innerText()), at("a river asks for the turn too"));
    const label = await p.locator(".set-past select >> nth=1").evaluate((s) => [...s.options].find((o) => /bet half the pot, \w+ called/.test(o.text)).text);
    await p.selectOption(".set-past select >> nth=1", { label });
    await p.waitForFunction(() => /^1[01]/.test(document.querySelector(".set-note").innerText));
    ok(true, at("a turn bet counts in the pot of the river"));
    await shot("river", true);
    // A line the solver hardly ever takes: said in the form, and by every decision after it.
    ok(await p.locator(".set-past select >> nth=0").evaluate((x) => [...x.options].filter((o) => o.disabled).some((o) => /1\.3 times/.test(o.text))), at("a bet that is never made stands there and cannot be chosen"));
    await p.selectOption(".set-past select >> nth=1", { label: "BB bet the pot, BTN called" });
    await p.waitForSelector(".set-past .notice");
    await ready();
    await p.click(".solve-bar .btn.main");
    await p.locator('.wk-more .tabs button', { hasText: "More" }).click({ timeout: 150000 });
    await p.waitForFunction(() => /Solved here just now/.test(document.querySelector(".wk-more")?.textContent), null, { timeout: 150000 });
    ok(/seldom takes the line/.test(await p.locator(".wk-acts").innerText()), at("after a rare line the answer is called uncertain"));
    // Not stored: nothing is made up.
    await open({ mode: "solver", board: "Kd8c5h2s" });
    await p.waitForFunction(() => /would be a guess/.test(document.querySelector(".set-past")?.innerText));
    await ready();
    ok((await p.locator(".set-past select").count()) === 0 && /^5\.5 bb/.test(await pot()), at("a flop that is not stored: no story, and it says so"));
    await shot("missing", true);
    // A changed pot ends the story.
    await open({ mode: "solver", board: "Ks8c3dJh" });
    await p.waitForSelector(".set-past select");
    await ready();
    await p.evaluate(() => document.querySelectorAll(".setup .other").forEach((d) => (d.open = true)));
    await p.locator(".set-rest .fields input").first().fill("30");
    ok(await p.locator(".set-past").isHidden(), at("a pot of one's own has no story"));
    // Words.
    await p.waitForSelector(".term");
    await p.waitForTimeout(600);
    const words = await p.locator(".term").allInnerTexts();
    ok(words.length > 0 && words.length <= 5 && new Set(words).size === words.length, at(`words that explain themselves, once each: ${words.join(", ")}`));
    await p.locator(".term").first().click();
    ok(await p.locator(".term-note p").innerText().then((t) => t.length > 15), at("a tap says what it means"));
    await shot("word");
    await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("words", false)));
    await open({}, "more");
    await open({ mode: "solver", board: "Ks8c3dJh" });
    await p.waitForSelector(".set-past select");
    await p.waitForTimeout(900);
    ok((await p.locator(".term").count()) === 0, at("and can be switched off"));
    ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, at("no sideways scroll"));
    await p.context().close();
  }
  await b.close();
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
