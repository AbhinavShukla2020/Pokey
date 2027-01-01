// "Same hand, bigger bet" and the line about the turn, in the page on a phone and on a computer. SHOTS=folder keeps pictures.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const URL = process.env.URL || process.env.APP;
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  for (const [name, viewport] of [["phone", { width: 390, height: 844 }], ["desk", { width: 1280, height: 800 }]]) {
    const ok = (what, fn) => Promise.resolve().then(fn).then(() => console.log("ok  ", name, what), (e) => (bad++, console.log("FAIL", name, what, e.message.split("\n")[0])));
    const ctx = await b.newContext({ viewport, reducedMotion: "reduce", serviceWorkers: "block" });
    await ctx.addInitScript(() => { window.pokeyAllSpots = false; });
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/bet-${name}-${n}.png`, fullPage: true });
    await p.goto(URL + "#practice");
    await p.waitForSelector(".pr-endless");
    await p.evaluate(async () => { const m = await import("/js/settings.js"); for (const [k, v] of [["playOut", false], ["playOn", false]]) m.setSetting(k, v); (await import("/js/chooser.js")).lookAt("face"); (await import("/js/app.js")).go("practice"); });
    await ok("the drill stands with Facing a bet", async () => assert.ok(await p.getByText("Same hand, bigger bet").first().isVisible()));
    await p.evaluate(async () => (await import("/js/app.js")).go("practice", { drill: "bet-pairs" }));
    const act = async (n) => { await p.waitForSelector(".act"); await p.waitForTimeout(450); await p.locator(".act").nth(n).click(); await p.waitForSelector(".pr-next"); };
    const next = async () => { await p.keyboard.press("Space"); await p.waitForFunction(() => !document.querySelector(".pr-next") || document.querySelector(".pr-review")); };
    let told = "";
    for (let k = 0; k < 6 && (k < 2 || !told); k++) {
      await act(1);
      await p.waitForTimeout(900);
      if (!told && (await p.locator(".pr-turn:visible").count())) (told = await p.innerText(".pr-turn")), await shot("turn");
      if (!(k % 2)) {
        if (!k) await ok("the first bet says nothing of a second", async () => assert.equal(await p.locator(".pr-pair, .pr-same").count(), 0));
        await next();
        await p.waitForSelector(".pr-same");
        if (!k) {
          await ok("the second says that only the size is new", async () => assert.match(await p.innerText(".pr-same"), /same flop\. Last time the bet was .* now it is /));
          await shot("asked");
        }
        continue;
      }
      if (k === 1) {
        await ok("both bets stand side by side, the small one first, with the reason and one rule", async () => {
          const l = await p.locator(".pr-pair .pr-against").allInnerTexts();
          assert.equal(l.length, 2);
          const [x, y] = l.map((t) => parseFloat(t.replace(/[^\d.]/g, "")));
          assert.ok(x < y, l.join());
          assert.ok((await p.innerText(".pr-pairrule")).length > 20);
        });
        await shot("answer");
      }
      if (k < 5) await next();
    }
    await ok("a hand that goes on hears about the turn", () => assert.match(told, /^On the turn: .{8,}\.$/));

    await ok("nothing is wider than the screen", async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)));
    await ok("no errors in the page", () => assert.deepEqual(errors, []));
    await ctx.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
