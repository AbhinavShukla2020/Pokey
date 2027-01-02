// NODE_PATH=<playwright>/node_modules URL=http://localhost:8171/ node screen.test.cjs   First visit, the starting check, and one next step everywhere.
const { chromium } = require("playwright");
const made = require("../progress/made-up.cjs");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const open = async (hash, { w = 390, h = 844, hands = 0, motion } = {}) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: motion });
    if (hands) await ctx.addInitScript((s) => {
      if (sessionStorage.done) return;
      sessionStorage.done = 1;
      for (const [k, v] of Object.entries(s)) localStorage.setItem("pokey:sessions:" + k, JSON.stringify(v));
    }, made(hands));
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errs.push(e.stack));
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    await p.goto(url + "#" + hash);
    return p;
  };
  const kept = (p, id) => p.evaluate((k) => import("/js/store.js").then((m) => m.get("meta", k)), id);
  const lead = (p) => p.locator(".hm-lead h2").innerText();
  const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  // A first visit: the headline, the table and the button are in view, the button works at once, and whatever is dealt fits above the bar.
  for (const [w, h] of [[360, 640], [390, 844], [768, 1024], [1280, 800], [1680, 1000]]) {
    const p = await open("home", { w, h });
    await p.click(".ld-play"); // as soon as it is there
    await p.waitForSelector(".playing .hm-dock button.act");
    ok((await p.locator(".ld-hero.playing").count()) === 1, `${w}: the button deals a hand at once`);
    await p.waitForTimeout(400); // the second half of a double tap is not an answer
    const low = () => p.evaluate(() => {
      const bar = document.querySelector("#rail").getBoundingClientRect();
      const end = bar.width > bar.height ? bar.top : innerHeight;
      return [...document.querySelectorAll(".ld-words h1, .ld-hero .felt, .ld-play, .hm-dock .act, .hm-dock .tell, .hm-dock .btn")].filter((e) => e.checkVisibility() && (e.getBoundingClientRect().bottom > end + 0.5 || e.getBoundingClientRect().top < 0)).map((e) => e.className || e.localName);
    });
    ok(!(await low()).length, `${w}: table and answers are in view ${await low()}`);
    await p.click(".hm-dock button.act");
    await p.waitForSelector(".hm-dock .told");
    ok(!(await low()).length && (await wide(p)) <= 0, `${w}: so is what follows ${await low()}`);
    await p.waitForTimeout(400);
    // Before the second hand it asks how they play, in the same place. The first four hands have one clear answer.
    const clear = [];
    const share = () => p.evaluate(() => Math.max(...[...document.querySelectorAll(".hm-dock .told .tell b")].map((e) => parseFloat(e.textContent))));
    clear.push(await share());
    await p.click(".hm-dock .btn.main");
    await p.waitForSelector(".asking .su-game");
    ok(await p.evaluate(() => { const bar = document.querySelector("#rail").getBoundingClientRect(); return document.querySelector(".asking .su-game:last-child").getBoundingClientRect().bottom <= (bar.width > bar.height ? bar.top : innerHeight) && document.querySelectorAll(".su").length === 1; }), `${w}: how they play is asked after the first hand, once, in view`);
    await p.click(`.asking .su-game:nth-child(${w < 700 ? 1 : 4})`);
    await p.waitForSelector(".hm-dock button.act");
    ok(/^Set for/.test(await p.textContent("#toast.on")), `${w}: that one tap brings the next hand, and it says what was set`);
    for (let i = 1; i < 4; i++) {
      await p.waitForSelector(".hm-dock button.act");
      await p.waitForTimeout(400);
      await p.click(".hm-dock button.act");
      await p.waitForSelector(".hm-dock .told");
      clear.push(await share());
      if ((await p.locator(".hm-top").innerText()).includes("does not count")) clear.push(0);
      await p.waitForTimeout(400);
      await p.click(".hm-dock .btn.main");
    }
    ok(clear.every((x) => x >= 95), `${w}: the first four hands are clear-cut: ${clear.join(", ")}`);
    await p.waitForSelector(".hm-dock button.act");
    await p.reload();
    await p.waitForSelector(".hm-lead");
    ok((await p.locator(".ld").count()) === 0, `${w}: whoever has played gets the day, not the first page`);
    await p.context().close();
    const q = await open("home", { w, h });
    await q.waitForSelector(".ld-hero:not(.playing) .act");
    ok(await q.evaluate(() => !document.querySelector(".ld-hero .told") && !/%/.test(document.querySelector(".hm-dock").innerText)), `${w}: nothing gives the answer away before it is shown`);
    ok(!(await q.evaluate(() => { const bar = document.querySelector("#rail").getBoundingClientRect(); const end = bar.width > bar.height ? bar.top : innerHeight; return [".ld-words h1", ".ld-words p", ".ld-play", ".hm-dock .act"].filter((x) => { const y = document.querySelector(x).getBoundingClientRect(); return y.bottom > end + 0.5 || y.top < 0; }); })).length, `${w}: question and answers are in view`);
    await q.waitForSelector(".told.lit", { timeout: 9000 });
    await q.waitForTimeout(300);
    const view = await q.evaluate(() => {
      const bar = document.querySelector("#rail").getBoundingClientRect();
      const end = bar.width > bar.height ? bar.top : innerHeight;
      return [".ld-words h1", ".ld-words p", ".ld-hero .seat.hero", ".hm-dock .told", ".ld-play"].filter((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.bottom > end + 0.5 || r.top < 0 || r.left < 0 || r.right > innerWidth; });
    });
    ok(!view.length && (await wide(q)) <= 0, `${w}: headline, table and button without scrolling ${view}`);
    ok((await q.locator(".told.lit").count()) === 1, `${w}: the solver's answer lights up`);
    await q.context().close();
    // The hand in the show is a hand: the answer given is the one that is graded, on the same cards, and it is kept.
    const t = await open("home", { w, h });
    await t.waitForSelector(".ld-hero:not(.playing) .act");
    await t.locator(".ld-hero .act").last().click();
    await t.waitForSelector(".ld-hero.playing .told .mine");
    const own = await t.evaluate(() => import("/js/store.js").then((S) => ({ cards: [...document.querySelectorAll(".ld-hero .cards.mine .card")].map((c) => c.ariaLabel || c.textContent).join(" "), said: document.querySelector(".told .mine").innerText, head: document.querySelector(".hm-top h2").textContent, kept: S.all("sessions").flatMap((x) => x.hands || []).length })));
    ok(/Raise/.test(own.said) && own.head === "Best" && own.kept === 1 && !(await wide(t) > 0), `${w}: a tap on the question answers that very hand ${JSON.stringify(own)}`);
    await t.context().close();
  }
  // Without motion: the same page, standing still, and every part in view.
  {
    const p = await open("home", { motion: "reduce" });
    await p.waitForSelector(".ld-hero .told.lit");
    await p.waitForTimeout(300);
    const s = await p.evaluate(() => ({ runs: document.getAnimations().length, hidden: [...document.querySelectorAll(".ld-part > *, .ld-ask, .ld-pair")].filter((e) => +getComputedStyle(e).opacity < 1).length, best: document.querySelector(".told .best b").textContent }));
    ok(s.runs === 0 && s.hidden === 0 && s.best === "100%", `reduced motion: a still page with everything on it ${JSON.stringify(s)}`);
    await p.waitForTimeout(6500);
    ok(/on the button/.test(await p.innerText(".ld-cap")), "reduced motion: the hand does not change by itself");
    await p.context().close();
  }
  // Out of sight nothing goes on: the show waits.
  {
    const p = await open("home");
    await p.waitForSelector(".told.lit");
    await p.evaluate(() => document.querySelector(".lp-back").scrollIntoView());
    await p.waitForTimeout(6000);
    ok(/on the button/.test(await p.textContent(".ld-cap")), "the show stands still while it is out of sight");
    ok((await p.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect.getTiming().iterations === Infinity).length)) === 0, "nothing on the page moves for ever");
    await p.context().close();
  }

  // The check: eight spots, no verdict in between, a double tap answers once, results at the end.
  let p = await open("home");
  await p.waitForSelector(".ld-play");
  ok((await p.locator(".su-game").count()) === 4 && (await p.locator(".hm-lead").count()) === 0, "a first visit is not asked for more than how you play");
  await p.click("text=Live 1/2");
  await p.waitForSelector(".su .btn.main");
  const s = await kept(p, "settings");
  ok(s.game === "live12" && s.stakes === "live $1/$2" && s.seats === 8 && s.money === true && s.opens === 0, "one tap sets stakes, seats and dollars, and opens of 2 to 3 bb");
  ok(await p.waitForFunction(() => /\$[0-9]/.test(document.querySelector(".hm-hand .pot")?.textContent), null, { timeout: 15000 }).then(() => true, () => false), "the quick hand turns to dollars");
  await p.click(".su-more summary");
  await p.waitForFunction(() => document.querySelectorAll(".su-differ dt").length > 0); // the charts are asked first
  const differs = await p.locator(".su-differ").innerText();
  ok(/only limps from the small blind/.test(differs) && !/4\.2 bb/.test(differs), "it says where the charts differ from a live game, and nothing of big opens nobody named");
  await p.click(".su .btn.main");
  await p.waitForSelector(".hm-lead");
  ok(/starting point/i.test(await lead(p)), "then the check");
  await p.click(".hm-lead .btn.main");
  for (let i = 0; i < 8; i++) {
    await p.waitForFunction((n) => document.querySelector(".ck-bar")?.getAttribute("aria-valuenow") === String(n) && document.querySelector(".ck .act"), i);
    if (i === 0) await p.waitForTimeout(350), await p.locator(".ck .act").first().dblclick();
    else await p.waitForTimeout(350), await p.locator(".ck .act").last().click();
    if (i < 7) ok((await p.locator(".ck-mark").count()) === 0 && (await wide(p)) <= 0, `spot ${i + 1}: no verdict yet, nothing sideways`);
  }
  await p.waitForSelector(".ck-end");
  const c = await kept(p, "check");
  ok(c.of === 8 && c.right + c.missed.length === 8 && [1, 2, 3].includes(c.level), "eight answers and a level are kept");
  ok((await p.locator(".ck-list li").count()) === 8 && (await p.locator(".ck .btn.main").count()) === 1, "every answer can be opened, one main button");
  ok((await p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").length))) === 0, "the check is in no average");
  await p.click(".ck-end .btn.main");
  await p.waitForSelector(".hm-lead");
  ok(/today's session/i.test(await lead(p)), "then today's session leads");
  await p.context().close();

  // The solved flops do not load: their spots are left out, those before the flop are still asked.
  p = await open("home");
  await p.route(/lesson-spots\.json/, (r) => r.abort());
  await p.evaluate(() => import("/js/setup.js").then((m) => m.choose("live12")));
  await p.evaluate(() => {
    const el = document.createElement("div");
    el.id = "alone";
    document.body.append(el);
    return import("/js/check.js").then((m) => void m.startCheck(el, () => {}));
  });
  let asked = 0;
  for (; asked < 9; asked++) {
    await p.waitForFunction(() => document.querySelector("#alone .ck-end") || document.querySelector("#alone .act:not([data-seen])"));
    if (await p.locator("#alone .ck-end").count()) break;
    await p.waitForTimeout(350);
    await p.evaluate(() => (document.querySelectorAll("#alone .act").forEach((x) => (x.dataset.seen = 1)), document.querySelector("#alone .act").click()));
  }
  const before = await p.evaluate(() => import("/js/check.js").then((m) => m.SPOTS.filter((s) => s.from.every((f) => f.line !== undefined)).length)); // three while turns and rivers have no grades
  ok(before > 1 && asked === before && (await kept(p, "check")).of === before, `spots that do not load are left out alone, the others are asked (${asked})`);
  await p.context().close();

  // Skipped.
  p = await open("home", { w: 360, h: 640 });
  await p.click("text=Not sure");
  await p.click(".su .btn.main");
  await p.click(".hm-lead .btn.quiet");
  await p.waitForFunction(() => /today's session/i.test(document.querySelector(".hm-lead h2").textContent));
  await p.reload();
  await p.waitForSelector(".hm-lead");
  ok(/today's session/i.test(await lead(p)), "a skipped check does not come back");
  await p.goto(url + "#more");
  await p.click(".mo-tile:has-text('Settings')");
  await p.waitForSelector(".mo-fold");
  for (const x of (await p.locator(".mo-fold:not([open]) > summary").all()).reverse()) await x.click(); // on a phone the groups are closed rows
  await p.locator(".mo-row", { hasText: "Starting check" }).locator("button").click();
  await p.waitForSelector(".ck .act");
  ok(true, "it can be taken from More");
  await p.context().close();

  // With a history every screen names the same first step and the same focus.
  p = await open("home", { w: 1280, h: 800, hands: 300 });
  await p.waitForSelector(".hm-week, .hm-going");
  ok((await p.locator(".su-game").count()) === 4 && (await p.locator(".hm-plan .btn.main").count()) === 1, "a player with a history is asked too, without losing the day's main button");
  await p.waitForFunction(() => document.querySelectorAll(".hm-door").length === 4 && document.querySelector(".hm-week"));
  ok(/today's session/i.test(await lead(p)), "Home: today's session first");
  for (let i = 0; i < 80 && !(await kept(p, "plan"))?.plan; i++) await p.waitForTimeout(250); // it is made a moment after Home is drawn
  const focus = (await kept(p, "plan")).plan.title;
  await p.evaluate(() => (location.hash = "#progress"));
  await p.waitForSelector(".pg-leak .btn.main");
  ok((await p.locator(".pg-focus b").textContent()) === focus, "Progress: the plan's focus");
  ok(/today's session/i.test(await p.locator(".pg-pieces .btn").first().textContent()), "Progress: today's session leads the week");
  await p.evaluate(() => (location.hash = "#practice"));
  await p.waitForSelector(".pr-day");
  ok(/This week's focus/.test(await p.locator(".pr-day").innerText()), "Practice: the focus is in today's session");
  await p.evaluate(() => (location.hash = "#tutor"));
  await p.click("text=All topics");
  await p.waitForSelector(".tm-first");
  ok(true, "Tutor: the plan points at today's session first");
  // The session done, the plan's next step takes the lead.
  await p.evaluate(() => Promise.all([import("/js/store.js"), import("/js/util.js")]).then(([m, u]) => m.put("meta", "daily", { ...m.get("meta", "daily"), day: u.day(), size: 16, todo: [], done: 16, right: 12 })));
  await p.evaluate(() => (location.hash = "#home"));
  await p.waitForFunction(() => /this week's focus/i.test(document.querySelector(".hm-lead p")?.textContent));
  ok(true, "after the session the plan's step leads");
  ok(/Session done/.test(await p.locator(".hm-goal").innerText()), "and the day shows as done");
  await p.context().close();

  // On a phone the first screen holds the day's one button and a hand that can be answered right there.
  for (const [w, h] of [[390, 844], [430, 932]]) for (const hands of [0, 300]) {
    p = await open("home", { w, h, hands });
    await p.click(".su-game");
    await p.getByRole("button", { name: /^(continue|got it)$/i }).click();
    if (hands) await p.click(".rc-note > button"); // then the note on earlier answers, alone
    await p.waitForSelector(".hm-dock .act");
    await p.waitForSelector(".hm-lead .btn.main");
    await p.waitForTimeout(600); // the setup card has closed
    const low = await p.evaluate(() => {
      const end = document.querySelector("#rail").getBoundingClientRect().top;
      return [...document.querySelectorAll(".hm-lead .btn.main, .hm-dock .act")].filter((e) => e.getBoundingClientRect().bottom > end).map((e) => e.innerText);
    });
    ok(!low.length && (await wide(p)) <= 0, `${w}x${h}, ${hands ? "with a history" : "new"}: the session and a hand to play in the first screen${low.length ? `, but not ${low.join(", ")}` : ""}`);
    await p.context().close();
  }

  ok(!errs.length, "no errors" + (errs.length ? ": " + errs.join("\n") : ""));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
