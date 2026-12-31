// Stand-ins for the browser tests: a pretend window.claude, results to look at, and a small drills.js.
// Nothing here ever reaches the real API.

/** Runs in the page before the app. `opt.tools: false` is an account without tools, `opt.chars` writes one letter at a
 *  time. A question with "draw: ..." is answered with exactly what follows, and "try: marker" asks check_visual first. */
exports.fakeClaude = (opt) => {
  const log = (window.fakeLog = []);
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const sample = async (turns, o) => {
    log.push({ turns, model: o.model, modelTier: o.modelTier, effort: o.effort, cache: o.cache, tools: (o.tools || []).map((t) => ({ name: t.name, size: t.description.length })), results: [] });
    const me = log.at(-1);
    let text = "";
    const say = async (s) => {
      if (text) text += "\n\n";
      for (const w of opt.chars ? [...s] : s.split(/(?<= )/)) {
        if (o.signal?.aborted) throw { code: "cancelled", message: "stopped", text };
        text += w;
        o.onText?.({ text });
        await nap(opt.pace ?? 4);
      }
    };
    const use = async (name, input) => {
      const r = await o.tools.find((t) => t.name === name).execute(input);
      me.results.push({ name, r });
      return r;
    };
    await nap(opt.wait ?? 60);
    if (o.signal?.aborted) throw { code: "cancelled", message: "stopped" };
    const q = turns.at(-1).content;
    const has = (n) => (o.tools || []).some((t) => t.name === n);
    const code = /fail:(\w+)/.exec(q)?.[1];
    if (code && !window.fixed) {
      await say("Half an answer");
      throw { code, message: "no", text };
    }
    const tried = /try: (\[\[.*?\]\])/.exec(q)?.[1];
    if (tried && has("check_visual")) await use("check_visual", { marker: tried });
    const exact = window.nextAnswer || /draw: ([^]*)$/.exec(q)?.[1]; // window.nextAnswer: what no question holds
    if (exact) {
      window.nextAnswer = null;
      await say(exact);
      return { text, truncated: false, modelApplied: o.model };
    }
    if (/coaching report|new practice drills|drill for spots/i.test(q) && has("create_drill")) {
      await use("create_drill", { spec: { name: "Broken", street: "moon" } });
      await use("create_drill", { spec: { name: "Defend the big blind", blurb: "Find the calls you are folding.", street: "preflop", hero: "BB", villain: "BTN", facing: "raise" } });
      await use("create_drill", { spec: { name: "Facing the flop bet", blurb: "Decide which pairs and draws have to continue.", street: "flop", hero: "BB", villain: "BTN", facing: "bet" } });
    }
    if (/what .* have here/i.test(q) && has("opponent_range")) await use("opponent_range", {});
    if (/look up/i.test(q) && has("hand_at_this_spot")) {
      await use("hand_at_this_spot", { hand: "KQs" });
      await use("hand_at_this_spot", { hand: "banana" });
      await use("range_at_this_spot", {});
      await use("after_action", { option: "Raise to 11" }).catch(() => {});
      await use("preflop_lookup", { line: "f f f r2.5 f", hand: "A5s" });
      await use("equity", { a: "AKs", b: "opponent_range" });
    }
    if (/coaching report/i.test(q)) await say("You are close to the solver before the flop, but **folding too much to bets** is where the money goes.\n\n#### What costs you most\n\n- **Folding to flop bets.** You fold 58% where the solver folds 38%. Each fold gives up a pot you own a share of. Keep any pair and any draw to the first small bet.\n- **Suited aces from the button.** They play better as raises than they look.\n\n#### Your next 7 days\n\n1. Facing the flop bet, 20 hands\n2. Defend the big blind, 30 hands\n3. Both, 15 hands each\n4. Review the mistakes below\n5. Facing the flop bet, 20 hands\n6. Defend the big blind, 30 hands\n7. Mixed practice, 40 hands");
    else if (/90 words/.test(q)) await say("Folding gives up a hand that is ahead of enough of the button's range \u2014 you only need a small share of the pot to continue. King high boards look scary, but the button bets them with nearly everything.");
    else await say("The solver raises because the button opens so many weak hands that they cannot all stand a reraise.\n\n- **Fold equity:** most of the range gives up.\n- **Blockers:** your ace makes strong hands less likely.\n\nA hand to reuse this idea with: `A5s`.");
    return { text, truncated: false, ...(opt.other ? {} : { modelApplied: o.model }) };
  };
  sample.limits = async () => ({ ...(opt.tools === false ? {} : { tools: { maxCount: 16 } }) });
  window.claude = { use: (n) => (n === "sample" ? (opt.none ? Promise.resolve(null) : Promise.resolve(sample)) : Promise.resolve(null)) };
};

