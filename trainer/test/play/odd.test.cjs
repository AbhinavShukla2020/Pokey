// NODE_PATH=<playwright>/node_modules node odd.test.cjs   Odd moments at the table: double taps, and a reload while the last hand is still being solved.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  p.setDefaultTimeout(90000);
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  // With `slow` set, solves for grading take three seconds longer, whatever the machine.
  await p.addInitScript(() => {
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...more) {
      if (window.slow && m?.req?.do === "review") return void setTimeout(() => send.call(this, m, ...more), 3000);
      return send.call(this, m, ...more);
    };
  });
  const table = () => p.evaluate(() => import("/js/store.js").then((m) => {
    const d = m.get("meta", "play");
    const g = JSON.parse(d.g);
    return { no: d.no, sid: d.sid, stats: d.stats, over: g.over, counted: g.counted.length, mine: g.h.log.filter((e) => e.p === g.hero).length, streets: g.h.log.filter((e) => e.p === g.hero).map((e) => e.street) };
  }));
  const next = p.locator(".playdock .nexthand");
  const turn = () => p.waitForFunction(() => document.querySelector(".playdock .playacts") || document.querySelector(".playdock .nexthand"));
  const passive = () => p.locator(".playdock .act", { hasText: /call|check/i }).first().click({ timeout: 2000 }).catch(() => {});

  await p.goto(url + "#play");
  await p.waitForSelector(".playsit");
  await p.locator(".playlobby button", { hasText: "Heads-up" }).click();
  await p.locator(".playlobby button", { hasText: "Calling stations" }).click();
  for (const l of await p.locator(".playopts input").all()) if (await l.isChecked()) await l.uncheck();
  await p.click(".playsit");

  // Heads-up the player is first to act on every other hand, right where "Next hand" was.
  let taps = 0;
  let acted = 0;
  for (let i = 0; i < 90 && taps < 5; i++) {
    await turn();
    if (await next.count()) {
      await p.waitForTimeout(400);
      const was = await table();
      await next.dblclick();
      await p.waitForTimeout(150);
      const now = await table();
      taps++;
      if (now.no !== was.no + 1 || now.mine) acted++;
    } else {
      await p.waitForTimeout(360);
      await passive();
    }
    await p.waitForTimeout(100);
  }
  ok(taps === 5 && !acted, `a double tap on Next hand deals one hand and decides nothing (${acted} of ${taps} did)`);

  // End a hand with a river decision and reload before its answer is there.
  let cut = null;
  for (let i = 0; i < 200 && !cut; i++) {
    await turn();
    if (await next.count()) {
      const t = await table();
      if (t.streets.includes(3) && t.counted < t.mine) cut = t;
      else await p.waitForTimeout(400), await next.click();
    } else await p.waitForTimeout(360), await passive();
    await p.waitForTimeout(30);
  }
  ok(cut, "a hand ends before its last answers are there");
  if (cut) {
    await p.reload();
    await p.waitForSelector(".playdock");
    const want = cut.stats.graded + cut.stats.ungraded + cut.mine - cut.counted;
    const seen = () => p.evaluate(() => import("/js/store.js").then((m) => { const s = m.get("meta", "play").stats; return s.graded + s.ungraded; }));
    for (let i = 0; i < 60 && (await seen()) < want; i++) await p.waitForTimeout(1000);
    ok((await seen()) === want, `every decision of that hand is counted once after a reload (${await seen()} of ${want})`);
    await p.click(".handsbtn");
    await p.locator(".playsheet .playhands button").last().click();
    await p.click(".playreplay [aria-label=Forward]");
    const notes = await p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").flatMap((s) => s.hands).filter((x) => x.d === "play").length));
    ok(notes === (await table()).stats.graded, "the history holds every graded decision");
    ok(!/still working/.test(await p.locator(".playreplay").innerText()), "nothing waits for ever");
    const after = await table();
    ok(after.sid !== cut.sid, "after a reload answers go into a session of their own");
  }
  // Get up while the last answers are still being worked out: they belong to the session all the same.
  for (let i = 0; i < 3 && (await p.locator(".playsheet").count()); i++) await p.keyboard.press("Escape"), await p.waitForTimeout(500);
  let left = null;
  await p.evaluate(() => (window.slow = true));
  for (let i = 0; i < 300 && !left; i++) {
    await turn();
    if (await next.count()) {
      const t = await table();
      if (t.streets.includes(3) && t.counted < t.mine) left = t;
      else await p.waitForTimeout(400), await next.click();
    } else await p.waitForTimeout(360), await passive();
    await p.waitForTimeout(30);
  }
  ok(left, "another hand ends before its last answers are there");
  if (left) {
    await p.click(".playquit");
    await p.locator(".playends button", { hasText: "Leave the table" }).click();
    await p.waitForSelector(".playsit");
    const counted = () => p.evaluate((id) => import("/js/store.js").then((m) => { const s = m.get("sessions", id); return s.hands.length + s.play.ungraded; }), left.sid);
    const want = left.stats.graded + left.stats.ungraded + left.mine - left.counted;
    const of = () => p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").filter((s) => s.mode === "play").reduce((n, s) => n + s.hands.length + s.play.ungraded, 0)));
    for (let i = 0; i < 90 && (await of()) < want; i++) await p.waitForTimeout(1000);
    ok((await of()) === want, `answers that come after leaving are kept (${await of()} of ${want}, ${await counted()} in the last session)`);
    ok(!(await p.evaluate(() => import("/js/store.js").then((m) => m.get("meta", "play")))), "and the table stays left");
  }
  ok(!errs.length, "no errors" + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));
