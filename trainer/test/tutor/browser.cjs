// The tutor and Progress in a real browser with a pretend Claude.
//   node trainer/dev.mjs 8123 &   then
//   NODE_PATH=<folder with playwright>/node_modules node trainer/test/tutor/browser.cjs [folder for screenshots]
// REAL=1 uses the real drills.js instead of a small stand-in.
const { chromium } = require("playwright");
const theme = require("../theme/dark.cjs");
const assert = require("node:assert/strict");
const { entries } = require("../../web/js/stored.js");
const { fakeClaude, drills, sessions, standIn } = require("./fakes.js");

const URL = process.env.APP || "http://localhost:8123/";
const shots = process.argv[2];

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  async function page({ size = [1280, 800], dark, claude = {}, data = {}, stub = process.env.REAL ? "real" : drills, touch } = {}) {
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, colorScheme: dark ? "dark" : "light", hasTouch: !!touch });
    await theme.choose(ctx, dark);
    const p = await ctx.newPage();
    p.bad = [];
    // Hands and boards below are those of the sample flop, whatever else ships with the app.
    await p.route("**/data/flops/index.json", async (r) => r.fulfill({ json: entries(await (await r.fetch()).json()).filter((x) => x.id === "btn-bb4-Kd8c5h") }));
    // The test server has no api/.
    p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && p.bad.push(m.text()));
    p.on("pageerror", (e) => p.bad.push(String(e)));
    if (stub !== "real") await p.route("**/js/drills.js", (r) => r.fulfill({ contentType: "text/javascript", body: standIn(stub || "") }));
    await p.route("**/js/practice.js", (r) => r.fulfill({ contentType: "text/javascript", body: "export const show = (el, o) => { window.started = o; el.textContent = 'practice'; };" }));
    await p.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = globalThis.pokeyThrees = "on")); // the made-up results are on a flop of a 4-bet pot, which is closed (trust.js)
    if (claude) await p.addInitScript(fakeClaude, claude);
    await p.addInitScript((d) => {
      if (sessionStorage.done) return;
      sessionStorage.done = 1;
      for (const [k, v] of Object.entries(d)) localStorage.setItem("pokey:sessions:" + k, JSON.stringify(v));
    }, data);
    p.shot = (n) => shots && p.screenshot({ path: `${shots}/${n}.png` });
    return p;
  }
  /** Opens the tutor on a real preflop or flop decision. */
  const ask = (p, post) => p.evaluate(async (post) => {
    const { preflopDecision } = await import("/js/model.js");
    const { parse } = await import("/js/cards.js");
    let decision;
    if (post) {
      const { libraryIndex, openFlop } = await import("/js/tree.js");
      const ix = (await libraryIndex())[0];
      const view = await (await openFlop(ix.id)).node([]);
      decision = {
        key: ix.id + "|", drill: "x", title: ix.who, street: 1, board: parse(ix.board), pot: view.pot, toCall: 0, history: ["Flop"],
        seats: [{ name: "BB", stack: ix.stack, bet: 0 }, { name: "BTN", stack: ix.stack, bet: 0, button: true }], hero: { seat: 0, cards: parse("AhKh") },
        acts: view.acts, view, ...(() => { const [a, b] = parse("AhKh"); const x = view.at((Math.max(a, b) * (Math.max(a, b) - 1)) / 2 + Math.min(a, b)); return { freq: x.freq, ev: x.ev }; })(),
      };
    } else {
      const line = ["f", "f", "f", "r2.5", "f"];
      const { preflop } = await import("/js/engine.js");
      decision = preflopDecision(await preflop(line, { players: 6 }), line, parse("Ah8h"), { title: "BB facing a BTN raise", drill: "btn-rfi" });
    }
    window.ctx = { kind: "decision", decision, chosen: 0 };
    (await import("/js/tutor.js")).openTutor(window.ctx);
  }, post);
  const type = async (p, t) => { await p.fill(".tform textarea", t); await p.click(".tsend"); };
  const settled = (p) => p.waitForFunction(() => document.querySelector(".tsend")?.getAttribute("aria-label") === "Send");
  const text = (p, s) => p.locator(s).allInnerTexts().then((l) => l.join("\n"));
  const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  async function test(name, opt, f) {
    const p = await page(opt);
    try {
      await p.goto(URL + (opt.at || "#home"));
      await p.waitForSelector("#rail");
      await f(p);
      assert.deepEqual(p.bad.filter((m) => opt.home !== false && !/home\.js|dynamically imported/.test(m)), []);
      assert.ok((await wide(p)) <= 0, "sideways scroll");
      console.log("ok   " + name);
    } catch (e) {
      failed++;
      console.log("FAIL " + name + "\n     " + String(e.message).split("\n").slice(0, 6).join("\n     "), p.bad);
      await p.screenshot({ path: `${shots || "."}/fail.png` }).catch(() => {});
    }
    await p.context().close();
  }

  await test("a hand: facts, streaming, tools, follow-up, stored chat", {}, async (p) => {
    await ask(p);
    await p.waitForSelector(".tchips button");
    await p.shot("tutor-start");
    await p.locator(".tchips button").first().click();
    await p.waitForSelector(".thinking");
    await settled(p);
    await type(p, "Please look up KQs and others");
    await settled(p);
    const log = await p.evaluate(() => window.fakeLog);
    assert.equal(log[0].model, "claude-opus-5-6");
    assert.equal(log[0].modelTier, "complex");
    assert.equal(log[0].cache, false);
    assert.match(log[0].turns[0].content, /Solver play for this exact hand: Fold/);
    assert.match(log[0].turns[0].content, /The player chose: Fold/);
    assert.match(log[0].turns[0].content, /has \d+% equity against BTN's range here/);
    assert.ok(log.every((l) => l.turns[0].role === "user" && l.turns.at(-1).role === "user" && l.tools.every((t) => t.size < 1024)));
    const r = Object.fromEntries(log[1].results.map((x) => [x.name + (/^Error/.test(x.r) ? "!" : ""), x.r]));
    assert.match(r.hand_at_this_spot, /"hand":"KQs"/);
    assert.match(r["hand_at_this_spot!"], /Cannot read/);
    assert.match(r.preflop_lookup, /A5s/);
    assert.match(r.equity, /equity_a/);
    await p.shot("tutor-chat");
    const saved = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("pokey:chats")).map((k) => JSON.parse(localStorage[k])));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].turns.length, 4);
    assert.equal(saved[0].attempt.g, "blunder"); // A8s against the button: a fold gives up 0.59 bb (data/bb-exact.json)
    // Reload, find it again, go on.
    await p.reload();
    await p.evaluate(async () => (await import("/js/tutor.js")).openChats());
    await p.shot("tutor-list");
    await p.click(".tpick");
    await p.waitForSelector(".say.you");
    await type(p, "And one more thing");
    await settled(p);
    assert.equal(await p.locator(".say.you").count(), 3);
    assert.equal(await p.evaluate(() => window.fakeLog.at(-1).turns.length), 5);
  });

  await test("a flop from the library: node lookups work", {}, async (p) => {
    await ask(p, true);
    await type(p, "Please look up things, and what does BTN have here?");
    await settled(p);
    const l = await p.evaluate(() => window.fakeLog[0]);
    assert.match(l.turns[0].content, /top pair, top kicker/);
    assert.ok(l.results.some((x) => x.name === "opponent_range" && /hand_types/.test(x.r)));
    assert.ok(l.results.some((x) => x.name === "range_at_this_spot" && /by_hand_type/.test(x.r)));
    // Every option, asked for by name.
    const out = await p.evaluate(async () => {
      const { toolsFor } = await import("/js/tutor-facts.js");
      const t = toolsFor(window.ctx).find((x) => x.name === "after_action");
      return Promise.all(t.inputSchema.properties.option.enum.map((o) => Promise.resolve(t.execute({ option: o })).then(JSON.stringify, (e) => "Error: " + e.message)));
    });
    assert.match(out[0], /plays/, out[0]);
  });

  await test("a drill: the wrong one goes back, good ones become cards, a tap starts one", {}, async (p) => {
    await ask(p);
    await type(p, "Make me a drill for spots like this");
    await settled(p);
    assert.equal(await p.locator(".drillcard").count(), 2);
    const l = await p.evaluate(() => window.fakeLog[0]);
    assert.match(l.results[0].r, /Error: .*street must be/i);
    assert.match(l.turns[0].content, /Drill format/);
    assert.equal(await p.evaluate(() => window.started), undefined);
    assert.equal(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("meta:drill")).length), 0);
    await p.click(".drillcard >> nth=0 >> text=Save");
    await p.shot("tutor-drill");
    assert.equal(await p.evaluate(() => JSON.parse(localStorage[Object.keys(localStorage).find((k) => k.includes("meta:drill"))]).kind), "drill");
    await p.click(".drillcard >> nth=1 >> text=Start");
    await p.waitForFunction(() => window.started?.spec?.name === "Facing the flop bet");
  });

  await test("no drills to give: the tutor still works and offers none", { stub: null }, async (p) => {
    await ask(p);
    await p.waitForSelector(".tchips button");
    assert.doesNotMatch(await text(p, ".tchips"), /drill/i);
    await type(p, "Make me a drill for spots like this");
    await settled(p);
    assert.ok(!(await p.evaluate(() => window.fakeLog[0].tools.some((t) => t.name === "create_drill"))));
    assert.equal(await p.locator(".drillcard").count(), 0);
  });

  await test("Stop, partial text, retry, refusal, limits, another model", { claude: { pace: 30, other: true } }, async (p) => {
    await ask(p);
    await type(p, "Why?");
    await p.waitForSelector(".tlog .say:not(.you) .md p");
    await p.click(".tsend");
    await settled(p);
    assert.match(await text(p, ".terr"), /Stopped/);
    await p.click(".terr button");
    await p.waitForSelector(".thinking", { state: "visible" });
    await settled(p);
    assert.equal(await p.locator(".say.you").count(), 1);
    assert.match(await text(p, ".tlog"), /Another Claude model/);
    await type(p, "fail:upstream_error");
    await settled(p);
    assert.match(await text(p, ".tlog"), /Half an answer[^]*Try again/);
    await type(p, "fail:refused");
    await settled(p);
    assert.match(await text(p, ".terr"), /declined/);
    assert.equal(await p.locator(".terr button").count(), 0);
    await type(p, "fail:rate_limited");
    await settled(p);
    assert.match(await text(p, ".terr"), /limit/);
    assert.ok(!(await p.evaluate(() => JSON.stringify(window.fakeLog.at(-1).turns).includes("fail:refused"))));
    const n = await p.evaluate(() => window.fakeLog.length);
    await p.waitForTimeout(500);
    assert.equal(await p.evaluate(() => window.fakeLog.length), n);
  });

  await test("a question whose answer never came is still there when the chat is opened again", { claude: { wait: 400 } }, async (p) => {
    await ask(p);
    await p.waitForSelector(".tchips button");
    await type(p, "Why is this wrong?");
    await settled(p);
    await type(p, "And with a smaller pot?");
    await p.waitForSelector(".say.live");
    await p.reload(); // closed in the middle
    await p.waitForSelector("#rail");
    await p.evaluate(async () => (await import("/js/tutor.js")).openChats());
    await p.click(".tpick");
    await p.waitForSelector(".terr");
    assert.match(await text(p, ".say.you"), /And with a smaller pot\?/);
    assert.match(await text(p, ".terr"), /This question was not answered\./);
    await p.click(".terr button");
    await settled(p);
    assert.equal(await p.locator(".terr").count(), 0);
    assert.equal(await p.locator(".say.you").count(), 2, "asked again, not twice");
  });
  await test("not granted: explained, then hidden", {}, async (p) => {
    await ask(p);
    await type(p, "fail:not_granted");
    await p.waitForSelector(".tlog .panel");
    assert.match(await text(p, ".tlog"), /permission/);
    assert.ok(await p.locator(".tform").isHidden());
  });

  await test("no tools on the account: still answers", { claude: { tools: false } }, async (p) => {
    await ask(p);
    await type(p, "Please look up KQs");
    await settled(p);
    assert.equal(await p.evaluate(() => window.fakeLog[0].tools.length), 0);
  });

  await test("explained in place, then a follow-up", {}, async (p) => {
    await ask(p);
    await p.keyboard.press("Escape");
    await p.evaluate(async () => {
      const m = await import("/js/tutor.js");
      document.querySelector("#main").replaceChildren(m.explainInline({ ...window.ctx, chosen: 1 }));
    });
    await p.click("text=Ask a follow-up");
    assert.doesNotMatch(await text(p, ".explain"), /\u2014/);
    await type(p, "Go on");
    await settled(p);
    assert.equal(await p.locator(".tutor .say.you").count(), 2);
    assert.equal(await p.evaluate(() => window.fakeLog[0].effort), "high");
  });

  await test("our own server: tool rounds over server-sent events", { claude: null }, async (p) => {
    const seen = [];
    await p.route("**/api/me", (r) => r.fulfill({ json: { user: { name: "x" }, tutor: true } }));
    await p.route("**/api/sync**", (r) => r.fulfill({ json: { now: 1, docs: [] } }));
    await p.route("**/api/doc", (r) => r.fulfill({ json: {} }));
    const ev = (e, d) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`;
    await p.route("**/api/tutor", (r) => {
      const b = r.request().postDataJSON();
      seen.push(b);
      const first = [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text: "Let me check." }, { type: "tool_use", id: "t1", name: "hand_at_this_spot", input: { hand: "KQs" } }, { type: "tool_use", id: "t2", name: "nothing", input: {} }];
      r.fulfill({ contentType: "text/event-stream", body: seen.length === 1
        ? ": open\n\n" + ev("text", { text: "Let me " }) + ev("text", { text: "check." }) + ev("done", { content: first, stop_reason: "tool_use" })
        : ev("text", { text: "KQs raises." }) + ev("done", { content: [{ type: "text", text: "KQs raises." }], stop_reason: "end_turn", model: "claude-opus-5-6" }) });
    });
    await p.reload();
    await ask(p);
    await type(p, "What about KQs?");
    await settled(p);
    assert.equal(seen.length, 2);
    const [, a, u] = seen[1].messages;
    assert.equal(a.content.length, 4);
    assert.equal(a.content[0].signature, "s");
    assert.deepEqual(u.content.map((c) => [c.type, c.tool_use_id, !!c.is_error]), [["tool_result", "t1", false], ["tool_result", "t2", true]]);
    assert.match(await text(p, ".tlog"), /Let me check\.[^]*KQs raises\./);
  });

  await test("no Claude at all: Progress and its drills still work", { claude: null, at: "#progress", data: sessions() }, async (p) => {
    await p.waitForSelector(".find");
    await p.click(".morerow >> text=Coach report");
    await p.click("text=Make me new drills");
    await p.waitForSelector(".makes .drillcard");
    assert.match(await text(p, ".coach"), /connection to Claude/);
    await p.click("text=Work on exactly this");
    await p.waitForFunction(() => window.started?.[window.started.spec ? "spec" : "drill"]);
  });

  await test("Progress with nothing played", { at: "#progress" }, async (p) => {
    await p.waitForSelector(".empty");
    await p.shot("progress-empty");
  });

  await test("Progress: report, cards, a mistake opened again", { at: "#progress", data: sessions() }, async (p) => {
    await p.waitForSelector(".find");
    await p.click(".morerow >> text=Coach report");
    await p.waitForSelector(".coach .btn.main");
    await p.click("text=Write my report");
    await p.waitForSelector(".coach .cardset .drillcard");
    const l = await p.evaluate(() => window.fakeLog[0].turns);
    assert.match(l[0].content, /Leak 1, by points lost/);
    const doc = await p.evaluate(() => JSON.parse(localStorage[Object.keys(localStorage).find((k) => k.includes("meta:report"))]));
    assert.ok(doc.text && doc.start && doc.hands > 200 && doc.drills.length === 2);
    await p.click("text=All the numbers");
    await p.click(".pg-tabs >> text=Missed hands");
    await p.click(".missrow >> nth=0");
    await p.waitForSelector(".missmore .mix");
    if (shots) await p.screenshot({ path: `${shots}/progress-wide.png`, fullPage: true });
    await p.click("text=Ask about this hand");
    await p.waitForSelector(".tutor:not([hidden]) .tchips button");
    await p.shot("progress-tutor");
    // 40 hands that count later (not every one does: some hands first in have no grade) there is a new report to write, and it knows about the last one.
    await p.keyboard.press("Escape");
    await p.evaluate(async (more) => (await import("/js/store.js")).put("sessions", "more", { start: Date.now(), hands: more }), Object.values(sessions()).flatMap((s) => s.hands).slice(0, 90));
    await p.click("text=Write a new report");
    await p.waitForFunction(() => window.fakeLog.length === 2);
    assert.match(await p.evaluate(() => window.fakeLog[1].turns[0].content), /Previous report, from/);
  });

  for (const [w, hgt, dark] of [[390, 844, false], [390, 844, true], [360, 740, false], [1280, 800, true]]) await test(`looks at ${w}${dark ? " dark" : ""}`, { size: [w, hgt], dark, touch: w < 700, at: "#progress", data: sessions() }, async (p) => {
    await p.click(".morerow >> text=Coach report");
    await p.waitForSelector(".coach .btn.main");
    await p.click("text=All the numbers");
    await p.click(".pg-tabs >> text=Missed hands");
    await p.click(".missrow >> nth=0");
    if (shots) await p.screenshot({ path: `${shots}/progress-${w}${dark ? "-dark" : ""}.png`, fullPage: true });
    assert.ok((await wide(p)) <= 0, "sideways scroll");
    await ask(p);
    await type(p, "Make me a drill for spots like this");
    await settled(p);
    await p.shot(`tutor-${w}${dark ? "-dark" : ""}`);
    await theme.sees(p, dark);
  });

  await browser.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exitCode = failed ? 1 : 0;
})();
