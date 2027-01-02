// NODE_PATH=<playwright>/node_modules URL=http://localhost:8123/ node webkit.test.cjs   The app on an iPhone, as far as WebKit on
// a computer can show it (`npx playwright install webkit` once). ENGINE=chromium runs the same in Chromium. Needs TEST_FLOP=1.
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const pw = require("playwright");
const { limited } = require("./limits.cjs");
const { fakeClaude } = require("../tutor/fakes.js");
const web = path.join(__dirname, "../../web/");
const url = process.env.URL || "http://localhost:8123/";
const kind = process.env.ENGINE || "webkit";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const wasm = fs.readFileSync(web + "data/engine.wasm");
const worker = fs.readFileSync(web + "js/worker.js", "utf8");

(async () => {
  const b = await pw[kind].launch();
  const errs = [];
  async function open(device, { init = [], hash = "", claude, routes = {} } = {}) {
    const ctx = await b.newContext({ ...pw.devices[device], ...(kind === "chromium" && { defaultBrowserType: undefined }), reducedMotion: "reduce", serviceWorkers: "block" });
    await ctx.addInitScript(() => (window.pokeyDeviceFlops = true)); // the app solves no flop itself (js/menu.js), but a flop is the hardest thing for the solver
    if (claude) await ctx.addInitScript(`(${fakeClaude})({pace:2})`);
    for (const f of init) await ctx.addInitScript(f);
    for (const [k, body] of Object.entries(routes)) await ctx.route("**/" + k, (r) => r.fulfill({ body, contentType: k.endsWith("wasm") ? "application/wasm" : "text/javascript" }));
    const p = await ctx.newPage();
    p.setDefaultTimeout(120000);
    p.on("pageerror", (e) => errs.push(e.stack || e.message));
    await p.goto(url + hash);
    await p.waitForSelector("#main .screen > :not([hidden])");
    return p;
  }
  const go = (p, name, o) => p.evaluate(([n, x]) => import("/js/app.js").then((m) => m.go(n, x)), [name, o]);
  /** Solve one flop in the page: how exact it came out, or the error; and that a chart can still be read afterwards. */
  const solve = (p, board) => p.evaluate(async (board) => {
    const [P, E] = await Promise.all([import("/js/flop-pool.js"), import("/js/engine.js")]);
    await P.opened;
    const e = await P.entryFor("f f f r2.5 f c".split(" "), 100, board);
    const small = { flopBet: [0.33, 0.75], flopRaise: [0.75], turnBet: [0.75], turnRaise: [], riverBet: [0.75], riverRaise: [] };
    const out = await P.solveFlop(e, undefined, small).then((x) => x.exploit, (x) => x.message);
    return { out, chart: (await E.preflop(["f"])).seats.length };
  }, board);

  /* the solver */
  for (const [name, routes, good = true] of [
    ["with its helpers", {}],
    ["when a worker cannot have workers", { "js/worker.js": "self.Worker = undefined;" + worker }],
    ["when starting one is forbidden", { "js/worker.js": 'self.Worker = class { constructor() { throw new Error("forbidden"); } };' + worker }],
    ["when helpers never answer", { "js/worker.js": "self.Worker = class { postMessage() {} terminate() {} };" + worker }],
    ["with 40 MB for each worker", { "data/engine.wasm": limited(wasm, 40) }],
    ["with too little memory", { "data/engine.wasm": limited(wasm, 14) }, false],
  ]) {
    const p = await open("iPhone 15", { routes });
    const r = await solve(p, good ? "Qh7h3h" : "Kd8c5h");
    ok(good ? r.out <= 0.03 : /could not handle/.test(r.out), `a flop is ${good ? "solved" : "given up with a message"} ${name}: ${r.out}`);
    ok(r.chart === 6, "  and charts still open");
    await p.context().close();
  }
  if (kind === "webkit" && process.platform === "darwin") {
    // The page's own process stopped for longer than the solve may take, which is what a phone does to an app in the background.
    const list = () => new Set(execSync("ps -axo pid=,command=", { maxBuffer: 1e8 }).toString().split("\n").filter((l) => /webkit-\d+\/.*WebContent/.test(l)).map((l) => +l.trim().split(" ")[0]));
    const before = list();
    const p = await open("iPhone 15");
    const mine = [...list()].filter((x) => !before.has(x));
    if (mine.length === 1) {
      const run = p.evaluate(async () => {
        const [P, T, E, C] = await Promise.all(["flop-pool", "tree", "engine", "cards"].map((x) => import(`/js/${x}.js`)));
        await P.opened;
        const e = await P.entryFor("f f f r2.5 f c".split(" "), 100, "Kd8c5h");
        const pf = await E.preflop(e.line, {});
        const board = C.parse(e.board);
        const ranges = e.seats.map((s) => C.COMBOS.map((c, i) => (board.includes(c[0]) || board.includes(c[1]) ? 0 : pf.seats[s].reach[C.CLASS[i]])));
        return (await new T.Tree({ ranges, board, pot: e.pot, stacks: [e.stack, e.stack], sizes: { flopBet: [0.33, 0.75], flopRaise: [0.75], turnBet: [0.75], turnRaise: [], riverBet: [0.75], riverRaise: [] }, limit: { target: 0.004, maxMs: 15000 } }).node([], () => (window.going = true))).exploit;
      });
      await p.waitForFunction(() => window.going);
      process.kill(mine[0], "SIGSTOP");
      await new Promise((r) => setTimeout(r, 16000));
      process.kill(mine[0], "SIGCONT");
      const x = await run;
      ok(x <= 0.006, `a solve goes on after the app was in the background: ${x}`);
    } else console.log("skip the background test: other browsers are starting at the same time");
    await p.context().close();
  }

  /* what is kept on the phone */
  {
    const p = await open("iPhone 15", { init: [() => {
      const real = IDBFactory.prototype.open;
      window.links = [];
      IDBFactory.prototype.open = function (...a) {
        const q = real.apply(this, a);
        q.addEventListener("success", () => window.links.push(q.result));
        return q;
      };
    }] });
    const r = await p.evaluate(async () => {
      const P = await import("/js/flop-pool.js");
      await P.opened;
      const solved = [];
      const small = { flopBet: [0.33, 0.75], flopRaise: [0.75], turnBet: [0.75], turnRaise: [], riverBet: [0.75], riverRaise: [] };
      for (const f of ["Qh7h3h", "8s8d3c", "KsKd2h", "AcAd4h", "Th9h8h", "QcQd5h", "7s7d2h"]) solved.push(await P.solveFlop(await P.entryFor("f f f r2.5 f c".split(" "), 40, f), undefined, small));
      window.links.forEach((d) => d.close()); // the phone cut the connection
      return P.openBook(solved[0]).then((t) => !!t.stored, (e) => e.message);
    });
    ok(r === true, "a solved flop still opens after the phone cut the connection to its storage: " + r);
    await p.context().close();
  }

  /* touch */
  {
    const p = await open("iPhone 15", { hash: "#home" });
    const css = await p.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      const loose = [];
      const walk = (l, on) => { for (const r of l) r.cssRules?.length && !r.selectorText ? walk(r.cssRules, on || /hover/.test(r.conditionText || "")) : r.selectorText?.includes(":hover") && !on && loose.push(r.selectorText); };
      for (const s of document.styleSheets) if (s.href?.startsWith(location.origin)) walk(s.cssRules, false);
      return { touch: s.touchAction, text: s.webkitTextSizeAdjust ?? s.textSizeAdjust, hover: matchMedia("(hover: hover)").matches, loose, side: CSS.supports("color", "light-dark(red,blue)") };
    });
    ok(css.touch === "manipulation", "two quick taps do not zoom");
    if (kind === "chromium") ok(css.text === "100%", "text keeps its size when the phone is turned");
    ok(!css.hover && css.loose.every((x) => /:is\(:hover,/.test(x)), "no hover style can stick after a tap: " + css.loose.join(" "));
    await p.context().close();
  }
  {
    const p = await open("iPhone 15", { hash: "#play" });
    await p.waitForSelector(".playonly");
    const r = await p.evaluate(async () => {
      const { linkTerms } = await import("/js/glossary.js");
      const alone = [];
      for (let w = 120; w < 330; w += 3) {
        const el = document.createElement("p");
        Object.assign(el.style, { width: w + "px", fontSize: "18px" });
        el.textContent = "Remember: here you do not have enough equity. So let the hand go.";
        document.getElementById("main").append(el);
        linkTerms([el]);
        const t = el.querySelector(".term");
        const dot = document.createRange();
        const n = t.nextSibling || t.parentElement.nextSibling;
        dot.setStart(n, 0), dot.setEnd(n, 1);
        if (dot.getBoundingClientRect().left < t.getBoundingClientRect().right - 2) alone.push(w);
        el.remove();
      }
      return { alone, select: document.querySelector(".playonly").getBoundingClientRect().height };
    });
    ok(!r.alone.length, "a full stop stays with the explained word before it: " + r.alone);
    ok(r.select >= 44, `a list to choose from is as high as a finger: ${r.select}`);
    await p.context().close();
  }
  {
    const p = await open("iPhone 15", { claude: true });
    const e = await p.evaluate(async () => {
      const { Chat } = await import("/js/tutor.js");
      const c = new Chat({ kind: "topic", title: "Bet sizes", facts: [] });
      c.facts = null; // as with a hand whose facts are still being looked up
      c.prepare = () => new Promise(() => {});
      const s = c.send("Why bet small?");
      setTimeout(() => c.control.abort(), 50);
      return s.then(() => c.error);
    });
    ok(e.message === "Stopped." && e.retry, "the tutor stopped before it had its facts: " + JSON.stringify(e));
    await p.context().close();
  }
  const small = (p) => p.evaluate(() => [...document.querySelectorAll("input,select,textarea")].filter((e) => e.getBoundingClientRect().width > 1 && !/range|checkbox|radio|file/.test(e.type) && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.outerHTML.slice(0, 90)));
  const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  for (const dev of ["iPhone SE (3rd gen)", "iPhone 15"]) {
    const p = await open(dev, { claude: true });
    const bad = [];
    for (const [s, o, q] of [["home", null, ".ld"], ["practice", {}, ".pr-day"], ["practice", { drill: "bb-defend" }, ".act"], ["study", { mode: "preflop" }, ".grid13"], ["study", { mode: "flops", id: "btn-bb4-Kd8c5h" }, ".grid13"], ["study", { mode: "solver" }, ".solve-bar"], ["learn", {}, "h1"], ["learn", { lesson: "facing" }, ".ln-dock"], ["tutor", {}, ".tform textarea"], ["progress", {}, "h1"], ["more", {}, ".mo-tiles"], ["more", { page: "settings" }, ".mo-group"], ["more", { page: "hands" }, ".hh-enter"], ["quickfire", { game: "odds" }, ".qf-opt"], ["play", {}, ".playsit"], ["play", { n: 6 }, ".playtable .plate"]]) {
      await go(p, s, o);
      await p.waitForSelector("#main " + q);
      // Pasting hands is folded away; its field has to be open to be measured.
      if (q === ".hh-enter") await p.click("#main .hh .morerow"), await p.waitForSelector("#main textarea");
      await p.waitForTimeout(500);
      const [i, w] = [await small(p), await wide(p)];
      if (i.length || w > 0) bad.push(`${s} ${JSON.stringify(o)}: ${w} ${i}`);
    }
    ok(!bad.length, `${dev}: no input zooms the page, nothing scrolls sideways ${bad.join("; ")}`);
    await p.context().close();
  }

  /* the phone on its side: the camera's strip stays free and every tab can be reached */
  {
    const p = await open("iPhone 15 landscape", { claude: true });
    await p.setViewportSize({ width: 852, height: 343 });
    ok(await p.evaluate(() => { const t = [...document.styleSheets].filter((s) => s.href?.endsWith("css/app.css")).flatMap((s) => [...s.cssRules]).map((r) => r.cssText).join(""); return /--safe-l: ?env\(safe-area-inset-left/.test(t) && /--safe-r: ?env\(safe-area-inset-right/.test(t); }), "the page knows how wide the strip is");
    await p.addStyleTag({ content: ":root{--safe:21px;--safe-l:59px;--safe-r:59px}" });
    for (const [s, o, q] of [["home", null, ".ld"], ["practice", { drill: "bb-defend" }, ".act"], ["study", { mode: "preflop" }, ".grid13"], ["play", { n: 6 }, ".playtable .plate"], ["tutor", {}, ".thead"]]) {
      await go(p, s, o);
      await p.waitForSelector("#main " + q);
      await p.waitForTimeout(500);
      const m = await p.evaluate(() => ({ out: [...document.querySelectorAll("button,a,h1,h2,h3,p,input,textarea,.plate")].filter((e) => { const r = e.getBoundingClientRect(); return !e.closest(".strip,.sr-only,.seg") && !e.matches(".sr-only") && r.width > 1 && r.top < innerHeight && r.bottom > 0 && (r.left < 52 || r.right > innerWidth - 52); }).map((e) => e.className + ":" + e.textContent.slice(0, 20)), tabs: [...document.querySelectorAll("#rail nav a")].filter((e) => e.getBoundingClientRect().bottom > innerHeight).length }));
      ok(!m.out.length && !m.tabs, `on its side, ${s}: ${m.out.slice(0, 4)} ${m.tabs ? m.tabs + " tabs out of view" : ""}`);
    }
    await go(p, "home");
    await p.waitForSelector(".hm, .ld");
    await p.evaluate(() => import("/js/tutor.js").then((m) => m.openTutor({ kind: "topic", title: "Bet sizes", facts: [], opener: "Why bet small?" })));
    await p.waitForSelector(".tchips .chip-btn");
    await p.waitForTimeout(400);
    const box = await p.evaluate(() => { const r = document.querySelector(".tform textarea").getBoundingClientRect(); return { bottom: r.bottom, right: r.right, h: innerHeight, w: innerWidth }; });
    ok(box.bottom <= box.h - 20 && box.right <= box.w - 59, `on its side, the tutor's box is in the window: ${JSON.stringify(box)}`);
    await p.context().close();
  }

  {
    const p = await open("iPhone SE (3rd gen) landscape");
    await p.setViewportSize({ width: 667, height: 331 });
    await go(p, "quickfire", { game: "odds" });
    await p.waitForSelector(".qf-opt");
    await p.waitForTimeout(400);
    const m = await p.evaluate(() => ({ ask: document.querySelector(".qf-ask").getBoundingClientRect().bottom, opt: document.querySelector(".qf-opt").getBoundingClientRect().top }));
    ok(m.ask <= m.opt + 1, `a small phone on its side: the answers do not cover the question ${JSON.stringify(m)}`);
    await go(p, "practice", { drill: "bb-defend" });
    await p.waitForSelector(".act");
    await p.waitForTimeout(400);
    const more = await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
    ok(more[0] <= 0 && more[1] <= 0, "and a hand in Practice fits the window: " + more);
    await p.context().close();
  }

  /* the keyboard: WebKit on a computer has none, so the page is told what an iPhone would say */
  {
    const p = await open("iPhone 15", { claude: true, init: [() => {
      const v = Object.assign(new EventTarget(), { height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, scale: 1 });
      Object.defineProperty(window, "visualViewport", { value: v });
      window.keyboard = (up, pushed) => { v.height = innerHeight - up; v.offsetTop = pushed; v.dispatchEvent(new Event("scroll")); };
    }] });
    await go(p, "tutor", { topics: true });
    await p.waitForSelector(".tform textarea");
    await p.fill(".tform textarea", "Why bet small?");
    await p.press(".tform textarea", "Enter");
    await p.waitForSelector(".say:not(.you) .md");
    for (const [up, pushed] of [[336, 0], [336, 120]]) {
      await p.evaluate(([a, b]) => { keyboard(a, 0); visualViewport.dispatchEvent(new Event("resize")); keyboard(a, b); }, [up, pushed]);
      const r = await p.evaluate(() => ({ box: document.querySelector(".tform").getBoundingClientRect().bottom, end: visualViewport.offsetTop + visualViewport.height }));
      ok(Math.abs(r.box - r.end) <= 1, `the tutor's box sits on the keyboard, page pushed up by ${pushed}: ${r.box} of ${r.end}`);
    }
    await p.evaluate(() => { keyboard(0, 0); });
    ok(await p.evaluate(() => { const r = document.querySelector(".tform").getBoundingClientRect(), n = document.querySelector("#rail").getBoundingClientRect(); return Math.abs(r.bottom - n.top) <= 1; }), "and on the tabs once the keyboard is gone");
    await p.evaluate(() => { visualViewport.scale = 2; visualViewport.height = innerHeight / 2; visualViewport.dispatchEvent(new Event("resize")); });
    ok((await p.evaluate(() => document.querySelector(".tutor").style.getPropertyValue("--kb"))) === "0px", "zooming in is not taken for a keyboard");
    await go(p, "home");
    await p.waitForSelector(".hm, .ld");
    await p.setViewportSize({ width: 852, height: 343 });
    await p.evaluate(() => { visualViewport.scale = 1; keyboard(0, 0); return import("/js/tutor.js").then((m) => m.openTutor({ kind: "topic", title: "Bet sizes", facts: [], opener: "Why bet small?" })); });
    await p.waitForSelector(".tutor:not([hidden]) .tform");
    await p.evaluate(() => keyboard(160, 0));
    ok(await p.evaluate(() => document.querySelector(".tform").getBoundingClientRect().bottom <= visualViewport.height + 1), "on its side the box stays above the keyboard too");
    await p.context().close();
  }

  /* a question with a clock, and another app in front */
  {
    const p = await open("iPhone 15", { init: [() => { const f = performance.now.bind(performance); const d = Date.now; window.skip = 0; performance.now = () => f() + window.skip; Date.now = () => d() + window.skip; }] });
    await p.evaluate(() => import("/js/settings.js").then((m) => m.setSetting("timer", 30)));
    await go(p, "practice", { drill: "bb-defend" });
    await p.waitForSelector(".pr-clock");
    await p.evaluate(() => (window.skip = 600e3));
    await p.waitForTimeout(700);
    ok(await p.evaluate(() => !!document.querySelector(".pr-dock .act") && !document.querySelector(".pr-next")), "the clock of a question stands still while the app is in the background");
    await p.context().close();
  }
  /* Safari before 17.5 does not know light-dark(): the colours are written out for it */
  {
    const look = async (old, theme) => {
      const init = old ? [() => { const f = CSS.supports.bind(CSS); CSS.supports = (...a) => !/light-dark/.test(a.join()) && f(...a); }] : [];
      const p = await open("iPhone 15", { init });
      await p.evaluate((t) => import("/js/settings.js").then((m) => m.setSetting("theme", t)), theme);
      await go(p, "practice", { drill: "bb-defend" });
      await p.waitForSelector(".act");
      if (old) await p.waitForFunction(() => document.querySelectorAll("style[data-plain]").length > 5);
      await p.waitForTimeout(500);
      const r = await p.evaluate(() => ({ left: [...document.querySelectorAll("style[data-plain]")].filter((s) => s.textContent.includes("light-dark(")).length, seen: ["body", ".act", ".seat.hero .plate", ".pr-dock", "#rail", ".soft"].map((q) => { const c = getComputedStyle(document.querySelector(q)); return [c.color, c.backgroundColor]; }).join(" ") }));
      await p.context().close();
      return r;
    };
    for (const t of ["light", "dark"]) {
      const [now, old] = [await look(false, t), await look(true, t)];
      ok(!old.left && old.seen === now.seen, `an older Safari shows the same colours, ${t}${old.seen === now.seen ? "" : `: ${old.seen} instead of ${now.seen}`}`);
    }
  }
  ok(!errs.length, "no errors " + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
