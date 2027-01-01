// NODE_PATH=<playwright>/node_modules node turn-again.test.cjs   A sitting of turn questions on two flops: no flop comes twice with the same turn.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  await ctx.addInitScript(() => (globalThis.pokeyLate = "on")); // its turns and rivers are looked at with their grades, also while trust.js holds those back
  // The real library, cut down to two flops of one pot.
  await ctx.route("**/data/flops/index.json", async (r) => {
    const l = await (await r.fetch()).json();
    l.pots = l.pots.filter((x) => x.same.match === "utg-bb").map((x) => ({ ...x, flops: x.flops.slice(0, 2) }));
    await r.fulfill({ json: l });
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-big");
  await p.evaluate(() => import("/js/settings.js").then((m) => (m.setSetting("playOut", false), m.setSetting("playOn", false))));
  const had = () => p.evaluate(async () => {
    const [S, D, C] = await Promise.all(["store", "drills", "cards"].map((f) => import(`/js/${f}.js`)));
    return S.all("sessions").flatMap((s) => s.hands).filter((h) => h.b.length === 4).map((h) => D.turnName(C.names(h.b)));
  });
  const run = async (n) => {
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { drill: "turn-barrel" })));
    // Spots before the flop come in between while a turn is being solved, so it goes on until there are enough turns.
    for (let i = 0; i < 12 * n && (await had()).length < n; i++) {
      if (i) await p.keyboard.press("Space");
      await p.waitForSelector(".act", { timeout: 90000 });
      await p.keyboard.press("1");
      await p.waitForSelector(".pr-next");
    }
  };
  await run(16);
  const one = await had();
  ok(one.length === 16, `${one.length} turn questions answered`);
  const flops = new Set(one.map((k) => k.slice(0, 6))).size;
  ok(flops === 2, `on ${flops} flops`);
  ok(new Set(one).size === one.length, `never the same flop with the same turn (${one.length - new Set(one).size} came again)`);
  // The next day knows it too: the answers are what is remembered, not the page.
  await p.waitForTimeout(500);
  await p.reload();
  await p.waitForSelector("#rail", { state: "attached" });
  await run(24);
  const two = await had();
  ok(two.length === 24 && new Set(two).size === 24, `nor after the page was opened again (${two.length - new Set(two).size} of ${two.length} came again)`);
  ok(!errs.length, "no errors " + errs.join("\n").slice(0, 400));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
