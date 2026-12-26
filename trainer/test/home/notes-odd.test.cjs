// NODE_PATH=<playwright>/node_modules URL=http://localhost:8231/ node notes-odd.test.cjs   Quick notes and the session log when something
// else happens meanwhile: a second tab (or device), the back button, a session that runs while an older hand is told to the end.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const HOUR = 36e5;
(async () => {
  const b = await chromium.launch();
  const errs = [];
  /** A context whose store holds these `meta` documents: {id: doc}. */
  const start = async (docs) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce" });
    await ctx.addInitScript((all) => {
      // Which repeating timers are running.
      const [set, clear] = [window.setInterval, window.clearInterval];
      window.ticking = new Set();
      window.setInterval = (...a) => { const t = set(...a); window.ticking.add(t); return t; };
      window.clearInterval = (t) => (window.ticking.delete(t), clear(t));
      if (localStorage.seeded) return;
      localStorage.seeded = "1";
      for (const [id, d] of Object.entries(all)) localStorage["pokey:meta:" + id] = JSON.stringify({ at: 5, ...d });
    }, { settings: { game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 4 }, ...docs });
    return ctx;
  };
  const tab = async (ctx) => {
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errs.push(e.stack));
    await p.goto(url + "#home");
    await p.waitForSelector(".hm-jot");
    return p;
  };
  const meta = (p, kind) => p.evaluate((k) => import("/js/store.js").then((m) => m.all("meta").filter((d) => d.kind === k)), kind);
  const to = async (p, page) => {
    await p.evaluate((x) => import("/js/app.js").then((m) => m.go("more", { page: x })), page);
    await p.waitForSelector(page === "live" ? ".nt-card" : ".hh-enter");
  };
  const running = { kind: "live", start: Date.now() - HOUR, sb: 1, bb: 2, n: 8, in: 200 };

  /* a hand of last week, told while tonight's session runs */
  {
    const ctx = await start({ "live-now": running, "note-old": { kind: "note", when: Date.now() - 7 * 24 * HOUR, hand: "AKs", seat: "CO", did: "raise" } });
    const p = await tab(ctx);
    await to(p, "hands");
    await p.click(".nt-todo .nt-row");
    await p.click(".hb-choice .btn:text-is('8 or 9')");
    await p.click(".hb-choice .btn:text-is('$1/$2')");
    await p.click(".hb-choice .btn:text-is('$200')");
    await p.click("text=Everyone folds to you");
    await p.click(".hb-opts .btn:has-text('Fold')");
    await p.click(".hb-foot .main");
    await p.waitForSelector(".hh-side .judged");
    const [x] = (await meta(p, "hands"))[0].hands;
    ok(x.session === undefined, `a hand noted outside any session does not land in the one running now (${x.session})`);
    await ctx.close();
  }

  /* the same session and the same note in two places */
  {
    const ctx = await start({ "live-now": running, "note-one": { kind: "note", when: Date.now() - HOUR, hand: "AKs", session: "live-now" } });
    const [p, q] = [await tab(ctx), await tab(ctx)];
    await to(p, "live");
    await to(q, "live");
    const buy = async (t, x) => {
      await t.click("text=Add a buy-in");
      await t.fill(".nt-more input", x);
      await t.keyboard.press("Enter");
    };
    await buy(p, "300");
    await q.waitForFunction(() => import("/js/store.js").then((m) => m.get("meta", "live-now").in === 500));
    await buy(q, "50");
    const [s] = await meta(q, "live");
    ok(s.in === 550, `two buy-ins added in two places both count (${s.in})`);

    await q.click(".nt-list .ticon"); // the list still shows the note as it was
    await q.waitForSelector(".qn-tab");
    await p.evaluate(() => import("/js/notes.js").then((m) => m.saveNote({ ...m.notes()[0], done: "Your handabc" })));
    await q.waitForFunction(() => import("/js/store.js").then((m) => m.get("meta", "note-one").done));
    await q.click(".qn-big:text-is('CO')");
    const [n] = await meta(q, "note");
    ok(n.done === "Your handabc" && n.seat === "CO", `a note finished in one place stays finished when it is changed in the other (${n.done})`);
    await ctx.close();
  }

  /* the back button with a note open */
  {
    const ctx = await start({ "live-now": running });
    const p = await tab(ctx);
    await to(p, "hands");
    await p.click(".nt-log");
    await p.waitForSelector(".nt-now");
    const ticking = () => p.evaluate(() => window.ticking.size);
    const there = await ticking();
    await p.click(".nt-now .btn.main");
    await p.waitForSelector(".qn .ranks");
    await p.goBack();
    await p.waitForSelector(".hh-enter", { state: "attached" });
    await p.waitForTimeout(300);
    ok(!(await p.locator(".hb-over").count()), "the back button closes the note, not only the page under it");
    if (await p.locator(".hb-over").count()) await p.click(".hb-over [aria-label=Close]");
    ok((await ticking()) === there - 1, `the clock of the session stops with its page (${there}, then ${await ticking()})`);
    ok(!(await p.evaluate(() => document.getElementById("app").inert)), "and the page can be used");
    await ctx.close();
  }
  ok(!errs.length, "no errors" + (errs.length ? ": " + errs.join("\n") : ""));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
