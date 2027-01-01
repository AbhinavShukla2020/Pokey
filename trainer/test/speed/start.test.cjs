// NODE_PATH=<playwright>/node_modules node start.test.cjs   Opening the app as a plain host serves it (a copy made ready by pack.mjs), on
// a phone: what stands there while it loads, a connection that breaks, a second visit, and files of two versions. ENGINE=webkit for Safari's engine.
// It starts its own host (PORT, 8197) and stops it. SHOTS=<folder> keeps pictures.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { fileOf, like, lose, ours } = require("./ours.cjs");
const pw = require("playwright");
const web = path.join(__dirname, "../../web");
process.exitCode = 1; // until the end is reached: a host that does not start would otherwise end this quietly, as if all were well
const port = process.env.PORT || 8197;
const base = `http://localhost:${port}/`;
const kind = process.env.ENGINE || "chromium";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const call = async (p, body) => (await fetch(base + p, body && { method: "POST", body: JSON.stringify(body) })).json();
const CALM = { rtt: 0, mbps: 0, cache: "no-store", cut: "", miss: "", stall: "", halt: "", swap: {} };

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-start-"));
  const { prepare } = await import("../../pack.mjs");
  const copy = async (name, change) => {
    const dir = path.join(tmp, name);
    fs.cpSync(web, dir, { recursive: true });
    // hosted.sh leaves this one out of the page, and the page of a hosted copy never asks for it.
    fs.writeFileSync(path.join(dir, "index.html"), fs.readFileSync(path.join(dir, "index.html"), "utf8").replace(/.*js\/install\.js.*\n/, ""));
    change?.((f, how) => fs.writeFileSync(path.join(dir, f), how(fs.readFileSync(path.join(dir, f), "utf8"))));
    await prepare(dir);
    return dir;
  };
  const app = await copy("app");
  const host = spawn(process.execPath, [path.join(__dirname, "host.mjs"), port], { env: { ...process.env, PLAIN: "1" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((r) => host.stdout.once("data", r));
  const b = await pw[kind].launch().catch((e) => (host.kill(), Promise.reject(e)));
  const set = (x) => call("__set", { root: app, ...CALM, ...x });
  const context = async (o = {}) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(kind !== "firefox" && { isMobile: true }), reducedMotion: "reduce", ...o });
    // Somebody who has said how they play: their Home deals from the solver's own charts. A first visit is looked at further down.
    if (!o.fresh) await c.addInitScript(() => { try { if (!localStorage.getItem("pokey:meta:settings")) localStorage.setItem("pokey:meta:settings", JSON.stringify({ at: 1, game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 4 })); } catch { /* a page without storage */ } });
    if (!o.open) await c.addInitScript(() => { window.shifts = []; try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.shifts.push([e.value, e.startTime, e.sources?.map((s) => s.node?.className).join()]))).observe({ type: "layout-shift", buffered: true }); } catch { /* not in this browser */ } });
    return c;
  };
  /** A browser with a store of its own on the disk, as everybody has it: WebKit's other contexts are private windows, which keep nothing. */
  let nth = 0;
  const lasting = () => pw[kind].launchPersistentContext(path.join(tmp, "profile" + nth++), { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const visit = async (c, hash = "", until = "commit") => {
    const p = await c.newPage();
    p.setDefaultTimeout(60000);
    p.errs = [];
    p.on("pageerror", (e) => p.errs.push(e.message));
    await p.goto(base + hash, { waitUntil: until }).catch(() => {});
    return p;
  };
  const shot = (p, name) => process.env.SHOTS && p.screenshot({ path: path.join(process.env.SHOTS, `${kind}-${name}.png`) });
  const HAND = ".hm-hand button.act, .ld-play"; // or the button that deals it, on a first visit
  try {
    /* what stands there meanwhile */
    let c = await context();
    await set({ rtt: 150, mbps: 1.6 });
    let p = await visit(c);
    await p.waitForSelector("#first h1, .waiting h1, .hm-head h1");
    ok(true, "the first thing on the page is a name and a shape, not an empty page");
    await shot(p, "first");
    await p.waitForSelector(".hm-hand .waitline");
    const place = () => p.evaluate(() => ({ felt: document.querySelector(".hm-hand .felt, .hm-hand .table")?.getBoundingClientRect().height, acts: document.querySelector(".hm-hand .acts").getBoundingClientRect().top + scrollY - (document.querySelector(".hm-hand").getBoundingClientRect().top + scrollY) }));
    await p.waitForFunction(() => /Loading the solver and its charts, \d\.\d of \d\.\d MB/.test(document.querySelector(".hm-hand .waitline")?.textContent), null, { timeout: 30000 }).then(() => ok(true, "the hand says that the charts are loading, and how far they are"), () => ok(false, "the hand says that the charts are loading, and how far they are"));
    await shot(p, "charts-loading");
    const before = await place();
    await p.waitForSelector(HAND);
    const after = await place();
    ok(Math.abs(before.acts - after.acts) <= 12, `the buttons come where their places were (${Math.round(before.acts)} and ${Math.round(after.acts)})`);
    await shot(p, "hand");
    if (kind === "chromium") {
      const s = await p.evaluate(() => window.shifts);
      const sum = s.reduce((a, x) => a + x[0], 0);
      ok(sum < 0.1, `little moves on the way (${sum.toFixed(3)}) ${sum < 0.1 ? "" : JSON.stringify(s)}`);
    }
    ok(!p.errs.length, "no errors " + p.errs.join());
    await c.close();

    /* a first visit: the button deals although the solver is still on its way */
    // The page may arrive in two pieces. What stands in the first one is asked for first, and a browser that asks for six files at a time only
    // (HTTP/1) must not have given all six places to files that take long before it has seen the styles, which the app waits for.
    for (const [halt, where] of [["", "in one piece"], ['<link rel="stylesheet"', "in two pieces, the styles in the second"]]) {
      c = await context({ fresh: true });
      await set({ stall: "data/", halt });
      const from = Date.now();
      p = await visit(c);
      const came = await p.waitForSelector(".ld-play", { timeout: 12000 }).then(() => Date.now() - from, () => 0);
      ok(came > 0 && came < 4000, `no file of data/ arrives, the page ${where}: the button is there all the same (${came ? `${came} ms` : "never"})`);
      await c.close();
    }
    c = await context({ fresh: true });
    await set({ stall: "data/(charts|engine)" }); // only these: a browser asks for six files at a time, and the words of the first answer must not wait behind five others
    p = await visit(c);
    await p.click(".ld-play");
    ok(await p.waitForSelector(".playing .hm-hand button.act", { timeout: 5000 }).then(() => true, () => false), "a first visit plays a hand before the solver has arrived");
    await p.waitForTimeout(400);
    await p.click(".hm-hand button.act");
    ok((await p.waitForSelector(".hm-after .co-tip,.hm-after .co-lead", { timeout: 5000 }).then(() => true, () => false)) && (await p.locator(".told").count()) === 1, "  it is answered and graded, with the reasons there, though no chart and no engine has arrived");
    await shot(p, "early-hand");
    await c.close();
    c = await context({ fresh: true });
    await set({ cut: "data/charts-100" });
    p = await visit(c);
    await p.click(".ld-play");
    await p.waitForSelector(".playing .hm-hand button.act");
    await p.waitForTimeout(400);
    await p.click(".hm-hand button.act");
    const more = p.locator(".hm-after").getByRole("button", { name: "Try again" });
    ok(await more.waitFor({ timeout: 40000 }).then(() => true, () => false), "  without charts it says that the tutor did not arrive");
    await set({});
    await more.click();
    ok(await p.waitForSelector(".hm-after [data-fold=tutor]", { timeout: 40000 }).then(() => true, () => false), "  and it comes once the connection is back");
    await c.close();

    for (const [hash, sel, name] of [["#practice", ".pr-big", "Practice"], ["#study", "#main .grid13", "Study"]]) {
      c = await context();
      await set({ rtt: 150, mbps: 1.6 });
      p = await visit(c, hash);
      await p.waitForSelector("#main h1");
      const h = await p.textContent("#main h1");
      ok(h === name, `${name} is named while it opens (${h})`);
      await shot(p, "waiting-" + name);
      if (name === "Study") await p.click(".sf-row:has-text('Preflop')");
      if (name === "Study") await p.waitForFunction(() => /Loading the solver/.test(document.querySelector(".pf .waitline")?.textContent), null, { timeout: 30000 }).then(() => ok(true, "  and says what the chart waits for"), () => ok(false, "  and says what the chart waits for"));
      await p.waitForSelector(sel);
      await c.close();
    }

    /* the lists of solved flops and pots never come: Practice opens and deals before the flop, in Endless, in the day's session and in a drill */
    for (const [name, press] of [["Endless", (p) => p.click(".pr-big")], ["Today's session", (p) => p.locator(".pr-day .btn.main").first().click()], ["a drill for after the flop", (p) => p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { drill: "cbet-ip" })))]]) {
      c = await context();
      await set({ stall: "data/(flops|multi)/index" });
      const from = Date.now();
      p = await visit(c, "#practice");
      const came = await p.waitForSelector(".pr-big", { timeout: 25000 }).then(() => Date.now() - from, () => 0);
      ok(came > 0 && came < 4000, `Practice opens without the lists of flops and pots (${came ? `${came} ms` : "never"})`);
      const pressed = Date.now();
      await press(p);
      const dealt = await p.waitForSelector(".pr-dock .act:not([disabled]), .pr-dock button", { timeout: 25000 }).then(() => Date.now() - pressed, () => 0);
      ok(dealt > 0 && dealt < 5000, `  ${name} deals (${dealt ? `${dealt} ms` : "never"})`);
      ok(!p.errs.length, "  no errors " + p.errs.join());
      await c.close();
    }

    /* a connection that breaks */
    for (const [cut, hash, sel, what] of [
      [like(app, "util.js"), "", HAND, "a module of the frame"],
      ["js/app\\.js", "", HAND, "the app's first module"],
      [like(app, "practice.js"), "#practice", ".pr-big", "the module of a screen"],
      ["data/charts-100", "", HAND, "the charts, on Home"],
      ["data/charts-100", "#study", "#main .grid13", "the charts, in Study"],
      ["data/engine", "#study", "#main .grid13", "the solver, in Study"],
    ]) {
      c = await context();
      await set({ cut });
      p = await visit(c, hash);
      if (hash === "#study") await p.click(".sf-row:has-text('Preflop')");
      const again = p.getByRole("button", { name: "Try again" }).first();
      const there = await again.waitFor({ timeout: 30000 }).then(() => true, () => false);
      const words = there ? await p.evaluate(() => document.querySelector("#main").innerText) : "";
      ok(there && /did not arrive/.test(words) && /history is safe/.test(words), `${what} breaks off: a message and "Try again"`);
      await shot(p, "cut-" + what.replace(/\W+/g, "-"));
      if (there) {
        await set({});
        await again.click();
        ok(await p.waitForSelector(sel, { timeout: 40000 }).then(() => true, () => false), "  and it goes on once the connection is back");
      }
      await c.close();
    }
    // Without any connection the page must not be thrown away by the button.
    c = await context();
    await set({ cut: like(app, "practice.js") });
    p = await visit(c, "#practice");
    const button = p.getByRole("button", { name: "Try again" });
    await button.waitFor();
    await c.setOffline(true);
    await button.click();
    ok(await p.waitForFunction(() => /still no connection/.test(document.querySelector("#main").innerText), null, { timeout: 15000 }).then(() => true, () => false), "offline, the button says so and the page stays");
    await c.close();
    c = await context();
    await set({ cut: "css/(app|home)\\.css" });
    p = await visit(c);
    await p.waitForSelector(HAND);
    await set({});
    ok(await p.waitForFunction(() => getComputedStyle(document.querySelector(".hm-hand")).borderRadius === "18px" && getComputedStyle(document.querySelector("button.act")).display === "grid", null, { timeout: 30000 }).then(() => true, () => false), "style sheets that broke off are fetched again by themselves");
    await c.close();
    // A file that never comes: it is said that it takes long.
    c = await context();
    await set({ stall: like(app, "util.js") });
    p = await visit(c);
    ok(await p.waitForFunction(() => /Still loading/.test(document.querySelector("#first-say")?.textContent), null, { timeout: 20000 }).then(() => true, () => false), "a file that hangs: the page says that it is still loading");
    await c.close();

    /* the second visit */
    c = await lasting();
    for (const cache of ["no-store", "no-cache"]) {
      await set({ cache });
      p = await visit(c, "#study");
    await p.click(".sf-row:has-text('Preflop')");
      await p.waitForSelector("#main .grid13");
      // The other stacks follow when it is quiet, and are kept as well.
      await p.waitForFunction(async () => (await (await caches.open("pokey-data")).keys()).length === 3, null, { timeout: 30000, polling: 500 });
      await p.waitForLoadState("networkidle");
      await p.close();
      await set({ cache });
      p = await visit(c, "#study");
    await p.click(".sf-row:has-text('Preflop')");
      await p.waitForSelector("#main .grid13");
      const log = await call("__log");
      ok(!log.some((x) => /data\/(engine|charts)/.test(x.path)), `a second visit loads no engine and no charts again, with ${cache}`);
      if (cache === "no-cache") ok(log.filter((x) => /^(js|css)\//.test(x.path)).every((x) => x.status === 304), "  and no script or style either, where the host lets them be kept");
      const odd = log.filter((x) => /^(js|css)\//.test(x.path) && x.status !== 304);
      if (cache === "no-cache" && odd.length) console.log("     " + odd.map((x) => `${x.path} ${x.status}`).join(", "));
      const kb = Math.round(log.reduce((a, x) => a + x.bytes, 0) / 1024);
      console.log(`     ${kb} KB in ${log.length} questions to the host`);
      await p.close();
    }
    await c.close();
    // Files of the last release do not pile up.
    const newer = await copy("newer", (edit) => edit("js/trust.js", (s) => s + "\nexport const news = 1;\n"));
    fs.appendFileSync(path.join(newer, "data/worth.json"), " ");

    /* two versions */
    const older = await copy("older");
    const lost = path.join(older, fileOf(older, "trust.js"));
    fs.writeFileSync(lost, lose(older, "trust.js"));
    c = await lasting();
    await set({ root: older, cache: "max-age=600" });
    p = await visit(c, "", "load");
    await p.waitForTimeout(1500);
    await p.close();
    // Now the page is new, and the browser still has the old module that lacks a name the others ask for.
    await set({ cache: "max-age=600" });
    p = await visit(c, "?new");
    ok(await p.waitForSelector(HAND, { timeout: 40000 }).then(() => true, () => false), "an old module beside new ones: the page fetches the present files and goes on by itself");
    const pages = (await call("__log")).filter((x) => /^\?new/.test(x.path)).length;
    // Once as asked for, once to have it afresh, and perhaps once more when it is loaded again.
    ok(pages === 2 || pages === 3, `  after loading itself once more (${pages})`);
    await c.close();

    /* the release before is in the browser's store: its js/app.js, which has the same name in every release, and the files that one asks for */
    const prior = await copy("prior", (edit) => edit("js/trust.js", (s) => s + "\nif (globalThis.window) window.oldTrust = true;\n"));
    for (const kept of [true, false]) {
      c = await lasting();
      // Gone: the browser never got them whole, so it has only js/app.js, and the host no longer has them. (Not with route(): that turns the browser's store off.)
      await set({ root: prior, cache: "max-age=600", ...(!kept && { cut: "js/in-" }) });
      p = await visit(c, "", "commit");
      if (kept) await p.waitForSelector(HAND);
      else await p.waitForTimeout(4000);
      await p.close();
      await set({ cache: "max-age=600" });
      p = await visit(c, "?new");
      const say = `an old js/app.js, its files ${kept ? "kept" : "gone"}: `;
      if (!kept) {
        const button = p.getByRole("button", { name: "Try again" }).first();
        const by = await Promise.race([button.waitFor({ timeout: 40000 }).then(() => "button", () => "nothing"), p.waitForFunction(() => window.oldTrust !== true && document.querySelector(".hm-hand button.act, .ld-play"), null, { timeout: 40000 }).then(() => "itself", () => "nothing")]);
        ok(by !== "nothing", `${say}the page says so or mends itself (${by})`);
        const log = await call("__log");
        ok(!log.some((x) => x.path === "js/app.js" && x.at < 1000) && log.some((x) => x.status === 404 && x.path.startsWith("js/in-")), "  it did run the old one, which asked for files that are gone");
        if (by === "button") console.log("     it says: " + (await p.innerText("#main")).replace(/\s+/g, " ").slice(0, 200)), await button.click();
      }
      ok(await p.waitForFunction(() => window.oldTrust !== true && document.querySelector(".hm-hand button.act, .ld-play"), null, { timeout: 40000, polling: 300 }).then(() => true, () => false), `${say}the page ends on the new files`);
      ok(await p.evaluate(() => performance.getEntriesByType("resource").filter((r) => /\/js\/in-/.test(r.name)).every((r, i, l) => r.name.slice(-12) === l[0].name.slice(-12))), "  and all of them are of one release");
      await c.close();
    }

    const same = await copy("same", (edit) => edit("js/trust.js", (s) => s + "\nif (globalThis.window) window.oldTrust = true;\n"));
    c = await lasting();
    await set({ root: same, cache: "max-age=600" });
    p = await visit(c);
    await p.waitForSelector(HAND);
    await p.close();
    await set({ cache: "max-age=600" });
    p = await visit(c, "?new");
    const fresh = await p.waitForFunction(() => window.oldTrust !== true && document.querySelector(".hm-hand button.act, .ld-play"), null, { timeout: 40000, polling: 300 }).then(() => true, () => false);
    ok(fresh, "an old module that still fits is noticed too, and replaced");
    const n = (await call("__log")).filter((x) => /^index|^\?new/.test(x.path)).length;
    await p.waitForTimeout(3000);
    ok((await call("__log")).filter((x) => /^index|^\?new/.test(x.path)).length === n, "  and the page does not load itself over and over");
    await c.close();

    /* a browser that cannot unpack */
    c = await context({ serviceWorkers: "block" });
    await set({});
    await c.addInitScript(() => { delete window.DecompressionStream; });
    await c.route("**/js/worker.js", (r) => r.fulfill({ contentType: "text/javascript", body: "self.DecompressionStream = undefined;" + fs.readFileSync(path.join(web, "js/worker.js"), "utf8") }));
    p = await visit(c, "#study");
    await p.click(".sf-row:has-text('Preflop')");
    ok(await p.waitForSelector("#main .grid13", { timeout: 40000 }).then(() => true, () => false), "without DecompressionStream the charts are there as well");
    ok(!(await call("__log")).some((x) => /\.bin$/.test(x.path)), "  and no file of raw bytes is asked for");
    await c.close();
  } finally {
    await b.close();
    host.kill();
    fs.rmSync(tmp, { recursive: true });
  }
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));
