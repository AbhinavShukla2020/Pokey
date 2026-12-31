// NODE_PATH=<playwright>/node_modules APP=http://localhost:PORT/ node closed-lines.test.cjs [folder for pictures]
// Lines of the table DOUBT (multiway-lib.js) closed before the app starts: every screen still works, says what is not graded, and Practice
// deals nothing it cannot grade. The table as it is goes first.
const { chromium } = require("playwright");
const url = process.env.APP || process.env.URL || "http://localhost:8123/";
const dir = process.argv[2];
let bad = 0;
const ok = (x, t) => (console.log(`${x ? "ok  " : "FAIL"} ${t}`), x || bad++);
// The table's rows, whatever they hold now: a number or null.
const X = "(?:null|[\\d.]+)";
const ROWS = new RegExp(`(stored: \\{[\\s\\S]*?\\s2: \\{ 2: ${X}, 3: )(${X})(, 4: )(${X})( \\},\\s*3: \\{ 2: ${X}, 3: )(${X})(, 4: )(${X})`);
/** The text of multiway-lib.js with these lines for stored turns and rivers: [turn 3, turn 4, river 3, river 4]. */
const lines = (...v) => (t) => t.replace(ROWS, (_, a, b, c, d, e, f, g, h) => [a, v[0], c, v[1], e, v[2], g, v[3]].join(""));
/** What the list of pots has to say about the table as it is. */
const says = (t) => {
  const [, , t3, , t4, , r3, , r4] = ROWS.exec(t).map((x) => x === "null");
  const [whole, part] = [["flops"], []];
  for (const [name, three, more] of [["turns", t3, t4], ["rivers", r3, r4]]) if (three && more) whole.push(name); else if (three || more) part.push(`${name} with ${three ? "three" : "four or more"} players`);
  const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : l[0]);
  return new RegExp(`not graded on these ${and(whole)}${part.length ? `, nor on ${and(part)}` : ""}\\.`);
};
const CASES = [
  ["as it is", (t) => t, says, true],
  ["turns with three closed", lines("null", "0.05", "0.04", "0.04"), /The flops are a rough guide, and so are turns with three players, .*Other turns are a good guide, and rivers are nearly exact\. .*not graded on these flops, nor on turns with three players\./, true],
  ["turns, and rivers with four closed", lines("null", "null", "0.04", "null"), /The flops and turns are a rough guide, and so are rivers with four or more players, .*Other rivers are nearly exact\. .*not graded on these flops and turns, nor on rivers with four or more players\./, true],
  ["all stored turns and rivers closed", lines("null", "null", "null", "null"), /not graded on these flops, turns and rivers\./, false],
];
(async () => {
  const b = await chromium.launch();
  for (const [name, change, list, deals] of CASES) for (const [width, height] of [[390, 844], [1280, 800]]) {
    const at = (t) => `${name}, ${width}: ${t}`;
    const cx = await b.newContext({ viewport: { width, height }, serviceWorkers: "block" });
    const p = await cx.newPage();
    p.on("pageerror", (e) => ok(false, at(e.message)));
    let hit = 0;
    let want = list;
    await p.route(/\/js\/multiway-lib\.js/, async (r) => {
      const res = await r.fetch();
      const was = await res.text();
      const now = change(was);
      hit += ROWS.test(was) // the table was found;
      if (typeof list === "function") want = list(was);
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
    await go("study", { mode: "multi" });
    await p.waitForSelector(".mw-list", { timeout: 20000 }).catch(() => {});
    await p.evaluate(() => document.querySelectorAll(".mw-list details").forEach((d) => (d.open = true)));
    const lead = await p.locator(".mw-list").count() ? await text(".mw-list") : "";
    ok(want.test(lead), at(`the list of pots says what is not graded (${lead.slice(0, 420)})`));
    await shot("list");
    await go("study", { mode: "multi", id: "co-btn-bb-Kd8c5h" });
    await p.waitForSelector(".mw-exactly", { timeout: 30000 }).catch(() => {});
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
      const [store, X, K] = await Promise.all(["store", "crowd", "leaks"].map((f) => import(`/js/${f}.js`)));
      return X.crowd(K.flatten(store.all("sessions"))).judged === 0 && store.all("sessions").some((s) => s.hands?.length === 30);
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
