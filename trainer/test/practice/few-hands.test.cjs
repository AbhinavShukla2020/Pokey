// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node few-hands.test.cjs   On the page: a drill with few hands has its share of a day (MOST in daily.js), missed hands that come back with it.
const engine = require("playwright")[process.env.ENGINE || "chromium"];
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await engine.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", hasTouch: true });
  await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false, globalThis.pokeyThrees = "on")); // the small drill is closed today (BLIND_THREES in trust.js); the share of a small one stays tested
  const p = await ctx.newPage();
  p.setDefaultTimeout(90000);
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-day");
  // Three wrong answers against a 3-bet in Endless today: two more may come, where such hands are due all the time.
  await p.evaluate(async () => {
    const [D, M, S, T, B] = await Promise.all(["drills", "model", "store", "settings", "bb-exact"].map((f) => import(`/js/${f}.js`)));
    T.setSetting("coach", "ask"), T.setSetting("playOut", false), T.setSetting("setLength", 0), T.setSetting("endless", "pre");
    await B.loadBB();
    const miss = async () => {
      for (;;) {
        const d = await D.drill("vs-3bet").make({ level: 2, avoid: new Set(), flops: [] });
        const i = M.byKind(d).map((g) => g.i).find((i) => ((g) => M.counts(g) && g.score < 60)(M.grade(d, i)));
        if (i !== undefined) return M.attempt(d, i);
      }
    };
    const put = async (id, mode, n, t) => S.put("sessions", id, { start: t, mode, drill: "vs-3bet", hands: await Promise.all(Array.from({ length: n }, async (_, k) => ({ ...(await miss()), t: t + k }))) });
    await put("before", "drill", 30, Date.now() - 3 * 86400000);
    await put("today", "endless", 3, Date.now() - 50);
  });
  await p.reload();
  await p.click(".pr-big");
  const N = 30;
  for (let k = 0; k < N; k++) {
    await p.waitForSelector(".act, .pr-opts .btn, .pr-review");
    await p.waitForTimeout(600);
    if (!(await p.$(".pr-review"))) {
      // Folding is wrong often enough there for some hands to be due again; a question about two hands is answered like a hand.
      await p.locator((await p.$(".pr-opts")) ? ".pr-opts .btn" : ".pr-dock .act").first().click();
      await p.waitForSelector(".pr-next");
      await p.waitForTimeout(600);
    }
    await p.keyboard.press("Space");
    await p.waitForFunction(() => !document.querySelector(".pr-next, .pr-review"));
  }
  const now = await p.evaluate(() => import("/js/store.js").then((S) => S.all("sessions").filter((s) => !["before", "today"].includes(s.id)).map((s) => ({ mode: s.mode, d: s.hands.map((x) => x.d) }))));
  const all = now.flatMap((s) => s.d);
  const n = all.filter((d) => d === "vs-3bet").length;
  ok(all.length >= N - 6 && now.every((s) => s.mode === "endless"), `${all.length} hands in Endless`);
  ok(n >= 1 && n <= 3, `${n} of them against a 3-bet, where 2 were left (one that was waiting to come back may be over)`);
  // A plan made in the morning with five of them, after which Endless dealt four today: with one more of its own the day is full, and others take the places.
  await p.reload(); // the run of Endless is over, or it would write its hands once more
  await p.waitForTimeout(1500);
  const before = await p.evaluate(async () => {
    const [S, U, A] = await Promise.all(["store", "util", "app"].map((f) => import(`/js/${f}.js`)));
    const four = S.get("sessions", "before").hands.slice(0, 4).map((x, i) => ({ ...x, t: Date.now() - 5000 + i }));
    for (const s of S.all("sessions").filter((s) => s.id !== "before")) S.remove("sessions", s.id);
    S.put("sessions", "four", { start: four[0].t, mode: "endless", hands: four });
    S.put("meta", "daily", { kind: "daily", day: U.day(), size: 10, todo: [..."333o3o3ooo"].map((x) => ({ t: "drill", id: x === "3" ? "vs-3bet" : "open" })), done: 0, right: 0, ticks: {}, why: [], repeats: 0, past: [] });
    A.go("practice", { mode: "daily" });
    return S.all("sessions").map((s) => s.id);
  });
  for (let k = 0; k < 20 && !(await p.$(".pr.over")); k++) {
    await p.waitForSelector(".pr:not(.done,.playing) .act, .pr-opts .btn, .pr.over");
    if (await p.$(".pr.over")) break;
    await p.waitForTimeout(600);
    await p.locator((await p.$(".pr-opts")) ? ".pr-opts .btn" : ".pr-dock .act").first().click();
    await p.waitForSelector(".pr-next");
    await p.waitForTimeout(600);
    await p.locator(".pr-next").click();
    await p.waitForFunction(() => !document.querySelector(".pr-next"));
  }
  const day = await p.evaluate((l) => import("/js/store.js").then((S) => S.all("sessions").filter((s) => !l.includes(s.id)).flatMap((s) => s.hands.map((x) => x.d))), before);
  ok(day.length === 10, `${day.length} hands in today's session of 10`);
  ok(day.filter((d) => d === "vs-3bet").length === 1, `${day.filter((d) => d === "vs-3bet").length} of them against a 3-bet, where 1 was left and the plan had 5: ${day.join(", ")}`);
  ok(!errs.length, "no errors " + errs.slice(0, 2).join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
