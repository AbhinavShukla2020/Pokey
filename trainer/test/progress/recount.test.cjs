// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node recount.test.cjs   Players of the version before, with their stores (before-recount/), open the one in which turns, rivers and much before the flop have
// no grades: one note says so and goes for good when closed, the session goes on with hands that have a grade, and nothing that is closed is offered. SHOTS=<folder> keeps pictures, WHO=1000 one player.
const fs = require("fs"), path = require("path"), zlib = require("zlib");
const engine = require("playwright")[process.env.ENGINE || "chromium"];
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const NOTE = { 200: /^\d+ of your 176 graded answers no longer count/, 1000: /^\d+ of your 931 graded answers no longer count/, 5000: /^[\d,]+ of your 4,827 graded answers no longer count/ };
(async () => {
  const b = await engine.launch();
  for (const [who, width, height] of [[1000, 390, 844], [1000, 1280, 800], [200, 390, 844], [5000, 1280, 800]].filter(([w]) => !process.env.WHO || +process.env.WHO === w)) {
    const S = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "before-recount", `${who}.json.gz`))));
    const ctx = await b.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
    await ctx.addInitScript((now) => {
      globalThis.pokeyAllSpots = false;
      const D = Date, off = now - D.now();
      globalThis.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + off); } static now() { return D.now() + off; } };
    }, S.now + 20 * 60000);
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const say = (x, what) => ok(x, `${who} answers, ${width}: ${what}`);
    const go = (to, o) => p.evaluate(([t, x]) => import("/js/app.js").then((m) => (m.go(t, x), 0)), [to, o]);
    const shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}-${who}-${width}.png` });
    const body = () => p.evaluate(() => document.body.innerText);
    const inStore = (f, x) => p.evaluate(([g, y]) => import("/js/store.js").then((s) => Function("s", "y", `return ${g}`)(s, y)), [f, x]);
    await p.goto(url + "#more");
    await p.waitForTimeout(500);
    await p.evaluate((docs) => { localStorage.clear(); for (const [k, v] of docs) localStorage.setItem(k, v); }, ["sessions", "cards", "chats", "meta"].flatMap((k) => Object.entries(S[k]).map(([id, d]) => [`pokey:${k}:${id}`, JSON.stringify(d)])));
    await p.goto("about:blank");

    /* Home */
    await p.goto(url + "#home");
    await p.waitForSelector(".rc-note");
    await p.waitForTimeout(1500);
    await shot("home");
    say((await p.locator(".rc-note").count()) === 1 && NOTE[who].test(await p.locator(".rc-note h2").innerText()), "Home says how many answers no longer count");
    say(!(await p.$(".hm-new")), "and no other news beside it");
    say(!/getting worse|harder going/.test(await body()), "nobody is told that they got worse");

    /* Progress, with the same note, and the other small ones only after it */
    await go("progress");
    await p.waitForSelector(".pg-more");
    await p.waitForTimeout(1500);
    await shot("progress");
    say((await p.locator(".rc-note").count()) === 1 && !(await p.$(".pg-regraded")), "Progress has the one note");
    say(!/It got worse|harder going|No longer stands out/.test(await body()), "and nothing there says that the player got worse, or cured");
    await p.evaluate(() => document.querySelectorAll(".pg-more [aria-expanded=false]").forEach((x) => x.click()));
    await p.waitForTimeout(800);
    await p.screenshot({ path: process.env.SHOTS ? `${process.env.SHOTS}/progress-all-${who}-${width}.png` : undefined, fullPage: true });
    if (who !== 200 || S.meta.goal) say(/We deal none of these spots for now/.test(await body()) && !/Practise it/.test(await p.locator(".wk-goal").innerText()), "a goal on the river waits, and says why");

    /* Practice */
    await go("practice");
    await p.waitForSelector(".pr-day");
    await p.waitForTimeout(1500);
    await shot("practice");
    say((await p.locator(".rc-note").count()) === 1, "Practice has it too");
    const day = await p.locator(".pr-day").innerText();
    say(/Carry on/.test(day) && /9 spots/.test(day) && !/river bet|turn bet/i.test(day), "today's session goes on, and names no closed drill: " + day.replace(/\s+/g, " ").slice(0, 160));
    await p.locator(".rc-note summary").click();
    await shot("note");
    await p.locator(".rc-note button").click();
    say(!(await p.$(".rc-note")), "the note goes with one tap");

    /* The session to its end: a player who takes the first answer each time */
    const before = await inStore("[s.all('sessions').reduce((n, x) => n + x.hands.length, 0), s.all('cards').length]");
    await go("practice", { mode: "daily" });
    let n = 0, back = 0; // spots that say that their idea was missed before: none may come from a hand that is closed
    for (; n < 24; n++) {
      await p.waitForFunction(() => document.querySelector(".acts .act, .pr-choice button, .pr-dock button:not([disabled]), .pr-sum, .pr-end"), null, { timeout: 60000 });
      await p.waitForTimeout(400);
      if (!n) await shot("session");
      if (await inStore("!s.get('meta','daily').todo.length")) break;
      if (/You missed this idea before/.test(await body())) back++;
      const act = p.locator(".acts .act");
      if (await act.count()) await act.first().click();
      else await p.evaluate(() => (document.querySelector(".pr-opts button, .pr-choice button, .rq-opts button, .pr-dock button")?.click(), 0));
      await p.waitForTimeout(300);
      const next = p.locator(".pr-next");
      if (await next.count()) await next.first().click({ timeout: 5000 }).catch(() => {});
    }
    await p.waitForTimeout(600);
    await shot("session-end");
    const t = await inStore("s.get('meta','daily')");
    const fresh = await inStore("s.all('sessions').flatMap((x) => x.hands).filter((a) => a.t > y).map((a) => [a.s, a.g, a.k])", S.now + 60000);
    say(t.todo.length === 0 && t.done === 16, `the session can be finished (${t.done} of 16)`);
    say(fresh.length > 5 && fresh.every(([s, , k]) => s < 2 || /^mw/.test(k)), `without one turn or river, ${back} of them an idea missed before: ` + fresh.map((x) => x.slice(0, 2)).join(" "));
    const after = await inStore("[s.all('sessions').reduce((n, x) => n + x.hands.length, 0), s.all('cards').length]");
    say(after[0] === before[0] + fresh.length && after[1] >= before[1] - 2, `nothing was deleted (${before} and ${after})`);

    /* Afterwards */
    await p.goto("about:blank");
    await p.goto(url + "#home");
    await p.waitForSelector(".hm-doors");
    await p.waitForTimeout(1500);
    await shot("home-after");
    say(!(await p.$(".rc-note")), "the note does not come back");
    await go("progress");
    await p.waitForSelector(".pg-more");
    await p.waitForTimeout(800);
    say(!(await p.$(".rc-note")), "not on Progress either");
    const lead = await p.evaluate(() => document.querySelector(".pg-leak")?.innerText.replace(/\s+/g, " ") || "");
    say(!/drill for this that we trust/.test(lead) && !/(Folding|Checking|Betting|Calling)[^.]* on the (turn|river)(?! with three| and three)/.test(lead), "Progress leads with nothing that has no drill, and names no river wider than it is: " + lead.slice(0, 160));
    say(!/Your bet sizes/.test(await body()), "and has no row about sizes on turns");

    /* The tutor and Review */
    await go("tutor");
    await p.waitForTimeout(2500);
    await shot("tutor");
    const tutor = (await body()).replace(/\s+/g, " ");
    const shown = await p.evaluate(async () => {
      const [L, s] = await Promise.all(["leaks", "store"].map((f) => import(`/js/${f}.js`)));
      const x = L.analyse(s.all("sessions")).mistakes[0];
      return x && [x.s, x.k];
    });
    say(!shown || shown[0] < 2 || /^mw/.test(shown[1]), `the tutor's mistake still has a grade (${shown})`);
    say(!/river (bets|value)|turn defence/i.test(tutor), "the tutor offers nothing that is closed");
    await go("practice", { mode: "review", title: "Review" });
    let seen = 0;
    for (; seen < 8; seen++) {
      await p.waitForSelector(".acts .act", { timeout: 15000 }).catch(() => {});
      if (!(await p.locator(".acts .act").count())) break;
      if (!seen) await shot("review");
      await p.locator(".acts .act").first().click();
      await p.waitForTimeout(500);
      await p.locator(".pr-next").first().click({ timeout: 5000 }).catch(() => {});
      await p.waitForTimeout(500);
    }
    const last = await inStore("s.all('sessions').flatMap((x) => x.hands).sort((a, b) => a.t - b.t).slice(-y).map((a) => [a.s, a.g, a.k])", Math.max(1, seen));
    say(seen > 0 && last.every(([st, , k]) => st < 2 || /^mw/.test(k)) && last.every(([, g]) => g !== "unsure"), `Review deals ${seen} missed hands, each with a grade: ${last.map((x) => x.slice(0, 2)).join(" ")}`);
    say(!errs.length, "no errors " + errs.join("\n").slice(0, 400));
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
