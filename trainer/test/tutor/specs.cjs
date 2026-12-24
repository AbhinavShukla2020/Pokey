// Drills made from results, against the real drills.js: every one offered must deal a hand.
//   node trainer/dev.mjs 8123 &  NODE_PATH=<playwright>/node_modules node trainer/test/tutor/specs.cjs
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { sessions } = require("./fakes.js");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.goto(process.env.APP || "http://localhost:8123/");
  const out = await p.evaluate(async (data) => {
    const { analyse, suggestDrills } = await import("/js/leaks.js");
    const { parse } = await import("/js/cards.js");
    const m = await import("/js/drills.js");
    const { decisionFacts, gather } = await import("/js/tutor-facts.js");
    const r = [];
    for (const s of suggestDrills(analyse(data))) {
      const v = m.validateSpec(s);
      const x = { spec: s, ok: v.ok, error: v.error };
      if (v.ok) {
        const d = await m.customDrill(v.spec).make({});
        const { attempt } = await import("/js/model.js");
        const again = await m.replay(attempt(d, 0));
        x.title = d.title;
        x.same = JSON.stringify(again.freq) === JSON.stringify(d.freq);
        x.facts = decisionFacts(d, 0, await gather(d));
      }
      r.push(x);
    }
    const old = await m.replay({ k: "pf|f f f r2.5 f", c: parse("Ah5h"), a: 0 }).then((d) => d.title, (e) => "Error: " + e.message);
    return { r, old, bad: m.validateSpec({ name: "x", street: "moon" }), drills: m.DRILLS.length };
  }, Object.values(sessions()));
  console.log(JSON.stringify(out, null, 1));
  await b.close();
  assert.ok(out.r.length > 0);
  for (const x of out.r) assert.ok(x.ok && x.same, `${x.spec.name}: ${x.error || "the answer differs when it is asked again"}`);
  assert.equal(out.bad.ok, false);
  assert.doesNotMatch(out.old, /^Error/);
})().catch((e) => { console.error(e.message); process.exit(1); });
