// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node further.test.cjs   A turn solved on the device gets better while
// somebody looks at it, on a computer and on a phone.   SHOTS=<folder> takes pictures, ONLY=390-dark picks a size, SLOW=6 a device that is
// six times slower. Takes a few minutes. How long the work takes says nothing: it fails when the work stands still, not when it is slow.
const { chromium } = require("playwright");
const { slow } = require("../speed/slow.cjs");
const url = process.env.URL || "http://localhost:8123/";
const { SHOTS, ONLY, SLOW } = process.env;
if (SHOTS) require("node:fs").mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, h, theme] of [[1280, 800, "light"], [390, 844, "dark"]]) {
    if (ONLY && !ONLY.split(",").includes(`${w}-${theme}`)) continue;
    const phone = w < 700;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone });
    // Turns solved on the device are not shown for now (hidden-turns.test.cjs); here they are, to see that solving them works.
    await ctx.route(/\/js\/multiway-lib\.js/, async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, body: (await x.text()).replace("shown: false", "shown: true") }); });
    if (SLOW) await slow(ctx, +SLOW);
    const p = await ctx.newPage();
    p.setDefaultTimeout(120000);
    // The battery as Chromium on Android would show it: plugged in at first, taken off later.
    // `hasten` lets the page's clock run ten times as fast from then on, so that nobody has to wait for half a minute to pass.
    await p.addInitScript(() => {
      window.plugged = true;
      navigator.getBattery = async () => ({ get charging() { return window.plugged; } });
      const real = performance.now.bind(performance);
      let from = Infinity;
      performance.now = () => real() + 9 * Math.max(0, real() - from);
      window.hasten = () => (from = real());
    });
    const errs = [];
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load|ERR_/.test(m.text()) && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(e.stack));
    const at = (n) => `${n} at ${w} ${theme}`;
    const go = (n, o) => p.evaluate(([n, o]) => import("/js/app.js").then((m) => m.go(n, o)), [n, o]);
    const tap = (s) => (typeof s === "string" ? p.locator(s).first() : s)[phone ? "tap" : "click"]();
    const look = async (name) => {
      await p.waitForTimeout(350);
      const r = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, bad: /NaN|undefined|Infinity/.exec(document.querySelector("main").innerText)?.[0] }));
      ok(r.wide <= 0 && !r.bad, at(`${name} fits`));
      if (SHOTS) for (const full of [false, true]) await p.screenshot({ path: `${SHOTS}/${w}-${theme}-${name}${full ? "-full" : ""}.png`, fullPage: full });
    };
    /** Wait for as long as the solver gets on: until `done` holds in the page, or two minutes without another figure. `meanwhile` is done every second. */
    const until = async (done, meanwhile) => {
      let [was, at] = ["", Date.now()];
      while (!(await p.evaluate(done))) {
        const now = await p.evaluate(() => [document.querySelector(".solving")?.innerText, document.querySelector(".mw-exactly")?.innerText].join(" "));
        if (now !== was) [was, at] = [now, Date.now()];
        if (Date.now() - at > 120000) throw new Error(`Nothing has moved for two minutes: ${now.replace(/\s+/g, " ")}`);
        if (meanwhile) await meanwhile();
        await p.waitForTimeout(1000);
      }
    };
    const said = () => p.locator(".mw-exactly").innerText();
    await p.goto(url + "#more");
    await p.waitForTimeout(600);
    await p.evaluate((t) => import("/js/settings.js").then((m) => m.setSetting("theme", t)), theme);
    ok((await p.evaluate(() => import("/js/spare.js").then((m) => m.handheld()))) === phone, at("the device is told apart"));

    const line = await p.evaluate(async () => {
      const L = await import("/js/multiway-lib.js");
      const pot = await L.openPot("btn-sb-bb-Kd8c5h");
      for (const x of pot.streets[0].nodes) for (const i of x.acts.keys()) if (x.odds * x.mix[i] > 0.05 && pot.ending(0, [...x.s, i])?.who.length === 3) return { path: x.s, i };
    });
    await go("study", { mode: "multi", id: "btn-sb-bb-Kd8c5h", k: 0, path: line.path });
    await p.waitForSelector(".mw .tile");
    await tap(p.locator(".mw .tile").nth(line.i));
    await tap('.mw-deal button:has-text("Random card")');
    // A busy computer may not settle it in the time Study allows, and then asks.
    for (let i = 0; i < 6; i++) {
      // The words of the first impression, and their button, stay under the panel while it is solved further.
      await until(() => !document.querySelector(".solving") && (!!document.querySelector(".mw-rough") || /goes on solving/.test(document.querySelector(".mw-exactly")?.innerText || "")));
      if (!(await p.locator(".mw-rough button").count())) break;
      await tap(".mw-rough button");
      await p.waitForSelector(".solving");
    }
    const first = await said();
    ok(/Solved on this device/.test(first), at("the first answer is there, and the device goes on"));
    await look("going-on");
    const closed = await p.evaluate(() => import("/js/multiway-lib.js").then((L) => L.doubtOf(2, 3, true) === null && L.CHECKING));
    if (closed) {
      ok(first.includes(closed), at("it says why nothing is graded there"));
      ok(/\d+%/.test(await p.locator(".mw .tile").first().innerText()) && (await p.locator(".grid13 [data-k]").count()) === 169, at("the solution itself is shown"));
    }
    // The player looks at a hand meanwhile: the better result must leave it open.
    await tap(p.locator(".grid13 [data-k]").nth(15));
    const picked = await p.locator(".mw-play h3").first().innerText();
    if (phone) {
      await p.evaluate(() => hasten());
      // Half a minute without a tap: the figure stands still, and a tap lets it go on, until the short time is over.
      const pace = async () => +(/: ([\d.]+) of/.exec(await said()) || [])[1];
      await p.waitForTimeout(4000);
      const rest = await p.evaluate(() => import("/js/spare.js").then((m) => m.resting()));
      const [x] = [await pace(), await p.waitForTimeout(3000)];
      ok(rest && x === (await pace()), at(`a phone nobody touches rests (${x} times the work)`));
      await p.evaluate(() => (window.plugged = false));
      await tap(".mw-exactly");
    }
    const t = Date.now();
    // On a phone somebody keeps touching it, or it would rest before its short time is over.
    await until(() => !/goes on solving/.test(document.querySelector(".mw-exactly").innerText), phone && (() => p.evaluate(() => dispatchEvent(new Event("pointerdown")))));
    const last = await said();
    const most = (s) => +/at most ([\d.]+)%/.exec(s)[1];
    // How much better differs from turn to turn, so no better figure is promised than the first answer's.
    ok((/better result/.test(last) ? /solved further since/.test(last) : phone) && most(last) === most(first), at(`it ends better or, on a phone, with its short time over, and still says ${most(first)}% (${most(last)}%) after ${((Date.now() - t) / 1000).toFixed(0)} s more`));
    ok((await p.locator(".mw-play h3").first().innerText()) === picked, at("the hand looked at stays open"));
    await look("better");
    // Leaving ends the work: another street is asked for, and nothing stands in its way.
    ok(!errs.length, at("no errors") + (errs.length ? "\n" + errs.slice(0, 5).join("\n") : ""));

    /* practice: the spot on the table takes the better solution, an answer keeps its grade */
    await go("practice", { drill: "mw-late" });
    await p.waitForSelector(".act:not([disabled])");
    const n = await p.evaluate(async () => {
      const M = await import("/js/multiway.js");
      const D = await import("/js/drills.js");
      const d = D.drill("mw-late");
      const seen = await d.make({});
      return { has: typeof seen.multi.latest, ok: !!M };
    });
    ok(n.has === "function", at("practice deals spots that can get better"));
    await p.waitForTimeout(500);
    await p.keyboard.press("Space"); // skip the way to the decision, if it is played
    await p.waitForTimeout(500);
    await tap(".act");
    ok(await p.waitForSelector(".pr-fb .pr-grade").then(() => true, () => false), at("an answer is graded as before"));
    ok(!errs.length, at("no errors in practice") + (errs.length ? "\n" + errs.slice(0, 5).join("\n") : ""));
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
