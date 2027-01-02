// NODE_PATH=<playwright>/node_modules URL=... node limps.test.cjs   Study before the flop on a small phone: every limp, the raise over
// it and the limper's own raise give a sensible page, also where the solver has no answer, and nothing is cut off.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, reducedMotion: "reduce" });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(url + "#study");
  await p.click(".sf-row:has-text('Preflop')");
  await p.waitForSelector(".wk-acts button");
  const to = async (line) => {
    await p.evaluate((l) => import("/js/app.js").then((m) => m.go("study", { line: l, players: 6, stack: 100 })), line);
    await p.waitForTimeout(700);
  };
  const text = (s) => p.locator(s).first().evaluate((e) => e.textContent);
  const cut = () => p.evaluate(() => [...document.querySelectorAll("#main .seg button, #main select")].filter((e) => {
    if (!e.offsetWidth) return false;
    if (e.tagName !== "SELECT") return e.scrollWidth > e.clientWidth + 1 || e.parentElement.clientWidth < e.offsetWidth;
    const c = document.createElement("canvas").getContext("2d");
    const s = getComputedStyle(e);
    c.font = s.font;
    return e.classList.contains("pf-both") && c.measureText(e.selectedOptions[0].text).width > e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) + 1;
  }).map((e) => e.textContent.slice(0, 20)));
  for (let l = 0; l < 5; l++) {
    const iso = [...Array(l).fill("f"), "c", ...Array(4 - l).fill("f"), "r4"];
    for (const [name, line] of [["raise", iso], ["re-raise", [...iso, "r14"]], ["shove", [...iso, "a"]]]) {
      await to(line);
      const none = await p.locator(".pf-none").count();
      const says = await text(".wk-acts");
      ok(none ? !/\d%/.test(says) && !/how it is played/.test(says) : /\d%/.test(says), `limp from seat ${l}, ${name}: ${none ? "no answer, and no figures" : "an answer"}`);
      ok(!/open|3-bet/.test(await text(".wk-main .wk-say h2")), `and it is named for what it is: ${await text(".wk-main .wk-say h2")}`);
    }
    await to([...iso, "r14", "c"]);
    const c = await cut();
    ok(!c.length && (await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)), `the flop after it fits 360 px ${c.join(", ")}`);
  }
  const pot = () => text(".wk-main .wk-say .soft.num");
  await to(["c", "f", "f", "r4", "f", "f", "r14", "c"]);
  ok(/re-raised pot/.test(await pot()), `limp, raise, re-raise: ${await pot()}`);
  await to(["c", "f", "f", "r4", "f", "f", "c"]);
  ok(/, raised pot/.test(await pot()), `limp, raise: ${await pot()}`);
  await p.waitForTimeout(300);
  ok(/no good answer for how UTG got here/.test(await p.locator(".wk-main .notice").allInnerTexts().then((l) => l.join(" "))), "and the limper's range is called a guess");
  await to(["f", "f", "f", "r2.5", "f", "r11", "c"]);
  await p.waitForTimeout(300);
  ok(!/got here/.test(await p.locator(".wk-main .notice").allInnerTexts().then((l) => l.join(" "))), "a trained line is not");
  ok(/3-bet pot/.test(await pot()), `and a 3-bet pot stays one: ${await pot()}`);
  const rough = () => p.locator(".notice.rough, .notice.rougher").allInnerTexts().then((l) => l.join(" "));
  await to(["f", "f", "f", "r2.5"]);
  ok((await rough()) === "", "a raise and no more: nothing is said about a rough answer");
  await to(["f", "f", "f", "r2.5", "f", "r11"]);
  ok(/3-bet|rough guide/.test(await rough()), `a 3-bet is called rougher: ${await rough()}`);
  await to(["f", "f", "r2.5", "c", "r11"]);
  ok(/3-bet|rough guide/.test(await rough()), `a squeeze is called rougher: ${await rough()}`);
  await to(["f", "f", "f", "f", "c"]);
  ok(/small blind limps far more|Blind against blind .*rough guide/.test(await rough()), `a limp is called rougher: ${await rough()}`);
  await to(["c", "c", "c", "c", "c", "x"]);
  ok((await text(".wk-main .wk-say h2")) === "SB, BB, UTG, HJ, CO and BTN see a flop", "many players are a list");
  ok(!errs.length, `no errors ${errs.slice(0, 2)}`);
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
