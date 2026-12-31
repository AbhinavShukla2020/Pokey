// NODE_PATH=<playwright>/node_modules URL=... node words-tap.test.cjs   Explained words under an answer: a tap on the middle of each one explains that very word,
// also where the 44 px area of another word lies over it (meant() in glossary.js), and a tap just beside a word still finds it.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

(async () => {
  const b = await chromium.launch();
  for (const beginner of [true, false]) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce", serviceWorkers: "block" });
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.message));
    await p.addInitScript((x) => localStorage.setItem("pokey:meta:settings", JSON.stringify({ beginner: x, playOut: false, game: "live12", words: true })), beginner);
    await p.goto(url);
    await p.waitForSelector("#rail");
    const seen = { words: 0, covered: 0, beside: 0 };
    const wrong = [];
    for (const drill of ["bb-defend", "vs-cbet", "vs-3bet", "bb-defend", "cbet-ip", "vs-open"]) {
      await p.evaluate(async (d) => { const m = await import("/js/app.js"); m.go("home"); await new Promise((f) => setTimeout(f, 200)); m.go("practice", { drill: d }); }, drill);
      await p.waitForSelector(".pr:not(.done) .pr-dock .act");
      await p.waitForTimeout(450);
      await p.locator(".pr-dock .act").last().tap();
      await p.waitForSelector(".pr-fb :is(.co-lead, .co-tip)");
      await p.evaluate(() => document.querySelectorAll(".pr-fb details").forEach((d) => (d.open = true))); // the full page
      await p.waitForTimeout(900); // words outside beginner mode are looked for once the page has settled
      const n = await p.locator(".pr-fb .term").count();
      for (let k = 0; k < n; k++) for (const off of [0, 1]) {
        const at = await p.evaluate(async ([i, below]) => {
          const t = document.querySelectorAll(".pr-fb .term")[i];
          if (!t?.getClientRects().length) return null;
          t.scrollIntoView({ block: "center", behavior: "instant" });
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const r = t.getClientRects()[0];
          const [x, y] = [r.left + r.width / 2, below ? r.bottom + 4 : r.top + r.height / 2]; // a finger that lands a little low
          const top = document.elementFromPoint(x, y);
          const near = [...document.querySelectorAll(".pr-fb .term")].filter((o) => o !== t && [...o.getClientRects()].some((q) => Math.abs(q.top - y) < 24 && q.left - 8 < x && q.right + 8 > x));
          return { x, y, word: t.textContent, over: top !== t && !!top?.closest(".term"), alone: !near.length && !top?.closest("button:not(.term),a,summary") };
        }, [k, off]);
        if (!at || (off && !at.alone)) continue;
        await p.touchscreen.tap(at.x, at.y);
        await p.waitForTimeout(350);
        const open = await p.evaluate(() => [...document.querySelectorAll('.pr-fb .term[aria-expanded="true"]')].map((t) => [...document.querySelectorAll(".pr-fb .term")].indexOf(t)));
        off ? seen.beside++ : (seen.words++, at.over && seen.covered++);
        if (String(open) !== String(k)) wrong.push(`${drill}: ${off ? "below " : ""}"${at.word}" opened ${open.length ? open : "nothing"}, not ${k}`);
        await p.evaluate(() => document.querySelector(".term-note .term-x")?.click());
        await p.waitForTimeout(400); // a tap beside the last one that follows sooner is the second half of a double tap to the browser
      }
    }
    // Two words right over each other, whatever the hands dealt above had: the upper one lies wholly under the area of the lower one.
    const two = await p.evaluate(async () => {
      const { linkTerms } = await import("/js/glossary.js");
      const box = document.createElement("p");
      box.style.cssText = "position:fixed;left:20px;top:300px;width:200px;margin:0;font-size:16px;line-height:22px;background:#777;z-index:999";
      box.innerHTML = "equity<br>gutshot<br>blockers";
      document.body.append(box);
      linkTerms([box]);
      return [...box.querySelectorAll(".term")].map((t) => { const r = t.getBoundingClientRect(); const [x, y] = [r.left + r.width / 2, r.top + r.height / 2]; return { x, y, word: t.textContent, over: document.elementFromPoint(x, y) !== t }; });
    });
    ok(two.length === 3 && two.some((t) => t.over), `beginner ${beginner}: words over each other, ${two.filter((t) => t.over).length} of ${two.length} under the area of another one`);
    for (const t of two) {
      await p.touchscreen.tap(t.x, t.y);
      await p.waitForTimeout(350);
      const open = await p.evaluate(() => [...document.querySelectorAll('.term[aria-expanded="true"]')].map((x) => x.textContent).join());
      ok(open === t.word, `beginner ${beginner}: a tap on "${t.word}" explains "${open}"`);
      await p.evaluate(() => document.querySelector(".term-note .term-x")?.click());
      await p.waitForTimeout(400); // a tap beside the last one that follows sooner is the second half of a double tap to the browser
    }
    ok(seen.words > (beginner ? 5 : 0) && !wrong.length, `beginner ${beginner}: ${seen.words} words tapped in the middle (${seen.covered} under another's area), ${seen.beside} a little below${wrong.length ? `: ${wrong.join("; ")}` : ""}`);
    ok(!errs.length, `no errors ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(e), process.exit(1)));
