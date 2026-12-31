// NODE_PATH=<playwright>/node_modules URL=... node first-units.test.cjs   Whoever comes for the first time reads what a size is counted in:
// "Raise to 2.5 big blinds" on the first page, in the questions for the tutor and on the first hand; dollars carry their sign and nothing more.
const { chromium, webkit } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const BARE = /(?:raise|raising|bet|betting|all-in)(?: to)? \d+(?:\.\d+)?(?![\d.%]| ?(?:bb|big blinds?)\b)/i;

(async () => {
  const b = await (process.env.ENGINE === "webkit" ? webkit : chromium).launch();
  for (const [width, height] of [[360, 740], [1280, 800]]) {
    const at = `at ${width}`;
    const p = await (await b.newContext({ viewport: { width, height }, reducedMotion: "reduce" })).newPage();
    p.setDefaultTimeout(60000);
    await p.goto(url);
    await p.waitForSelector(".hm-dock .tell");
    await p.waitForSelector(".su-game");
    await p.waitForFunction(() => /Raise to 2\.5/.test(document.body.innerText), null, { timeout: 20000 });
    await p.waitForFunction(() => /raising to 2\.5/i.test(document.body.innerText), null, { timeout: 20000 }).catch(() => {});
    const page = await p.innerText("body");
    ok(/Raise to 2\.5 (bb|big blinds)/.test(page) && /raising to 2\.5 (bb|big blinds)/i.test(page) && !BARE.test(page), `the first page says big blinds ${at} ${BARE.exec(page)?.[0] || ""}`);
    const labels = await p.$$eval(".hm-dock .tell", (l) => l.map((e) => e.ariaLabel).join(", "));
    ok(!BARE.test(labels), `and so does a screen reader ${at}: ${labels}`);
    await p.click("text=Deal me a hand");
    await p.waitForSelector(".hm-dock button.act");
    await p.waitForTimeout(500);
    const asked = await p.$$eval(".hm-dock button.act", (l) => l.map((e) => ({ t: e.innerText, cut: e.scrollWidth > e.clientWidth + 1 })));
    ok(asked.some((x) => /\d (bb|big blinds)/.test(x.t)) && !asked.some((x) => BARE.test(x.t) || x.cut), `the first hand ${at}: ${asked.map((x) => x.t.replace(/\n/g, " ")).join(", ")}`);
    await p.click(".hm-dock button.act >> nth=0");
    await p.waitForSelector(".hm-dock .tell");
    const told = await p.$$eval(".hm-dock .tell", (l) => l.map((e) => ({ t: e.innerText, cut: e.scrollWidth > e.clientWidth + 1 })));
    ok(told.some((x) => /to [\d.]+ (bb|big blinds)/.test(x.t)) && !told.some((x) => BARE.test(x.t) || x.cut), `and its answer ${at}`);
    await p.context().close();
  }
  const p = await (await b.newContext()).newPage();
  await p.goto(url);
  const w = await p.evaluate(() => import("/js/table-money.js").then(({ writer }) => [writer(0), writer(2)].map((u) => [{ t: "r", to: 2.5 }, { t: "f" }, { t: "r", to: 100, allin: true }].map((a) => u.full(a)).join(", "))));
  ok(w[0] === "Raise to 2.5 bb, Fold, All-in 100 bb" && w[1] === "Raise to $5, Fold, All-in $200", `amounts: ${w.join(" / ")}`);
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
