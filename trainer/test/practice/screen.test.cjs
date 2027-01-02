// NODE_PATH=<playwright>/node_modules node screen.test.cjs   Plays through the practice screen like a person would.
const { chromium } = require("playwright");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
const out = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => (globalThis.pokeyLate = "on")); // its turns and rivers are looked at with their grades, also while trust.js holds those back
  await fake(ctx, url);
  const p = await ctx.newPage();
  const errs = [];
  p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
  p.on("pageerror", (e) => errs.push(e.stack));
  const shot = (n) => out && p.screenshot({ path: `${out}/${n}.png` });
  const play = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", x)), o);
  const docs = (k) => p.evaluate((x) => import("/js/store.js").then((m) => m.all(x)), k);
  const set = (k, v) => p.evaluate(([x, y]) => import("/js/settings.js").then((m) => m.setSetting(x, y)), [k, v]);
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-big");

  // A long run rolls over to a second document without stopping.
  await play({ drill: "bb-defend" });
  const waits = [];
  for (let i = 0; i < 104; i++) {
    const t = Date.now();
    await p.waitForFunction(() => document.querySelector(".act")); // looks every frame, unlike waitForSelector
    waits.push(Date.now() - t);
    await p.keyboard.press(i % 2 ? "f" : "c");
    await p.waitForSelector(".pr-next");
    if (i < 103) await p.keyboard.press("Space");
  }
  let s = await docs("sessions");
  ok(s.length === 2 && s.reduce((x, y) => x + y.hands.length, 0) === 104 && s.every((x) => x.hands.length <= 100), "104 answers are stored in two documents");
  ok(Math.max(...waits.slice(1)) < 600, `no waiting between preflop spots (worst ${Math.max(...waits.slice(1))} ms, driver included)`);
  console.log("     slowest at", waits.map((x, i) => [x, i]).sort((x, y) => y[0] - x[0]).slice(0, 4).map(([x, i]) => `#${i} ${x} ms`).join(", "));
  const kept = await docs("cards");
  ok(kept.length > 5 && kept.every((c) => c.box === 0 && c.due > Date.now() && c.attempt.k), `${kept.length} misses were saved for review`);
  await p.click(".pr-star");
  ok((await docs("sessions")).some((x) => x.hands.some((h) => h.star)), "a star is stored");

  // Review: make everything due, answer right, and the box moves on.
  await p.evaluate(() => import("/js/store.js").then((m) => m.all("cards").forEach(({ id, ...c }) => m.put("cards", id, { ...c, due: 1 }))));
  await play({ mode: "review" });
  await p.waitForSelector(".act");
  for (let i = 0; i < 6; i++) {
    await p.waitForSelector(".act");
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next");
    await p.keyboard.press("Space");
  }
  const after = await docs("cards");
  ok(after.filter((c) => c.due > 1).length === 6, "six reviewed ideas got a new date");
  ok(after.length === kept.length, "reviewing adds no new cards");

  await set("playOut", false); // the question at once; playout.test.cjs has the hand that leads up to it
  // The mix, with a mistake, a similar spot and the settings menu.
  await play({ mode: "endless" });
  const seen = new Set();
  const slow = [];
  let reviews = 0;
  for (let i = 0; i < 32; i++) {
    const t = Date.now();
    await p.waitForFunction(() => document.querySelector(".act, .pr-opts, .pr-review"), null, { timeout: 40000 }).catch(async (e) => {
      console.log("on screen: " + (await p.innerText("body")).replace(/\s+/g, " ").slice(0, 600));
      throw e;
    });
    slow.push(Date.now() - t);
    if (await p.$(".pr-review")) {
      // A hand that was played on ends with a look at the whole of it.
      reviews++;
      await p.keyboard.press("Space");
      continue;
    }
    seen.add(await p.textContent(".pr-spot b"));
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next");
    const like = await p.$("text=Similar spot");
    if (like && i % 5 === 0) await like.click();
    else await p.keyboard.press("Space");
    await p.waitForTimeout(700);
  }
  ok(seen.size > 12, `the mix varies (${seen.size} situations, ${reviews} hands looked at as a whole)`);
  console.log("     waits in the mix, ms:", slow.sort((x, y) => y - x).slice(0, 5).join(" "));
  const drills = new Set((await docs("sessions")).find((x) => x.mode === "endless").hands.map((h) => h.d));
  ok(drills.size > 7, `from ${drills.size} drills: ${[...drills].join(" ")}`);

  // Confidence and the clock.
  await set("askConfidence", true);
  await play({ drill: "open" });
  await p.waitForSelector(".act");
  await p.keyboard.press("1");
  await p.click("text=Not sure");
  await p.waitForSelector(".pr-next");
  ok((await docs("sessions")).some((x) => x.hands.some((h) => h.conf === "unsure")), "confidence is stored");
  await set("askConfidence", false);
  await set("timer", 1);
  await p.keyboard.press("Space");
  await p.waitForSelector("text=Time ran out", { timeout: 5000 }).then(() => ok(true, "the clock folds or checks"), () => ok(false, "the clock"));
  await set("timer", 0);
  await set("autoNext", true);

  // Custom drills: a good one, a bad one, and one stored answer.
  const spec = { name: "Steal defence", hero: ["BB"], villain: ["BTN"], spots: ["vs_open"], hands: ["suited connectors"] };
  await play({ spec, by: "tutor" });
  await p.waitForSelector(".act");
  ok((await p.textContent(".pr-spot b")) === "BB vs BTN open", "a custom drill deals its spot");
  ok((await docs("meta")).some((m) => m.kind === "drill" && m.by === "tutor"), "and is saved");
  await play({ spec: { ...spec, hero: ["UTG"] } });
  await p.waitForSelector("#toast.on");
  ok(/act in the order/.test(await p.textContent("#toast")), "an impossible drill says why");
  const a = (await docs("sessions")).flatMap((x) => x.hands).filter((h) => h.s === 0)[3];
  await play({ attempt: a });
  await p.waitForSelector(".pr-grade");
  ok(/Back to practice/.test(await p.textContent(".pr-dock")), "a stored answer opens again");

  // Leaving in the middle leaves nothing running, and small screens do not scroll sideways.
  await play({ drill: "river-bet" });
  await p.waitForTimeout(300);
  await p.evaluate(() => (location.hash = "#home"));
  await p.waitForTimeout(500);
  for (const [w, h] of [[360, 640], [390, 844], [1280, 800]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const o of [{}, { drill: "3bet-pots" }, { drill: "bb-defend" }]) {
      await play(o);
      await p.waitForSelector(o.drill ? ".act" : ".pr-big", { timeout: 30000 });
      await p.waitForTimeout(250);
      const m = await p.evaluate(() => {
        const box = (q) => document.querySelector(q)?.getBoundingClientRect();
        const dock = box(".pr-dock .acts");
        const felt = box(".felt");
        const nav = box("#rail")?.height ? box("#rail") : { top: innerHeight }; // a hand on a phone has the screen to itself
        return { wide: document.documentElement.scrollWidth, sees: !dock || (felt.top >= 0 && dock.top >= felt.bottom - 2 && dock.bottom <= (innerWidth > 760 ? innerHeight : nav.top) + 1), y: scrollY };
      });
      ok(m.wide <= w, `${w} px: no sideways scroll ${JSON.stringify(o)}`);
      if (h > 700) ok(m.sees && !m.y, `${w}x${h}: table and buttons both in view ${JSON.stringify(o)}`);
      await shot(`${w}-${o.drill || "list"}`);
      if (o.drill) {
        await p.keyboard.press("1");
        await p.waitForSelector(".pr-next");
        await p.waitForTimeout(500);
        await shot(`${w}-${o.drill}-done`);
      }
    }
  }
  ok(!errs.length, "no console errors " + errs.slice(0, 3));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
