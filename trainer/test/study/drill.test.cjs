// "Practise this" from By hand and By seat, in WebKit: the button, the reason where there is none, the spots, the answers kept for Progress.
// NODE_PATH=<playwright>/node_modules URL=http://localhost:8178/ SHOTS=<folder> node trainer/test/study/drill.test.cjs   The server needs TEST_FLOP=1.
const webkit = require("playwright")[process.env.ENGINE || "webkit"];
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
    await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false)); // as players have it
    await ctx.addInitScript(() => (globalThis.pokeyOpeners = "on")); // By seat needs all four seats with their grades, also while trust.js holds three back (shut.test.cjs looks at that)
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(e.stack || e.message));
    const open = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("study", { mode: "flops", ...x })), o);
    const tap = (s) => (phone ? p.tap(s) : p.click(s));
    const text = (s) => p.locator(s).first().innerText();
    const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const shot = async (n, full = true) => process.env.SHOTS && (await p.waitForTimeout(700), await p.screenshot({ path: path.join(process.env.SHOTS, `drill-${n}-${w}${light ? "-light" : ""}.png`), fullPage: full }));
    const answers = () => p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").flatMap((s) => s.attempts || s.hands || [])));
    await p.goto(url + "#study");
    await p.waitForSelector(".sf-find");
    await p.evaluate((l) => import("/js/settings.js").then((m) => (m.setSetting("playOut", false), l && m.setSetting("theme", "light"))), light);

    await open({ hands: true, match: "btn-bb", job: "75", kind: "gut" });
    await p.waitForSelector(".hr-go button");
    ok(/\d+ flops\..*do not say which/s.test(await text(".hr-go")) && (await fits()), at("By hand offers the drill and says that other hands are mixed in"));
    if (phone) ok(await p.evaluate(() => document.querySelector(".hr-go button").getBoundingClientRect().height >= 40), at("the button is tall enough"));
    await shot("hand");
    await p.evaluate(() => [...document.querySelectorAll(".hr .chip-btn")].find((e) => e.dataset.k === "monotone").click());
    await p.evaluate(() => document.querySelector('.hr-row[data-kind="low"]').click());
    ok(/Too few flops to practise: only \d/.test(await text(".hr-go")) && !(await p.locator(".hr-go button").count()), at("too few flops: it says so and has no button"));
    await shot("few");
    await open({ hands: true, match: "btn-bb", job: "bet", kind: "mid" });
    await p.waitForSelector(".hr-go");
    ok(/Practise the whole range instead/.test(await text(".hr-go")) && !(await p.locator(".hr-go button").count()), at("the raiser's bet: why there is none"));

    for (const [o, title, note] of [[{ hands: true, match: "btn-bb", job: "75", kind: "gut" }, /^BB vs BTN/, /BTN bets 75%.*Other hands are mixed in/s], [{ seats: true, match: "btn-bb" }, /^BB vs (UTG|HJ|CO|BTN)/, /raise comes from different seats/]]) {
      const name = o.hands ? "by hand" : "by seat";
      await open(o);
      await p.waitForSelector(o.hands ? ".hr-list .hr-go button" : ".os-go button");
      if (o.seats) { ok(/You are the big blind/.test(await text(".os-go")) && (await fits()), at("By seat offers its drill")); await p.locator(".os-go").scrollIntoViewIfNeeded(); await shot("seat", false); }
      const n = (await answers()).length;
      await tap(".hr-go button");
      const seen = new Set(), spots = [];
      let [before, twice] = ["", false];
      for (let i = 0; i < 6; i++) {
        await p.waitForSelector(".pr:not(.done) .act:visible");
        const t = await text(".pr-spot b");
        // Few flops ask By seat's question, so one may come again with another hand, but not at once.
        const flop = t + (await p.locator(".felt .board").first().innerHTML());
        twice ||= flop === before;
        before = flop;
        seen.add(flop + (await p.locator(".felt .card").evaluateAll((l) => l.map((c) => c.getAttribute("aria-label") || c.innerText).join(" "))));
        spots.push(`${t}: ${await p.locator(".felt").first().evaluate((e) => [...e.querySelectorAll(".card")].map((c) => c.getAttribute("aria-label") || c.innerText.replace(/\s+/g, "")).join(" "))}`);
        if (!i) { ok(title.test(t) && note.test(await text(".pr-mixed")) && (await fits()), at(`${name}: the first spot, with what is dealt`)); await shot(name.replace(" ", "-") + "-spot", false); }
        await p.waitForTimeout(500); // a tap that comes at once belongs to the last spot
        await tap(".act:visible >> nth=0");
        await p.waitForSelector(".pr.done");
        if (!i) { ok(await fits(), at(`${name}: the answer fits`)); await shot(name.replace(" ", "-") + "-answer"); }
        await p.waitForTimeout(500);
        await tap(".pr-dock .main:visible");
      }
      await p.waitForSelector(".pr:not(.done) .act:visible");
      const again = await p.locator(".pr-mixed").count();
      ok(seen.size === 6 && !twice && !again, at(`${name}: six different spots, and the note only before the first`) + (seen.size < 6 || twice || again ? ` ${JSON.stringify({ spots, twice, again })}` : ""));
      const all = await answers();
      ok(all.length === n + 6 && all.slice(n).every((a) => /^custom-/.test(a.d)), at(`${name}: the answers count like those of other drills`));
    }
    // It stands among the player's own drills and starts from there too, with the file for it missing as well.
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice")));
    ok(await p.evaluate(() => import("/js/drills.js").then((m) => m.customDrills().map((d) => d.name).join("|"))).then((t) => /Gutshots, facing 75%/.test(t) && /Who raised/.test(t)), at("both are kept under the player's drills"));
    const p2 = await ctx.newPage();
    p2.setDefaultTimeout(60000);
    await p2.route("**/flop-hands.json", (r) => r.abort());
    await p2.goto(url + "#practice");
    await p2.evaluate(() => Promise.all([import("/js/app.js"), import("/js/drills.js")]).then(([a, d]) => a.go("practice", { drill: d.customDrills()[0].id })));
    ok(await p2.waitForSelector('.load:has-text("No spot this time")').then(() => true, () => false), at("without the figures: it says so and does not hang"));
    await p2.unroute("**/flop-hands.json");
    await p2.click('.pr-dock button:has-text("Try again")').catch(() => {});
    ok(await p2.waitForSelector(".act:visible").then(() => true, () => false), at("and goes on when they come"));
    ok(!errs.length, at("no errors") + (errs.length ? "\n" + errs.join("\n") : ""));
    await ctx.close();
  }
  await b.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
