// NODE_PATH=<playwright>/node_modules APP=http://localhost:PORT/ node flawless.test.cjs
// What Practice says after a run without a mistake: every answer graded, some of them, none (too close to call, or the solver unsure), at the end
// of the day's session and of a drill. And a due card answered without a grade comes back later.
const { chromium } = require("playwright");
const url = process.env.APP || process.env.URL || "http://localhost:8123/";
let bad = 0;
const ok = (x, t) => (console.log(`${x ? "ok  " : "FAIL"} ${t}`), x || bad++);
const ALL = /Every answer was one the solver plays/;
const SOME = /No graded answer was wrong/;
const NONE = /None of these answers could be graded, so they say nothing about your play yet/;
(async () => {
  const b = await chromium.launch();
  // What becomes of the two answers: "best", "unsure" (the solver is) or "close" (against the chart, but a tie).
  if (!process.env.ONLY) for (const mode of ["daily", "drill"]) for (const [what, plan, yes] of [["all graded", ["best", "best"], ALL], ["one graded", ["best", "unsure"], SOME], ["one graded, one close", ["close", "best"], SOME], ["none graded", ["unsure", "unsure"], NONE], ["both close", ["close", "close"], NONE]]) {
    const c = await b.newContext({ viewport: { width: 390, height: 844 } });
    const p = await c.newPage();
    const at = `${mode}, ${what}`;
    p.on("pageerror", (e) => ok(false, `${at}: ${e.message}`));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    await p.evaluate(async ([mode, plan]) => {
      const [D, store, U, M, C] = await Promise.all(["drills", "store", "util", "model", "cards"].map((f) => import(`/js/${f}.js`)));
      const d = D.drill("bb-defend");
      const make = d.make;
      window.want = {};
      let n = 0;
      d.make = async (...x) => {
        const kind = plan[Math.min(n++, plan.length - 1)];
        for (;;) {
          const s = await make.apply(d, x);
          const best = s.freq.indexOf(Math.max(...s.freq));
          const i = kind === "close" ? s.acts.findIndex((_, i) => M.grade(s, i).tied === true) /* first in there are none today */ : best;
          if (i < 0 || (kind !== "close" && (M.grade(s, best).tied || !M.counts(M.grade(s, best))))) continue;
          if (kind === "unsure") s.unsure = "against the price";
          window.want[s.hero.cards.map(C.pretty).join()] = i;
          return s;
        }
      };
      if (mode === "daily") store.put("meta", "daily", { kind: "daily", day: U.day(), size: 2, todo: [1, 2].map(() => ({ t: "drill", id: "bb-defend" })), done: 0, right: 0, ticks: {}, why: [], repeats: 0, past: [] });
      (await import("/js/app.js")).go("practice", mode === "daily" ? { mode } : { drill: "bb-defend" });
    }, [mode, plan]);
    const grades = [];
    for (let i = 0; i < 2; i++) {
      await p.waitForFunction(() => document.querySelector(".pr-dock .act") && !document.querySelector(".pr-next"), null, { timeout: 60000 });
      await p.waitForTimeout(500);
      const k = await p.evaluate(() => window.want[[...document.querySelectorAll(".pr .mine .card")].map((e) => e.getAttribute("aria-label")).join()]);
      if (k === undefined) throw new Error("the hand on the table is not one of those made");
      await p.locator(".pr-dock .act").nth(k).click();
      await p.waitForSelector(".pr-next", { timeout: 60000 });
      grades.push(await p.innerText(".pr-grade h3"));
      await p.waitForTimeout(500);
      if (mode === "daily" || !i) await p.keyboard.press("Space");
    }
    if (mode === "drill") await p.click(".pr-end");
    await p.waitForSelector(".pr-sum");
    const text = await p.innerText(".pr");
    ok(yes.test(text) && [ALL, SOME, NONE].filter((r) => r.test(text)).length === 1, `${at} (${grades.join(", ")}): ${text.match(/[^\n]*(Every answer was|No graded answer|None of these)[^\n]*/)?.[0]}`);
    ok(!/harder/.test(text) || yes !== NONE, "  nothing about harder spots where nothing was graded");
    ok(yes !== NONE || (/Nothing was graded/.test(text) && !/Nothing stands out|Nothing to fix/.test(text)), "  nor that there is nothing to fix");
    ok((text.match(/Nothing to fix|Nothing wrong|Nothing stands out/g) || []).length <= 1 && (text.match(/harder drill|endless mix/gi) || []).length <= (mode === "daily" ? 9 : 2), "  and it is said once");
    await c.close();
  }

  // A fold before the flop has a price as well, but nothing was lost after the flop.
  if (!process.env.ONLY || process.env.ONLY === "price") {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    await p.evaluate(async () => {
      const [D, M] = await Promise.all(["drills", "model"].map((f) => import(`/js/${f}.js`)));
      const d = D.drill("open");
      const make = d.make;
      d.make = async (...x) => {
        for (;;) {
          const s = await make.apply(d, x);
          if (s.acts[0].t === "f" && M.counts(M.grade(s, 0)) && M.grade(s, 0).loss > 0.1) return s; // about one hand in ten; above 0.3 it is one in 750
        }
      };
      (await import("/js/app.js")).go("practice", { drill: "open" });
    });
    await p.waitForSelector(".pr-dock .act:not([disabled])", { timeout: 60000 });
    await p.waitForTimeout(500);
    await p.locator(".pr-dock .act").first().click();
    await p.waitForSelector(".pr-next", { timeout: 60000 });
    ok((await p.locator(".pr-lost").count()) === 0, "a costly fold before the flop is not counted above the table as lost after it");
    await p.click(".pr-end");
    await p.waitForSelector(".pr-sum");
    const sum = (await p.innerText(".pr-sum")).replace(/\s+/g, " ");
    ok(/1 spot/.test(sum) && !/lost after the flop/.test(sum), `nor in the summary: ${sum}`);
    await p.close();
    if (process.env.ONLY) process.exit(bad ? 1 : 0);
  }

  // A missed idea is due, and its spot is one the solver is unsure of.
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-day");
  const card = () => p.evaluate(() => import("/js/store.js").then((m) => m.get("cards", "due-idea")));
  await p.evaluate(async () => {
    const [D, store, U, M] = await Promise.all(["drills", "store", "util", "model"].map((f) => import(`/js/${f}.js`)));
    const d = D.drill("open");
    const make = d.make;
    d.make = async (...x) => Object.assign(await make.apply(d, x), { unsure: "against the price", card: "due-idea" });
    const s = await make.call(d, {});
    store.put("cards", "due-idea", { attempt: M.attempt(s, 0), box: 0, due: Date.now() - 1000, seen: 1 });
    store.put("meta", "daily", { kind: "daily", day: U.day(), size: 1, todo: [{ t: "drill", id: "open" }], done: 0, right: 0, ticks: {}, why: [], repeats: 0, past: [] });
    (await import("/js/app.js")).go("practice", { mode: "daily" });
  });
  await p.waitForSelector(".pr-dock .act", { timeout: 60000 });
  await p.waitForTimeout(500);
  await p.locator(".pr-dock .act").first().click();
  await p.waitForSelector(".pr-next", { timeout: 60000 });
  const c = await card();
  const days = (c.due - Date.now()) / 864e5;
  ok(days > 2 && days < 3.1 && c.box === 0 && c.seen === 1, `a due card answered without a grade waits ${days.toFixed(1)} days and is no better or worse known`);
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
