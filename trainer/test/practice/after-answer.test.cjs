// NODE_PATH=<playwright>/node_modules node after-answer.test.cjs   What stands on the screen after an answer: the solver's
// main choice is marked only when the answer was wrong, the other reasons open once for the visit, and the answer stays
// where it is while the next card is worked out.
const { chromium } = require("playwright");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

async function main() {
  const b = await chromium.launch();
  for (const [w, height] of [[390, 844], [1280, 800]]) {
    const at = `at ${w}`;
    const ctx = await b.newContext({ viewport: { width: w, height }, reducedMotion: "reduce", hasTouch: w < 900 });
    await fake(ctx, url);
    const p = await ctx.newPage();
    p.setDefaultTimeout(90000);
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    await p.evaluate(() => import("/js/settings.js").then((m) => (m.setSetting("coach", "ask"), m.setSetting("playOut", false), m.setSetting("playOn", true)))); // off by itself while turns have no grade
    const seen = { marked: 0, plain: 0 };
    const wrong = [];
    let opened = false;
    let kept = null;
    for (let i = 0; i < 40 && !(seen.marked && seen.plain && opened && kept !== null); i++) {
      await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { drill: "cbet-ip" })));
      await p.waitForSelector(".pr:not(.done) .pr-dock .act");
      await p.waitForTimeout(350); // a tap that comes sooner is taken for one meant for the screen before
      const n = await p.locator(".pr-dock .act").count();
      await p.locator(".pr-dock .act").nth(i % n).click();
      await p.waitForSelector(".pr.done .pr-next");
      const x = await p.evaluate(async () => {
        const [S, M] = await Promise.all([import("/js/store.js"), import("/js/model.js")]);
        const a = S.all("sessions").flatMap((s) => s.hands).sort((q, r) => q.t - r.t).at(-1);
        const tiles = [...document.querySelectorAll(".pr-dock .tell")];
        const f = tiles.map((t) => +t.style.getPropertyValue("--f"));
        return { g: a.g, wrong: M.counts(a.g) && !a.cl && M.GRADES[a.g].score < 100, marks: tiles.map((t) => t.matches(".best")), mine: tiles.findIndex((t) => t.matches(".mine")), top: f.indexOf(Math.max(...f)), said: tiles.map((t) => t.getAttribute("aria-label")) };
      });
      const due = x.wrong && x.top !== x.mine;
      seen[due ? "marked" : "plain"]++;
      if (x.marks.filter(Boolean).length !== (due ? 1 : 0) || (due && (!x.marks[x.top] || !/^The solver's main choice/.test(x.said[x.top])))) wrong.push(JSON.stringify(x));
      // The reason has no percentages in it; they are one tap away, under "The numbers", and stay open once asked for.
      await p.waitForSelector(".pr-fb :is(.co-lead, .co-tip)");
      const nums = p.locator('.pr-fb [data-fold="numbers-hand"]');
      if (await nums.count()) {
        const said = await p.locator(".co-lead, .co-tip").allInnerTexts();
        ok(said.length === (await p.locator(".co-lead").count()) + 1 && !/\d ?%|equity/.test(said.join(" ")), `the reason is told without percentages ${at}`);
        const hidden = nums.locator(".co-nums > p").first();
        const before = await hidden.isVisible();
        if (opened) ok(before, `once open, the numbers stay open ${at}`);
        else {
          await nums.locator("summary").click();
          ok(!before && (await hidden.isVisible()) && /\d/.test(await nums.innerText()), `the numbers come with a tap ${at}`);
          opened = true;
        }
      }
      if (kept === null && /Play on/.test(await p.textContent(".pr-next"))) {
        const before = await p.locator(".pr-dock .told").innerText();
        const verdict = await p.locator(".pr-grade h3").innerText();
        // Looked at in the same moment, before the next card can be there.
        const now = await p.evaluate(() => (document.querySelector(".pr-next").click(), { told: document.querySelector(".pr-dock .told")?.innerText, verdict: document.querySelector(".pr-grade h3")?.innerText, came: !!document.querySelector(".pr-dock .act") }));
        kept = !now.came;
        if (kept) ok(now.told === before && now.verdict === verdict, `the answer stays while the next card is worked out ${at}`);
        else kept = null; // the card was there already
      }
    }
    ok(seen.marked > 0 && seen.plain > 0 && !wrong.length, `the solver's main choice is marked after a wrong answer only ${at} (${seen.marked} with, ${seen.plain} without)${wrong.length ? " " + wrong[0] : ""}`);
    ok(opened, `there were numbers to open ${at}`);
    ok(kept, `a hand was played on ${at}`);
    ok(!errs.length, `no errors ${at} ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}
main().catch((e) => (console.error(e), process.exit(1)));
