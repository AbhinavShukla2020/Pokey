// Which kind of wrong reasoning comes back (web/js/reasoning.js), and the player's own words without Claude (web/js/own-words.js).
// Every number in a sentence is counted again here, made-up players are played through to see who gets accused, and what a kind says it
// found is held against what the check really says for the reasons in it.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
process.env.FLOPS ??= fileURLToPath(new URL("./claims/", import.meta.url));
const { stop } = await import("./app.mjs");
const { survey } = await import("./reason-verdicts.mjs");
const T = await import("../../web/js/reasoning.js");
const W = await import("../../web/js/own-words.js");
after(stop);

let n = 0;
const a = (kind, i, v, g = "best", more = {}) => ({ t: ++n, k: `spot${n}`, c: [1, 2], kind, g, why: { r: [{ i, v, ...more.r }], v }, ...more.a });
const many = (k, f) => Array.from({ length: k }, f);

/** What each sentence claims, counted from the answers alone. */
function claims(r, answers) {
  const judged = answers.filter((x) => x.why?.r?.some((y) => ["main", "minor", "wrong"].includes(y.v)) && !x.why.late);
  const good = judged.filter((x) => ["best", "good"].includes(x.g));
  const m = T.overall(r)[0].match(/^Of (\d+) right plays, (\d+|none) came/);
  if (m) assert.deepEqual([+m[1], +m[2] || 0], [good.length, good.filter((x) => x.why.r.some((y) => y.v === "wrong") && !x.why.r.some((y) => y.v === "main")).length]);
  for (const k of r.kinds) {
    const [, wrong, of] = T.kindSay(k).match(/^(\d+) of the last (\d+) times/).map(Number);
    assert.ok(wrong >= T.NAMED && of <= 30 && wrong <= of);
    assert.equal(/too often to be a slip/.test(T.kindSay(k)), k.sure);
    assert.equal(/may still be chance/.test(T.kindSay(k)), !k.sure);
    for (const p of k.proof) assert.ok(p.a.why.r.some((y) => y.i === p.id && y.v === "wrong"), "a proof is a hand where that reason was wrong");
  }
}

test("right plays for a wrong reason, in numbers, and nothing before there are enough", () => {
  const few = T.reasoning(many(9, () => a("raise", "protect", "wrong")));
  assert.match(T.overall(few)[0], /^So far you were right 9 times/);
  const l = [...many(8, () => a("call", "price", "main")), ...many(6, () => a("raise", "protect", "wrong"))];
  const r = T.reasoning(l);
  assert.equal(T.overall(r)[0], "Of 14 right plays, 6 came from a reason that does not hold.");
  assert.equal(r.lead.id, "protect");
  claims(r, l);
  assert.match(T.kindSay(r.lead), /^6 of the last 6 times .* The plays themselves were right, but not for that reason\./);
  assert.deepEqual(T.reasoningFacts(T.reasoning([])), []);
});
test("only what was judged before the answer was seen counts, and one hand once", () => {
  const same = { a: { k: "x", c: [3, 4] } };
  const l = [...many(9, () => a("fold", "behind", "unknown")), ...many(9, () => { const x = a("fold", "behind", "wrong"); x.why.late = 1; return x; }), ...many(9, () => a("fold", "behind", "wrong", "mistake", same)), { t: 1, k: "y", kind: "fold", g: "best", why: { r: [], v: null, t: "felt right" } }];
  const r = T.reasoning(l);
  assert.deepEqual([r.given, r.open, r.plays, r.kinds.length], [11, 10, 0, 0]);
});
test("a habit that is gone is not held against the player", () => {
  assert.ok(T.reasoning(many(20, () => a("raise", "worse-call", "wrong"))).lead);
  assert.equal(T.reasoning([...many(20, () => a("raise", "worse-call", "wrong")), ...many(30, () => a("raise", "worse-call", "main"))]).lead, null);
});
test("who goes wrong now and then is not accused, who does it most of the time is", () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const IDS = [["raise", "protect"], ["raise", "folds-pay"], ["raise", "ahead"], ["call", "draw"], ["call", "price"], ["fold", "behind"], ["check", "trap"]];
  const accused = (p) => {
    let hit = 0;
    for (let s = 0; s < 150; s++) {
      const l = [];
      for (let k = 0, on = true; k < 200 && on; k++) {
        const [kind, i] = IDS[Math.floor(rnd() * IDS.length)];
        l.push(a(kind, i, rnd() < p ? "wrong" : "main", rnd() < 0.7 ? "best" : "mistake"));
        if (k % 4 === 3 && T.reasoning(l).lead) hit++, on = false;
      }
    }
    return hit / 150;
  };
  assert.ok(accused(0.15) <= 0.01);
  const usual = accused(0.25);
  assert.ok(usual <= 0.08, `${usual} accused at one in four`);
  assert.ok(accused(0.65) > 0.95);
});
test("this week: only a proven kind, and only where no play is a proven weakness", () => {
  const r = T.reasoning(many(8, () => a("raise", "better-fold", "wrong")));
  assert.match(T.weekLine(r, []), /^Your clearest weakness is not a play but a reason: you count on folds that do not come\. .*\?$/);
  assert.equal(T.weekLine(r, [{ id: "x" }]), "");
  assert.equal(T.weekLine(T.reasoning(many(4, () => a("raise", "better-fold", "wrong"))), []), "");
});

