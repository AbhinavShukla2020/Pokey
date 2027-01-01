// "What each hand does" and "Compare the seats" in a pot whose flop has no grades for now (FLOP_OPENERS in trust.js): what the solution plays, and nothing about a mistake.
// node --test trainer/test/study/hands-shut.test.mjs
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { library } from "../range/flops.mjs";

const { list } = await library();
const H = await import("../../web/js/hands.js");
const { stopWorkers } = await import("../core/shim.mjs");
after(stopWorkers);
const file = JSON.parse(fs.readFileSync(new URL("../../web/data/flop-hands.json", import.meta.url))).flops;
const all = (state, m) => { globalThis.pokeyOpeners = state; return H.jobsOf(list.filter((x) => x.match === m), file); };
const told = (jobs, shut) => jobs.flatMap((j) => H.sentences(H.lessons(j, j.flops, jobs), { who: "CO", foe: "BB", raised: j.raised, shut }).map((s) => s.text)).join(" ");

test("no mark, no word of a mistake and no drill while the pot has no grades; the play stays", async () => {
  for (const m of H.POTS.filter((m) => m !== "btn-bb")) {
    const [on, off] = ["on", "off"].map((s) => all(s, m));
    assert.ok(on.some((j) => H.table(j.flops).some(H.verdict)) && /mistake/.test(told(on)), `${m}: nothing to take away, so this tries nothing`);
    globalThis.pokeyOpeners = "off";
    for (const j of off) for (const k of H.table(j.flops)) {
      assert.equal(H.verdict(k), "", `${m} ${j.key} ${k.id}`);
      assert.match(H.handDrill(j, { match: m, kind: k.id }).say, /no grades for now/);
    }
    assert.ok(told(off, true) && !/mistake/.test(told(off, true)), m);
    assert.deepEqual(off.map((j) => H.table(j.flops).map((k) => [k.id, k.p, k.a])), on.map((j) => H.table(j.flops).map((k) => [k.id, k.p, k.a])));
    await assert.rejects(H.dealFrom({ match: m, job: "75", kind: "mid" }, list), /no grades for now|figures/);
  }
});
test("the button's pot keeps its marks, and the comparison of seats deals nothing", () => {
  assert.ok(all({}, "btn-bb").some((j) => H.table(j.flops).some(H.verdict)));
  assert.match(H.seatDrill([{ seats: [{ x: { match: "btn-bb" } }, { x: { match: "utg-bb" } }] }], file).say, /no grades for now/);
});
test("the whole range is not played on such a flop, and ranges played there before count for nothing", async () => {
  const P = await import("../../web/js/range-spots.js");
  const { rangeSay } = await import("../../web/js/range-progress.js");
  const at = (m) => list.filter((x) => x.match === m).slice(0, 5);
  globalThis.pokeyOpeners = {};
  assert.deepEqual([P.usable(at("co-bb"), true).length, P.usable(at("btn-bb"), true).length > 0], [0, true]);
  const old = Array.from({ length: 12 }, (_, i) => ({ k: `${at("utg-bb")[0].id}|0.1`, v: i < 6 ? 4 : 0, o: ["top"] }));
  assert.ok(!/clearly better|Most often off/.test(rangeSay(old).text));
  globalThis.pokeyOpeners = "on";
  assert.ok(P.usable(at("co-bb"), true).length > 0 && /clearly better.*Most often off/.test(rangeSay(old).text));
});
