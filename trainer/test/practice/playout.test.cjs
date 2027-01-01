// NODE_PATH=<playwright>/node_modules node playout.test.cjs   A hand after the flop is played out on the table before the
// question: nothing can be answered meanwhile, nothing jumps when it ends, and it can be skipped or turned off.
const { chromium } = require("playwright");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
const out = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

async function main() {
  const b = await chromium.launch();
  const only = process.env.ONLY?.split(",").map(Number);
  for (const [w, height, motion] of [[390, 844, "no-preference"], [360, 640, "reduce"], [844, 390, "reduce"], [1280, 800, "no-preference"]].filter(([w]) => !only || only.includes(w))) {
    const at = `at ${w}x${height}`;
    const ctx = await b.newContext({ viewport: { width: w, height }, reducedMotion: motion, hasTouch: w < 900 });
    await fake(ctx, url);
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(e.stack));
    const play = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", x)), o);
    const set = (k, v) => p.evaluate(([x, y]) => import("/js/settings.js").then((m) => m.setSetting(x, y)), [k, v]);
    const answers = () => p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").reduce((x, s) => x + s.hands.length, 0)));
    const places = () => p.evaluate(() => [".pr-stage .felt", ".pr-dock .acts", ".pr-stage .hero .plate"].map((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r && (/plate/.test(q) ? [r.x + r.width / 2, r.y, r.height] : [r.x, r.y, r.width, r.height]).map(Math.round).join(); })); // a plate is as wide as its stack is long
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day", { timeout: 90000 });
    await set("coach", "ask");

    // Every table that is shown, noted as it comes.
    await p.evaluate(() => {
      window.seen = [];
      new MutationObserver(() => {
        const s = document.querySelector(".pr.playing .pr-over p")?.textContent;
        if (s && window.seen.at(-1)?.say !== s) window.seen.push({ plate: document.querySelector(".pr-stage .hero .plate")?.offsetHeight || 0, told: [...document.querySelectorAll(".pr-how .pr-streets ol>li:not(.you)")].filter((x) => getComputedStyle(x).visibility === "visible" && !x.closest(".later")).length, say: s, cards: document.querySelectorAll(".pr-stage .board .card").length, pot: document.querySelector(".pr-stage .pot b")?.textContent, acts: getComputedStyle(document.querySelector(".pr-dock .acts")).visibility });
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
    await play({ drill: "cbet-ip" });
    await p.waitForSelector(".pr.playing", { timeout: 90000 });
    await p.keyboard.press("1");
    await p.waitForTimeout(700);
    if (out) await p.screenshot({ path: `${out}/${w}-raise.png` });
    const early = await places();
    ok(await p.evaluate(() => { const [o, d] = [".pr-over", ".pr-dock"].map((q) => document.querySelector(q).getBoundingClientRect()); return o.top >= d.top - 1 && o.bottom <= d.bottom + 1 && o.left >= d.left - 1; }), `Skip stands where the buttons will be ${at}`);
    ok((await answers()) === 0 && (await p.$(".pr.playing")), `an answer does not count while the hand is played ${at}`);
    await p.waitForFunction(() => window.seen.some((x) => x.cards === 3), null, { timeout: 20000 });
    if (out) await p.screenshot({ path: `${out}/${w}-flop.png` });
    await p.waitForSelector(".pr:not(.playing) .pr-dock .act", { timeout: 20000 });
    const seen = await p.evaluate(() => window.seen);
    console.log("     " + seen.map((x) => `${x.say} (${x.cards}, ${x.pot})`).join(" > "));
    ok(seen.length > 4 && seen.every((x) => x.acts === "hidden") && seen[0].cards === 0, `the hand is played from the blinds to the flop ${at}`);
    ok(seen.some((x) => /open|raise/.test(x.say)) && !seen.some((x, i) => / limps?$/.test(x.say) && seen.slice(0, i).some((y) => /raise|open/.test(y.say))) && seen.some((x) => x.say === "Flop"), `each step is said in words ${at}`);
    const late = await places();
    ok(seen.every((x) => x.plate < 60), `the player's own name plate keeps its size while they act ${at}`);
    ok(seen.some((x) => x.told) && seen.every((x, i) => !i || x.told >= seen[i - 1].told), `the story fills in as the hand is played ${at}`);
    ok(early.join() === late.join(), `nothing jumps when the question comes ${at}${early.join() === late.join() ? "" : ` ${early} | ${late}`}`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && !document.querySelector(".pr-over,.pr-did")), `it fits and leaves nothing behind ${at}`);
    if (out) await p.screenshot({ path: `${out}/${w}-ask.png` });
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next");
    ok((await answers()) === 1, `then it can be answered ${at}`);

    // Skipped by the button, the space bar or a tap on the table.
    for (const [how, f] of [["the button", () => p.click(".pr-over .btn:last-child")], ["the space bar", () => p.keyboard.press("Space")], ["a tap on the table", () => p.click(".pr-stage .felt", { position: { x: 20, y: 60 } })]]) {
      await play({ drill: "cbet-ip" });
      await p.waitForSelector(".pr.playing", { timeout: 30000 });
      const t = Date.now();
      await f();
      await p.waitForSelector(".pr:not(.playing) .pr-dock .act", { timeout: 4000 });
      ok(!(await p.$(".pr-next")) && Date.now() - t < 3000, `${how} goes to the question ${at} (${Date.now() - t} ms)`);
    }
    // Left in the middle: nothing of it goes on elsewhere.
    await play({ drill: "cbet-ip" });
    await p.waitForSelector(".pr.playing", { timeout: 30000 });
    await play({ drill: "open" });
    await p.waitForSelector(".pr:not(.playing) .pr-dock .act", { timeout: 30000 });
    await p.waitForTimeout(1500);
    ok(!(await p.$(".pr.playing")) && (await p.$$(".pr-stage .board .card")).length === 0, `before the flop, and after leaving, nothing is played out ${at}`);
    // Skipped three times in a row: once ever the question offers to leave the replay out, and the answers keep their place.
    await p.evaluate(() => import("/js/settings.js").then((m) => (m.setSetting("playOut", true), m.setSetting("playOutAsked", false))));
    const skipOne = async () => { await play({ drill: "cbet-ip" }); await p.waitForSelector(".pr.playing", { timeout: 30000 }); await p.click(".pr-stage .felt", { position: { x: 20, y: 60 } }); await p.waitForSelector(".pr:not(.playing) .pr-dock .act", { timeout: 4000 }); };
    let offers = 0;
    for (let i = 0; i < 6 && !offers; i++) { await skipOne(); offers = await p.locator(".pr-noplay").count(); }
    ok(offers === 1, `after three skips in a row it is offered to leave the replay out ${at}`);
    if (out) await p.screenshot({ path: `${out}/${w}-offer.png` });
    const withIt = (await places())[1];
    await p.locator(".pr-noplay .btn", { hasText: "No" }).click();
    ok((await places())[1] === withIt, `the answers stand where they do without it ${at} ${withIt} ${(await places())[1]}`);
    await skipOne();
    ok((await p.locator(".pr-noplay").count()) === 0 && (await p.evaluate(() => import("/js/settings.js").then((m) => m.settings().playOut))) !== false, `after a no it is not asked again ${at}`);
    // A yes turns it off, says where it is, and the settings bring it back.
    await set("playOutAsked", false);
    for (let i = 0; i < 6 && !(await p.locator(".pr-noplay .btn").count()); i++) await skipOne();
    await p.locator(".pr-noplay .btn", { hasText: "Always skip" }).click();
    ok(/settings at the top/.test(await p.locator(".pr-noplay").innerText()), `it says where to turn it on again ${at}`);
    if (out) await p.screenshot({ path: `${out}/${w}-off.png` });
    await play({ drill: "cbet-ip" });
    await p.waitForSelector(".pr:not(.playing) .pr-dock .act", { timeout: 4000 });
    ok(true, `the next hand is there at once ${at}`);
    await p.click(".pr-bar [aria-label='Practice settings']");
    const seg = p.locator(".pr-menu [aria-label='Play out the hand first, after the flop']");
    ok((await seg.locator("[aria-pressed=true]").innerText()) === "Off", `the settings show it as off ${at}`);
    await seg.locator("button", { hasText: "Normal" }).click();
    await play({ drill: "cbet-ip" });
    ok(await p.waitForSelector(".pr.playing", { timeout: 30000 }).then(() => true, () => false), `switched on again, the hand is played out ${at}`);
    await set("playOut", false);
    await play({ drill: "cbet-ip" });
    await p.waitForSelector(".pr-dock .act, .pr.playing", { timeout: 30000 });
    ok(!(await p.$(".pr.playing")), `it can be turned off ${at}`);
    ok(!errs.length, `no errors ${at} ${errs.slice(0, 2)}`);
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
}
main().catch((e) => (console.error(e), process.exit(1)));
