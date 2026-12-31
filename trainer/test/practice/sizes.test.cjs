// NODE_PATH=<playwright>/node_modules URL=... node sizes.test.cjs   On stored flops with one river size, no verdict of Practice names a bet size: the
// solution can tell that a hand bets, not how much (js/menu.js). Also: every answer fits a small phone.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const MIXED = { t: 1, k: "btn-bb-Jh7s4s|0", d: "cbet-ip", s: 1, c: [8, 9], b: [38, 23, 11], p: "BTN", a: 2, acts: ["x", "b1.81", "b4.12", "b7.15"], f: [0, 0, 43, 57], e: [10.79, 11.54, 11.62, 11.6], g: "best", l: 0, pot: 5.5, n: "BTN vs BB, raised pot", off: 0.001 };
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
    await p.waitForSelector(".co-lead, .co-tip");
    await p.waitForTimeout(350);
    const r = await p.evaluate(() => ({ grade: document.querySelector(".pr-grade").innerText.replace(/\s+/g, " "), under: (document.querySelector(".co-lead") || document.querySelector(".co-tip")).getBoundingClientRect().bottom - document.querySelector(".pr-next").getBoundingClientRect().top }));
    n++;
    const m = /Better: ([^.]*?(?:\d\.\d)?[^.]*)\./.exec(r.grade);
    better += !!m;
    if (m && /\d|small|big|pot/.test(m[1])) said.push(r.grade);
    if (r.under > 0) tall.push(`${Math.round(r.under)} px: ${r.grade}`);
    await p.goto(url + "#home");
  }
  // A size was picked, and the tiles show how often the solver takes that one. The words beside the grade speak of betting at all, and must not read as if they spoke of the size.
  await p.evaluate(async (spot) => (await import("/js/app.js")).go("practice", { attempt: spot }), MIXED);
  await p.waitForSelector(".pr-grade");
  const mixed = await p.evaluate(() => ({ line: document.querySelector(".pr-grade .num").innerText, tile: document.querySelector(".pr-dock .act:nth-child(3)")?.innerText || document.querySelector(".pr-dock").innerText }));
  ok(/^The solver bets \d+% of the time, in several sizes/.test(mixed.line), `"${mixed.line}" beside ${mixed.tile.replace(/\s+/g, " ")}`);
  ok(n > 20 && better > 3, `${n} answers looked at, ${better} name a better play`);
  ok(!said.length, "none names a size " + said.slice(0, 3).join(" | "));
  ok(tall.length <= 1, "the reason fits above Next " + tall.slice(0, 3).join(" | "));
  ok(!errs.length, "no errors " + errs[0]);
  await b.close();
  process.exitCode = failed ? 1 : 0;
})();
