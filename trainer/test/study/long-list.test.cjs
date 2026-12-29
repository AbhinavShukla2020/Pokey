// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node long-list.test.cjs   A pot with hundreds of solved flops on a phone and a computer.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[360, 740], [1280, 860]]) {
    const at = (n) => `${n} at ${w}`;
    const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 700, isMobile: w < 700 })).newPage();
    const errs = [];
    const files = [];
    p.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(e.stack));
    p.on("request", (r) => /data\/flops\/.*\.bin/.test(r.url()) && files.push(r.url()));
    const open = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("study", x)), o);
    await p.goto(url + "#study");
    const n = await p.evaluate(async () => (await (await import("/js/tree.js")).libraryIndex()).filter((x) => x.match === "btn-bb").length);
    await open({ mode: "flops", match: "btn-bb" });
    const rows = p.locator(".lib .report tbody tr");
    await rows.first().waitFor({ timeout: 60000 });
    ok(n > 100 && (await rows.count()) === 60, at(`60 of ${n} flops at first`));
    ok(!/…/.test(await p.innerText(".lib .report")), at("the equity is there at once"));
    ok(files.length === 0, at("the list opens without any solved flop"));
    const eq = async () => Number((await p.innerText(".lib-sum")).replace(/\s+/g, " ").match(/(\d+)% equity|equity (\d+)%/)?.slice(1).find(Boolean));
    ok((await eq()) > 45 && (await eq()) < 60, at("and so is the average"));
    const sum = await p.innerText(".lib-sum");
    const t = Date.now();
    await p.locator("[data-every]").click();
    ok((await rows.count()) === n, at("all of them when asked for"));
    ok(Date.now() - t < 3000, at("within three seconds"));
    ok((await p.innerText(".lib-sum")) === sum, at("the averages stay the same"));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at("nothing sticks out"));
    await open({ mode: "flops", id: "btn-bb-Kd8c5c" });
    await p.waitForSelector(".vsbar", { timeout: 60000 });
    ok(files.length === 1, at("one flop fetches one file"));
    ok(errs.length === 0, at("no errors" + errs.slice(0, 2).join()));
    if (process.env.SHOTS) { await open({ mode: "flops", match: "btn-bb" }); await rows.first().waitFor(); await p.waitForTimeout(500); await p.screenshot({ path: `${process.env.SHOTS}/long-${w}.png` }); }
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : "all fine");
  process.exit(failed ? 1 : 0);
})();
