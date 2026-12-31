// NODE_PATH=<playwright>/node_modules URL=http://localhost:8171/ node screen.test.cjs   The theme and the Home screen.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const open = async (scheme, w = 390, h = 844) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    p.on("pageerror", (e) => errs.push(e.stack));
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    await p.goto(url + "#more");
    await p.click(".mo-tile:has-text('Settings')");
    await p.waitForSelector(".mo-fold");
    for (const x of (await p.locator(".mo-fold:not([open]) > summary").all()).reverse()) await x.click(); // on a phone the groups are closed rows
    return p;
  };
  // Is the page's ground light? And the colour a phone gives its status bar.
  const ground = (p) => p.evaluate(() => {
    const c = getComputedStyle(document.body).backgroundColor;
    return { light: c.match(/\d+/g).slice(0, 3).every((x) => +x > 200), black: c.match(/\d+/g).slice(0, 3).every((x) => +x < 6), bar: document.querySelector("meta[name=theme-color]").content === c };
  });
  const pick = (p, t) => p.click(`.seg[aria-label=Theme] button:text-is("${t}")`);

  for (const device of ["light", "dark"]) {
    const p = await open(device);
    const g = await ground(p);
    ok(g.black && g.bar, `black for whoever has not chosen, on a ${device} device`);
    ok(await p.evaluate(() => !JSON.parse(localStorage.getItem("pokey:meta:settings") || "{}").theme), "and nothing is kept as if it had been a choice");
    await p.context().close();
  }
  let p = await open("light");
  await pick(p, "Light");
  let g = await ground(p);
  ok(g.light && g.bar, "light when chosen, status bar included");
  await p.addInitScript(() => document.addEventListener("DOMContentLoaded", () => (window.first = [document.documentElement.dataset.theme, document.querySelector("meta[name=theme-color]").content, document.querySelector("meta[name=color-scheme]").content].join())));
  await p.reload();
  await p.waitForSelector(".mo-fold");
  for (const x of (await p.locator(".mo-fold:not([open]) > summary").all()).reverse()) await x.click(); // on a phone the groups are closed rows
  ok(/^light,(#f3f6f8|rgb\(243, 246, 248\)),light$/.test(await p.evaluate(() => window.first)) && (await ground(p)).light, "the choice is there before the first paint of the next visit");
  await pick(p, "Dark");
  g = await ground(p);
  ok(g.black && g.bar, "black when chosen again");
  await pick(p, "Match my device");
  ok((await ground(p)).light, "match my device: light");
  await p.emulateMedia({ colorScheme: "dark" });
  await p.waitForTimeout(300);
  g = await ground(p);
  ok(g.black && g.bar, "match my device: follows a change");
  await p.context().close();

  // Light was the default once, and then no note was kept of it: who chose it has it in the settings, and keeps it.
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => localStorage.setItem("pokey:meta:settings", JSON.stringify({ at: 1, theme: "light", game: "unsure" })));
    const p = await ctx.newPage();
    await p.goto(url + "#more");
    await p.waitForSelector(".mo-hands");
    ok((await ground(p)).light, "whoever chose light before black was the default keeps it");
    await ctx.close();
  }

  // No white frame: the page is painted while its scripts are still on the way, and every picture of that is black.
  {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "light" });
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    const seen = [];
    cdp.on("Page.screencastFrame", (f) => (seen.push(f.data), cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {})));
    await p.route(/js\/(app|home)\.js/, async (r) => (await new Promise((x) => setTimeout(x, 500)), r.continue()));
    await p.goto("about:blank");
    await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    await p.goto(url);
    await p.waitForSelector(".ld-play");
    await p.waitForTimeout(600);
    await cdp.send("Page.stopScreencast");
    const look = await ctx.newPage();
    // The empty tab before the app is the browser's own, so counting begins with the first picture that is not all of one colour.
    const bright = await look.evaluate(async (l) => {
      const out = [];
      for (const d of l) {
        const i = new Image();
        i.src = "data:image/png;base64," + d;
        await i.decode();
        const c = new OffscreenCanvas(24, 48).getContext("2d");
        c.drawImage(i, 0, 0, 24, 48);
        const v = c.getImageData(0, 0, 24, 48).data;
        let sum = 0;
        const all = new Set();
        for (let k = 0; k < v.length; k += 4) (sum += v[k] + v[k + 1] + v[k + 2]), all.add(v[k] >> 3);
        out.push([sum / (v.length / 4) / 3, all.size]);
      }
      return out;
    }, seen);
    const from = bright.findIndex(([, n]) => n > 1);
    ok(from >= 0 && bright.slice(from).every(([x]) => x < 90), `no white frame while it loads (${bright.length} pictures, the brightest ${Math.max(...bright.slice(from).map(([x]) => Math.round(x)))} of 255)`);
    await ctx.close();
  }

  // Home for a new player: one main action, and it starts practice.
  for (const [w, h] of [[390, 844], [360, 640], [1280, 800]]) {
    p = await open("light", w, h);
    await p.evaluate(() => (location.hash = "#home"));
    const at = await (await p.waitForSelector(".ld-play")).boundingBox();
    ok(at.y + at.height < h - (w < 700 ? 64 : 0) && at.height >= 44, `${w}: the first screen has its button without scrolling`);
    await p.click("text=Not sure");
    await p.click(".su .btn.main");
    await p.waitForSelector(".hm-lead .btn.main");
    await p.waitForSelector(".hm-dock button.act");
    ok((await p.locator(".hm .btn.main").count()) === 1, `${w}: one main button`);
    // Home draws itself again when the saved hands are in, so the button may just be changing places.
    const box = await (await p.waitForFunction(() => { const r = document.querySelector(".hm-lead .btn.main")?.getBoundingClientRect(); return r?.height ? { y: r.y, height: r.height } : null; })).jsonValue();
    ok(box.y + box.height < h - (w < 700 ? 64 : 0) && box.height >= 44, `${w}: it shows without scrolling`);
    ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${w}: no sideways scroll`);
    if (w === 1280) {
      await p.keyboard.press("1");
      await p.waitForSelector(".hm-dock .told");
      ok((await p.locator(".hm-after").isVisible()) && /\S/.test(await p.locator(".hm-after").innerText()), "the quick hand takes a key and explains itself");
      await p.waitForFunction(() => /1 spot today/.test(document.querySelector(".hm-goal")?.innerText));
      ok(true, "an answer counts for today");
    }
    // A first visit leads with the starting check; past it, today's session.
    if (w !== 1280) await p.click(".hm-lead .btn.quiet"); // five answers or more would do the same
    else await p.evaluate(() => import("/js/check.js").then((m) => m.skipCheck()));
    await p.waitForFunction(() => /today's session/i.test(document.querySelector(".hm-lead h2").textContent));
    await p.click(".hm-lead .btn.main");
    await p.waitForSelector(".pr-stage");
    ok(true, `${w}: the main button starts practice`);
    await p.context().close();
  }
  ok(!errs.length, "no errors" + (errs.length ? ": " + errs.join("\n") : ""));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
