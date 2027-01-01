// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node several-in.test.cjs   On the page: a drill with limpers or callers in says why it is closed, and Study asks no graded question there. SHOTS=<folder> keeps pictures.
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
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const go = (to, o) => p.evaluate(([t, x]) => import("/js/app.js").then((m) => (m.go(t, x), 0)), [to, o]);
    const shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}-${width}.png` });
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    for (const drill of ["limpers", "squeeze", "live-pots"]) {
      await go("practice", { drill });
      await p.waitForFunction(() => /we do not know the right play well enough/.test(document.body.innerText));
      if (drill === "squeeze") await shot("closed");
      ok(!(await p.$(".pr-dock .act")), `${width}: ${drill} deals nothing and says why`);
      await p.waitForTimeout(400);
    }
    for (const [line, shut] of [[["c", "f", "f"], true], [["f", "r2.5", "c", "f", "f"], true], [["f", "f", "f", "r2.5", "f"], false]]) {
      await go("study", { mode: "preflop", line, players: 6 });
      await p.waitForSelector(".board13");
      await p.waitForTimeout(500);
      const says = await p.locator(".notice.rougher, .notice.rough").allInnerTexts().then((l) => l.join(" "));
      ok(shut === /nothing is graded here/.test(says) && shut === !(await p.$(".quiz-start")), `${width}: Study after ${line.join(" ")}: ${shut ? "says that nothing is graded, and has no quiz" : "has its quiz"}`);
      if (shut) await shot("study-" + line.length);
    }
    // A play in such a spot, as Play and own hands show it.
    const g = await p.evaluate(async () => {
      const [M, E, P, C, S] = await Promise.all(["model", "engine", "preflop-why", "cards", "study-say"].map((f) => import(`/js/${f}.js`)));
      const line = ["c", "f", "f"];
      const d = await P.weigh(M.preflopDecision(await E.preflop(line), line, C.parse("KsJs")));
      const x = M.grade(d, 0);
      return [M.labelOf(x), M.toneOf(x), M.unsureSay(x)];
    });
    ok(g[0] === "Not graded" && g[1] === "soft" && /limper or a caller/.test(g[2]), `${width}: ${g.join(" / ")}`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: nothing is cut`);
    ok(!errs.length, "no errors " + errs.slice(0, 2).join("\n"));
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
