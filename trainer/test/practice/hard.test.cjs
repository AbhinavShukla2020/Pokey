// NODE_PATH=<playwright>/node_modules node hard.test.cjs   How hard the hands are: Adapts or Hard, in Endless and in a drill, and what the player sees of it.
// SHOTS=<folder> keeps pictures, light and dark, three widths.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const out = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  // `lone`: without the list of pairs. Where it is there, a drill that has no hard hands left goes on with pairs, and says that it is over only after all of them (drillFeed in practice.js).
  const open = async (init, lone) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", serviceWorkers: "block" });
    await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false));
    if (init) await ctx.addInitScript(init);
    const p = await ctx.newPage();
    if (lone) await p.route(/\/which-hand\.json/, (x) => x.fulfill({ status: 404, body: "" }));
    p.setDefaultTimeout(90000);
    p.errs = [];
    p.on("pageerror", (e) => p.errs.push(e.stack));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-endless");
    p.set = (k, v) => p.evaluate(([x, y]) => import("/js/settings.js").then((m) => m.setSetting(x, y)), [k, v]);
    await p.set("playOut", false);
    await p.set("coach", "ask");
    p.hands = () => p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").sort((x, y) => x.start - y.start).flatMap((s) => s.hands)));
    p.go = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", x)), o);
    /** Answer n decisions with the first play. Gives the reasons shown. */
    p.answer = async (n) => {
      const said = [];
      for (let i = 0; i < n; ) {
        await p.waitForSelector(".act, .pr-review, .pr-opts button");
        // Between the hands comes a question about two hands or a range now and then. It is no hand played and does not count.
        if (await p.$(".pr-opts button:enabled")) {
          await p.keyboard.press("1"); // no click: one so soon after Next counts as the second half of a double tap
          await p.waitForSelector(".pr-next");
          await p.keyboard.press("Space");
          await p.waitForFunction(() => !document.querySelector(".pr-next"));
          continue;
        }
        if (await p.$(".pr-review")) {
          await p.keyboard.press("Space");
          await p.waitForFunction(() => !document.querySelector(".pr-review"));
          continue;
        }
        const kept = (await p.hands()).length;
        await p.keyboard.press("1");
        await p.waitForSelector(".pr-next");
        // On a line the solver hardly takes, in a hand played on, an answer is not kept and does not count here either.
        if ((await p.hands()).length > kept) said.push((await p.$(".pr-looks")) ? await p.textContent(".pr-looks") : ""), i++;
        if (i === n) break;
        await p.keyboard.press("Space");
        await p.waitForFunction(() => !document.querySelector(".pr-next") || document.querySelector(".pr-review"));
      }
      return said;
    };
    p.wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    return p;
  };
  const pictures = async (p, n, check) => {
    for (const [w, h] of [[360, 640], [390, 844], [1280, 800]]) for (const t of ["light", "dark"]) {
      await p.setViewportSize({ width: w, height: h });
      await p.set("theme", t);
      await p.waitForTimeout(150);
      await check?.(w, t);
      if (out) await p.screenshot({ path: `${out}/hard-${n}-${w}-${t}.png` });
    }
    await p.setViewportSize({ width: 390, height: 844 });
  };

  const p = await open();
  const pressed = () => p.textContent(`.pr-hardrow [aria-label='How hard the hands are'] [aria-pressed=true]`);
  await p.click(".pr-door:has-text('Hard hands')");
  ok((await pressed()) === "Adapts", "Adapts to begin with");
  await p.click(".pr-hardrow button >> text=Hard");
  ok((await p.$(".pr-endless")) && /^Hard hands, with a score of their own/.test(await p.textContent(".pr-big > span:last-child")), "choosing Hard does not start a run, and the card says what comes");
  await pictures(p, "card", async (w, t) => {
    await p.locator(".pr-hardrow").scrollIntoViewIfNeeded();
    const m = await p.evaluate(() => {
      const [row, text, seg] = [".pr-hardrow", ".pr-hardrow > span", ".pr-hardrow .seg"].map((q) => document.querySelector(q).getBoundingClientRect());
      return seg.right <= row.right + 1 && seg.left >= row.left && (text.right <= seg.left || text.bottom <= seg.top) && [...document.querySelectorAll(".pr-hardrow button")].every((x) => x.getBoundingClientRect().height >= 32);
    });
    ok(m && (await p.wide()), `${w} px, ${t}: the choice fits in its row`);
  });
  await p.reload();
  await p.waitForSelector(".pr-endless");
  await p.click(".pr-door:has-text('Hard hands')");
  ok((await pressed()) === "Hard", "the choice is remembered");

  await p.click(".pr-big");
  await p.waitForSelector(".act");
  ok(/hard/.test(await p.textContent(".pr-bar")), "the run says that it is hard");
  const said = await p.answer(14);
  const hard = (await p.hands()).slice(-14);
  ok(hard.length === 14 && !hard[0].x && hard[0].hc === 1 && hard.every((a, i) => a.hc === 1 || a.s > hard[i - 1].s), "14 answers, all kept as chosen hard but the later streets of a hand played on");
  ok(new Set(hard.map((a) => a.k + JSON.stringify(a.c))).size === 14, "no hand twice");
  // Half of the hands are look-alikes, and some reasons are left out: about 5 of 14 have the sentence.
  ok(said.filter(Boolean).length >= 1 && said.filter(Boolean).every((s) => /^Looks like a (fold|check|call|bet|raise)/.test(s)), "why it was hard is said after an answer: " + said.filter(Boolean)[0]);
  if (await p.$(".pr-looks")) await pictures(p, "reason", async (w, t) => ok(await p.wide(), `${w} px, ${t}: the reason fits`));

  // Back to Adapts in the middle of the run.
  await p.click(".pr-bar [aria-label='Practice settings']");
  await p.waitForSelector(".pr-menu:not([hidden])");
  ok(/simple rules get wrong/.test(await p.textContent(".pr-hardsay")) && /plain play is right/.test(await p.textContent(".pr-hardsay")), "the settings say what Hard deals, the look-alikes too");
  await pictures(p, "menu", async (w, t) => ok(await p.wide(), `${w} px, ${t}: the settings fit`));
  await p.click(".pr-menu [aria-label='How hard the hands are'] >> text=Adapts");
  ok(!(await p.isVisible(".pr-hardsay")), "the words go with the choice");
  await p.keyboard.press("Escape");
  await p.evaluate(() => document.activeElement.blur());
  await p.keyboard.press("Space");
  await p.answer(4);
  ok((await p.hands()).slice(-4).every((a) => !a.hc), "after the change no chosen hard hands come");
  ok(!p.errs.length, "no errors " + p.errs.slice(0, 2));

  await p.context().close();

  // A drill with few hard hands: it says that there are no more, and Adapts is one button away.
  const e = await open(null, true);
  await e.set("hardness", "hard");
  await e.evaluate(() => import("/js/drills.js").then(async (m) => {
    const d = m.drill("open");
    // Every open there is, as if it had been had: what chooses by TSolver's chart goes through them one by one.
    const { className } = await import("/js/cards.js");
    const had = ["", "f", "f f", "f f f"].flatMap((l) => Array.from({ length: 169 }, (_, k) => `pf|${l}:${className(k)}`));
    const make = d.make;
    d.make = (o) => (o.hard ? make({ ...o, avoid: { has: () => true, add() {}, [Symbol.iterator]: () => had[Symbol.iterator]() } }) : make(o));
  }));
  await e.go({ drill: "open" });
  await e.waitForSelector(".pr-stage >> text=No more hard hands for now");
  ok(!(await e.$(".act")) && (await e.isVisible("text=Switch to Adapts")), "it says so, and deals nothing twice");
  await e.click("text=Switch to Adapts");
  await e.waitForSelector(".act");
  ok(true, "Adapts deals at once");
  ok(!e.errs.length, "no errors " + e.errs.slice(0, 2));
  await e.context().close();

  // Before the flop: where the same hand is the other way round is said after the answer, and never before it.
  const r = await open(null, true); // the big blind asks about two hands now and then as well
  await r.set("hardness", "hard");
  await r.go({ drill: "bb-defend" });
  let [told, asked] = [0, 0];
  for (; asked < 70 && !told; asked++) { // about one in twelve by TSolver's chart
    await r.waitForSelector(".act");
    if (await r.$(".pr-turned")) ok(false, "no word on the other spot before the answer");
    await r.keyboard.press("1");
    await r.waitForSelector(".pr-next");
    const t = await r.$(".pr-turned");
    if (t && !told++) {
      ok(/^Against a raise.* the same hand is .*: .*\.$/.test(await t.textContent()), "where it turns: " + (await t.textContent()));
      await pictures(r, "turned", async (w, c) => ok(await r.wide(), `${w} px, ${c}: the sentence fits`));
    }
    await r.keyboard.press("Space");
    await r.waitForFunction(() => !document.querySelector(".pr-next"));
  }
  ok(told > 0, `one of ${asked} hands in the big blind had such a sentence`);
  ok(!r.errs.length, "no errors " + r.errs.slice(0, 2));
  await r.context().close();

  // All the hard opens answered: it says how many there were, offers the big blind, and deals them again only when asked.
  const z = await open(null, true);
  await z.set("hardness", "hard");
  const n = await z.evaluate(async () => {
    const [D, M, S] = await Promise.all(["drills", "model", "store"].map((x) => import(`/js/${x}.js`)));
    const [hands, seen] = [[], new Set()];
    for (let i = 0; i < 200; i++) {
      const d = await D.drill("open").make({ hard: true, stored: true, avoid: seen }).catch(() => null);
      if (!d) break;
      seen.add(d.sig);
      hands.push({ ...M.attempt(d, 0), d: "open", t: Date.now() - 1e6 + i, hc: 1, g: "best", l: 0 });
    }
    S.put("sessions", "all-opens", { start: Date.now() - 2e6, mode: "drill", hands });
    return hands.length;
  });
  await z.go({ drill: "open" });
  await z.waitForSelector(".load[role=alert]");
  const none = await z.textContent(".load[role=alert]");
  const of = +/all (\d+) hard hands/.exec(none)?.[1];
  ok(of >= 5 && n > of, `after ${n} opens: ${none}`); // the hard ones and their look-alikes; how many of those come between is chance
  await pictures(z, "spent", async (w, c) => ok((await z.wide()) && (await z.evaluate(() => [...document.querySelectorAll(".pr-dock button, .dock button")].every((x) => { const b = x.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1; }))), `${w} px, ${c}: the buttons fit`));
  ok(await z.$("button >> text=Hard hands in the big blind"), "the big blind is offered");
  await z.click("button >> text=Play them again");
  await z.waitForSelector(".act");
  ok(await z.$(".pr-round"), "it says that hands come round again");
  if (out) await z.screenshot({ path: `${out}/hard-round.png` });
  await z.answer(3);
  ok((await z.hands()).slice(-3).every((a) => a.hc === 1 && a.d === "open"), "and they are dealt");
  // Endless on Hard does not stop for that: it goes on with other hands.
  await z.go({ mode: "endless" });
  await z.answer(12);
  ok((await z.hands()).slice(-12).some((a) => a.d !== "open"), "with all hard opens had, Endless on Hard goes on: " + (await z.hands()).slice(-12).map((a) => a.d).join(", "));
  ok(!z.errs.length, "no errors " + z.errs.slice(0, 2));
  await z.context().close();

  // The button against a raise is nearly all raise or fold: on Hard it says so and offers Adapts, and Endless on Hard leaves it out.
  const v = await open();
  ok(await v.evaluate(() => Promise.all([import("/js/mix.js"), import("/js/drills.js")]).then(([m, d]) => !m.canHard(d.drill("vs-open")) && m.canHard(d.drill("vs-3bet")) && /one rule gets most of it right/.test(d.drill("vs-open").blurb))), "the button against a raise has no Hard, and its card says why");
  await v.set("hardness", "hard");
  await v.go({ drill: "vs-open" });
  await v.waitForSelector(".load h2");
  const why = await v.innerText(".load");
  ok(/Nothing hard here/.test(why) && /raise the strong hands, fold the rest/.test(why) && !(await v.$("button >> text=Play them again")), "opened on Hard it says why: " + why.replace(/\n+/g, " "));
  for (const [w, h] of [[390, 844], [1280, 800]]) { await v.setViewportSize({ width: w, height: h }); ok(await v.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `it fits at ${w}`); if (out) await v.screenshot({ path: `${out}/hard-none-${w}.png` }); }
  await v.click("button >> text=Switch to Adapts");
  await v.waitForSelector(".act");
  await v.answer(2);
  ok((await v.hands()).slice(-2).every((a) => a.d === "vs-open" && !a.hc), "and Adapts deals it");
  ok(!v.errs.length, "no errors " + v.errs.slice(0, 2));
  await v.context().close();

  // Beginner mode has steps of its own.
  const q = await open();
  await q.set("hardness", "hard");
  await q.evaluate(() => import("/js/beginner.js").then((m) => (m.setBeginner ? m.setBeginner(true) : import("/js/settings.js").then((s) => s.setSetting("beginner", true)))));
  await q.reload();
  await q.waitForSelector(".pr-endless");
  ok(await q.evaluate(() => import("/js/beginner.js").then((m) => m.isBeginner())), "beginner mode is on");
  ok(!(await q.$("[aria-label='How hard the hands are']")) && (await q.evaluate(() => import("/js/mix.js").then((m) => m.hardness()))) === "adapts", "no such choice there, and an old one does not count");
  ok(!q.errs.length, "no errors " + q.errs.slice(0, 2));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
