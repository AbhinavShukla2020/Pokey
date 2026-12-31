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
    reload: async () => (await p.reload(), await p.waitForSelector("#rail")),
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
    const there = await offer();
    ok(there === 1, `${name}, ${how}: it is offered`);
    if (!there) return;
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector(".pr-left .btn").offsetHeight >= 44), "and fits a small phone");
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/left-${how}.png` });
    await p.click(".pr-left .btn");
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
  await ways.reload();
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
  await ways.reload();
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
  await ways.reload();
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
  await p.waitForSelector("#rail");
  await go("practice", place);
  await ready();
  ok((await seen()) === q && /1/.test(await count()), "the app comes back to the same question");

  // A whole hand: the decision is there again, and a new hand follows where this one cannot go on.
  await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("handSay", "now")));
  await go("practice", { mode: "hand" });
  await ready();
  const h = await seen();
  await ways.reload();
  await offer();
  await p.click(".pr-left .btn");
  await ready();
  ok((await seen()) === h, "a full hand is at the same decision");
  await answer();
  await p.evaluate(() => document.querySelector(".pr-next").click());
  await p.waitForSelector(".pr-dock .act, .pr-review", { timeout: 90000 });
  ok(true, "and goes on");
  // The same question from a turn that came with its flop: it is back at once, and the solver is not asked for its street.
  await p.goto(url + "#learn");
  const there = await p.evaluate(async () => {
    const [S, D, P, O, C] = await Promise.all(["store", "drills", "flop-pool", "practice-open", "cards"].map((f) => import(`/js/${f}.js`)));
    const { entries } = await import("/js/stored.js");
    const e = entries(await (await fetch("data/flops/index.json")).json()).find((x) => x.id === "btn-bb4-Kd8c5h");
    const tree = await P.openBook(e);
    const key = [...tree.stored.keys()].find((k) => /[cdhs]$/.test(k));
    const path = key.split(".").map((x) => (/^\d+$/.test(x) ? +x : x));
    const v = await tree.node(path);
    const c = [...v.hands.keys()].reduce((x, y) => (v.reach[v.player][y] > v.reach[v.player][x] ? y : x));
    const d = await D.replay({ k: `${e.id}|${key}`, c: [...C.COMBOS[c]], d: "turn-barrel" });
    O.keepOpen({ mode: "drill", drill: "turn-barrel", title: "Turn", count: 1, streak: 0, ids: [] }, d);
    await new Promise((r) => setTimeout(r, 400));
    return S.get("meta", "practice-open").q.a.b.map(C.name).join("");
  });
  await p.goto(url + "#practice");
  await ways.reload();
  ok((await offer()) === 1, `a turn that is stored with its flop is offered again, ${there}`);
  await p.click(".pr-left .btn");
  await p.waitForSelector(".pr-dock .act", { timeout: 60000 });
  ok((await p.locator(".pr-stage .board .card").count()) === 4 && !(await p.evaluate(() => window.solvedBoards)).includes(there), "and needs no solve");
  ok(!errs.length, `no errors ${errs.slice(0, 2)}`);
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
