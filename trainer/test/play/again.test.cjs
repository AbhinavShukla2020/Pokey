// NODE_PATH=<playwright>/node_modules URL=... node again.test.cjs   A hand played again from the decision that went wrong, the sizes of a stored flop, and the fast table.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  p.on("console", (m) => m.type() === "error" && !/Failed to load/.test(m.text()) && errs.push(m.text()));
  p.setDefaultTimeout(60000);
  await p.goto(url + "#play");
  await p.waitForSelector(".playsit");
  await p.selectOption(".playonly", "button");
  await p.locator(".playform .seg button", { hasText: /^Fast$/ }).click();
  await p.click(".playsit");
  const kept = () => p.evaluate(() => import("/js/store.js").then((m) => { const d = m.get("meta", "play"); return { hands: d.stats.hands, graded: d.stats.graded, won: d.stats.won, run: d.run.length, text: JSON.stringify(m.all("sessions")), g: JSON.parse(d.g) }; }));
  const ready = () => p.waitForSelector(".playacts .act:not([disabled])");
  const mine = () => p.$$eval(".playstage .mine .card, .playstage .hero .card", (l) => l.map((c) => c.textContent).join(" "));

  // Limping on the button is never right for the solver: a mistake that is always at hand.
  let done = false;
  let flop = false;
  for (let k = 0; k < 40 && !(done && flop); k++) {
    await p.waitForSelector(".playacts .act:not([disabled]), .nexthand");
    if (await p.locator(".nexthand").count()) {
      if (!done) {
        // Hold the hand: the review stops the clock.
        await p.evaluate(() => document.querySelector(".lookhand")?.click()); // in the page: a fast table deals on within a second
        const again = p.locator(".playretry");
        await again.waitFor({ timeout: 9000 }).catch(() => {});
        if (await again.count()) {
          await p.waitForTimeout(800);
          const [was, cards] = [await kept(), await mine()];
          await again.click();
          await ready();
          const now = await kept();
          ok(cards && (await mine()) === cards, `the same cards are dealt (${cards})`);
          ok(now.g.h.toAct === now.g.hero && now.g.h.log.length === now.g.retry.at, "it goes on at the decision that went wrong");
          await p.locator(".playacts .act", { hasText: "Fold" }).click();
          const next = p.locator(".playdock .btn.main", { hasText: "Next hand" });
          await p.waitForFunction(() => /^Now: Fold/.test(document.querySelector(".playsay")?.innerText || "") || /Now: Fold/.test(document.body.innerText), null, { timeout: 30000 });
          ok(/Before: \w+/.test(await p.innerText("body")), "before and now are told");
          await p.waitForTimeout(1500);
          const then = await kept();
          // Late answers for the hand before may still come in, so the replay is told by its own id.
          ok(["hands", "won", "run"].every((x) => then[x] === was[x]) && was.text.includes(was.g.id) && !then.text.includes(now.g.id), `nothing of it is counted (${JSON.stringify([was, then].map((x) => [x.hands, x.won, x.run]))})`);
          await p.reload();
          await p.waitForSelector(".nexthand, .playacts .act:not([disabled])");
          ok((await kept()).hands === was.hands, "nor after a reload");
          done = true;
          await next.first().click().catch(() => {});
        } else await p.locator(".playreview .btn.main").click({ timeout: 2000 }).catch(() => {});
        continue;
      }
      await p.locator(".nexthand").click({ timeout: 2000 }).catch(() => {});
      continue;
    }
    const s = await kept();
    if (s.g.h.street === 1 && !flop && /^(f )*r( f)* c( f)*$/.test(s.g.h.log.filter((e) => !e.street).map((e) => e.t).join(" "))) { // limped pots are not stored
      const t = await p.$$eval(".playsizes button", (l) => l.map((x) => x.textContent));
      if (s.g.h.cur === 0 && t.length > 2) ok(t.join() === "33%,75%,130%,All-in", "a stored flop offers its own sizes: " + t + " after " + s.g.h.log.map((e) => e.t + (e.t === "r" ? e.to / 100 : "")).join(" ")), (flop = true);
    }
    const acts = p.locator(".playacts .act:not([disabled])");
    const w = await acts.allInnerTexts();
    const limp = !done && !s.g.h.street && !s.g.h.raises;
    const i = s.g.h.street ? w.findIndex((x) => /Check|Fold/.test(x)) : limp ? w.findIndex((x) => /Call/.test(x)) : s.g.h.raises ? w.findIndex((x) => /Call/.test(x)) : w.length - 1;
    await acts.nth(Math.max(0, i)).click({ timeout: 2000 }).catch(() => {});
    await p.waitForTimeout(80);
  }
  ok(done, "a hand was played again");
  ok(flop, "a stored flop was seen");
  // Fast: a fold is followed by the next decision at once, whatever "Fold and on" says.
  for (let k = 0; k < 6; k++) {
    await p.waitForSelector(".playacts .act:not([disabled]), .nexthand");
    if (await p.locator(".nexthand").count()) { await p.locator(".nexthand").click({ timeout: 2000 }).catch(() => {}); continue; }
    const f = p.locator(".playacts .act:not([disabled])", { hasText: "Fold" });
    if (!(await f.count())) { await p.locator(".playacts .act", { hasText: "Check" }).click({ timeout: 2000 }).catch(() => {}); continue; }
    const no = (await kept()).hands;
    const t0 = Date.now();
    await f.click();
    await p.waitForFunction((n) => import("/js/store.js").then((m) => m.get("meta", "play").stats.hands > n), no);
    await ready();
    ok((await p.locator(".nexthand").count()) === 0, `a fold leads to the next hand (${Date.now() - t0} ms)`);
    ok((await p.evaluate(() => document.querySelector(".playstage").getAnimations({ subtree: true }).length)) === 0, "and nothing moves");
    break;
  }
  ok(!errs.length, "no errors" + (errs.length ? ": " + errs[0].slice(0, 300) : ""));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