/** Names the app's files import from drills.js: a stand-in without one of them stops every file that asks for it. */
const imported = () => {
  const fs = require("node:fs");
  const dir = require("node:path").join(__dirname, "../../web/js/");
  const all = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).flatMap((f) => [...fs.readFileSync(dir + f, "utf8").matchAll(/^(?:import|export) \{([^}]*)\} from "\.\/drills\.js"/gm)].flatMap((m) => m[1].split(",").map((x) => x.trim().split(" as ")[0])));
  return [...new Set(all)].filter(Boolean);
};
/** A stand-in with every name: what `body` does not define does nothing. */
exports.standIn = (body) => body + imported().filter((x) => !new RegExp(`export (?:const|function|async function) ${x}\\b`).test(body)).map((x) => `export const ${x} = ${x === "validateSpec" ? "null" : "() => null"};`).join("\n");
exports.drills = `
export const SPEC_HELP = "name, blurb: text. street: preflop, flop, turn or river. hero, villain: a seat.";
export const DRILLS = [{ id: "btn-rfi", name: "BTN first in" }, { id: "facing-cbet", name: "Facing a flop bet" }];
export const drill = (id) => DRILLS.find((d) => d.id === id);
export const validateSpec = (s) => ["preflop", "flop", "turn", "river"].includes(s.street) ? { ok: true, spec: s } : { ok: false, error: "street must be preflop, flop, turn or river." };
export const rangeSummary = () => ["The button opens 45% of hands."];
export const replay = async () => null;
`;

/** Stored sessions with a few habits in them. */
exports.sessions = (days = 12, per = 24) => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const two = () => { const a = Math.floor(rnd() * 52); let b = a; while (b === a) b = Math.floor(rnd() * 52); return [a, b]; };
  const out = {};
  const now = Date.now();
  for (let d = days; d >= 0; d--) {
    if (d === 5) continue;
    const start = now - d * 864e5 - 36e5;
    const hands = [];
    for (let i = 0; i < per; i++) {
      const post = i % 3 === 0;
      const miss = rnd() < 0.2 + d * 0.012;
      const c = two().map((x) => x);
      if (post) {
        const b = [45, 24, 13];
        if (c.some((x) => b.includes(x))) continue;
        // The pot and the choices are those of the sample flop: an old answer opens only where they fit (replay in drills.js).
        hands.push({ t: start + i * 5e4, k: "btn-bb4-Kd8c5h|0.1", d: "facing-cbet", s: 1, c, b, p: "BB", a: miss ? 0 : 1, acts: ["f", "c", "r76!"], f: miss ? [4, 80, 16] : [2, 90, 8], e: [0, 11.6, 9.1], g: miss ? (rnd() < 0.5 ? "blunder" : "mistake") : "best", l: miss ? 11.6 : 0, pot: 60.62, n: "BB facing a flop bet" });
      } else hands.push({ t: start + i * 5e4, k: "pf|f f f", d: "btn-rfi", s: 0, c, b: [], p: "BTN", a: miss ? 0 : 1, acts: ["f", "r2.5"], f: miss ? [10, 90] : [0, 100], e: null, g: miss ? "inaccuracy" : "best", l: null, pot: 1.5, n: "BTN first in", conf: rnd() < 0.5 ? "sure" : "guess" });
    }
    out["s" + d] = { start, drill: "mixed", mode: "endless", hands, at: start };
  }
  return out;
};
