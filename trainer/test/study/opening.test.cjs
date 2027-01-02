// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ [PICS=folder] node opening.test.cjs
// "Opening hands on one page": how it is reached, how it reads on a phone and a computer, the quiz, and the printed page.
const { chromium } = require("playwright");
const fs = require("fs");
const url = process.env.URL || "http://localhost:8123/";
const pics = process.env.PICS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[360, 640], [390, 844], [1280, 800]]) {
    const at = (n) => `${n} at ${w}`;
    const phone = w < 700;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
    await ctx.addInitScript(() => (window.pokeyAllSpots = false));
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const pic = (n) => pics && p.screenshot({ path: `${pics}/opening-${n}-${w}.png`, fullPage: true });
    await p.goto(url + "#home");
    await p.evaluate(async () => (await import("/js/store.js")).put("meta", "settings", { game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 4 }));
    await p.evaluate(() => (location.hash = "more"));
    if (phone) await p.click(".mo-tile:visible:has-text('Calculators and charts')");
    await p.click(".mo-tile:visible:has-text('Opening hands on one page')");
    await p.waitForSelector(".op-seat .grid13 >> visible=true");
    await p.evaluate(() => document.fonts?.ready);
    ok((await p.locator(".op-seat:visible").count()) === (phone ? 1 : 4), at(phone ? "one seat at a time" : "all four seats together"));
    ok(/Raise to \$5 \(2\.5 bb\) or fold/.test(await p.innerText(".op-top")), at("what to do, in the player's money"));
    const notes = await p.innerText(".op-notes");
    ok(/Chart: TSolver[^]*no answer for tables where 4 to 5 bb \(\$8 to \$10\) is usual/.test(notes) && /UTG and UTG1[^]*tighter than the lojack[^]*Study shows TSolver.s chart, ungraded/.test(notes), at("what it assumes, and what it does not have"));
    const small = await p.evaluate(() => [...document.querySelectorAll(".op *")].filter((e) => e.offsetParent && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).map((e) => e.className + e.textContent.slice(0, 20)));
    ok(!small.length, at("no text under 13 px ") + small.slice(0, 3));
    const over = await p.evaluate(() => [document.documentElement.scrollWidth > innerWidth, [...document.querySelectorAll(".op-seat .grid13 button")].filter((e) => e.offsetParent && e.querySelector("b").scrollWidth > e.clientWidth).length]);
    ok(!over[0] && !over[1], at(`nothing is too wide ${over}`));
    await pic("lj");
    // The chart and the list say the same.
    const said = await p.evaluate(() => {
      const s = document.querySelector(".op-seat"), btn = [...document.querySelectorAll(".op-seat")].find((e) => e.ariaLabel === "BTN"); // by TSolver's chart no hand is close or unsure: it raises, folds, or does both
      return { grey: btn.querySelectorAll('.grid13 [aria-label$=": either way"]').length, a5: s.querySelector('[aria-label^="A5s"]').ariaLabel, dots: s.querySelectorAll('.grid13 [aria-label$=", close"]').length, unsure: !!s.querySelector(".op-unsure"), raise: s.querySelector(".op-raise p").innerText, even: btn.querySelector(".op-even p").textContent };
    });
    ok(said.grey > 4 && !said.dots && !said.unsure && /: raise$/.test(said.a5) && said.raise.length > 10 && said.even.length > 10, at(`lists and chart: ${said.raise}`));
    if (phone) {
      const first = await p.evaluate(() => { const r = [...document.querySelectorAll(".op-seat.now .op-raise, .op-seat.now .op-even")].at(-1).getBoundingClientRect(), n = document.querySelector("#rail").getBoundingClientRect(); return [r.bottom, n.top]; });
      if (h > 700) ok(first[0] <= first[1], at(`both lists are on the first screen (${first.map(Math.round)})`));
      await p.click(".op-pick button:has-text('BTN')");
      ok((await p.locator(".op-seat:visible").getAttribute("aria-label")) === "BTN", at("another seat by a tap"));
      await pic("btn");
    } else {
      await p.emulateMedia({ media: "print" });
      const colours = await p.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector(".op-raise p")).color, document.querySelector("#rail").offsetParent === null, document.querySelectorAll(".op-seat").length]);
      ok(colours[0] === "rgb(255, 255, 255)" && colours[1] === "rgb(0, 0, 0)" && colours[2], at(`printed black on white, without the app around it: ${colours}`));
      for (const format of ["A4", "Letter"]) {
        const pdf = await p.pdf({ format, printBackground: false, preferCSSPageSize: false });
        const n = (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
        ok(n === 1, at(`one page of ${format} (${n})`));
        if (pics) fs.writeFileSync(`${pics}/opening-${format}.pdf`, pdf);
      }
      await p.emulateMedia({ media: "screen" });
    }
    await p.click(".op-seat:visible .op-words .btn");
    const dealt = await p.waitForSelector(".pr-dock .act", { timeout: 60000 }).then(() => true, () => false);
    ok(dealt && /first in/.test(await p.innerText(".pr")), at("the quiz deals that seat"));
    // From Study, and back to where it was opened.
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("study", { mode: "preflop", players: 8, stack: 100, line: ["f", "f", "f", "f"] })));
    await p.click("button:has-text('Opening hands on one page')");
    await p.waitForSelector(".op-seat .grid13 >> visible=true");
    if (phone) ok((await p.locator(".op-seat:visible").getAttribute("aria-label")) === "CO", at("from Study it opens at that seat"));
    await p.click(".op .back");
    ok(await p.waitForSelector(".study .grid13").then(() => true, () => false), at("and back to Study"));
    ok(!errs.length, at("no errors ") + errs.join("\n"));
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : "all passed");
  process.exit(failed ? 1 : 0);
})();
