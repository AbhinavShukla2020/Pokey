// NODE_PATH=<playwright>/node_modules node hosted.test.cjs   The hosted copy as a guest meets it, whom the host hands no .bin file, and as its owner
// does: every place that needs charts, a solved flop or a multiway pot. Starts its own host (PORT, 8199) and stops it. ENGINE=webkit too.
// COPY=<folder from trainer/hosted.sh> looks at that one; otherwise web/ is made ready here.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { ours } = require("./ours.cjs");
const pw = require("playwright");
const web = path.join(__dirname, "../../web");
process.exitCode = 1; // until the end is reached: a host that does not start would otherwise end this quietly, as if all were well
const port = process.env.PORT || 8199;
const base = `http://localhost:${port}/`;
const kind = process.env.ENGINE || "chromium";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const call = async (p, body) => (await fetch(base + p, body && { method: "POST", body: JSON.stringify(body) })).json();

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-hosted-"));
  let app = process.env.COPY && path.resolve(process.env.COPY);
  if (!app) {
    fs.cpSync(web, (app = path.join(tmp, "app")), { recursive: true });
    // As hosted.sh does it: that page has no home-screen install, so nothing of it is asked for by index.html.
    const page = path.join(app, "index.html");
    fs.writeFileSync(page, fs.readFileSync(page, "utf8").split("\n").filter((l) => !/rel="(manifest|icon|apple-touch-icon)"|apple-mobile-web-app-title|js\/install\.js/.test(l)).join("\n"));
    await (await import("../../pack.mjs")).prepare(app);
  }
  const files = fs.readdirSync(app, { recursive: true }).filter((f) => fs.statSync(path.join(app, f)).isFile());
  const sizes = files.map((f) => fs.statSync(path.join(app, f)).size);
  ok(!files.some((f) => f.endsWith(".bin")), "the copy has no .bin file");
  // A version at the host holds 256 MiB, with what the version before leaves behind counted in (batches.mjs plans that). 204.6 MB are live since 31 December 2026; 235 leave room for the rest.
  ok(Math.max(...sizes) <= 16 * 2 ** 20 && sizes.reduce((a, b) => a + b) < 235e6, `no file above 16 MiB, ${(sizes.reduce((a, b) => a + b) / 1e6).toFixed(1)} MB in ${files.length} files`);
  // Where the last release is still beside it, as at the host.
  const both = path.join(tmp, "both");
  fs.cpSync(web, both, { recursive: true });
  fs.cpSync(app, both, { recursive: true });

  const host = spawn(process.execPath, [path.join(__dirname, "host.mjs"), port], { env: { ...process.env, PLAIN: "1" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((r) => host.stdout.once("data", r));
  const b = await pw[kind].launch().catch((e) => (host.kill(), Promise.reject(e)));
  try {
    for (const [who, rules] of [["a guest", { root: app, miss: "\\.bin$" }], ["the owner, .bin files of the last release still there", { root: both, miss: "" }]]) {
      console.log(who);
      await call("__set", { rtt: 0, mbps: 0, cache: "no-store", cut: "", stall: "", swap: {}, ...rules });
      const c = await b.newContext({ viewport: { width: 1280, height: 850 }, reducedMotion: "reduce" });
      const p = await c.newPage();
      const errs = [];
      p.on("pageerror", (e) => errs.push(e.message));
      p.setDefaultTimeout(60000);
      const go = (n, o) => p.evaluate(([n, o]) => import(new URL("js/app.js", document.baseURI).href).then((m) => m.go(n, o)), [n, o]);
      const there = (s, what) => p.waitForSelector(s).then(() => ok(true, "  " + what), async () => ok(false, `  ${what}: ${(await p.locator("#main").innerText()).slice(0, 200)}`));
      const says = (s, re, what) => p.waitForFunction(([s, re]) => new RegExp(re).test(document.querySelector(s)?.innerText || ""), [s, re]).then(() => ok(true, "  " + what), () => ok(false, "  " + what));
      const answer = async (what) => {
        await there(".screen.practice .act", what);
        await p.waitForTimeout(600); // a tap right after the deal is taken for a slip
        await p.locator(".screen.practice .act").last().click();
        await there(".pr-next", "and marks the answer");
      };
      await p.goto(base);
      await p.click(".ld-play");
      await there(".playing .hm-hand button.act", "Home deals a hand");
      await go("practice", { drill: "bb-defend" });
      await answer("Practice deals before the flop");
      await go("practice", { drill: "3bet-pots" });
      await answer("Practice deals after the flop");
      for (const stack of [100, 40]) {
        await go("study", { mode: "preflop", line: ["f", "f", "f"], players: 6, stack });
        await there(".study .grid13", `Study shows the chart at ${stack} bb`);
        await says(".tiles", "Raise[\\s\\S]*\\d", "with its numbers");
      }
      const [flop, pot] = await p.evaluate(async ([tree, multi]) => {
        const at = ([f, n]) => import(new URL(f, document.baseURI).href).then((m) => m[n]);
        return [(await (await at(tree)).libraryIndex())[0], (await (await at(multi)).multiIndex())[0].file];
      }, [ours(app, "tree.js"), ours(app, "multiway-lib.js")]);
      await go("study", { mode: "flops", id: flop.id });
      await there(".study .grid13 [data-k]:not(.off)", "Study opens a stored flop");
      await go("study", { mode: "multi" });
      await p.locator(".mw-pot").first().click();
      await there(".mw-study .grid13 [data-k]:not(.off)", "Study opens a multiway pot");
      const log = await call("__log");
      ok(log.some((x) => x.path === flop.file) && log.some((x) => x.path === pot), "  both from their JSON files");
      ok(!log.some((x) => /\.bin$/.test(x.path)), "  no .bin file is asked for " + log.filter((x) => /\.bin$/.test(x.path)).map((x) => x.path).join());
      const lost = log.filter((x) => x.status >= 400 && x.path !== "api/me").map((x) => x.path); // (that one asks whether this is our own server)
      ok(!lost.length && !errs.length, `  nothing is missing, no errors ${lost.join()} ${errs.join()}`);
      await c.close();
    }
  } finally {
    await b.close();
    host.kill();
    fs.rmSync(tmp, { recursive: true });
  }
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));
