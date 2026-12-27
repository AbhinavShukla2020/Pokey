// NODE_PATH=<playwright>/node_modules URL=... node typed-board.test.cjs   Custom solver: three typed cards without a stored flop lead to the closest stored one.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  p.setDefaultTimeout(30000);
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(url + "#home");
  await p.waitForFunction(() => document.querySelector("#app, main")?.innerText.length > 40);
  // A flop that is not stored for the button against the big blind, whatever flops this copy has.
  const typed = await p.evaluate(async () => {
    const [{ libraryIndex }, { canon }, { go }] = await Promise.all(["tree.js", "flop-pool.js", "app.js"].map((f) => import("/js/" + f)));
    const have = new Set((await libraryIndex()).map((x) => canon(x.board)));
    go("study", { mode: "solver" });
    return ["Ks9h4d", "Qs7h3d", "Js6h2d", "Ts8h3d", "As8h3d", "Kh7d2c"].find((x) => !have.has(canon(x))) || "";
  });
  await p.waitForSelector("[aria-label='Board as text']");
  const preset = p.locator("button:text-is('BTN vs BB, raised pot')");
  if (await preset.count()) await preset.first().click();
  await p.fill("[aria-label='Board as text']", typed);
  const near = p.locator(".notice .btn", { hasText: "closest solved flop" });
  ok(await near.waitFor({ timeout: 10000 }).then(() => true, () => false), `${typed}: the closest stored flop is offered`);
  const text = (await near.count()) ? await near.innerText() : "";
  ok(/flop, [2-9TJQKA10]+[♠♥♦♣] [2-9TJQKA10]+[♠♥♦♣] [2-9TJQKA10]+[♠♥♦♣]$/.test(text), `named by its cards: "${text}"`);
  if (text) {
    await near.click();
    ok(await p.waitForSelector(".sp, .strip, .mix, .flop-btn, .matrix", { timeout: 30000 }).then(() => true, () => false), "and opens");
  }
  ok(!errs.length, "no errors " + (errs[0] || ""));
  await b.close();
  process.exitCode = failed ? 1 : 0;
})();
