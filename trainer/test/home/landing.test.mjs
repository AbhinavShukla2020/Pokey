// node --test: what a first visit shows is the solver's own, and a hand dealt before the solver has arrived is graded as it would be after.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { stopWorkers } from "../core/shim.mjs";
import { text, words } from "../../first-spots.mjs";

const want = await text();
after(stopWorkers);
const load = (m) => import(`../../web/js/${m}.js`);
const [{ FIRST, chartOf }, S, M, W, C] = await Promise.all(["first-spots", "seats", "model", "preflop-why", "cards"].map(load));

test("the charts Home brings along are the solver's (else: node trainer/first-spots.mjs)", () => {
  assert.equal(fs.readFileSync(new URL("../../web/js/first-spots.js", import.meta.url), "utf8"), want);
});

test("the reasons it brings along are word for word what the app says once the solver is here (else: node trainer/first-spots.mjs)", async () => {
  const WHY = JSON.parse(fs.readFileSync(new URL("../../web/data/first-why.json", import.meta.url), "utf8"));
  // One hand in six, or all of them with ALL=1 (two minutes): they are made of the same sentences. Each has to be there, with the same words.
  for (const [line, hands] of Object.entries(await words(process.env.ALL ? 1 : 6))) for (const [k, said] of Object.entries(hands)) assert.deepEqual(WHY[line][k], said, `${k} in "${line}"`);
  assert.ok(WHY["f f f"].JTo.every(([lead, tip]) => lead && tip), "the hand of the first screen has them for both answers");
});

test("a copy with other words is not packed, and the message names the command", () => {
  const web = fileURLToPath(new URL("../../web/", import.meta.url));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "first-"));
  try {
    fs.symlinkSync(web + "js", path.join(dir, "js"));
    fs.mkdirSync(path.join(dir, "data"));
    const own = JSON.parse(fs.readFileSync(web + "data/first-why.json", "utf8"));
    for (const said of Object.values(own["f f f"])) said[1][0] += " Changed."; // a sentence of the button's raises, as a new wording would be
    fs.writeFileSync(path.join(dir, "data/first-why.json"), JSON.stringify(own));
    const r = spawnSync(process.execPath, [fileURLToPath(new URL("../../first-spots.mjs", import.meta.url)), "check", dir], { encoding: "utf8" });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /first-why\.json.*\n  node trainer\/first-spots\.mjs/);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test("every hand of them gets the same grade before and after the solver is here", async () => {
  for (const x of FIRST) {
    const line = x.line.split(" ").filter(Boolean);
    const pf = await S.openingChart(line, S.preOpt(100, 6));
    const own = chartOf(x);
    for (let k = 0; k < 169; k++) {
      if (x.sure[k] === "0") continue;
      const cards = [...C.COMBOS[C.classCombos(k)[0]]].sort((a, b) => b - a);
      const before = M.preflopDecision(own, line, cards, {});
      const real = await W.weigh(M.preflopDecision(pf, line, cards, {}), S.preOpt(100, 6));
      assert.equal(before.key, real.key);
      assert.deepEqual([before.pot, before.toCall, before.acts, before.history, before.seats], [real.pot, real.toCall, real.acts, real.history, real.seats]);
      for (const i of [0, 1]) assert.deepEqual([M.grade(before, i).grade, M.attempt(before, i).f], [M.grade(real, i).grade, M.attempt(real, i).f], `${C.className(k)} in ${x.line}`);
    }
  }
});

test("the hand of the first screen: a raise on the button, a fold first to act, and a reason that can be told", async () => {
  const cards = C.parse("JsTh");
  const at = async (line) => W.weigh(M.preflopDecision(await S.openingChart(line, {}), line, cards, {}), {});
  const btn = await at(["f", "f", "f"]);
  assert.ok(btn.freq[1] > 0.95 && !M.doubtful(btn));
  const utg = await at([]);
  assert.ok(utg.freq[0] > 0.95 && !M.doubtful(utg));
  await W.meetPre(btn);
  assert.ok(btn.meet.raise.eq > 0 && btn.meet.raise.fold > 0 && W.becausePre(btn).lead);
});
