// NODE_PATH=<playwright>/node_modules URL=... node strip.cjs   The hand above the chat, folded, on a phone: five cards of the board and
// a long pot stand beside each other, and on its side the phone still has room for the talk.
const { chromium } = require("playwright");
const { fakeClaude } = require("./fakes.js");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const P = (t) => t.match(/../g).map((c) => "23456789TJQKA".indexOf(c[0]) * 4 + "cdhs".indexOf(c[1]));
const hand = { n: 6, stacks: Array(6).fill(1250), sb: 1000, bb: 2000, cur: "$", live: true, shown: {}, notes: [], hero: 1, cards: P("Qh9h"), board: P("9c6d2sKhTs"), acts: ["f", "f", "f", "f", "c", "x", "x", "b1", "c", "x", "x", "b2", "r8", "f"] };
(async () => {
  const browser = await chromium.launch();
  for (const [w, h] of [[360, 740], [320, 640], [390, 844], [740, 360], [844, 390]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    await p.addInitScript(fakeClaude, {});
    await p.goto(url + "#home");
    await p.waitForSelector("#main .screen > :not([hidden])");
    await p.evaluate((x) => import("/js/tutor-played.js").then((m) => m.openPlayed(x)), hand);
    await p.waitForSelector(".hs-step");
    const on = p.locator(".hs [aria-label='Step forward']");
    while (await on.isEnabled()) await on.click();
    const r = await p.evaluate(() => {
      const box = (e) => e.getBoundingClientRect();
      const pot = box(document.querySelector(".hs-pot"));
      const cards = [...document.querySelectorAll(".hs-top .card")].map(box);
      const meets = (a, c) => a.left < c.right - 0.5 && c.left < a.right - 0.5 && a.top < c.bottom - 0.5 && c.top < a.bottom - 0.5;
      const steps = [...document.querySelectorAll(".hs-step button")].filter((e) => e.offsetWidth).map(box);
      return { n: cards.length, over: cards.some((c) => meets(pot, c)), out: pot.right > innerWidth, small: steps.some((x) => x.width < 44 || x.height < 44), talk: document.querySelector(".tlog").clientHeight, page: document.documentElement.scrollWidth <= innerWidth };
    });
    ok(r.n === 7 && !r.over && !r.out && r.page, `${w} px: seven cards and the pot, none on top of another`);
    ok(!r.small, `${w} px: the arrows are 44 px`);
    if (h < 500) ok(r.talk >= 70, `${w} by ${h}: ${r.talk} px are left for the talk`);
    if (h === 360) {
      // The talk gets half of the window, and everything to press is still there at its full size.
      const seen = await p.evaluate(() => {
        const box = (s) => [...document.querySelectorAll(s)].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect());
        const floor = Math.min(innerHeight, ...box("#rail").map((x) => x.top));
        const whole = (x) => x.height >= 44 && x.top >= 0 && x.bottom <= floor + 1 && x.left >= 0;
        const chips = box(".tchips .chip-btn");
        const room = document.querySelector(".tchips").getBoundingClientRect();
        const next = document.querySelector(".tform").getBoundingClientRect();
        return { chips: chips.length, first: chips[0]?.right <= room.right, over: room.right > next.left + 1 && room.bottom > next.top + 1 && room.top < next.bottom - 1, bad: [...chips, ...box(".tsend"), ...box(".tform textarea"), ...box(".thead .btn")].filter((x) => !whole(x)).length };
      });
      ok(r.talk >= 170, `${w} by ${h}: ${r.talk} px are left for the talk, about half of the window`);
      ok(seen.chips > 0 && seen.first && !seen.over && !seen.bad, `${w} by ${h}: ${seen.chips} choices, the box and the buttons are in sight and 44 px (${JSON.stringify(seen)})`);
    }
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/strip-${w}.png` });
    await ctx.close();
  }
  await browser.close();
  console.log(failed ? `${failed} failed` : "all good");
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
