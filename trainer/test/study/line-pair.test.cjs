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
    await has('.wk-more .tabs button:has-text("More")', 90000);
    await p.click('.wk-more .tabs button:has-text("More")');
    await tap('[data-fold="line"] summary');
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
    // Traps: nothing is solved behind somebody who stopped or left.
    const busy = () => p.evaluate(() => import("/js/engine.js").then((m) => m.solving()));
    const quiet = async (ms = 9000) => { for (let t = 0; t < ms; t += 300) { if (await busy()) return false; await p.waitForTimeout(300); } return true; };
    const starts = async () => { for (let t = 0; t < 600; t++) { if (await busy()) return true; await p.waitForTimeout(50); } return false; };
    const pair = (turn, river) => ({ mode: "flops", id: "btn-bb-Kh8s7s", lines: [river ? [0, 0, turn, 0, 0, river] : [0, 0, turn]] });
    await go(pair("3d", "Jd")); // a river after a turn that is not solved: up to four solves in a row
    ok(await starts(), at("a river of two new turns is being solved"));
    await tap(".lp .solving .btn");
    ok(await has('.lp h3:text("Stopped")', 5000), at("Stop says so"));
    ok(await quiet(), at("and no solve goes on or begins after Stop"));
    await tap('.lp .btn.main:has-text("Compare again")');
    ok(await starts(), at("Compare again begins again"));
    await go({ mode: "preflop" });
    ok(await quiet(), at("leaving the page while it solves stops it for good"));
    await go(pair("3d", "Jd"));
    ok(await has(".lp .fp-says li", 240000), at("the river comparison is shown"));
    ok((await p.locator(".lp-board .card").count()) === 5 && /on the river/.test(await text(".lp-board")), at("on five cards"));
    ok(await wide(), at("the river fits"));
    await shot("river");
    await tap('.lp .fp-two [data-side="1"] .btn');
    ok((await has("dialog .lp-pick h3")) && (await p.locator("dialog .lp-pick h3").allInnerTexts()).join() === "Another flop,Another turn", at("flop or turn can be another one"));
    await tap("dialog .lp-way:not([disabled]):last-of-type");
    await p.waitForTimeout(150);
    if (await p.locator("dialog[open]").count()) await p.keyboard.press("Escape");
    ok(await quiet(3000) || (await p.locator(".lp .solving").count()) > 0, at("closing the list stops its solve"));
    // A way the solver hardly takes, typed or kept from before.
    const rare = await p.evaluate(async () => {
      const { openFlop, libraryIndex } = await import("/js/tree.js");
      for (const x of await libraryIndex()) {
        const t = await openFlop(x.id);
        const v = await t.node([]);
        if (v.player !== 0 || !(v.mix[0] > 0.9)) continue;
        const w = await t.node([0]);
        const i = w.acts.findIndex((a, j) => a.t === "b" && w.mix[j] > 0.002 && w.mix[j] < 0.03 && t.has([0, j]));
        if (i < 0 || w.mix[0] < 0.2) continue;
        const u = await t.node([0, i]);
        const c = u.acts.findIndex((a) => a.t === "c");
        if (u.mix[c] > 0.1) return { mode: "flops", id: x.id, lines: [[0, 0, "2d"], [0, i, c, "2d"]].map((l) => l.map((s) => (s === "2d" && /2d/.test(x.id) ? "3c" : s))) };
      }
      return null;
    });
    ok(rare, at("a rare bet is found"));
    await go(rare);
    ok(await has(".lp .fp-none") && /hardly ever gets to this decision/.test(await text(".lp .fp-none")) && !(await p.locator(".lp .grid13, .lp .fp-says, .lp .fp-kinds").count()), at("a rare line is named and nothing is compared"));
    ok((await p.locator(".lp .fp-two .stack").count()) <= 1, at("and has no figure"));
    await shot("rare");
    await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("theme", "light")));
    await go({ mode: "flops", id: "btn-bb-Kh8s7s", lines: [[0, 0, "2c"]] });
    await has(".lp .fp-says li");
    await tap(".lp .grid13 button.differs");
    const contrast = await p.evaluate(() => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const back = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c.startsWith("rgb(")) return c; } return "rgb(255, 255, 255)"; };
      return [...document.querySelectorAll('.lp-on .btn, .lp .fp-name b, .lp .fp-says p, .lp-hand, .lp .fp-kname b, .lp p.soft')].filter((e) => e.getClientRects().length && getComputedStyle(e).color.startsWith("rgb(")).map((e) => { const [x, y] = [lum(getComputedStyle(e).color), lum(back(e))].sort((m, n) => n - m); return [(x + 0.05) / (y + 0.05), e.className || e.tagName]; }).sort((m, n) => m[0] - n[0])[0];
    });
    ok(contrast[0] >= 4.5, at(`light: every text can be read (${contrast})`));
    await shot("light");
    ok(!errs.length, at("no errors " + errs.slice(0, 2).join(" | ")));
    await c.close();
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : "all fine");
  process.exit(failed ? 1 : 0);
})();
