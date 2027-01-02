// Turns and rivers solved ahead on the page of the hosted copy, as on a phone: how long the first one takes, that nothing is solved for it, that it is answered with reasons, and that Study opens it with its values.
//   NODE_PATH=<playwright>/node_modules node late-page.test.cjs NAME=COPY...     COPY: a folder from trainer/hosted.sh. Starts its own host (PORT, 8231)
// The page's processor is four times slower, 9 Mbit/s, 170 ms a round trip, nothing stored. RUNS=3
const path = require("path");

const { spawn } = require("child_process");
const { chromium } = require("playwright");
const port = process.env.PORT || 8231;
const base = `http://localhost:${port}/`;
const copies = process.argv.slice(2).map((a) => a.split("="));
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const call = async (p, body) => (await fetch(base + p, body && { method: "POST", body: JSON.stringify(body) })).json();
const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
process.exitCode = 1;
(async () => {
  const host = spawn(process.execPath, [path.join(__dirname, "../speed/host.mjs"), port], { env: { ...process.env, PLAIN: "1" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((r) => host.stdout.once("data", r));
  const b = await chromium.launch();
  try {
    const times = {};
    for (let n = 0; n < (+process.env.RUNS || 1); n++) for (const [name, folder] of copies) for (const drill of ["turn-barrel", "turn-defence", "river-call", "river-bet"]) {
      const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await c.addInitScript(() => {
        globalThis.pokeyLate = globalThis.pokeyOpeners = "on";
        const post = Worker.prototype.postMessage;
        globalThis.solves = 0;
        Worker.prototype.postMessage = function (m, ...a) { if (/^solve/.test(m?.req?.op || "")) globalThis.solves++; return post.call(this, m, ...a); };
      });
      const p = await c.newPage();
      const wrong = [];
      p.on("pageerror", (e) => wrong.push(e.message));
      const cdp = await c.newCDPSession(p);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await call("__set", { rtt: 170, mbps: 9, cache: "no-store", root: path.resolve(folder) });
      await p.goto(`${base}#settings`);
      await p.waitForSelector("#main .screen", { timeout: 90000 });
      const t0 = Date.now();
      await p.evaluate((d) => import("/js/app.js").then((m) => m.go("practice", { drill: d })), drill);
      await p.waitForSelector(".screen.practice .pr-dock .acts:not(.told) .act", { state: "attached", timeout: 120000 });
      ((times[drill] ??= {})[name] ??= []).push(Date.now() - t0);
      const key = await p.evaluate(() => globalThis.solves); // what is solved later is for hands to come
      // A hand is played out first, and the first tap may only end that.
      for (let k = 0; k < 20 && !(await p.locator(".pr-next").count()); k++) {
        await p.locator(".screen.practice .pr-dock .acts:not(.told) .act").first().click({ timeout: 15000 }).catch(() => {});
        await p.waitForTimeout(1500);
      }
      if (!(await p.locator(".pr-next").count())) { await p.screenshot({ path: path.join(process.env.SHOTS || ".", "stuck.png") }); throw new Error(`${name} ${drill}: no answer could be given`); }
      await p.waitForTimeout(2500);
      const text = await p.locator("#main").innerText();
      const late = (await call("__log")).filter((x) => /data\/late\//.test(x.path));
      ok(!/NaN|undefined/.test(text) && text.length > 300 && !wrong.length, `${name} ${drill}: answered with reasons (${text.length} letters)${wrong.length ? ` ${wrong[0]}` : ""}`);
      ok(key === 0, `${name} ${drill}: nothing was solved before the hand was there (${key})`);
      console.log(`     ${late.map((x) => `${path.basename(x.path)} ${Math.round(x.bytes / 1024)} kB`).join(", ")}`);
      if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, `${name}-${drill}.png`), fullPage: true });
      // Study opens the same decision, and there the values are of every hand.
      const study = p.getByRole("button", { name: /study/i }).or(p.getByRole("link", { name: /study/i })).locator("visible=true");
      const names = await study.allInnerTexts();
      const at = names.findIndex((t) => /open|see|look|this hand|in study/i.test(t));
      if (at >= 0) {
        await study.nth(at).click();
        await p.waitForTimeout(6000);
        const t = await p.locator("#main").innerText();
        ok(!/NaN|undefined/.test(t) && t.length > 200 && !wrong.length, `${name} ${drill}: Study opens it${wrong.length ? `: ${wrong[0]}` : ""}`);
        if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, `${name}-${drill}-study.png`), fullPage: true });
      } else console.log(`     no way to Study here: ${names.join(" | ")}`);
      await c.close();
    }
    // As shipped: turns and rivers are closed, and then none of their files is fetched for a run of Practice.
    for (const [name, folder] of copies) {
      const c = await b.newContext({ viewport: { width: 390, height: 844 } });
      const p = await c.newPage();
      await call("__set", { rtt: 20, mbps: 100, cache: "no-store", root: path.resolve(folder) });
      await p.goto(`${base}#practice`);
      await p.locator(".pr-big").first().click({ timeout: 60000 });
      for (let k = 0; k < 6; k++) {
        await p.locator(".screen.practice .pr-dock button").locator("visible=true").first().click({ timeout: 60000 }).catch(() => {});
        await p.waitForTimeout(700);
      }
      const late = (await call("__log")).filter((x) => /data\/late\//.test(x.path)).map((x) => path.basename(x.path));
      ok(late.length === 1 && /^index/.test(late[0]), `${name}, as shipped: only the list is fetched (${late.join(", ")})`);
      await c.close();
    }
    for (const [d, by] of Object.entries(times)) for (const [name, l] of Object.entries(by)) console.log(`${d.padEnd(13)} ${name.padEnd(8)} ${(mid(l) / 1000).toFixed(2)} s (${(Math.min(...l) / 1000).toFixed(2)} to ${(Math.max(...l) / 1000).toFixed(2)})`);
    process.exitCode = failed ? 1 : 0;
  } finally {
    await b.close();
    host.kill();
  }
})().catch((e) => { console.log("FAIL " + e.stack); process.exitCode = 1; });
