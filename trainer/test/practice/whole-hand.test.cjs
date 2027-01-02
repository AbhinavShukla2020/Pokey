// "Play the hand out" in the browser: nothing is told before a hand is over, and a player who always checks hears of it at the end of one, in sight.
//   URL=http://localhost:PORT/ [OUT=folder for pictures] node test/practice/whole-hand.test.cjs     (turns and rivers are solved: a few minutes)
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const URL_ = process.env.URL || "http://localhost:8123/";
const HANDS = 90; // checking was named after 40 hands when it was counted
(async () => {
  let bad = 0;
  const ok = (what, f) => { try { f(); console.log("ok  ", what); } catch (e) { bad++; console.log("FAIL", what, e.message); } };
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await c.newPage();
  p.setDefaultTimeout(90000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await c.addInitScript(() => localStorage.setItem("pokey:meta:settings", localStorage.getItem("pokey:meta:settings") || JSON.stringify({ playOut: false, theme: "dark" })));
  await p.goto(`${URL_}#practice`);
  await p.waitForSelector("#rail");
  await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { mode: "hand" })));
  const leaks = [];
  let lean = null;
  let stopped = null;
  let hands = 0;
  for (; hands < HANDS && !(lean && stopped); hands++) {
    let bar = null;
    let side = null;
    for (let k = 0; k < 14; k++) {
      await p.waitForFunction(() => document.querySelector(".acts .act") || document.querySelector(".pr-next"));
      if (await p.locator(".pr-next").count()) break;
      const now = await p.innerText(".pr-stats");
      const figures = now.replace(/^\d+ hands?/, "");
      if (bar !== null && figures !== bar) leaks.push(`${bar} -> ${figures}`);
      bar = figures;
      // The score and the marks that a wide screen shows beside the table (they are there, unseen, on a phone too).
      const run = await p.evaluate(() => [document.querySelector(".pr-run p")?.textContent, document.querySelector(".pr-marks")?.innerHTML].join(" "));
      if (side !== null && run !== side) leaks.push(`beside the table: ${side} -> ${run}`);
      side = run;
      if (await p.locator(".pr-fb .pr-grade").count()) leaks.push("a verdict before the end");
      await p.waitForTimeout(320); // the second half of a double tap does nothing
      const acts = await p.locator(".acts .act").allInnerTexts();
      const first = (...l) => l.map((r) => acts.findIndex((x) => r.test(x))).find((i) => i >= 0) ?? 0;
      await p.locator(".acts .act").nth(k ? first(/^Check/, /^Fold/) : first(/^Raise to 2/, /^Call/)).click();
      await p.waitForTimeout(80);
    }
    await p.waitForTimeout(300);
    const box = p.locator(".pr-lean");
    if (!lean && (await box.count())) {
      lean = { text: await box.innerText(), at: await box.boundingBox(), dock: await p.locator(".pr-next").boundingBox(), hands: hands + 1 };
      if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/lean.png` });
    }
    if (!stopped && /stops here/.test(await p.innerText(".pr-stage .pr-spot"))) {
      stopped = await p.innerText(".pr-side");
      if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/stops.png`, fullPage: true });
    }
    await p.locator(".pr-next").click();
    await p.waitForTimeout(80);
  }
  // Left on the flop and opened again: the same hand, still without a word, and at its end the answer before the flop is told too.
  let came = null;
  for (let go = 0; go < 25 && !came; go++) {
    await p.waitForSelector(".acts .act");
    await p.waitForTimeout(320);
    const acts = await p.locator(".acts .act").allInnerTexts();
    await p.locator(".acts .act").nth(Math.max(0, acts.findIndex((x) => /^(Raise to 2|Call)/.test(x)))).click();
    await p.waitForTimeout(80);
    await p.waitForFunction(() => document.querySelector(".acts .act") || document.querySelector(".pr-next"));
    if (await p.locator(".pr-next").count()) { await p.locator(".pr-next").click(); await p.waitForTimeout(80); continue; }
    const was = await p.innerText(".pr-stats");
    await p.waitForTimeout(800);
    await p.reload();
    await p.waitForSelector("#rail", { state: "attached" });
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { mode: "hand", resume: true })));
    await p.waitForSelector(".acts .act");
    came = { was, now: await p.innerText(".pr-stats") };
    for (let k = 0; k < 12 && !(await p.locator(".pr-next").count()); k++) {
      await p.waitForTimeout(320);
      const l = await p.locator(".acts .act").allInnerTexts();
      await p.locator(".acts .act").nth(Math.max(0, l.findIndex((x) => /^(Check|Fold)/.test(x)))).click();
      await p.waitForTimeout(80);
      await p.waitForFunction(() => document.querySelector(".acts .act") || document.querySelector(".pr-next"));
    }
    came.rows = await p.locator(".pr-review .pr-list button").count();
    came.after = await p.evaluate(() => import("/js/store.js").then((s) => s.get("meta", "practice-open").q));
  }
  // On Hard, always betting: when the hand has gone on with another play than the player's own, that is still said after a reload, and the end has no result.
  await p.evaluate(() => import("/js/settings.js").then((s) => s.setSetting("hardness", "hard")));
  let went = null;
  for (let go = 0; go < 40 && !went; go++) {
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { mode: "hand" })));
    for (let k = 0; k < 14; k++) {
      await p.waitForFunction(() => document.querySelector(".acts .act") || document.querySelector(".pr-next"));
      if (await p.locator(".pr-next").count()) break;
      await p.waitForTimeout(320);
      const note = (await p.locator(".pr-went").count()) ? await p.innerText(".pr-went") : "";
      if (!went && /went on/.test(note)) {
        await p.waitForTimeout(500);
        await p.reload();
        await p.waitForSelector("#rail", { state: "attached" });
        await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { mode: "hand", resume: true })));
        await p.waitForSelector(".acts .act");
        went = { note, after: (await p.locator(".pr-went").count()) ? await p.innerText(".pr-went") : "" };
        await p.waitForTimeout(320);
      }
      const l = await p.locator(".acts .act").allInnerTexts();
      const at = (...r) => r.map((x) => l.findIndex((y) => x.test(y))).find((i) => i >= 0) ?? 0;
      await p.locator(".acts .act").nth(went ? at(/^Check/, /^Call/) : k ? at(/^Bet/, /^Raise/, /^Call/) : at(/^Raise to 2/, /^Call/)).click();
      await p.waitForTimeout(80);
    }
    await p.waitForTimeout(300);
    if (went) went.end = [await p.innerText(".pr-stage .pr-spot"), await p.innerText(".pr-side")].join(" ");
  }
  ok("a hand that went on with another play says the same after a reload", () => assert.ok(went && went.after === went.note, JSON.stringify(went)));
  ok("and its end tells no result, and why", () => { assert.match(went?.end || "", /No result|stops here/); assert.ok(went.end.includes(went.note.trim()) || /stops here/.test(went.end), JSON.stringify(went)); });
  ok("a hand left on the flop comes back with the same figures", () => assert.equal(came?.now, came?.was));
  ok("and its end tells the answers from before, too", () => assert.ok(came?.rows > 1, JSON.stringify(came)));
  ok("a hand that is over is not asked again", () => assert.equal(came?.after, null));
  ok("nothing is told before the hand is over", () => assert.deepEqual(leaks, []));
  ok(`always checking is said at the end of a hand (${lean?.hands})`, () => assert.match(lean?.text || "", /check/i));
  ok("and its first line is in sight on a phone", () => assert.ok(lean && lean.at.y >= 0 && lean.at.y + 40 < lean.dock.y, JSON.stringify(lean)));
  const reasons = await p.evaluate(async () => Object.values((await import("/js/whole-hand.js")).OFF)); // every reason the page knows, by its own words
  if (stopped) ok("a hand that stops says why in words", () => assert.ok(/Why it stops here: \S/.test(stopped) && reasons.some((r) => stopped.includes(r)), stopped));
  else console.log("note no hand stopped in", hands);
  ok("no errors", () => assert.deepEqual(errors, []));
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
