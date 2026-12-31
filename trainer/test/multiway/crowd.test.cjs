// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node crowd.test.cjs   The study page of a pot with several players: undo, saved
// spots, equity by hand for everybody, the board of next cards. On stored pots and on made-up ones with five and seven players (crowd-pot.mjs).
// SHOTS=<folder> also takes pictures, ONLY=390 picks a size.
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const url = process.env.URL || "http://localhost:8123/";
const { SHOTS, ONLY } = process.env;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const pots = await import("./crowd-pot.mjs").then((m) => [5, 7].map(m.crowdPot));
  const real = JSON.parse(fs.readFileSync(path.join(__dirname, "../../web/data/multi/index.json")));
  const b = await chromium.launch();
  for (const [w, h] of [[360, 740], [390, 844], [1280, 800]]) {
    if (ONLY && !ONLY.split(",").includes(String(w))) continue;
    const phone = w < 700;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone, serviceWorkers: "block" });
    // Turns solved on the device are not shown for now (hidden-turns.test.cjs); here they are, to see that solving them works.
    await ctx.route(/\/js\/multiway-lib\.js/, async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, body: (await x.text()).replace("shown: false", "shown: true") }); });
    await ctx.route("**/data/multi/index.json", (r) => r.fulfill({ json: [...real, ...pots.map((x) => x.entry)] }));
    for (const x of pots) await ctx.route(`**/${x.entry.id}.bin`, (r) => r.fulfill({ body: x.file, contentType: "application/octet-stream" }));
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    const errs = [];
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load|ERR_/.test(m.text()) && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(e.stack));
    const at = (t) => `${t} at ${w}`;
    const open = async (o) => {
      await p.evaluate((o) => import("/js/app.js").then((m) => m.go("study", { mode: "multi", ...o })), o);
      await p.waitForSelector(".mw-study .grid13");
      await p.waitForTimeout(300);
    };
    const tap = (s) => p.locator(s).first()[phone ? "tap" : "click"]();
    const see = (s, re) => p.waitForFunction(([s, re]) => new RegExp(re).test(document.querySelector(s)?.innerText || ""), [s, re]).then(() => true, () => false);
    const steps = () => p.locator(".mw-step").count();
    const fits = async (what) => {
      const r = await p.evaluate(() => {
        const least = matchMedia("(min-width:900px) and (pointer:fine)").matches ? 35.5 : 43.5;
        const seen = [...document.querySelectorAll(".mw-study button")].filter((e) => e.getClientRects().length && !e.closest(".grid13"));
        return { wide: document.documentElement.scrollWidth - innerWidth, /* an explained word in a sentence: the area around it is what a finger meets */ small: seen.filter((e) => (e.matches(".term") ? parseFloat(getComputedStyle(e, "::after").height) : e.getBoundingClientRect().height) < least).map((e) => e.innerText), bad: /NaN|undefined|\bnull\b|Infinity/.exec(document.querySelector("main").innerText)?.[0],
          tiny: [...document.querySelectorAll(".mw-study :is(.runouts,.buckets,.mw-seats) *, .strip *")].filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).map((e) => e.innerText) };
      });
      ok(r.wide <= 0 && !r.small.length && !r.bad && !r.tiny.length, at(`${what} fits, with large targets and readable text`) + (r.wide > 0 || r.small.length || r.bad || r.tiny.length ? ` ${JSON.stringify(r)}` : ""));
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/${w}-${what.replace(/\W+/g, "-")}.png`, fullPage: phone });
    };
    await p.goto(url + "#more");
    await p.waitForTimeout(600);

    /* undo, redo, saved spots */
    await open({ id: "btn-sb-bb-Kd8c5h" });
    await tap(".mw .tile");
    await tap(".mw .tile");
    ok((await steps()) === 4, at("two actions stand in the trail"));
    const undo = async (name, key) => {
      if (!phone) return p.keyboard.press(key);
      await tap(".tool.keep");
      await tap(`dialog button.phone:has-text("${name}")`);
    };
    await undo("Undo", "z");
    await undo("Undo", "z");
    ok((await steps()) === 2, at("undo takes them back"));
    await undo("Redo", "y");
    ok((await steps()) === 3, at("redo makes one again"));
    const hand = await p.evaluate(() => document.querySelector(".mw-study .grid13 button:not(.off)").dataset.k);
    await tap(`.mw-study .grid13 [data-k="${hand}"]`);
    await tap(".tool.keep");
    await p.fill('dialog input[type="text"]', "Three to the flop");
    await tap('dialog button:has-text("Save")');
    await see("dialog", "Three to the flop");
    await p.keyboard.press("Escape");
    await open({ id: "limp4-Kd8c5h" });
    await tap(".tool.keep");
    await tap('dialog .sp-open:has-text("Three to the flop")');
    await p.waitForFunction(() => document.querySelectorAll(".mw-step").length === 3);
    ok(/with/.test(await p.locator(".mw-play h3").innerText()), at("a saved spot opens at its decision with its hand"));
    await open({ id: "btn-sb-bb-Kd8c5h", at: "0.0.0.0~7s" });
    ok(await see(".mw-rough", "not kept on this one") && !(await p.locator(".solving").count()), at("a spot behind a card that is not kept says so and solves nothing by itself"));

    /* everybody's equity by hand */
    await open({ id: "co-btn-sb-bb-Kd8c5h" });
    await tap(".mw-seat:not(.acts):not(.out)");
    await p.selectOption(".mw-study .view", "eq");
    ok(await see(".readout", "Worked out here from 40,000 deals"), at("equity of a player who is not to act, and how it was found"));
    ok((await p.locator(".mw-study .grid13 small:not(:empty)").count()) > 40, at("for every hand of the range"));

    /* the cards to come, on what is stored */
    await tap('.mw-side .tabs button:has-text("Turns")');
    ok(await see(".runouts", "Everybody's equity by kind of card"), at("what every turn card does"));
    ok((await p.locator(".run:not([disabled]) small:not(:empty)").count()) === 49, at("all 49 of them"));
    await fits("turn cards");
    await tap('.runouts .seg button:has-text("Strategy")');
    ok((await p.locator(".run.filled").count()) >= 1 && !(await p.locator('.run-tools:has-text("Solving")').count()), at("the stored card shows play, and nothing is solved unasked"));
    await tap(".run.filled");
    ok(await see(".mw-now p", "^Turn"), at("and leads there"));

    /* five and seven players */
    for (const [id, n] of [["test-limp5", 5], ["test-limp7", 7]]) {
      await open({ id });
      ok((await p.locator(".mw-seat:not(.out)").count()) === n, at(`${n} players`));
      await fits(`${n} players`);
      await tap('.mw-side .tabs button:has-text("Breakdown")');
      ok(await see(".buckets", "fair share"), at(`${n} players: how strong everybody's hands are`));
      const cols = await p.locator(".bk").evaluateAll((l) => [...l[0].querySelectorAll(".num")].map((_, j) => l.reduce((t, x) => t + (parseFloat(x.querySelectorAll(".num")[j].innerText.replace("<", "")) || 0), 0)));
      ok(cols.length === n && cols.every((x) => Math.abs(x - 100) < 3), at(`${n} players: which adds up for each`));
      await fits(`${n} players breakdown`);
      await tap('.mw-side .tabs button:has-text("Turns")');
      ok(await see(".runouts", "Everybody's equity"), at(`${n} players: every turn card`));
      const before = await p.locator(".run-table tbody tr").first().locator("td").allInnerTexts();
      ok(before.length === n && Math.abs(before.reduce((t, x) => t + parseFloat(x), 0) - 100) <= n / 2, at(`${n} players: the shares add up`));
      await fits(`${n} players turn cards`);
    }
    // A turn for five, looked at early; then the rivers after it, on request, and stopped.
    await open({ id: "test-limp5" });
    await tap('.mw-side .tabs button:has-text("Turns")');
    await see(".runouts", "Everybody's equity");
    await tap('.run[aria-label^="2♠"]');
    ok(await see(".solving", "of the pot"), at("5 players: a card that is tapped is solved, with progress"));
    await p.waitForFunction(() => /\d+ s so far/.test(document.querySelector(".solving")?.innerText || ""));
    await tap('.solving button:has-text("Show it")');
    ok(await see(".mw-side", "too rough to grade"), at("5 players: cut short, it says how rough it is"));
    await tap('.mw-side .tabs button:has-text("Rivers")');
    await tap('.runouts .seg button:has-text("Strategy")');
    ok(await see(".runouts", "No river is solved"), at("5 players: no river yet"));
    await tap('.run-tools button:has-text("one of each kind")');
    ok(await see(".run-tools", "Solving [\\s\\S]*Stop"), at("5 players: rivers are solved on request"));
    ok(await see(".runouts", "could still gain about [\\d.]+% of the pot"), at("5 players: the first is there, with its error"));
    ok(await see(".runouts", "not settled itself"), at("5 players: and with the turn it stands on"));
    await fits("5 players rivers");
    if (await p.locator('.run-tools button:has-text("Stop")').count()) await tap('.run-tools button:has-text("Stop")');
    ok(await see(".run-tools", "Solve the other|Solve one|still missing"), at("5 players: and can be stopped"));

    /* the strip: more than one decision at a time on a phone */
    if (phone) {
      await p.evaluate(() => import("/js/app.js").then((m) => m.go("study", { mode: "preflop", line: ["f", "f", "f", "r2.5", "f", "r11", "c"] })));
      await p.waitForSelector(".st.now");
      await p.waitForTimeout(500);
      const seen = await p.evaluate(() => {
        const s = document.querySelector(".strip");
        s.scrollLeft = 0;
        return [...s.querySelectorAll(".st")].filter((e) => e.getBoundingClientRect().right <= innerWidth + 1).length;
      });
      ok(seen >= 3, at(`${seen} decisions side by side in the strip`));
      await fits("strip");
      await tap('.st:has(.st-head b:text-is("BTN")) .st-head');
      ok(await p.waitForFunction(() => document.querySelectorAll(".st.now .st-act").length > 1 && [...document.querySelectorAll(".st.now .st-act")].every((e) => e.getClientRects().length)).then(() => true, () => false), at("a decision that is opened shows all its options"));
    }
    ok(!errs.length, at("no errors") + (errs.length ? "\n" + errs.slice(0, 5).join("\n") : ""));
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
