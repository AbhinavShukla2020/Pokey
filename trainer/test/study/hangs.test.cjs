// A file that never answers: turn cards, the next card, rivers, a flop and the daily challenge give up after the same time (js/files.js), say so, and open with "Try again".
//   URL=http://localhost:PORT/ NODE_PATH=<playwright>/node_modules node trainer/test/study/hangs.test.cjs
const playwright = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let bad = 0;
const ok = (x, t) => { if (!x) bad++; console.log(x ? "ok  " : "FAIL", t); };

(async () => {
  for (const kind of ["chromium", "webkit"]) {
    const b = await playwright[kind].launch();
    const start = async (wait) => {
      const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" })).newPage();
      p.setDefaultTimeout(45000);
      p.on("pageerror", (e) => ok(false, `${kind}: ${e.message}`));
      if (wait) await p.addInitScript((w) => (window.pokeyLong = w), wait);
      await p.goto(url);
      await p.waitForSelector("nav");
      return p;
    };
    const go = (p, name, opt) => p.evaluate(([n, o]) => import("/js/app.js").then((m) => m.go(n, o)), [name, opt]);
    const p = await start(1500);
    const flop = await p.evaluate(async () => `btn-bb-${(await (await import("/js/next-card.js")).listed()).pots["btn-bb"][2]}`);
    for (const [what, file, screen, opt, there] of [
      ["turn cards", "**/data/turns/btn-bb.json", "study", { mode: "flops", turns: true, match: "btn-bb" }, ".tr-row"],
      ["the next card", "**/data/next/btn-bb-*.json", "study", { mode: "flops", next: flop }, ".nc-card"],
      ["river cards", "**/data/rivers.json", "study", { mode: "flops", rivers: true, match: "btn-bb" }, ".hr-row"],
      ["a flop", "**/data/flops/btn-bb-*.bin", "study", { mode: "flops", id: "btn-bb-3s2s2h" }, "#main >> text=/^Check/"],
      ["the daily challenge", "**/data/day/2*.json", "practice", { mode: "daily10" }, "text=/^Play (the ten|\\d+) hands?$/"],
    ]) try {
      await p.route(file, () => {}); // nobody ever answers
      const at = Date.now();
      await go(p, screen, opt);
      const again = p.locator("#main").getByRole("button", { name: "Try again" });
      await again.waitFor();
      const s = (Date.now() - at) / 1000;
      const text = (await p.innerText("#main")).replace(/\s+/g, " ");
      ok(s > 1.2 && s < 6 && /connection/i.test(text) && !/abort|timed out|signal/i.test(text), `${kind}: ${what} gives up after ${s.toFixed(1)} s: ${/[^.?!]*connection[^.]*\./i.exec(text)?.[0].trim()}`);
      await p.unroute(file);
      await again.click();
      await p.locator(there).first().waitFor({ timeout: 15000 });
      ok(true, `${kind}: ${what} opens with Try again`);
    } catch (e) {
      ok(false, `${kind}: ${what}: ${String(e).slice(0, 200)} ${(await p.innerText("#main")).replace(/\s+/g, " ").slice(0, 200)}`);
      await p.unroute(file);
    }
    // The two lists and the hands solved ahead are kept once they are here: a page of its own for each, on which they never came.
    for (const [what, file, screen, opt, there] of [
      ["the list of flops", "**/data/flops/index.json", "study", { mode: "flops" }, "text=What each hand does"],
      ["the list of multiway pots", "**/data/multi/index.json", "study", { mode: "multi" }, "text=/raised pot/i >> visible=true"],
      ["a report's figures", "**/data/flop-hands.json", "study", { mode: "flops", hands: true, match: "btn-bb" }, ".hr-row"],
    ]) {
      const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" })).newPage();
      p.on("pageerror", (e) => ok(false, `${kind}: ${what}: ${e.message}`));
      await p.addInitScript(() => { window.pokeyLong = 1500; window.pokeyLate = "on"; });
      await p.route(file, () => {});
      try {
        await p.goto(url, { waitUntil: "commit" });
        await p.waitForSelector("nav");
        await go(p, screen, opt);
        const again = p.locator("#main").getByRole("button", { name: "Try again" });
        await again.waitFor({ timeout: 20000 });
        const text = (await p.innerText("#main")).replace(/\s+/g, " ");
        ok(/connection/i.test(text) && !/abort|timed out|signal/i.test(text), `${kind}: ${what} gives up: ${/[^.?!]*connection[^.]*\./i.exec(text)?.[0].trim()}`);
        await p.unroute(file);
        await again.click();
        await p.locator("#main").locator(there).first().waitFor({ timeout: 20000 });
        ok(true, `${kind}: ${what}: Try again helps`);
      } catch (e) {
        ok(false, `${kind}: ${what}: ${String(e).slice(0, 200)} ${(await p.innerText("#main").catch(() => "")).replace(/\s+/g, " ").slice(0, 200)}`);
      }
      await p.context().close();
    }
    // A hand solved ahead has a way out of its own: when its file is slow, the app looks for a hand here as well (drills.js eitherDeal), long before the file is given up.
    const r = await start();
    let asked = 0;
    await r.route(/data\/late\/\d+\.json/, () => void asked++);
    await r.evaluate(async () => (await import("/js/late-ready.js")).readyList());
    const from = Date.now();
    await go(r, "practice", { drill: "river-catch" });
    const dealt = await r.locator(".pr-dock .act >> visible=true").first().waitFor({ timeout: 60000 }).then(() => true, () => false);
    const took = (Date.now() - from) / 1000;
    ok(asked > 0 && dealt && took > 3.5 && took < 25, `${kind}: a hand solved ahead does not come: one solved here is dealt after ${took.toFixed(1)} s`);
    if (!dealt) console.log((await r.innerText("#main")).replace(/\s+/g, " ").slice(0, 300));
    await r.context().close();
    // Once with the real waiting time.
    const q = await start();
    await q.route("**/data/turns/btn-bb.json", () => {});
    const at = Date.now();
    await go(q, "study", { mode: "flops", turns: true, match: "btn-bb" });
    await q.locator("#main").getByRole("button", { name: "Try again" }).waitFor();
    const s = (Date.now() - at) / 1000;
    ok(s > 29 && s < 33, `${kind}: without a test's hurry it is ${s.toFixed(1)} s`);
    await b.close();
  }
  process.exit(bad ? 1 : 0);
})();
