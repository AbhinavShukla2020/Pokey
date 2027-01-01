// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node alone.test.cjs   On the page: the drills whose grades rested on our chart alone say why they are closed, Study shows the chart without a quiz, the table of two says what is not judged. SHOTS=<folder> keeps pictures.
const engine = require("playwright")[process.env.ENGINE || "chromium"];
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await engine.launch();
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    const ctx = await b.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
    await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false));
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const go = (to, o) => p.evaluate(([t, x]) => import("/js/app.js").then((m) => (m.go(t, x), 0)), [to, o]);
    const shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}-${width}.png` });
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    for (const drill of ["blinds", "vs-4bet", "short"]) {
      await go("practice", { drill });
      await p.waitForFunction(() => /we do not know the right play well enough/.test(document.body.innerText));
      await shot("closed-" + drill);
      ok(!(await p.$(".pr-dock .act")), `${width}: ${drill} deals nothing and says why`);
      await p.waitForTimeout(400);
    }
    for (const [name, o, shut] of [["small blind", { line: ["f", "f", "f", "f"] }, true], ["4-bet", { line: ["f", "f", "f", "r2.5", "f", "r10", "r24"] }, true], ["40 bb", { line: ["f", "f", "f"], stack: 40 }, true], ["button", { line: ["f", "f", "f"] }, false], ["big blind", { line: ["f", "f", "f", "r2.5", "f"] }, false], ["3-bet", { line: ["f", "f", "f", "r2.5", "f", "r10"] }, false]]) {
      await go("study", { mode: "preflop", players: 6, ...o });
      await p.waitForSelector(".board13");
      await p.waitForTimeout(700);
      const says = await p.locator(".notice.rougher, .notice.rough").allInnerTexts().then((l) => l.join(" "));
      ok(shut === /nothing is graded here/.test(says) && shut === !(await p.$(".quiz-start")), `${width}: Study, ${name}: ${shut ? "says that nothing is graded, and has no quiz" : "has its quiz"} (${says})`);
      await shot("study-" + name.replace(" ", "-"));
    }
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: nothing is cut`);
    ok(!errs.length, "no errors " + errs.slice(0, 2).join("\n"));
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
