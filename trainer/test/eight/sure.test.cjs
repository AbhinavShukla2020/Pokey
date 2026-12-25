// NODE_PATH=<playwright>/node_modules URL=... node sure.test.cjs   The reliable spots as somebody at a table of eight (or seven) finds them:
// every table has that many seats, the extra ones have folded, nothing lies on anything, and the words name the seats of that table.
const { chromium } = require("playwright");
const { fake } = require("../practice/fake-library.cjs");
const { clashes } = require("./tables.cjs");
const url = process.env.URL || "http://localhost:8123/";
const out = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

(async () => {
  const b = await chromium.launch();
  for (const [w, height, n, game] of [[360, 640, 8, 1], [390, 844, 8, 2], [390, 844, 7, 1], [1280, 800, 8, 1]]) {
    const at = `at ${w}x${height}, ${n} seats`;
    const ctx = await b.newContext({ viewport: { width: w, height }, reducedMotion: "reduce" });
    await ctx.addInitScript(() => Object.defineProperty(window, "pokeyAllSpots", { get: () => false, set() {} }));
    await fake(ctx, url);
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const shot = (name) => out && p.screenshot({ path: `${out}/${n}-${w}-${name}.png` });
    const go = (page, o) => p.evaluate(([x, y]) => import("/js/app.js").then((m) => m.go(x, y)).then(() => 0), [page, o]);
    const set = (k, v) => p.evaluate(([x, y]) => import("/js/settings.js").then((m) => m.setSetting(x, y)), [k, v]);
    await p.goto(url);
    await p.waitForSelector(".su-game");
    await p.click(`.su-game:nth-child(${game})`); // Live 1/2 or 2/5: eight players, with no other setting
    if (n === 7) await set("seats", 7);
    await set("coach", "ask");
    await set("playOut", false);
    const names = () => p.$$eval(".felt .seat .plate b", (l) => l.map((x) => x.textContent));
    const extra = n === 8 ? ["UTG", "UTG1"] : ["UTG"];
    const faults = [];
    const texts = [];
    const look = async (when) => {
      const l = await names();
      if (l.length !== n && l.length !== n - 1) faults.push(`${when}: ${l.length} seats`); // the player's own plate may be drawn apart
      const c = await clashes(p);
      if (c.out.length || c.small < 13) faults.push(`${when}: ${c.out.join("; ")} ${c.small}`);
    };
    for (const id of ["open", "bb-defend", "cbet-ip", "vs-cbet"]) {
      await go("home");
      await p.waitForSelector(".pr", { state: "detached" });
      await go("practice", { drill: id });
      for (let i = 0; i < 3; i++) {
        await p.waitForSelector(".pr-dock .act");
        await p.waitForTimeout(400);
        await look(`${id} asked`);
        if (!i) await shot(id);
        texts.push(await p.innerText(".pr"));
        await p.keyboard.press("1");
        await p.waitForSelector(".pr-next");
        await look(`${id} answered`);
        await p.waitForTimeout(400);
        if (!i) await shot(id + "-answer");
        texts.push(await p.innerText(".pr"));
        const other = await p.$(".pr-on .btn.quiet:has-text('Next spot')");
        await (other || (await p.$(".pr-next"))).click();
      }
    }
    ok(!faults.length, `every table is whole and nothing overlaps ${at} ${faults.slice(0, 4).join(" | ")}`);
    const said = texts.join("\n");
    ok(!new RegExp(`(${extra.join("|")}) (raises|opens|bets|calls|vs|open)\\b|(vs|against) (${extra.join("|")})\\b|You are in (${extra.join("|")})\\b`).test(said), `no extra seat plays a hand ${at}`);
    const hands = await p.evaluate(async () => {
      const [S, D] = await Promise.all([import("/js/store.js"), import("/js/drills.js")]);
      return S.all("sessions").flatMap((s) => s.hands).map((a) => ({ k: a.k, p: a.p, sure: D.isSure(a) }));
    });
    ok(hands.length >= 12 && hands.every((h) => h.sure && (h.k.startsWith("pf|") ? h.k.endsWith(`|100|${n}`) : h.k.includes(`:100x${n}:`))), `${hands.length} answers, all reliable and all of that table ${at} ${hands.filter((h) => !h.sure).map((h) => h.k)}`);
    // Led up to from the first fold.
    await set("playOut", true);
    await go("home");
    await p.waitForSelector(".pr", { state: "detached" });
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await go("practice", { drill: "vs-cbet" });
    await p.waitForFunction((k) => document.querySelectorAll(".felt .seat").length >= k, n - 1);
    await p.waitForSelector(".pr-did, .did, .pr-dock .act");
    await shot("lead");
    await p.waitForSelector(".pr-dock .act");
    await p.waitForTimeout(900);
    await look("after the lead-up");
    ok(!faults.length, `the hand is led up to at the same table ${at} ${faults.slice(0, 3)}`);
    await p.emulateMedia({ reducedMotion: "reduce" });
    await go("home");
    await p.waitForSelector(".hm-hand .felt");
    await p.waitForFunction((k) => document.querySelectorAll(".hm-hand .felt .seat").length >= k, n - 1);
    ok(!/Error/.test(await p.innerText(".hm-hand")), `the hand on Home has the same table ${at}`);
    await shot("home");
    await go("more", { page: "settings" });
    await p.locator("summary", { hasText: "Where the charts differ" }).click();
    const differ = await p.innerText(".su-differ");
    ok(new RegExp(`seat ${n}, and the first (two players always fold|player always folds)`).test(differ), `Settings say what is dealt ${at}`);
    await p.locator(".su-differ").scrollIntoViewIfNeeded();
    await shot("settings");
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `it fits ${at}`);
    ok(!errs.length, `no errors ${at} ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
