// "Play the hand out" in a pot with a 3-bet, on a phone and a wide screen: the answer before the flop, the flop, and the words that it ends there.
// Every hand is made to be one of those chosen for such a flop (DEEP), or it would take about seven hands to see one.
//   URL=http://localhost:PORT/ [OUT=folder for pictures] node test/practice/whole-threebet.test.cjs
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const URL_ = process.env.URL || "http://localhost:8123/";
(async () => {
  let bad = 0;
  const ok = (what, f) => { try { f(); console.log("ok  ", what); } catch (e) { bad++; console.log("FAIL", what, e.message); } };
  const b = await chromium.launch();
  for (const [name, width, height, handSay] of [["phone", 390, 844, "end"], ["wide", 1280, 800, "now"]]) {
    const c = await b.newContext({ viewport: { width, height }, serviceWorkers: "block" });
    const p = await c.newPage();
    p.setDefaultTimeout(60000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route(/whole-hand\.js/, async (r) => {
      const a = await r.fetch();
      const body = (await a.text()).replace("DEEP = 0.15", "DEEP = 1");
      assert.ok(body.includes("DEEP = 1;"));
      await r.fulfill({ response: a, body });
    });
    await c.addInitScript((say) => {
      localStorage.setItem("pokeyAllSpots", "false");
      globalThis.pokeyThrees = "on"; // the answer to a 3-bet has no grade today and is not dealt (BLIND_THREES in trust.js); both sides stay tested
      if (!localStorage.getItem("pokey:meta:settings")) localStorage.setItem("pokey:meta:settings", JSON.stringify({ playOut: false, theme: "dark", handSay: say }));
    }, handSay);
    await p.goto(`${URL_}#practice`);
    await p.waitForSelector("#rail", { state: "attached" });
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { mode: "hand" })));
    const shot = (x) => process.env.OUT && p.screenshot({ path: `${process.env.OUT}/three-${name}-${x}.png` });
    const wideFor = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const seen = { flop: 0, two: 0, ended: 0, before: new Set(), reload: null, over: 0, words: "", early: 0 };
    const waits = () => p.waitForFunction(() => document.querySelector(".acts .act:not(:disabled)") || document.querySelector(".pr-next"));
    for (let hand = 0; hand < 24; hand++) {
      let street = 0;
      let raised = false;
      for (let k = 0; k < 10; k++) {
        await waits();
        await p.waitForTimeout(340);
        if (!(await p.locator(".acts .act").count())) {
          // With verdicts at once every answer has its "Continue"; at the end there is "Next hand".
          const text = await p.innerText(".pr-next");
          if (/Next hand/.test(text)) break;
          await p.locator(".pr-next").click();
          await p.waitForTimeout(120);
          continue;
        }
        const board = await p.evaluate(() => JSON.parse(localStorage.getItem("pokey:meta:practice-open"))?.q?.a?.b?.length || 0).catch(() => 0);
        const l = await p.locator(".acts .act").allInnerTexts();
        const at = (...r) => r.map((x) => l.findIndex((y) => x.test(y))).find((i) => i >= 0) ?? 0;
        if (board) {
          street++;
          if (street === 1) seen.flop++;
          if (street === 2) seen.two++;
          seen.over = Math.max(seen.over, await wideFor());
          if (seen.flop === 1 && street === 1) await shot("flop");
          if (!seen.reload && street === 1 && seen.flop > 1) {
            const was = await p.innerText(".pr-stage");
            await p.waitForTimeout(500);
            await p.reload();
            await p.waitForSelector("#rail", { state: "attached" });
            await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { mode: "hand", resume: true })));
            await p.waitForSelector(".acts .act");
            await p.waitForTimeout(340);
            const cards = (t) => t.replace(/\s+/g, " ");
            seen.reload = [cards(was), cards(await p.innerText(".pr-stage"))];
          }
        } else {
          seen.before.add(l.some((x) => /to 10\b/.test(x)) ? "3-bet" : raised ? "answer" : "open");
          if (raised && !seen.early++) await shot("before");
        }
        await p.locator(".acts .act").nth(board ? at(/^Check/, /^Call/) : raised ? at(/^Call/) : at(/^(Raise|3-bet).* 10\b/, /^Raise to 2/)).click();
        if (!board) raised = true;
        await p.waitForTimeout(150);
      }
      await p.waitForTimeout(250);
      const all = await p.innerText("main, #main, .pr-side, body");
      if (street && /ends on the flop/.test(all)) {
        if (!seen.ended++) {
          seen.words = all;
          await shot("end");
          if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/three-${name}-end-full.png`, fullPage: true });
        }
        seen.over = Math.max(seen.over, await wideFor());
      }
      await p.locator(".pr-next").click();
      await p.waitForTimeout(120);
    }
    console.log(name, { ...seen, words: undefined, reload: !!seen.reload });
    ok(`${name}: hands come to a flop after a 3-bet`, () => assert.ok(seen.flop >= 8));
    ok(`${name}: both sides, the 3-bet and the answer to one`, () => assert.ok(seen.before.has("3-bet") && seen.before.has("answer") && seen.before.has("open"), [...seen.before].join()));
    ok(`${name}: the end says that it ends on the flop`, () => assert.ok(seen.ended > 2));
    ok(`${name}: left on that flop and opened again it is the same hand`, () => assert.equal(seen.reload[1], seen.reload[0]));
    ok(`${name}: nothing wider than the screen`, () => assert.ok(seen.over <= 0, String(seen.over)));
    ok(`${name}: no errors`, () => assert.deepEqual(errors, []));
    await c.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})();
