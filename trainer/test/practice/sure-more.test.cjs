// NODE_PATH=<playwright>/node_modules URL=... node sure-more.test.cjs   Most reliable spots and what comes from elsewhere: custom
// drills, missed hands that wait, a re-test cut short by the phone, and the settings while a hand is played out.
const { chromium } = require("playwright");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
const out = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

async function main() {
  const b = await chromium.launch();
  for (const [w, height] of [[390, 844], [1280, 800]].filter(([w]) => !process.env.ONLY || +process.env.ONLY === w)) {
    const at = `at ${w}`;
    const ctx = await b.newContext({ viewport: { width: w, height }, reducedMotion: "reduce" });
    await ctx.addInitScript(() => {
      Object.defineProperty(window, "pokeyAllSpots", { get: () => false, set() {} });
      Object.defineProperty(navigator, "standalone", { value: true }); // the app on a phone: it opens where it was
    });
    await fake(ctx, url);
    const errs = [];
    const open = async (hash = "") => {
      const p = await ctx.newPage();
      p.setDefaultTimeout(60000);
      p.on("pageerror", (e) => errs.push(e.stack));
      await p.goto(url + hash);
      await p.waitForSelector("#main .screen > *");
      return p;
    };
    let p = await open("#practice");
    await p.waitForSelector(".pr-day");
    const play = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", x)), o);
    const set = (k, v) => p.evaluate(([x, y]) => import("/js/settings.js").then((m) => m.setSetting(x, y)), [k, v]);
    const put = (kind, id, doc) => p.evaluate(([a, c, d]) => import("/js/store.js").then((m) => m.put(a, c, d)), [kind, id, doc]);
    const hands = (mode) => p.evaluate(async (x) => {
      const [S, D] = await Promise.all([import("/js/store.js"), import("/js/drills.js")]);
      return S.all("sessions").filter((s) => !x || s.mode === x).map((s) => ({ id: s.id, n: s.hands.length, sure: s.hands.every((a) => D.isSure(a)), graded: s.hands.some((a) => a.g !== "unsure") }));
    }, mode);
    const shot = (name) => out && p.screenshot({ path: `${out}/${w}-${name}.png` });
    const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const answer = async (n) => {
      for (let i = 0; i < n; i++) {
        await p.waitForSelector(".pr:not(.playing) .pr-dock .act");
        await p.keyboard.press("1");
        await p.waitForSelector(".pr-next");
        await p.waitForTimeout(400);
        if (i < n - 1) await p.keyboard.press("Space");
      }
    };
    await set("coach", "ask");

    // A drill of spots that are closed does not begin: it says why, and Practice stays there.
    await play({ spec: { name: "After a 4-bet", street: "preflop", spots: ["vs_4bet"] } });
    const why = await p.waitForFunction(() => [...document.querySelectorAll(".toast, [role=status], [role=alert]")].map((x) => x.textContent).find((t) => /4-bet|grade|closed|check/i.test(t)), null, { timeout: 15000 }).then((x) => x.jsonValue(), () => "");
    ok(why && !(await p.$(".pr-dock .act")) && (await p.$(".pr-day")), `a closed drill says why and deals nothing ${at}: "${why}"`);

    const flops = await p.evaluate(async () => (await import("/js/drills.js")).flopsIn.then(async () => (await import("/js/drills.js")).customDrill({ name: "x", street: "flop", hero: ["CO"], villain: ["BB"], pot: ["raised"] }, "x")).then((d) => [d.available, d.error]));
    ok(flops[0] === false && /^Closed for now/.test(flops[1]), `flops after a raise by the cutoff too ${at}: "${flops[1]}"`);

    // One of nothing but rougher spots says so before it begins, and is dealt when the player still wants it.
    await play({ spec: { name: "Turns after a raise by the cutoff", street: "turn", hero: ["CO"], villain: ["BB"], pot: ["raised"] } });
    await p.waitForSelector(".pr-rougher, .pr-dock .act");
    ok(await p.$(".pr-rougher"), `a drill outside the checked spots says so first ${at}`);
    if (await p.$(".pr-rougher")) {
      ok(/without a grade/.test(await p.innerText(".pr-rougher")) && (await fits()), `in plain words ${at}`);
      await shot("rougher");
      await p.click(".pr-rougher .btn.main");
    }
    // While the first turn is being solved on a slow machine a decision before the flop fills the wait, and has its grade.
    const turns = () => p.evaluate(async () => (await import("/js/store.js")).all("sessions").filter((s) => s.mode === "drill").flatMap((s) => s.hands).filter((a) => a.s === 2).map((a) => a.g));
    for (let i = 0; i < 12 && !(await turns()).length; i++) i && (await p.keyboard.press("Space")), await answer(1);
    ok((await turns()).length === 1 && (await turns())[0] === "unsure", `and deals them when asked, without a grade ${at}`);

    // One that is partly reliable deals that part, with a way to the rest.
    await play({ spec: { name: "Flop bets", street: "flop", facing: "bet" } });
    await p.waitForSelector(".pr-dock .act");
    ok(/Only the spots of this drill that we checked most/.test(await p.innerText(".pr")), `a mixed drill says that only a part is dealt ${at}`);
    await shot("partly");
    ok(await fits(), `it fits ${at}`);
    await answer(8);
    ok((await hands("drill")).filter((s) => s.n === 8).every((s) => s.sure) && (await hands("drill")).some((s) => s.n === 8), `and deals only that ${at}`);
    await p.keyboard.press("Space");
    await p.waitForSelector(".pr-part .btn", { timeout: 5000 }).then(() => p.click(".pr-part .btn"), () => {});
    const all = await p.waitForFunction(() => document.querySelector(".pr-dock .act") && !/Only the spots of this drill/.test(document.querySelector(".pr").innerText), null, { timeout: 30000 }).then(() => true, () => false);
    ok(all, `the rest is one tap away ${at}`);

    // Missed hands of the rougher kind wait, and the page does not pretend there are none.
    const attempt = await p.evaluate(async () => {
      const [D, M] = await Promise.all([import("/js/drills.js"), import("/js/model.js")]);
      const d = await D.drill("mw-bet").make({}); // a river with three players: what is left that has grades and waits
      return { ...M.attempt(d, 0), g: "mistake" };
    });
    for (let i = 0; i < 4; i++) await put("cards", "miss-" + i, { attempt, box: 0, due: 1, seen: 1 });
    await p.evaluate(async () => { const S = await import("/js/store.js"); for (const c of S.all("cards")) if (!c.id.startsWith("miss-")) S.remove("cards", c.id); });
    await play({});
    await p.waitForSelector(".pr-again");
    ok(/4 missed spots wait/.test(await p.innerText(".pr-again")), `missed hands that wait are named ${at}: ${(await p.innerText(".pr-again")).replace(/\s+/g, " ")}`);
    const steps = await p.evaluate(async () => (await (await import("/js/tutor-plan-view.js")).currentPlan(true)).p.steps.map((s) => s.kind));
    ok(!steps.includes("review"), `and the week's plan does not ask to replay them ${at}`);
    const every = async () => {
      await p.evaluate(() => import("/js/app.js").then((m) => m.go("more", { page: "settings" })));
      await p.waitForSelector(".mo-fold");
      for (const x of (await p.locator(".mo-fold:not([open]) > summary").all()).reverse()) await x.click(); // on a phone the groups are closed rows
      await p.locator(".mo-row", { hasText: "Every kind of spot" }).locator("input").click();
      await play({});
      await p.waitForSelector(".pr-again");
    };
    await every();
    ok(/4 missed ideas due again/.test(await p.innerText(".pr-again")), `with all spots they are back ${at}`);
    await every();

    // The answers change their form while the hand is still being played out.
    await play({ drill: "cbet-ip" });
    await p.waitForSelector(".pr.playing");
    const count = () => p.$$eval(".pr-dock .act", (l) => l.length);
    const sizes = await count();
    await p.click('[aria-label="Practice settings"]');
    await p.click('.pr-menu [aria-label="Answer with"] button:has-text("Action only")');
    ok(sizes > 2 && (await count()) === 2, `answers lose their sizes at once, also while a hand is played out ${at}: ${sizes} to ${await count()}`);
    await p.click('.pr-menu [aria-label="Answer with"] button:has-text("Exact sizes")');
    ok((await p.$(".pr.playing")) ? (await p.$(".pr-over")) !== null : true, `and Skip stays ${at}`);

    // A re-test cut short by the phone goes on where it was.
    const since = Date.now() - 9 * 864e5;
    await p.evaluate(async (t) => {
      const S = await import("/js/store.js");
      const plan = S.get("meta", "plan").plan;
      S.put("meta", "plan", { kind: "plan", plan: { ...plan, focuses: [{ id: "pre-open-fold", title: "Folding too much when nobody has opened", at: t }] } });
    }, since);
    await play({ mode: "retest", focus: "pre-open-fold" });
    await answer(5);
    ok(/5 of 20/.test(await p.innerText(".pr-stats")), `five spots of a re-test ${at}`);
    await p.waitForTimeout(400);
    await p.close();
    p = await open();
    await p.waitForSelector(".pr-dock .act, .pr-day, .hm-plan");
    ok((await p.$(".pr-stats")) && /5 of 20/.test(await p.innerText(".pr-stats")), `the app opens in the re-test again, after the fifth ${at}`);
    if (await p.$(".pr-dock .act")) {
      await answer(15);
      ok((await hands("retest")).length === 1 && (await hands("retest"))[0].n === 20, `it is one re-test of twenty ${at}: ${JSON.stringify(await hands("retest"))}`);
      await p.keyboard.press("Space");
      await p.waitForSelector(".pr.over");
      await shot("retest-end");
      // First-in hands that are too close to call are not among the graded ones, and are named beside them for that reason.
      const n = +/\b(\d+)\s*spots/i.exec((await p.innerText(".pr-sum")).replace(/\s+/g, " "))?.[1];
      const [, more, why] = /(\d+) more answers? (?:is|are) not graded and not counted: ([^.]+)\./.exec(await p.innerText(".pr.over")) || [, 0, ""];
      ok(n + +more === 20 && (!+more || /too close to call wrong|not measured well enough/.test(why)), `and its summary has all of them ${at}: ${n} graded, ${more} not ${why}`);
    }
    ok(!errs.length, `no errors ${at} ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}
main().catch((e) => (console.error(e), process.exit(1)));
