// NODE_PATH=<playwright>/node_modules node odd-moments.test.cjs   Moments that are easy to forget: a session played past
// midnight, an answer without a size opened again, two keys at once, a chat deleted while its hand is being solved.
const { chromium } = require("playwright");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

async function main() {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await fake(ctx, url);
  const p = await ctx.newPage();
  // Sizes are graded only where a flop was solved with several on the river. The sample flop says it was; what ships today was not.
  await p.route("**/data/flops/index.json", async (r) => r.fulfill({ json: (await (await r.fetch()).json()).filter((x) => x.id === "btn-bb4-Kd8c5h") }));
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  const ready = (q) => p.waitForSelector(q, { timeout: 90000 });
  const daily = () => p.evaluate(() => import("/js/store.js").then((m) => m.get("meta", "daily")));
  const go = (name, o) => p.evaluate(([n, x]) => import("/js/app.js").then((m) => m.go(n, x)), [name, o]);

  // Five minutes to midnight.
  const night = new Date();
  night.setHours(23, 55, 0, 0);
  await p.clock.install({ time: night });
  await p.goto(url + "#practice");
  await ready(".pr-day");
  await p.evaluate(() => import("/js/settings.js").then((m) => (m.setSetting("coach", "ask"), m.setSetting("playOn", false))));
  await go("practice", { mode: "daily" });
  const answer = async () => {
    await ready(".pr-dock .act, .pr-opts .btn");
    await p.keyboard.press("1");
    await ready(".pr-next");
    await p.waitForTimeout(350);
  };
  await answer();
  const before = await daily();
  await p.clock.setSystemTime(new Date(night.getTime() + 10 * 60000));
  await p.keyboard.press("Space");
  await answer();
  const after = await daily();
  ok(after.day === before.day && after.done === before.done + 1, `an answer after midnight counts for the session it belongs to (${before.day}: ${before.done}, ${after.day}: ${after.done})`);
  await p.click(".pr-end");
  await ready(".pr.over");
  const sum = (await p.textContent(".pr-stage")).replace(/\s+/g, " ");
  ok(/2 ?spots|1 ?spot.*1range|of 1/.test(sum), `the summary has both parts: ${sum.slice(0, 160)}`);
  await go("practice", {});
  await ready(".pr-day");
  ok(!/Carry on/.test(await p.textContent(".pr-day")), "the new day begins with a session of its own");

  // "Action only": betting was right, the size alone was not.
  const a = await p.evaluate(async () => {
    const [D, M] = await Promise.all([import("/js/drills.js"), import("/js/model.js")]);
    const drill = D.DRILLS.find((d) => d.id === "cbet-ip");
    for (let i = 0; i < 300; i++) {
      const d = await drill.make({});
      const j = d.acts.findIndex((_, k) => M.grade(d, k).score < 100 && M.grade(d, k, { simple: true }).score === 100);
      if (j >= 0) return M.attempt(d, j, { sm: 1 });
    }
  });
  if (a) {
    await go("practice", { attempt: a });
    await ready(".pr.done");
    const label = a.cl ? "Good, it is close" : await p.evaluate((g) => import("/js/model.js").then((m) => m.GRADES[g].label), a.g);
    ok((await p.textContent(".pr-side")).includes(label), `an answer without a size keeps its grade (${label})`);
  } else ok(false, "no spot to try an answer without a size");

  // The next hand is still being dealt when another key comes.
  await go("home");
  await ready(".hm-hand button.act");
  const n = await p.evaluate(async () => {
    const key = (k) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    key("1");
    key(" ");
    key("1");
    const s = await import("/js/store.js");
    return s.all("sessions").filter((x) => x.mode === "home").reduce((t, x) => t + x.hands.length, 0);
  });
  ok(n === 1, `one hand, one answer (${n} kept)`);

  // A chat about a hand, deleted while the solver is at it.
  const left = await p.evaluate(async () => {
    const [T, H, S, C, st] = await Promise.all(["tutor", "hand-chat", "hand", "cards", "store"].map((f) => import(`/js/${f}.js`)));
    const c = H.handChat(S.blank({ n: 6, hero: 5, cards: C.parse("AhKd"), acts: ["f", "f", "f", "r2.5", "f", "f"] }));
    T.remember(c);
    c.turns.push({ role: "user", text: "Was this right?" }, { role: "assistant", text: "Yes." });
    c.save();
    T.openChats();
    const del = [...document.querySelectorAll("[aria-label^='Delete the chat']")][0];
    del.click();
    del.click();
    const gone = !st.get("chats", c.id);
    c.save(); // what a solve or an answer does when it ends
    return [gone, !!st.get("chats", c.id)];
  });
  ok(left[0] && !left[1], "a deleted chat does not come back");

  ok(!errs.length, "no errors " + errs.join("\n").slice(0, 600));
  await b.close();
  process.exit(failed ? 1 : 0);
}
main().catch((e) => (console.error(e), process.exit(1)));
