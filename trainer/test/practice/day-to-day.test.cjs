// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node day-to-day.test.cjs   On the page: the hands and flops of yesterday are known to what deals today's.
const engine = require("playwright")[process.env.ENGINE || "chromium"];
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await engine.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", hasTouch: true });
  await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false, globalThis.pokeyThrees = "on")); // the smallest drill there is: closed today (BLIND_THREES in trust.js), and the order of its hands is that of every drill
  const p = await ctx.newPage();
  p.setDefaultTimeout(90000);
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-day");
  // Yesterday: 26 of the 31 hands there are against a 3-bet.
  const had = await p.evaluate(async () => {
    const [D, M, S, T, B] = await Promise.all(["drills", "model", "store", "settings", "bb-exact"].map((f) => import(`/js/${f}.js`)));
    T.setSetting("coach", "ask"), T.setSetting("playOut", false), T.setSetting("setLength", 0);
    await B.loadBB();
    const [avoid, hands] = [[], []];
    for (let k = 0; k < 200 && hands.length < 26; k++) {
      const d = await D.drill("vs-3bet").make({ level: 2, avoid: new Set(avoid), flops: [] });
      if (avoid.includes(d.sig)) continue;
      avoid.push(d.sig);
      hands.push({ ...M.attempt(d, M.mainOf(d)), t: Date.now() - 86400000 + k * 1000 });
    }
    S.put("sessions", "yesterday", { start: hands[0].t, mode: "drill", drill: "vs-3bet", hands });
    return avoid;
  });
  ok(had.length === 26, `${had.length} hands of yesterday`);
  await p.evaluate(() => import("/js/app.js").then((m) => (m.go("practice", { drill: "vs-3bet" }), 0)));
  for (let k = 0; k < 6; k++) {
    await p.waitForSelector(".pr:not(.done,.playing) .pr-dock .act");
    await p.waitForTimeout(600);
    await p.locator(".pr-dock .act").nth(1).click();
    await p.waitForSelector(".pr.done .pr-next");
    await p.waitForTimeout(600);
    await p.locator(".pr-next").click();
  }
  const now = await p.evaluate(() => Promise.all([import("/js/store.js"), import("/js/drills.js")]).then(([S, D]) => S.all("sessions").filter((s) => s.id !== "yesterday").flatMap((s) => s.hands).sort((x, y) => x.t - y.t).map(D.sigOfAnswer)));
  const late = now.filter((x) => had.slice(-16).includes(x));
  // A hand that was missed on the way may come back on purpose, as a neighbour.
  ok(now.length === 6 && late.length <= 1, `${now.length} hands today, ${late.length} of them among the last 16 of yesterday: ${now.join(", ")}`);
  ok(new Set(now).size === now.length, "none twice today");
  ok(!errs.length, "no errors " + errs.slice(0, 2).join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
