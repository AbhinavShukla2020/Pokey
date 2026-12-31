// NODE_PATH=<playwright>/node_modules URL=... [SHOTS=dir] node card-step.test.cjs   Study: the turn or river one card higher or lower, with the buttons and the keys.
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
    p.setDefaultTimeout(90000);
    p.on("pageerror", (e) => ok(false, at(e.stack)));
    const shot = (n) => shots && p.waitForTimeout(500).then(() => p.screenshot({ path: `${shots}/${w}-card-${n}.png` }));
    const up = '.st-by[data-by="1"]', down = '.st-by[data-by="-1"]';
    const says = () => p.locator(".card-says").innerText();
    const told = (t) => p.waitForFunction((x) => { const e = document.querySelector(".card-says"); return e && !e.hidden && e.innerText.startsWith(x); }, t).catch(async (e) => {
      console.log(`FAIL waited for "${t}": ` + JSON.stringify(await p.evaluate(() => ({ hidden: document.querySelector(".card-says")?.hidden, says: document.querySelector(".card-says")?.innerText, line: document.querySelector(".wk-line")?.innerText, toast: document.querySelector(".toast")?.innerText }))));
      throw e;
    });
    await p.goto(url + "#study");
    await p.waitForSelector(".sf-flops button");
    const k = await p.evaluate(async () => { const [a, c] = await Promise.all([import("/js/app.js"), import("/js/cards.js")]); const k = c.classFrom("ATs"); a.go("study", { mode: "flops", id: "btn-bb-Qs7h4h", steps: [0, 0, "9c", 0], k }); return k; });
    await p.waitForSelector(up);
    await p.waitForFunction(() => document.querySelector(".wk-acts .tile"));
    ok(await p.locator(".card-says").isHidden(), at("nothing is said before a step"));
    const s = await p.locator(up).boundingBox();
    ok(s.width >= 44 && s.height >= 44, at("the button is large enough for a finger"));
    await p.click(up);
    ok(await p.evaluate(() => !!document.querySelector(".wk-acts .tile") && !document.querySelector(".solving")), at("the old picture stays while the next card is solved"));
    await told("10♣ instead of 9♣");
    ok(/ATs is /.test(await says()), at("the hand that was looked at is told about"));
    ok(await p.locator(`.board13 [data-k="${k}"][aria-pressed=true], .board13 [data-k="${k}"].on, .board13 [data-k="${k}"].picked`).count() > 0 || /ATs/.test(await p.locator(".wk-say").first().innerText()), at("and it is still picked"));
    await p.locator(".card-says").scrollIntoViewIfNeeded();
    await shot("turn");
    await p.keyboard.press("-");
    await told("9♣ instead of 10♣");
    ok(true, at("the key goes back down"));
    // Two at once: only the last one counts, and it is measured against what was on the screen.
    await p.keyboard.press("+");
    await p.keyboard.press("+");
    await told("J♣ instead of"); // of the 9, or of the 10 where that was quick enough to be on the screen
    ok(true, at("a further step takes the place of the waiting one"));
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("study", { mode: "flops", id: "btn-bb-Qs7h4h", steps: [0, 0, "9c", 0, 0, "Kd", 0] })));
    await p.waitForSelector(`.wk-acts .tile`);
    await p.click(up);
    await told("A♦ instead of K♦");
    ok(await p.locator(up).isDisabled(), at("the ace is the end"));
    ok(await p.locator(".st-by").count() === 2, at("only the card of this street has the buttons"));
    await p.locator(".card-says").scrollIntoViewIfNeeded();
    await shot("river");
    // A phone has no room for it in the bar: there it is under the bookmark.
    if (await p.locator(".toolbar .undo").isVisible()) await p.locator(".toolbar .undo").click();
    else await p.locator(".toolbar .keep").click(), await p.locator("dialog[open] button", { hasText: /^Undo$/ }).click();
    await p.waitForFunction(() => document.querySelector(".card-says")?.hidden);
    await p.waitForFunction(() => !document.querySelector('.st-by[data-by="1"]')?.disabled);
    ok(await p.locator(down).isEnabled(), at("undo goes back to the card before"));
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
