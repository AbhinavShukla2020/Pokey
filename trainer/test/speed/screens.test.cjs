// NODE_PATH=<playwright>/node_modules node screens.test.cjs NEW [OLD AFTER]     Every screen of a hosted copy opens, in Chromium and in WebKit.
// NEW is what hosted.sh made. With OLD, the copy that was live before, and AFTER, what the host holds after the publish calls (batches.mjs), it also looks at a page that is open
// while the version changes: it has to find the modules it had not loaded yet, say that there is a new version, and open the screen after one tap. PORT, ENGINE (one of them only).
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const pw = require("playwright");
const port = process.env.PORT || 8199;
const base = `http://localhost:${port}/`;
const [NEW, OLD, AFTER] = process.argv.slice(2).map((d) => path.resolve(d));
const SCREENS = ["home", "practice", "study", "learn", "tutor", "progress", "quickfire", "play", "playbook", "opening", "range", "more"];
const call = async (p, body) => (await fetch(base + p, body && { method: "POST", body: JSON.stringify(body) })).json();
const set = (root) => call("__set", { rtt: 0, mbps: 0, cache: "no-store", cut: "", miss: "", stall: "", swap: {}, root });
let failed = 0;
const ok = (x, what) => { if (!x) failed++; console.log((x ? "ok   " : "FAIL ") + what); };
/** What the host did not have. This host has no accounts, which the app asks for. */
const lost = async () => [...new Set((await call("__log")).filter((x) => x.status >= 400 && !x.path.startsWith("api/")).map((x) => x.path))];

(async () => {
  const host = spawn(process.execPath, [path.join(__dirname, "host.mjs"), port], { env: { ...process.env, PLAIN: "1" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((yes, no) => { host.stdout.once("data", yes); host.once("exit", () => no(new Error(`no host on port ${port}`))); });
  try {
    for (const kind of process.env.ENGINE ? [process.env.ENGINE] : ["chromium", "webkit"]) {
      const b = await pw[kind].launch();
      const open = async (root, quiet) => {
        const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" });
        const p = await c.newPage();
        p.errs = [];
        p.on("pageerror", (e) => p.errs.push(e.message));
        if (quiet) await p.addInitScript(() => { window.requestIdleCallback = () => 0; }); // nothing is fetched ahead
        await set(root);
        await p.goto(base);
        ok(await p.waitForSelector(".ld-play, .hm-head h1", { timeout: 60000 }).then(() => true, () => false), `${kind}: Home opens`);
        return p;
      };
      const stands = (p, s) => p.waitForFunction((x) => {
        const m = document.querySelector("#main .screen." + (x === "tutor" ? "tutor-host" : x));
        return m?.firstElementChild && !m.querySelector(":scope > .waiting") && !/could not open|could not be loaded/.test(m.innerText) && m.innerText.trim().length > 20;
      }, s, { timeout: 40000 }).then(() => true, () => false);
      const to = (p, s) => p.evaluate((h) => { location.hash = h; }, s);

      let p = await open(NEW);
      for (const s of SCREENS) {
        await to(p, s);
        ok(await stands(p, s), `${kind}: ${s}`);
      }
      const gone = await lost();
      ok(!gone.length, `${kind}: the host has all it is asked for ${gone.join(" ")}`);
      ok(!p.errs.length, `${kind}: no errors ${p.errs.slice(0, 3).join(" | ")}`);
      await p.context().close();

      if (OLD) {
        p = await open(OLD, true);
        await set(AFTER);
        await call("__log");
        await to(p, "practice");
        const again = p.getByRole("button", { name: "Load the page again" }).first();
        ok(await again.waitFor({ timeout: 40000 }).then(() => true, () => false), `${kind}: a page of the version before says that there is a new one`);
        // Whatever it may still import is there and fits what it has.
        const kept = fs.readdirSync(path.join(AFTER, "js")).filter((f) => !fs.existsSync(path.join(NEW, "js", f)));
        const bad = await p.evaluate((l) => Promise.all(l.map((f) => import(new URL("js/" + f, document.baseURI).href).then(() => null, (e) => `${f}: ${e.message}`))).then((r) => r.filter(Boolean)), kept);
        ok(kept.length > (fs.existsSync(path.join(OLD, "js/practice.js")) ? 100 : 30) && !bad.length, `${kind}: it can load all of the ${kept.length} modules that stayed ${bad.slice(0, 4).join(" | ")}`);
        const none = await lost();
        ok(!none.length, `${kind}: nothing it asks for is missing ${none.slice(0, 6).join(" ")}`);
        await again.click();
        ok(await stands(p, "practice"), `${kind}: one tap opens Practice on the new version`);
        const now = (await call("__log")).map((x) => x.path);
        ok(now.some((f) => f.startsWith("js/in-")), `${kind}: which runs from the new files`);
        await p.context().close();
      }
      await b.close();
    }
  } finally {
    host.kill();
  }
  console.log(failed ? `${failed} failed` : "all good");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL", e); process.exit(1); });
