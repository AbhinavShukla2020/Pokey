// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node no-dead-ends.test.cjs   As an ordinary player, on a phone and a computer: no page names a closed drill or a street that is not dealt, every drill
// offered deals a hand, news lead to something, and the way to "What gets a grade" works. ONLY=390 for one size. SHOTS=<folder> keeps pictures
const engine = require("playwright")[process.env.ENGINE || "chromium"];
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await engine.launch();
  for (const [width, height] of [[390, 844], [1280, 800]].filter(([w]) => !process.env.ONLY || +process.env.ONLY === w)) {
    const ctx = await b.newContext({ viewport: { width, height }, reducedMotion: "reduce", serviceWorkers: "block" });
    await ctx.addInitScript(() => Object.defineProperty(window, "pokeyAllSpots", { get: () => undefined, set() {} })); // also where the server of the tests opens every spot
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const go = async (to, o) => { await p.evaluate(([t, x]) => import("/js/app.js").then((m) => (m.go("home"), new Promise((r) => setTimeout(r, 150)).then(() => (m.go(t, x), 0)))), [to, o]); await p.waitForTimeout(1200); };
    const shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}-${width}.png` });
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    const facts = await p.evaluate(async () => {
      const [D, T, N, G] = await Promise.all(["drills", "trust", "news", "chooser"].map((f) => import(`/js/${f}.js`)));
      await D.flopsIn;
      const names = D.closedDrills().map((d) => d.name);
      const lost = N.NEWS.filter((x) => (!x.open || x.open()) && x.go[1]?.goal).filter((x) => ((g) => !g || !(D.DRILLS.some(g.has) || g.more?.().length))(G.GOALS.find((y) => y.id === x.go[1].goal))).map((x) => x.id);
      return { names, late: T.lateGraded(), lost };
    });
    ok(facts.names.length > 5 && !facts.lost.length, `${width}: ${facts.names.length} drills are closed, and no news leads to an empty group ${facts.lost}`);
    const clean = async (where) => {
      const t = await p.evaluate(() => document.querySelector("#main, main")?.innerText || document.body.innerText);
      const bad = [...facts.names.filter((n) => t.includes(n)), ...(facts.late ? [] : t.match(/all streets|every street|only flops, turns/gi) || [])];
      ok(t.length > 40 && !bad.length, `${width}: ${where} names nothing that is closed ${bad.join(", ")}`);
    };
    const drills = new Set();
    await clean("Practice");
    const doors = p.locator(".pr-doors > li > .pr-door");
    for (let i = 0; i < (await doors.count()); i++) {
      await doors.nth(i).click();
      await p.waitForTimeout(250);
      await clean(`Practice, ${(await doors.nth(i).innerText()).split("\n")[0]}`);
      const kinds = p.locator(".pr-goals:visible button");
      for (let k = 0; k < (await kinds.count()); k++) {
        await kinds.nth(k).click();
        const kind = await kinds.nth(k).innerText();
        const rows = (await p.locator(".pr-more-body .pr-lines li > button").allInnerTexts()).map((t) => t.split("\n")[0]);
        ok(rows.length || kind === "Your own drills", `${width}: "${kind}" has a drill`);
        rows.forEach((t) => drills.add(JSON.stringify([kind, t])));
        await clean(`"${kind}"`);
      }
      await doors.nth(i).click();
    }
    for (const w of ["river", "limp", "squeeze", "short"]) {
      await p.fill(".pr-find input", w);
      const t = await p.locator(".pr-hits").innerText();
      ok(/checking turns|Closed for now/.test(t) && /What gets a grade/.test(t), `${width}: the search for "${w}" says why there is none`);
    }
    await shot("search");
    await p.click(".pr-hits >> text=What gets a grade");
    await p.waitForSelector("text=Graded today");
    ok(/Not graded/.test(await p.innerText("main, #main")), `${width}: and leads to what gets a grade`);
    await shot("graded");
    for (const to of ["home", "progress", "play", "more"]) { await go(to); await clean(to); }
    await go("practice", { mode: "challenge" });
    await clean("the challenge");
    await go("tutor");
    await p.locator("button:visible", { hasText: "All topics" }).first().click();
    await p.waitForTimeout(1500);
    const ideas = await p.locator("select option").allInnerTexts();
    ok(ideas.length > 3 && !ideas.some((t) => /blind against blind|short stacks/i.test(t) || (!facts.late && /\b(turn|river)\b/i.test(t))), `${width}: the quiz offers no idea that is closed`);
    // Every drill of the lists deals something. Once is enough: it is the same code on both sizes.
    if (width < 700 || process.env.ONLY) for (const [kind, name] of [...drills].map((x) => JSON.parse(x))) {
      await go("practice");
      await p.fill(".pr-find input", "");
      await p.locator(".pr-door", { hasText: "One kind of decision" }).first().click();
      if (!(await p.locator(".pr-goals:visible").count())) await p.locator(".pr-door", { hasText: "One kind of decision" }).first().click(); // it was open from before
      await p.locator(".pr-goals button", { hasText: kind }).click();
      await p.locator(".pr-more-body .pr-lines li > button", { hasText: name }).first().click();
      const dealt = await p.waitForSelector(".acts .act, .answers .btn", { timeout: 45000 }).then(() => true, () => false);
      ok(dealt, `${width}: "${name}" deals a hand`);
    }
    ok(!errs.length, `${width}: no errors ${errs.slice(0, 2).join(" ")}`);
    await ctx.close();
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
