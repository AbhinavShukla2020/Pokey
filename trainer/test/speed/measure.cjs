// How long a phone waits: node trainer/test/speed/measure.cjs [--runs 5] [--charts OTHER.bin --engine OTHER.wasm] [--zip] [--asis PATTERN] NAME=FOLDER...
//
// Start test/speed/host.mjs first (PORT, 8197). Every folder is a copy of web/, e.g. before=/tmp/before after=trainer/web. The copies
// are measured in turn, so that whatever else the machine does falls on all of them alike, and the middle of the runs is given with the
// quickest and slowest. A 390 px page, the page's processor four times slower (workers are not slowed: Chromium cannot),
// 9 Mbit/s and 170 ms a round trip, nothing stored. With --again a second visit is measured: everything is stored, the host is only asked
// whether it is still current, and Practice has flops of its own from the first one.
//
// "practice hand" is the hand on the table, "practice answer" the moment it can be answered. Between the two a hand after the flop is
// played out (js/playout.js, a setting), up to 7 s in which nothing is loaded or solved for it. On a first visit there is no flop yet, so
// the first hand is one before the flop and both are the same: compare a first visit with a second one by "practice hand" only.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const path = require("path");
const args = process.argv.slice(2);
const take = (k, d) => { const i = args.indexOf("--" + k); return i < 0 ? d : args.splice(i, 2)[1]; };
const flag = (k) => { const i = args.indexOf("--" + k); return i >= 0 && !!args.splice(i, 1); };
const [runs, charts, engine, only] = [+take("runs", 5), take("charts"), take("engine"), take("only")];
const asIs = take("asis", ""); // files the host does not compress, such as "data/.*json"
const [zipBin, again, json] = [flag("zip"), flag("again"), flag("json")];
const copies = args.map((a) => a.split("="));
const port = process.env.PORT || 8197;
const base = `https://localhost:${port}/`;
const NET = { rtt: 170, mbps: 9, cache: again ? "no-cache" : "no-store", zipBin, asIs };
const swap = {};
if (charts) swap["data/preflop.bin"] = path.resolve(charts);
if (engine) swap["data/engine.wasm"] = path.resolve(engine);

/** What is waited for: where the app is opened, what must be on the page, what is pressed as soon as it is there, and whether to wait for it to be seen or only drawn. */
const WAITS = {
  "home read": ["home", ".ld-play, .hm-head h1"],
  "home hand": ["home", ".playing .hm-hand button.act", ".ld-play"],
  "practice read": ["practice", ".pr-big"],
  "practice hand": ["practice", ".screen.practice .pr-dock button.act", ".pr-big", "attached"],
  "practice answer": ["practice", ".screen.practice .pr-dock button.act", ".pr-big"],
  "study front": ["study", "#main .sf-flops button"],
  // Any other screen: its first own element.
  ...Object.fromEntries(["learn", "tutor", "progress", "play", "quickfire", "opening", "range", "more"].map((s) => [`screen ${s}`, [s, "#main .screen > :not([hidden]):not(.waiting)"]])),
};
const mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
const call = async (p, body) => (await fetch(base + p, body && { method: "POST", body: JSON.stringify(body) })).json();

/** The longest row of requests that each began after the one before had ended. */
function chain(log) {
  const l = [...log].sort((a, b) => a.end - b.end);
  l.forEach((x) => (x.deep = 1 + Math.max(0, ...l.filter((y) => y.end - y.at > 20 && y.end <= x.at && y.deep).map((y) => y.deep))));
  return Math.max(0, ...l.map((x) => x.deep));
}
/** Memory of the page with its workers, in MB, as macOS counts it. */
async function footprint(b) {
  try {
    const cdp = await b.newBrowserCDPSession();
    const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
    return Math.max(...processInfo.filter((x) => x.type === "renderer").map((x) => {
      const m = execFileSync("footprint", ["-p", String(x.id)], { stdio: ["ignore", "pipe", "ignore"] }).toString().match(/Footprint: ([\d.]+) (KB|MB|GB)/i);
      return m ? m[1] * { KB: 1 / 1024, MB: 1, GB: 1024 }[m[2]] : 0;
    }));
  } catch (e) { return NaN; }
}

(async () => {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const out = {};
  const key = await call("__key");
  for (let n = 0; n < runs; n++) for (const [name, folder] of copies) {
    const b = await chromium.launch({ args: [`--host-resolver-rules=MAP fonts.googleapis.com:443 127.0.0.1:${port}, MAP fonts.gstatic.com:443 127.0.0.1:${port}`, `--ignore-certificate-errors-spki-list=${key}`] });
    for (const [wait, [hash, sel, click, state]] of Object.entries(WAITS)) {
      if (only && !wait.includes(only)) continue;
      const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const visit = async () => {
        const p = await c.newPage();
        const cdp = await c.newCDPSession(p);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await call("__set", { ...NET, root: path.resolve(folder), swap });
        const t0 = Date.now();
        p.goto(base + "#" + hash).catch(() => {});
        if (click) await p.locator(click).first().click({ timeout: 90000 });
        await p.locator(sel).first().waitFor({ timeout: 90000, state: state || "visible" });
        const ms = Date.now() - t0;
        const log = (await call("__log")).filter((x) => !x.path.startsWith("css2"));
        const got = log.filter((x) => x.bytes);
        const paint = await p.evaluate(() => performance.getEntriesByName("first-contentful-paint")[0]?.startTime);
        const r = { ms, paint, files: got.length, kb: got.reduce((a, x) => a + x.bytes, 0) / 1024, chain: chain(log.filter((x) => x.end <= ms)) };
        return [p, r];
      };
      let [p, r] = await visit();
      if (again) {
        await p.waitForTimeout(6000); // let it finish and store what it stores
        await p.close();
        [p, r] = await visit();
      } else if (wait === "study front") r.mb = await footprint(b);
      ((out[wait] ??= {})[name] ??= []).push(r);
      if (process.env.LOG) require("fs").writeFileSync(`${process.env.LOG}-${name}-${wait.replace(" ", "-")}.json`, JSON.stringify(await call("__log"), null, 1));
      await c.close();
    }
    await b.close();
  }
  if (json) return console.log(JSON.stringify(out));
  for (const [wait, by] of Object.entries(out)) for (const [name, l] of Object.entries(by)) {
    const of = (k) => mid(l.map((x) => x[k] ?? NaN));
    const s = (x) => (x / 1000).toFixed(1);
    console.log(`${wait.padEnd(15)} ${name.padEnd(8)} ${s(of("ms"))} s (${s(Math.min(...l.map((x) => x.ms)))} to ${s(Math.max(...l.map((x) => x.ms)))}), first paint ${s(of("paint"))}, ${of("files")} files, ${Math.round(of("kb"))} KB, chain ${of("chain")}${l[0].mb ? `, ${Math.round(of("mb"))} MB` : ""}`);
  }
})();
