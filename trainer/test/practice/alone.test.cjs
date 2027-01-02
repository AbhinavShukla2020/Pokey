// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node alone.test.cjs   On the page: the drills that no chart can grade say why they are closed, those that TSolver's chart grades deal, Study shows the chart without a quiz, the table of two says what is not judged. SHOTS=<folder> keeps pictures.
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
      // The words of the drill before are still there for a moment, so they are taken away first.
      await p.evaluate(() => document.getElementById("toast")?.replaceChildren());
      await go("practice", { drill });
      await p.waitForFunction(() => /we do not know the right play well enough/.test(document.body.innerText));
      await shot("closed-" + drill);
      ok(!(await p.$(".pr-dock .act")), `${width}: ${drill} deals nothing and says why`);
      await p.waitForTimeout(400);
    }
    // These two TSolver's chart grades: they deal.
    for (const drill of ["vs-open", "vs-3bet"]) {
      await go("practice", { drill });
      await p.waitForSelector(".pr-dock .act");
      await p.waitForTimeout(300);
      await shot("open-" + drill);
      ok((await p.innerText(".pr-bar")).includes(drill === "vs-open" ? "Facing an open" : "Facing a 3-bet"), `${width}: ${drill} deals`);
    }
    for (const [name, o, shut] of [["small blind", { line: ["f", "f", "f", "f"] }, true], ["4-bet", { line: ["f", "f", "f", "r2.5", "f", "r10", "r24"] }, true], ["40 bb", { line: ["f", "f", "f"], stack: 40 }, true], ["button", { line: ["f", "f", "f"] }, false], ["big blind", { line: ["f", "f", "f", "r2.5", "f"] }, false], ["3-bet", { line: ["f", "f", "f", "r2.5", "f", "r10"] }, true]]) {
      await go("study", { mode: "preflop", players: 6, ...o });
      await p.waitForSelector(".board13");
      await p.waitForTimeout(700);
      const says = await p.locator(".notice.rougher, .notice.rough, .notice.whose").allInnerTexts().then((l) => l.join(" "));
      ok(shut === /nothing is graded here/i.test(says) && shut === !(await p.$(".quiz-start")), `${width}: Study, ${name}: ${shut ? "says that nothing is graded, and has no quiz" : "has its quiz"} (${says})`);
      await shot("study-" + name.replace(" ", "-"));
    }
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: nothing is cut`);
    // Play at a table of two: nothing is judged before the flop, each hand stays quiet about it, and the end says why once.
    await p.evaluate(async () => {
      const store = await import("/js/store.js");
      store.put("meta", "play", { v: 1, cfg: { n: 2, kind: "mix", fast: true, auto: false, speed: "quick" }, no: 3, button: 0, run: [-1, -1, -1], sid: null, g: null, players: [{ kind: "you", stack: 10000 }, { kind: "station", stack: 10000 }],
        stats: { hands: 3, won: -3, sq: 3, seen: 3, vp: 3, pf: 0, evLost: 0, graded: 0, mistakes: 0, ungraded: 4, rough: 4, by: {}, clean: 99 } });
    });
    await p.waitForTimeout(800);
    await p.goto(url + "#play");
    await p.reload();
    // The other player has the button and sometimes just folds: then there is nothing to decide, and the next hand comes.
    for (let i = 0; i < 20; i++) {
      await p.waitForSelector(".playacts .act, .nexthand");
      if (await p.locator(".playacts .act").count()) break;
      await p.waitForTimeout(400);
      await p.locator(".nexthand").first().click({ timeout: 3000 }).catch(() => {});
      await p.waitForTimeout(400);
    }
    await p.waitForSelector(".playacts .act");
    for (let i = 0; i < 300 && !(await p.locator(".nexthand").count()); i++) {
      await p.locator(".playacts .act", { hasText: /^(Fold|Check|Call)/ }).first().click({ timeout: 300 }).catch(() => {});
      await p.waitForTimeout(100);
    }
    await p.waitForTimeout(1500);
    await shot("play-hand-over");
    const over = await p.evaluate(() => document.body.innerText);
    ok(!/rough guide|our solver often/.test(over.replace(/\d+ decisions? got no grade\.[^\n]*/g, "")), `${width}: no notice under the hand`);
    await p.click('[aria-label="Table options"]');
    await p.click("text=Finish and change table");
    await p.waitForSelector(".playsummary .playsaid");
    await p.waitForTimeout(800);
    await shot("play-summary");
    const sum = await p.innerText(".playsummary");
    ok((sum.match(/rough guide/g) || []).length === 1 && /decisions got no grade/.test(sum) && !/undefined|NaN/.test(sum), `${width}: the end of the session says it once: ${sum.replace(/\s+/g, " ").slice(0, 420)}`);
    ok(!errs.length, "no errors " + errs.slice(0, 2).join("\n"));
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
