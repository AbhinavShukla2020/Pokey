// NODE_PATH=<playwright>/node_modules URL=http://localhost:PORT/ node left-open.test.cjs   Practice left in the middle of a question, by
// another tab, the back button or a reload: coming back offers the same question and the run it belongs to.
const { chromium } = require("playwright");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, reducedMotion: "reduce" });
  await ctx.addInitScript(() => (globalThis.pokeyLate = "on")); // its turns and rivers are looked at with their grades, also while trust.js holds those back
  await fake(ctx, url);
  // Which boards the page's solver has finished, written down from the first moment of a page: another solve may follow at once.
  await ctx.addInitScript(() => {
    if (typeof Worker !== "function") return;
    const send = Worker.prototype.postMessage;
    const [done, open] = [(window.solvedBoards = []), new WeakMap()];
    Worker.prototype.postMessage = function (m, ...rest) {
      if (m?.req?.op === "solveTo") {
        if (!open.has(this)) {
          open.set(this, new Map());
          this.addEventListener("message", ({ data: r }) => {
            if (r?.res && open.get(this).has(r.id)) done.push(open.get(this).get(r.id));
          });
        }
        open.get(this).set(m.id, m.req.board);
      }
      return send.call(this, m, ...rest);
    };
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  const go = (name, o) => p.evaluate(([n, x]) => import("/js/app.js").then((m) => m.go(n, x)), [name, o]);
  const ready = async () => {
    await p.waitForSelector(".pr-dock .act, .pr-opts .btn", { timeout: 90000 });
    await p.waitForTimeout(450);
  };
  const seen = () => p.evaluate(() => [document.querySelector(".pr-spot b")?.textContent, document.querySelector(".pr-q")?.textContent, ...[...document.querySelectorAll(".pr-stage .hero .card, .pr-stage .cards.mine .card, .pr-opts .btn, .pr-dock .act")].map((x) => x.getAttribute("aria-label") || x.textContent)].join("|"));
  const count = () => p.textContent(".pr-stats span").then((t) => t.trim());
  const answer = async () => {
    await ready();
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next", { timeout: 60000 });
    await p.waitForTimeout(450);
  };
  const onward = async () => (await p.evaluate(() => (document.querySelector(".pr-on .quiet") || document.querySelector(".pr-next")).click()), await ready());
  const offer = () => p.waitForSelector(".pr-left, .pr-day", { timeout: 20000 }).then(() => p.waitForTimeout(300)).then(() => p.locator(".pr-left").count());
  const ways = {
    reload: async () => (await p.reload(), await p.waitForSelector("#rail", { state: "attached" })),
    list: async () => (await go("learn"), await p.waitForTimeout(400), await p.reload(), await p.waitForSelector("#rail", { state: "attached" }), await go("practice", {})), // a page loaded afresh, and Practice opened from another screen
    tab: async () => (await go("learn"), await p.waitForTimeout(400), await go("practice", {})),
    back: async () => void (await p.goBack()),
  };
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-day");
  await p.evaluate(() => import("/js/settings.js").then((m) => (m.setSetting("coach", "ask"), m.setSetting("playOut", false), m.setSetting("setLength", 0))));
  ok((await offer()) === 0, "nothing is offered when nothing was left");

  const run = async (name, open, how) => {
    await p.goto(url + "#learn");
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    await open();
    await answer();
    await onward();
    const [was, n] = [await seen(), await count()];
    const sum = () => p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").flatMap((s) => [...(s.hands || []), ...(s.asks || [])]).length));
    const kept = await sum();
    // One answer from before the break becomes a mistake, so that the summary has something to show from that part.
    if (how === "reload") await p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").filter((s) => s.hands?.length).forEach((s) => m.put("sessions", s.id, { ...s, hands: s.hands.map((x) => ({ ...x, g: "mistake" })) }))));
    if (how === "reload") await p.waitForTimeout(300);
    await ways[how]();
    if (how !== "reload") { // a reload is no way out: the hand itself is there again
      const there = await offer();
      ok(there === 1, `${name}, ${how}: it is offered`);
      if (!there) return;
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector(".pr-left .btn").offsetHeight >= 44), "and fits a small phone");
      if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/left-${how}.png` });
      await p.click(".pr-left .btn");
    }
    await ready();
    ok((await seen()) === was, `the same question ${was.slice(0, 60)} / ${(await seen()).slice(0, 60)}`);
    ok((await count()) === n, `and the same count: ${n} / ${await count()}`);
    await answer();
    ok((await sum()) === kept + 1, "one more answer is stored, none is lost");
    await p.evaluate(() => document.querySelector(".pr-end").click());
    await p.waitForSelector(".pr.over");
    const s = (await p.textContent(".pr-stage")).replace(/\s+/g, " ");
    // An answer on which the solver is not sure is no spot of the summary, but it says so.
    const spots = await p.evaluate(() => +([...document.querySelectorAll(".pr-sum > div")].find((x) => /^spots?$/.test(x.querySelector("span")?.textContent))?.querySelector("b").textContent || 0));
    const more = +(/(\d+) more answers? (?:is|are) not graded/.exec(s.replace(/.*?right/, " "))?.[1] || 0);
    ok(spots + more === 2 || /of 2/.test(s) || (spots + more === 1 && /of 1 ?range/.test(s)), `the summary has both answers: ${s.slice(0, 120)}`);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/left-sum-${how}.png`, fullPage: true });
    const old = p.locator(".pr-list button");
    if (how === "reload") {
      ok((await old.count()) >= 1, "the mistake from before is listed");
      await old.last().click();
      await p.waitForSelector(".pr-dock .told", { timeout: 60000 });
      ok((await p.locator(".pr-stage .pokertable, .pr-stage .felt").count()) > 0, "and opens again on its table");
    }
    await go("practice", {});
    ok((await offer()) === 0, "a run that is finished is not offered again");
  };
  await run("a drill", () => go("practice", { drill: "open" }), "reload");
  await run("the endless mix", () => p.click(".pr-big"), "back");
  await run("whole ranges", () => go("practice", { mode: "ranges" }), "tab");
  await run("a drill after the flop", () => go("practice", { drill: "cbet-ip" }), "reload");

  // A question on the turn has to be solved again. That begins while the list is read, and the tap finds it done or on its way.
  await go("practice", { drill: "turn-barrel" });
  await ready();
  // The library's own flops bring some turns along, and those need no solve (looked at below): only a turn that has to be worked out will do here.
  const kept = () => p.evaluate(async () => {
    const [S, P] = await Promise.all(["store", "flop-pool"].map((f) => import(`/js/${f}.js`)));
    const [id, path] = S.get("meta", "practice-open").q.a.k.split("|");
    return (await P.openBook(await P.flopOf(id))).stored.has(path);
  });
  for (let i = 0; i < 40 && ((await p.locator(".pr-stage .board .card").count()) !== 4 || (await kept())); i++) await answer(), await onward();
  const turn = await seen();
  ok((await p.locator(".pr-stage .board .card").count()) === 4, "a question on the turn is open");
  await ways.list();
  await offer();
  const board = await p.evaluate(() => Promise.all([import("/js/store.js"), import("/js/cards.js")]).then(([s, c]) => s.get("meta", "practice-open").q.a.b.map(c.name).join("")));
  // The same but for the names of the suits: a stored flop is dealt in any suits and solved on in its own.
  const shape = (x) => { const suits = []; return x.match(/../g).map(([r, u]) => r + (suits.includes(u) ? suits.indexOf(u) : suits.push(u) - 1)).join(""); };
  const own = async () => (await p.evaluate(() => window.solvedBoards)).some((x) => shape(x) === shape(board));
  for (let i = 0; i < 300 && !(await own()); i++) await p.waitForTimeout(200);
  const solved = await own();
  await p.waitForTimeout(500);
  const tap = Date.now();
  await p.click(".pr-left .btn");
  await p.waitForSelector(".pr-dock .act", { timeout: 60000 });
  ok((await seen()) === turn, `solved while the list was read, it is the same question (${Date.now() - tap} ms after the tap)`);
  ok(solved, `and it was its own street that was solved, ${board}`);

  // Tapped at once, and left at once: neither stops the question from coming back.
  await ways.list();
  await p.click(".pr-left .btn");
  await p.waitForTimeout(100);
  await ways.tab();
  await p.click(".pr-left .btn");
  await p.waitForSelector(".pr-dock .act", { timeout: 90000 });
  ok((await seen()) === turn, "tapped at once, left and tapped again: still the same question");
  await p.evaluate(() => document.querySelector(".pr-end").click());

  // Today's session: its own button leads back to the question that was open.
  await go("practice", { mode: "daily" });
  await ready();
  const [was, n] = [await seen(), await count()];
  await ways.list();
  await p.waitForSelector(".pr-day");
  await p.click(".pr-day .btn.main");
  await ready();
  ok((await seen()) === was && (await count()) === n, `today's session goes on with the same question (${n})`);
  await answer();
  const day = await p.evaluate(() => import("/js/store.js").then((m) => m.get("meta", "daily")));
  ok(day.done === 1 && day.todo.length === day.size - 1, `and it counts once: ${day.done} done, ${day.todo.length} of ${day.size} left`);

  // An app that the phone ended comes back to where it was, without a question asked.
  await go("practice", { drill: "open" });
  await answer();
  await onward();
  const q = await seen();
  const place = await p.evaluate(() => import("/js/practice.js").then((m) => m.place()));
  await p.reload();
  await p.waitForSelector("#rail", { state: "attached" });
  await go("practice", place);
  await ready();
  ok((await seen()) === q && /1/.test(await count()), "the app comes back to the same question");

  // A whole hand: the decision is there again, and a new hand follows where this one cannot go on.
  await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("handSay", "now")));
  await go("practice", { mode: "hand" });
  await ready();
  const h = await seen();
  await ways.list();
  await offer();
  await p.click(".pr-left .btn");
  await ready();
  ok((await seen()) === h, "a full hand is at the same decision");
  await answer();
  await p.evaluate(() => document.querySelector(".pr-next").click());
  await p.waitForSelector(".pr-dock .act, .pr-review", { timeout: 90000 });
  ok(true, "and goes on");
  // The flop of the question that was left has been taken out of use since: another question comes and says so, and the count goes on.
  for (const mode of ["drill", "hand"]) for (const gone of ["btn-bb4-Kd8c5h", "btn-bb-2c2d9z"]) {
    await p.goto(url + "#learn");
    await p.evaluate(async ([m, id]) => {
      const [S, O] = await Promise.all(["store", "practice-open"].map((f) => import(`/js/${f}.js`)));
      const at = S.get("meta", "practice-open");
      S.put("meta", "practice-open", { ...at, mode: m, title: "Turn", count: 3, ids: [], date: undefined, t: Date.now(), drill: m === "drill" ? "cbet-ip" : undefined, q: { a: { k: `${id}|0`, c: [48, 45], p: "BTN", d: "cbet-ip", s: 1, b: [47, 24, 13], a: 0, pot: 44.5, acts: ["x", "b11.12"], f: [50, 50], n: "BTN vs BB, 4-bet pot" }, more: {} } });
      await new Promise((r) => setTimeout(r, 400));
      if (!O.openRun()) throw new Error("the question was not kept");
    }, [mode, gone]);
    await p.goto(url + "#practice");
    await ways.list();
    ok((await offer()) === 1, `${mode}, ${gone}: the run is offered`);
    await p.click(".pr-left .btn");
    ok(await p.waitForFunction(() => /could not be brought back, so here is another one/.test(document.body.innerText), null, { timeout: 30000 }).then(() => true, () => false), `${mode}, ${gone}: it says that another hand comes`);
    await ready();
    ok(!(await p.locator(".pr [role=alert], .toast.bad").count()) && (await p.locator(".pr-dock .act").count()) > 1, `${mode}, ${gone}: a question to answer, no error`);
    if (mode === "drill") ok(/3/.test(await count()), `${mode}, ${gone}: the count goes on`);
    await answer();
  }
  ok(!errs.length, `no errors ${errs.slice(0, 2)}`);
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