// What a kind says it found, against the finding for each reason in it, over real hands.
const FOUND = {
  protect: /nobody can catch up|draws stay in|not ahead|usually not ahead|almost no chance to catch up/,
  folds: /fold/i,
  value: /better|beat you|Almost nothing calls|less than half/i,
  hope: /No card is left|no real draw|less than its fair share|No more betting|costs? this hand money/i,
  light: /too (?:seldom|high|few)|little too high|beat you|better hand|less than half/i,
  fear: /fine|often enough|You beat more|more than half|best hand|are worse than yours|stronger ones|helps this hand|No more betting|wins more after/i,
  timid: /./,
  table: /./,
};
test("what a kind says it found is what the check found", async () => {
  const s = await survey(+process.env.PER || 2, +process.env.SEED || 5);
  const seen = {};
  for (const { d, o } of s.shown) for (const x of o.l) if (x.v === "wrong") {
    const act = d.acts[o.i].t;
    const kind = act === "f" ? "fold" : act === "x" ? "check" : act === "c" ? "call" : "raise";
    const r = T.reasoning(many(3, () => a(kind, x.id, "wrong", "best", { r: { s: x.say } })));
    if (!r.kinds[0]) { (seen.none ??= new Set()).add(`${kind} ${x.id}`); continue; }
    (seen[r.kinds[0].id] ??= new Set()).add(`${kind} ${x.id}: ${x.say}`);
    assert.match(x.say, FOUND[r.kinds[0].id], `${r.kinds[0].id}: ${kind} ${x.id}`);
  }
  if (process.env.SHOW) for (const [k, l] of Object.entries(seen)) console.log(k, [...l].join("\n   "));
  assert.ok(Object.keys(seen).length >= 6, Object.keys(seen).join());
});

test("own words without Claude: plain statements only, never a doubt or a denial", () => {
  const ids = ["protect", "worse-call", "better-fold", "ahead", "behind", "draw", "price", "price-bad", "free", "position"];
  const of = (t) => W.sortWords(t, ids).map((x) => x.id);
  assert.deepEqual(of("I bet to protect my hand and I am ahead"), ["protect", "ahead"]);
  assert.deepEqual(of("worse hands call"), ["worse-call"]);
  assert.deepEqual(of("too expensive, I am beat"), ["price-bad", "behind"]);
  for (const t of ["I am not ahead", "maybe i am ahead", "he has a flush draw", "to protect my stack", "protect my blind", "I doubt worse hands call?", "if I am behind", "felt right", "worse hands never call", "they think I am behind", "I don't have a good price", "worse hands call or better hands fold"])
    assert.ok(of(t).every((x) => x === null), t);
  assert.deepEqual(W.sortWords("I am ahead", ["price"]).map((x) => x.id), [null], "only what can be checked in this spot");
});
