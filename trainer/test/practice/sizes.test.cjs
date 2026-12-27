// NODE_PATH=<playwright>/node_modules URL=... node sizes.test.cjs   On stored flops with one river size, no verdict of Practice names a bet size: the
// solution can tell that a hand bets, not how much (js/menu.js). Also: every answer fits a small phone.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" })).newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-big");
  // The sample flop of the test server is not one of them.
  const real = await p.evaluate(async () => (await (await import("/js/tree.js")).libraryIndex()).filter((x) => x.id !== "btn-bb4-Kd8c5h").length);
  if (!real) return console.log("skip: no stored flops here"), await b.close();
  const [said, tall] = [[], []];
  let [n, better] = [0, 0];
  for (const drill of ["vs-cbet", "cbet-ip"]) for (let i = 0; i < 16; i++) {
    await p.evaluate(async (drill) => (await import("/js/app.js")).go("practice", { drill }), drill);
    await p.waitForTimeout(100);
    await p.waitForSelector(".act", { timeout: 30000 });
    await p.waitForTimeout(400); // the answers show when the hand is played out, and a tap within 300 ms of that is taken for a slip
    if (/K.\s*8.\s*5/.test(await p.locator(".felt").innerText())) continue;
    await p.locator(".act").first().tap(); // fold, or check
    await p.waitForSelector(".pr-next");
    await p.waitForSelector(".co-lead");
    await p.waitForTimeout(350);
    const r = await p.evaluate(() => ({ grade: document.querySelector(".pr-grade").innerText.replace(/\s+/g, " "), under: document.querySelector(".co-lead").getBoundingClientRect().bottom - document.querySelector(".pr-next").getBoundingClientRect().top }));
    n++;
    const m = /Better: ([^.]*?(?:\d\.\d)?[^.]*)\./.exec(r.grade);
    better += !!m;
    if (m && /\d|small|big|pot/.test(m[1])) said.push(r.grade);
    if (r.under > 0) tall.push(`${Math.round(r.under)} px: ${r.grade}`);
    await p.goto(url + "#home");
  }
  ok(n > 20 && better > 3, `${n} answers looked at, ${better} name a better play`);
  ok(!said.length, "none names a size " + said.slice(0, 3).join(" | "));
  ok(tall.length <= 1, "the reason fits above Next " + tall.slice(0, 3).join(" | "));
  ok(!errs.length, "no errors " + errs[0]);
  await b.close();
  process.exitCode = failed ? 1 : 0;
})();
