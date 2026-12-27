// NODE_PATH=<playwright>/node_modules APP=http://localhost:PORT/ node closed-lines.test.cjs [folder for pictures]
// Lines of the table DOUBT (multiway-lib.js) closed before the app starts: every screen still works, says what is not graded, and Practice
// deals nothing it cannot grade. The table as it is goes first.
const { chromium } = require("playwright");
const url = process.env.APP || process.env.URL || "http://localhost:8123/";
const dir = process.argv[2];
let bad = 0;
const ok = (x, t) => (console.log(`${x ? "ok  " : "FAIL"} ${t}`), x || bad++);
const CASES = [
  ["as it is", (t) => t, /Single plays are not graded on flops\./, true],
  ["turns with three closed", (t) => t.replace(/(stored: \{[\s\S]*?\n?\s*2: \{ 2: [\d.]+, 3: )[\d.]+/, "$1null"), /not graded on flops and turns with three players\./, true],
  ["all stored turns and rivers closed", (t) => t.replace(/(stored: \{[\s\S]*?\n?\s*2: \{ 2: [\d.]+, 3: )[\d.]+, 4: [\d.]+( \},\s*3: \{ 2: [\d.]+, 3: )[\d.]+, 4: [\d.]+/, "$1null, 4: null$2null, 4: null"), /not graded on flops, turns and rivers\./, false],
];
(async () => {
  const b = await chromium.launch();
  for (const [name, change, list, deals] of CASES) for (const [width, height] of [[390, 844], [1280, 800]]) {
    const at = (t) => `${name}, ${width}: ${t}`;
    const cx = await b.newContext({ viewport: { width, height }, serviceWorkers: "block" });
    const p = await cx.newPage();
    p.on("pageerror", (e) => ok(false, at(e.message)));
    let hit = 0;
    await p.route(/\/js\/multiway-lib\.js/, async (r) => {
      const res = await r.fetch();
      const was = await res.text();
      const now = change(was);
      hit += now !== was || name === "as it is";
      await r.fulfill({ response: res, body: now });
    });
    const text = async (q) => (await p.locator(q).first().innerText()).replace(/\s+/g, " ");
    const go = async (tab, o) => { await p.evaluate(async ([t, x]) => (await import("/js/app.js")).go(t, x), [tab, o]); await p.waitForTimeout(700); };
    const shot = async (n) => {
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), at(`${n}: nothing sticks out`));
      if (dir) await p.screenshot({ path: `${dir}/cl-${name.replace(/ /g, "-")}-${n}-${width}.png` });
    };
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    ok(hit > 0, at("the table was changed"));
    await p.evaluate(async () => { (await import("/js/settings.js")).setSetting("playOut", false); await (await import("/js/multiway.js")).pots; (await import("/js/drills.js")).offer(); });

    // Practice: the drills by name.
    for (const id of ["mw-bet", "mw-face", "mw-limp", "mw-late"]) {
      await go("practice", { drill: id });
      if (deals) {
        await p.waitForSelector(".pr-dock .act", { timeout: 60000 }).catch(() => {});
        ok(await p.locator(".pr-dock .act").count(), at(`${id} deals`));
      } else {
        const said = await p.evaluate(() => document.body.innerText);
        ok(/Nothing in this drill can be graded right now/.test(said) && !(await p.locator(".pr-dock .act").count()) && await p.locator(".pr-day").count(), at(`${id} says that it deals nothing, on the page of all drills`));
      }
    }
    await shot("practice");

    // An answer kept from such a flop: opened again it has no grade, and it is not dealt again.
    const old = await p.evaluate(async () => {
      const [L, W, M, C] = await Promise.all(["multiway-lib", "multiway", "model", "cards"].map((f) => import(`/js/${f}.js`)));
      const v = (await L.openPot("co-btn-bb-Kd8c5h")).place("0");
      const c = [...v.hands.keys()].find((c) => v.reach[v.p][c] > 0.5);
      return { ...M.attempt(W.decision(v, [...C.COMBOS[c]].reverse(), { drill: "mw-bet" }), 0), g: "blunder", l: 2 };
    });
    await go("practice", { spot: old });
    ok(/are not graded any more/.test(await p.evaluate(() => document.body.innerText)), at("a spot asked for by the tutor is refused with a reason"));
    await go("practice", { attempt: old });
    await p.waitForSelector(".pr-grade h3", { timeout: 30000 });
    ok((await text(".pr-grade h3")) === "Uncertain", at("an old answer on a flop is uncertain"));

    // Study: the list says it, and so does a flop.
    await go("study", { multi: true });
    await p.waitForSelector(".mw-list", { timeout: 20000 }).catch(() => {});
    if (!(await p.locator(".mw-list").count())) {
      await p.getByRole("button", { name: /multiway|three or more/i }).first().click().catch(() => {});
      await p.waitForSelector(".mw-list", { timeout: 20000 }).catch(() => {});
    }
    const lead = await p.locator(".mw-list").count() ? await text(".mw-list") : "";
    ok(list.test(lead), at(`the list of pots says what is not graded (${lead.slice(0, 420)})`));
    await shot("list");
    await go("study", { attempt: old });
    await p.waitForSelector(".mw-main", { timeout: 30000 }).catch(() => {});
    const pot = await p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
    ok(/Single plays are not graded here: the solution is too rough/.test(pot), at("a flop in Study says that single plays are not graded"));
    await shot("study");

    // Progress: thirty answers on such flops are no answers.
    await p.evaluate(async (a) => {
      const store = await import("/js/store.js");
      const t = Date.now() - 36e5;
      store.put("sessions", "t1", { start: t, drill: "mw-bet", mode: "drill", at: 1, hands: Array.from({ length: 30 }, (_, i) => ({ ...a, t: t + i })) });
    }, old);
    await go("progress", { crowd: true });
    ok(!/undefined|NaN|\[object/.test(await p.evaluate(() => document.body.innerText)), at("Progress opens"));
    ok(await p.evaluate(async () => {
      const [store, X] = await Promise.all(["store", "crowd"].map((f) => import(`/js/${f}.js`)));
      return X.judged(store.all("sessions").flatMap((s) => s.hands || [])).length === 0 && store.all("sessions").some((s) => s.hands?.length === 30);
    }), at("the thirty answers are kept and not counted"));
    await shot("progress");

    // The lessons on several players: a question, or a plain word that there is none.
    for (const id of await p.evaluate(() => import("/js/multiway-lessons.js").then((m) => m.MULTI_LESSONS.map((l) => l.id)))) {
      const r = await p.evaluate(async (id) => {
        const [m, s] = await Promise.all([import("/js/multiway-lessons.js"), import("/js/lesson-spots.js")]);
        const l = m.MULTI_LESSONS.find((x) => x.id === id);
        return s.nextQuestion(l.prove, { used: new Set() }).then((q) => (q.d.multi.node.doubt === null ? "ungraded" : "asked"), (e) => (e.shut ? "shut" : e.message));
      }, id);
      ok(r === (deals ? "asked" : "shut"), at(`lesson ${id}: ${r}`));
    }
    await cx.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})();
