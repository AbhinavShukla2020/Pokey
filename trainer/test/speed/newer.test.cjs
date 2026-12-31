// NODE_PATH=<playwright>/node_modules node newer.test.cjs   A page of the hosted copy that is still open when a new version arrives: its flop files are
// gone and its other scripts are those of the new version. It has to say so and load again, not blame the connection, search on or mix the two.
// Starts its own host (PORT, 8196) and stops it. ENGINE=webkit too.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { ours } = require("./ours.cjs");
const pw = require("playwright");
const web = path.join(__dirname, "../../web");
process.exitCode = 1;
const port = process.env.PORT || 8196;
const base = `http://localhost:${port}/`;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const call = async (p, body) => (await fetch(base + p, body && { method: "POST", body: JSON.stringify(body) })).json();

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-newer-"));
  const { flopBytes } = await import("../flops/sample.mjs");
  const { entries } = await import("../../web/js/stored.js");
  /** A hosted copy with the sample flop under one board in two versions, so that the older one's file is gone in the newer. */
  const make = async (name, change, first) => {
    const dir = path.join(tmp, name);
    fs.cpSync(web, dir, { recursive: true });
    const at = path.join(dir, "data/flops/");
    const list = entries(JSON.parse(flopBytes(path.join(web, "data/flops/index.json")))).filter((x) => x.id === "btn-bb4-Kd8c5h");
    const b = flopBytes(path.join(web, "data/flops/btn-bb4-Kd8c5h.bin"));
    for (const f of fs.readdirSync(at)) if (f.endsWith(".bin")) fs.unlinkSync(at + f);
    fs.writeFileSync(at + list[0].id + ".bin", b);
    fs.writeFileSync(at + "index.json", JSON.stringify(list));
    first?.(dir);
    await (await import("../../pack.mjs")).prepare(dir);
    change?.(dir);
    return dir;
  };
  const old = await make("old");
  // The next release: other scripts, and the flop's file under another name.
  const now = await make("now", (dir) => {
    const f = fs.readdirSync(path.join(dir, "data/flops")).find((x) => x.startsWith("btn-bb4"));
    fs.rmSync(path.join(dir, "data/flops", f));
  }, (dir) => fs.appendFileSync(path.join(dir, "js/quickfire.js"), "\nwindow.fromTheNewVersion = true;\n"));
  const SET = JSON.parse(fs.readFileSync(path.join(now, "files.json"), "utf8")).set;
  // The release after that one: the host has let go of the scripts this page was made of. `now` still has them (batches.mjs --later).
  const later = path.join(tmp, "later");
  fs.cpSync(now, later, { recursive: true });
  for (const f of fs.readdirSync(path.join(old, "js"))) if (f.startsWith("in-")) fs.copyFileSync(path.join(old, "js", f), path.join(now, "js", f));
  const host = spawn(process.execPath, [path.join(__dirname, "host.mjs"), port], { env: { ...process.env, PLAIN: "1" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((r) => host.stdout.once("data", r));
  const b = await pw[process.env.ENGINE || "chromium"].launch().catch((e) => (host.kill(), Promise.reject(e)));
  const set = (x) => call("__set", { rtt: 0, mbps: 0, cache: "no-cache", cut: "", miss: "", stall: "", swap: {}, root: old, ...x });
  const NEW = /There is a new version of Pokey\. Load the page again/;
  /** `list`: another files.json, there before the page looks at it for the first time. */
  const open = async (list) => {
    if (list) await set({ swap: { "files.json": list } });
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" });
    await c.addInitScript(() => (window.pokeyAllSpots = true));
    // The page's own look at the list comes some time after its start, sooner or later as the computer is busy. Unless it is what is tested it has
    // been before, so that it does not load the page again in the middle of what is.
    if (!list) await c.addInitScript(() => (window.requestIdleCallback = () => 0));
    const p = await c.newPage();
    p.setDefaultTimeout(60000);
    p.errs = [];
    p.loads = 0;
    p.on("pageerror", (e) => p.errs.push(e.message));
    p.on("framenavigated", (f) => f === p.mainFrame() && !/#/.test(f.url()) && p.loads++);
    await p.goto(base);
    await p.waitForSelector("#main .screen > :not([hidden])");
    const index = () => p.evaluate(([f, n]) => import(new URL(f, document.baseURI).href).then((m) => m[n].libraryIndex()), ours(old, "tree.js"));
    // A page whose list does not fit may load itself again at this very moment; then the page that comes is asked.
    await index().catch(async (e) => {
      if (!list || !/context was destroyed|navigation/.test(e.message)) throw e;
      await p.waitForSelector("#main .screen > :not([hidden])");
      await index();
    });
    return [c, p];
  };
  const go = (p, n, o) => p.evaluate(([n, o]) => import(new URL("js/app.js", document.baseURI).href).then((m) => m.go(n, o)), [n, o]);
  const says = (p) => p.waitForFunction((re) => new RegExp(re).test(document.querySelector("#main").innerText), NEW.source, { timeout: 20000 }).then(() => true, async () => (console.log("     it says: " + (await p.innerText("#main")).replace(/\s+/g, " ").slice(0, 300)), false));
  const button = (p) => p.getByRole("button", { name: "Load the page again" });
  try {
    await set({});
    let [c, p] = await open();
    await set({ root: now });
    await go(p, "practice", { drill: "4bet-pots" });
    ok(await says(p), "Practice: the flops are gone, and it says that there is a new version");
    const asked = (await call("__log")).filter((x) => /data\/flops\/btn/.test(x.path)).length;
    ok(asked <= 6, `  without asking for one file after the other (${asked})`);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/newer-practice.png" });
    await Promise.all([p.waitForEvent("load"), button(p).click()]);
    await p.waitForSelector("#main .screen > :not([hidden])");
    ok((await p.evaluate(() => window.pokeyData.set)) === SET, "  and its button brings that version");
    ok(!p.errs.length, "no errors " + p.errs.join());
    await c.close();

    await set({});
    [c, p] = await open();
    await set({ root: now });
    await go(p, "study", { mode: "flops", id: "btn-bb4-Kd8c5h" });
    ok(await says(p), "Study says it too");
    await c.close();

    // Study was open already: its other parts are scripts of their own, and flops it has not opened are gone.
    await set({});
    [c, p] = await open();
    await go(p, "study", { mode: "preflop" });
    await p.waitForSelector(".study .grid13");
    await p.waitForTimeout(800);
    await set({ root: now });
    await p.locator(".study .seg button", { hasText: "Solved flops" }).first().click();
    ok(await says(p), "  also in a part of it that was not open before");
    ok(!/export|module/.test(await p.innerText("#main")), "  without the words of a program error");
    await c.close();
    await set({});
    [c, p] = await open();
    await go(p, "study", { mode: "flops" });
    await p.waitForSelector(".study .fl-list, .study table, .study .lib-row, .study button");
    await p.waitForTimeout(800);
    await set({ root: now });
    await go(p, "study", { mode: "flops", id: "btn-bb4-Kd8c5h" });
    ok((await says(p)) && (await button(p).count()) === 1, "  and for a flop, with the button");
    await c.close();

    await set({});
    [c, p] = await open();
    await set({ root: now });
    await go(p, "quickfire");
    ok(await says(p), "a screen that would come from the new version does not open on the old page");
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "  and that fits the screen");
    await Promise.all([p.waitForEvent("load"), button(p).click()]);
    ok(await p.waitForFunction(() => window.fromTheNewVersion && document.querySelector("#main .quickfire")?.firstChild).then(() => true, () => false), "  after its button it does");
    ok(!p.errs.length, "no errors " + p.errs.join());
    await c.close();

    // Two releases behind: the scripts of the screens it has not opened are gone.
    for (const [to, what] of [["study", "a screen"], ["quickfire", "another"]]) {
      await set({});
      [c, p] = await open();
      await set({ root: later });
      await go(p, to);
      ok(await says(p), `a page two versions behind: ${what} says that there is a new one, not that the connection is bad`);
      await Promise.all([p.waitForEvent("load"), p.locator("#main button.btn.main").first().click()]);
      ok(await p.waitForFunction((s) => document.querySelector(`#main .screen.${s}`)?.innerText.length > 20 && !document.querySelector("#main .load"), to).then(() => true, () => false), "  and its button opens it");
      ok((await p.evaluate(() => window.pokeyData.set)) === SET, "  on that version");
      await c.close();
    }

    // A host whose list never fits the page: once is enough.
    const odd = path.join(tmp, "odd.json");
    fs.writeFileSync(odd, fs.readFileSync(path.join(old, "files.json"), "utf8").replace('"set":"', '"set":"x'));
    await set({ swap: { "files.json": odd } });
    [c, p] = await open();
    await go(p, "more");
    if (await says(p)) await Promise.all([p.waitForEvent("load"), button(p).click()]);
    await p.waitForSelector("#main .screen > :not([hidden])");
    await go(p, "play");
    ok(await p.waitForSelector(".playsit", { timeout: 20000 }).then(() => true, () => false), "a list that does not fit the page keeps nobody out after one more load");
    await c.close();

    // The same found by the page's own look after its start, before the player has touched anything: it loads itself again, and that was the once.
    await set({});
    [c, p] = await open(odd);
    ok(await p.waitForFunction(() => sessionStorage.getItem("pokey-tried")).then(() => true, () => false), "a page that sees such a list by itself loads itself again");
    await p.waitForSelector("#main .screen > :not([hidden])");
    await go(p, "play");
    ok(await p.waitForSelector(".playsit", { timeout: 20000 }).then(() => true, () => false), "  and then opens the next screen without asking");
    await c.close();

    // Without a connection it is the connection.
    await set({});
    [c, p] = await open();
    await set({ miss: "data/flops/btn|files\\.json" });
    await go(p, "practice", { drill: "4bet-pots" });
    ok(await p.waitForFunction(() => /could not be loaded\. Check your connection/.test(document.querySelector("#main").innerText)).then(() => true, () => false), "files out of reach without a new version: the connection, as before");
    await c.close();
  } finally {
    await b.close();
    host.kill();
    fs.rmSync(tmp, { recursive: true });
  }
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));
