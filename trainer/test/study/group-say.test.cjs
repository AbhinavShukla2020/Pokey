// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node group-say.test.cjs   Filter by a card held and the sentence on the group, on a flop, a turn and a river. SHOTS=folder keeps pictures.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  for (const [w, height] of [[390, 844], [1280, 800]]) {
    const phone = w < 700;
    const c = await b.newContext({ viewport: { width: w, height }, hasTouch: phone, isMobile: phone });
    const p = await c.newPage();
    const errs = [];
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    p.on("pageerror", (e) => errs.push(e.stack));
    const at = (n) => `${n} at ${w}`;
    const go = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("study", x)), o);
    const tap = (s) => (phone ? p.tap(s) : p.click(s));
    const has = (s, t = 150000) => p.waitForSelector(s, { timeout: t }).then(() => true, () => false);
    await p.goto(url + "#study");
    await has(".sf-find");
    for (const [name, steps] of [["flop", [0]], ["turn", [0, 0, "2s"]], ["river", [0, 0, "2s", 0, 0, "9d"]]]) {
      await go({ mode: "flops", id: "btn-bb-Kh8s7s", steps });
      ok(await has('.wk .btn.mode[aria-label^="Filter"]'), at(`${name} is open`));
      ok(await p.locator(".group-says").isHidden(), at(`${name}: no sentence without a filter`));
      await tap('.wk .btn.mode[aria-label^="Filter"]');
      ok(await has('.chip-btn.holds:has-text("A♠")', 10000), at(`${name}: the ace of spades can be asked for`));
      await tap('.chip-btn.holds:has-text("A♠")');
      ok(await has(".group-says p", 20000), at(`${name}: ${await p.locator(".group-says p").first().innerText().catch(() => "")}`));
      ok(/Holds A♠/.test(await p.locator(".fchips").innerText()), at(`${name}: the filter in use is named`));
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at(`${name} fits`));
      if (phone) ok(await p.evaluate(() => [...document.querySelectorAll(".chip-btn.holds")].every((e) => e.getBoundingClientRect().height >= 39.5)), at("chips can be hit"));
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/gs-${name}-${w}.png`, fullPage: true });
      await tap(".fchip.all");
      ok(await p.waitForSelector(".group-says", { state: "hidden", timeout: 5000 }).then(() => true, () => false), at(`${name}: gone with the filter`));
    }
    ok(!errs.length, at("no errors " + errs.slice(0, 2).join(" | ")));
    await c.close();
  }
  await b.close();
  console.log(failed ? `${failed} FAILED` : "all fine");
  process.exit(failed ? 1 : 0);
})();
