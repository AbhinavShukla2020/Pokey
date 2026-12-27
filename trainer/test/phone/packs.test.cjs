// NODE_PATH=<playwright>/node_modules node packs.test.cjs   Solved flops of the hosted copy on a phone, several to a file: fetched when opened, kept
// on the phone, and solved there when the file is missing or damaged. Starts its own host (PORT, 8199) and stops it. ENGINE=webkit too.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const pw = require("playwright");
const web = path.join(__dirname, "../../web");
process.exitCode = 1;
const port = process.env.PORT || 8199;
const base = `http://localhost:${port}/`;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const call = async (p, body) => (await fetch(base + p, body && { method: "POST", body: JSON.stringify(body) })).json();

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-packs-"));
  const app = path.join(tmp, "app");
  fs.cpSync(web, app, { recursive: true });
  // Two flops of one pot: the first that ships, and the same in other suits, which is enough to share a file.
  const net = globalThis.fetch;
  (await import("../core/shim.mjs")).install(); // for the app's modules in Node; the host below is asked over the real network
  const { resuit } = await import("../../web/js/flop-pool.js");
  globalThis.fetch = net;
  const zlib = require("zlib");
  const dir = path.join(app, "data/flops/");
  const list = JSON.parse(fs.readFileSync(dir + "index.json"));
  const first = list.find((x) => x.match === "btn-bb4") || list[0];
  const raw = fs.readFileSync(`${dir}${first.id}.bin`);
  const b0 = raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw;
  for (const p of [[1, 2, 3, 0]]) {
    const b = Buffer.from(resuit(b0.buffer.slice(b0.byteOffset, b0.byteOffset + b0.length), p));
    const board = JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0))).board;
    const id = `${first.match}-${board}`;
    fs.writeFileSync(`${dir}${id}.bin`, b);
    list.push({ ...first, id, board });
  }
  const both = list.filter((x) => x.match === first.match).map((x) => x.id);
  fs.writeFileSync(dir + "index.json", JSON.stringify(list));
  await (await import("../../pack.mjs")).prepare(app);
  const packs = fs.readdirSync(dir).filter((f) => f.startsWith(`${first.match}-2-`));
  ok(packs.length === 1 && !fs.readdirSync(dir).some((f) => f.endsWith(".bin")), "two flops of one pot are in one file " + packs);
  const pack = "data/flops/" + packs[0];
  const bad = path.join(tmp, "bad.json");
  fs.writeFileSync(bad, fs.readFileSync(path.join(app, pack), "utf8").replace('"ev":[[', '"ev":[[1'));

  const host = spawn(process.execPath, [path.join(__dirname, "../speed/host.mjs"), port], { env: { ...process.env, PLAIN: "1" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((r) => host.stdout.once("data", r));
  const b = await pw[process.env.ENGINE || "chromium"].launch().catch((e) => (host.kill(), Promise.reject(e)));
  const rules = { rtt: 0, mbps: 0, cache: "no-store", cut: "", stall: "", miss: "\\.bin$", swap: {}, root: app };
  const phone = async (init) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    if (init) await c.addInitScript(init);
    const p = await c.newPage();
    p.setDefaultTimeout(150000);
    p.errs = [];
    p.on("pageerror", (e) => p.errs.push(e.message));
    await p.goto(base);
    await p.waitForSelector("#main .screen > *");
    return [c, p];
  };
  const go = (p, n, o) => p.evaluate(([n, o]) => import(new URL("js/app.js", document.baseURI).href).then((m) => m.go(n, o)), [n, o]);
  const grid = ".study .grid13 [data-k]:not(.off)";
  const asked = async () => (await call("__log")).filter((x) => x.path === pack).length;
  const open = async (p, id) => (await go(p, "study", { mode: "flops", id }), await p.waitForSelector(grid));
  const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  try {
    await call("__set", rules);
    let [c, p] = await phone();
    ok((await asked()) === 0, "nothing is fetched before a flop is opened");
    await open(p, both[0]);
    await go(p, "home");
    await open(p, both[1]);
    ok((await asked()) === 1, `two flops of one file: fetched once (${await asked()})`);
    ok(!(await p.locator(".odd-size").count()), "nothing is said when all is well");
    await p.waitForTimeout(500);
    await p.reload();
    await p.waitForSelector("#main .screen > *");
    await call("__set", { ...rules, miss: "\\.bin$|data/flops/btn-bb4-2" });
    await open(p, both[0]);
    ok((await asked()) === 0 && !(await p.locator(".odd-size").count()), "after a reload the first one comes from the phone, with the file gone from the host");
    ok(!p.errs.length, "no errors " + p.errs.join());
    await c.close();

    [c, p] = await phone();
    await go(p, "study", { mode: "flops", id: both[0] });
    await p.waitForFunction(() => /could not be loaded, so this device is solving it/.test(document.querySelector("#main").innerText));
    ok(true, "a missing file: Study says that it solves the flop here");
    ok(await fits(p), "and that fits the screen");
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/lost-wait.png" });
    await p.waitForSelector(grid);
    ok(/could not be loaded, so this one was solved on this device/.test(await p.locator(".odd-size").innerText()) && (await fits(p)), "the solved flop says where it comes from");
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/lost-flop.png" });
    await go(p, "practice", { drill: "4bet-pots" });
    await p.waitForSelector(".screen.practice .act");
    await p.waitForTimeout(600);
    await p.locator(".screen.practice .act").last().click();
    await p.waitForSelector(".pr-next");
    ok(!p.errs.length, "Practice deals and marks from it, no errors " + p.errs.join());
    await c.close();

    // Practice first, with nothing on hand; the file is there but damaged.
    await call("__set", { ...rules, swap: { [pack]: bad } });
    [c, p] = await phone();
    await go(p, "practice", { drill: "4bet-pots" });
    const said = await p.waitForFunction(() => (/A solved flop could not be loaded, so this device is solving it/.test(document.querySelector("#main").innerText) ? "said" : document.querySelector(".screen.practice .act") ? "dealt" : false)).then((x) => x.jsonValue());
    ok(said === "said", "a damaged file: Practice says that it solves the flop here: " + said);
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + "/lost-practice.png" });
    await p.waitForSelector(".screen.practice .act");
    ok(!p.errs.length, "and deals a hand from it, no errors " + p.errs.join());
    await c.close();

    await call("__set", rules);
    [c, p] = await phone(() => Object.defineProperty(window, "indexedDB", { get() { throw new DOMException("no", "SecurityError"); } }));
    await open(p, both[0]);
    ok(!p.errs.length && !(await p.locator(".odd-size").count()), "where the page may store nothing the flop opens all the same " + p.errs.join());
    await c.close();
  } finally {
    await b.close();
    host.kill();
    fs.rmSync(tmp, { recursive: true });
  }
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));
