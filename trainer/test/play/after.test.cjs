// NODE_PATH=<playwright>/node_modules URL=... [SHOTS=dir] node after.test.cjs   What a session taught, and a hand put aside for one played again.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, hh] of [[390, 844], [1280, 800]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: hh } })).newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    p.on("console", (m) => /error|warning/.test(m.type()) && !/Failed to load|was preloaded using/.test(m.text()) && errs.push(m.text()));
    p.setDefaultTimeout(60000);
    const shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/after-${w}-${n}.png` });
    await p.goto(url + "#play");
    await p.waitForSelector(".playsit");
    await p.selectOption(".playonly", "button");
    await p.locator(".playform .seg button", { hasText: /^Fast$/ }).click();
    await shot("lobby");
    await p.click(".playsit");
    const kept = () => p.evaluate(() => import("/js/store.js").then((m) => { const d = m.get("meta", "play"); return { s: d.stats, g: JSON.parse(d.g), late: m.all("sessions").some((x) => (x.hands || []).some((a) => a.s > 1 && /mistake|blunder/.test(a.g))) }; }));
    // Calls and limps with everything until three mistakes are known, then stops in the middle of a hand.
    for (let k = 0; k < 90; k++) {
      await p.waitForSelector(".playacts .act:not([disabled])");
      const s = await kept();
      if (s.s.mistakes > 2 && !s.g.over && (w < 1000 || s.late || k > 80)) break;
      const a = p.locator(".playacts .act:not([disabled])");
      const t = await a.allInnerTexts();
      const i = s.g.h.street ? t.findIndex((x) => /Check|Fold/.test(x)) : t.findIndex((x) => /Call|Check/.test(x));
      await a.nth(Math.max(0, i)).click({ timeout: 2000 }).catch(() => {});
      await p.waitForTimeout(120);
    }
    const was = await kept();
    await p.click(".playquit");
    const page = p.locator(".playsummary");
    await page.locator(".playcostly").first().waitFor();
    await page.locator(".playdrill").waitFor({ state: "attached" });
    // First the one mistake with its button, in view with the way out; the rest is closed rows.
    const at = (s) => page.locator(s).first().boundingBox();
    const [again, ends] = [await at(".playlead .playretry"), await at(".playends")];
    ok(again.y + again.height <= ends.y && ends.y + ends.height <= hh + 1, `${w}: the mistake, its button and the way out are in view without scrolling`);
    ok((await page.locator(".playcostly:visible").count()) === 1 && (await page.locator(".cf[open]").count()) === 0, `${w}: one mistake is shown, the others wait in rows`);
    for (const x of await page.locator(".cf:visible > summary").all()) await x.click();
    await p.waitForTimeout(1500);
    await shot("session");
    const text = await page.innerText();
    ok(/^What this session taught you/.test(text) && text.indexOf("How you played") < text.indexOf("The money"), `${w}: the play stands before and apart from the money`);
    const n = await page.locator(".playcostly .playretry").count();
    ok(n > 1 && n <= 3, `${w}: ${n} decisions to play again`);
    ok(/no habit|too often to be a slip/.test(text), `${w}: ${(await page.locator(".playdrill").innerText()).replace(/\n+/g, " ")}`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${w}: nothing sticks out`);
    // One after the flop, if there is one: its price can be held against the price of the same play in the replay.
    const late = page.locator(".playcostly", { hasText: /^(Turn|River)|(Turn|River): / });
    const one = (await late.count()) ? late.first() : page.locator(".playcostly").first();
    const costs = (await one.locator(".tag").innerText()).replace(/\n+/g, " ");
    await one.locator(".playretry").click();
    await p.waitForSelector(".playacts .act:not([disabled])");
    await shot("again");
    ok((await kept()).g.id === was.g.id, `${w}: the hand that was going on is the one that is saved`);
    for (let k = 0; k < 12 && !(await p.locator(".nexthand").count()); k++) {
      await p.locator(".playacts .act:not([disabled])", { hasText: /Fold|Check/ }).first().click({ timeout: 3000 }).catch(() => {});
      await p.waitForTimeout(700);
    }
    await shot("done");
    // The same play again has to get the same grade and about the same price: it is measured by the same ranges.
    await p.waitForFunction(() => !/still working/.test(document.querySelector(".playsay")?.innerText || document.body.innerText), null, { timeout: 60000 }).catch(() => {});
    const [, now1, g1, was1, g2] = (await p.innerText("body")).match(/Now: ([^,.]*[\d.]*[^,]*), ([^.]+)\.\s*Before: (.*?), ([^.]+)\. Not counted/) || [];
    console.log("     ", w, "before", was1, g2, "now", now1, g1, "|", costs, "|", (await p.innerText(".playover")).replace(/\n+/g, " "));
    ok(now1 && (now1 !== was1 || g1 === g2), `${w}: the same play gets the same grade`);
    const [a, b1] = [costs, await p.innerText(".playover")].map((t) => parseFloat(t.match(/[\u2212-]([\d.]+)/)?.[1]));
    if (now1 === was1 && a && b1) ok(Math.abs(a - b1) < 0.1 + 0.25 * Math.max(a, b1), `${w}: and about the same price (${a}, ${b1})`);
    else console.log("      no price to compare");
    ok((await p.innerText(".nexthand")).trim() === "Back to the session", `${w}: it leads back to the session`);
    await p.click(".nexthand");
    await page.locator(".btn", { hasText: "Keep playing" }).click();
    await p.waitForSelector(".playacts .act:not([disabled])");
    const now = await kept();
    ok(now.g.id === was.g.id && now.g.h.log.length === was.g.h.log.length && now.s.hands === was.s.hands && now.s.won === was.s.won, `${w}: then the hand goes on where it stood, and nothing was counted`);
    ok(!errs.length, `${w}: no errors ${errs[0]?.slice(0, 300) || ""}`);
    await p.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
