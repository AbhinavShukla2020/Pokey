// The reason without figures (web/js/plain.js), beside the checks of every sentence in claims.test.mjs and pre-claims.test.mjs:
// false sentences are found, a run of thirty does not read like a form, and Claude is told what the player has read.
import "../core/late-on.mjs"; // its subject is every kind of reason, also where no grade is given now
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("./claims/", import.meta.url));
process.env.FLOPS = dir;
const { TIPS, judge, sample, seldom, settledPrice } = await import("./claims.mjs");
const { BANNED, cardsSaid, plainPost, plainPre, sentences } = await import("./plain-claims.mjs");
const { preTruth } = await import("./pre-claims.mjs");
const { cards: C, decision, drills, load, model, stop } = await import("./app.mjs");
const { why } = await load("why.js");
const { forget } = await load("told.js");
const { meetPre } = await load("preflop-why.js");
const { times } = await load("plain.js");
const { opening } = await load("tutor-lead.js");
after(stop);

const know = { TIPS, judge, seldom, settled: settledPrice };
const all = [];
for await (const x of sample(dir, 7)) all.push(x);

test("a false sentence after the flop is found", () => {
  const { d, t } = all.find((x) => x.t.does === "f" && x.d.street === 3 && x.t.beats < 0.2 && !seldom(x.d));
  const ok = (text) => plainPost({ text, tip: "Folding is not giving up. It saves your chips for spots where you are the one who is ahead." }, t, d, t.at, know)[0].ok;
  const foe = d.seats.find((s, i) => !s.folded && i !== d.hero.seat).name;
  assert.equal(ok(`Your hand beats almost all of the hands ${foe} bets here.`), false);
  assert.equal(ok("Your hand beats more than half of them."), false);
  assert.equal(ok("Worse hands like 72 will still pay you, so bet and let them."), false);
  assert.equal(ok("You put in 1 bb to win 100 bb, so you need to win about one time in three, and you do not get there."), false);
  assert.equal(ok("You have 34% equity, so fold."), false);
  assert.equal(ok("The dealer likes you."), false);
});

test("a false reason for a river bet is found", () => {
  const tip = "Not every choice has a simple reason. Keep to the usual rule, and do not make up a story for one hand.";
  const kinds = [
    [/a check lets better hands bet/, (o) => `If you check, ${o} often bets, and mostly with hands that beat you.`],
    [/worse hands pay a bet/, () => "Bet yourself, and worse hands call too."],
    [/folds make up for the calls/, () => "More better hands than worse ones call, but some better hands fold, and that makes up for it."],
    [/as many worse calls as better ones/, () => "About as many worse hands call a bet as better ones, so it gains little."],
    [/own cards take calls away/, (o) => `Your own cards help: you hold cards ${o} would need to call.`],
    [/a turn that earns nothing/, () => "If you check, only the river is left to get paid."],
  ];
  for (const [kind, words] of kinds) {
    const no = all.filter(({ d, t }) => d.street > 1 && !(d.toCall > 0) && t.does === "x").map(({ d, t }) => plainPost({ text: words(d.seats.find((s, i) => !s.folded && i !== d.hero.seat).name), tip }, t, d, t.at, know)[0]);
    assert.ok(no.length >= 5 && no.every((y) => kind.test(y.kind)) && no.some((y) => y.ok === false), String(kind));
  }
});

test("a call with the board as the whole hand names no worse hands", async () => {
  const { strength } = await load("dealer.js");
  // A straight on the board under a call of the solver: the same spot and its numbers with other cards, so that the hand is the board.
  const x = all.find(({ d, t }) => d.street === 3 && t.does === "c" && why(d, t.at).plain?.code === "price");
  const d = Object.assign(Object.create(Object.getPrototypeOf(x.d)), x.d, { board: [16, 5, 1, 12, 8], hero: { ...x.d.hero, cards: [13, 9] } });
  assert.equal(strength([...d.hero.cards, ...d.board]), strength(d.board));
  const said = why(d, x.t.at).plain.text;
  assert.doesNotMatch(said, /worse hands/);
});

test("a call with a draw that is behind names the draw", async () => {
  let n = 0;
  for (const { d, t } of all) {
    const p = d.street < 3 && t.does === "c" && t.beats < 0.4 && why(d, t.at).plain;
    if (!p || p.code !== "price" || !/^(flush|straight|gutshot)/.test((await load("cards.js")).read(d.hero.cards, d.board).draws.find((y) => y.k !== "backdoor")?.k || "")) continue;
    n++;
    assert.match(p.text, /makes a flush|makes a straight|can make a straight/, p.text);
  }
  assert.ok(n > 0, `${n} calls with a draw`);
});

test("a wrong raise is told what is wrong with the raise, not the price of a call", async () => {
  let [n, blind] = [0, 0];
  const about = (d, i) => why(d, i).plain;
  for (const { d, t } of all) {
    if (!(d.toCall > 0) || !["f", "c"].includes(t.does)) continue;
    for (const [i, a] of d.acts.entries()) {
      const g = model.grade(d, i);
      if (!model.isAggro(a) || !model.counts(g) || g.score === 100) continue;
      // As solved, and as where the solution does not hold what follows the raise.
      for (const x of [d, Object.assign(Object.create(Object.getPrototypeOf(d)), d, { meet: { ...d.meet, bets: d.meet.bets.map((b, j) => (j === i ? null : b)) } })]) {
        const p = about(x, i);
        if (!["price", "rake", "later", "implied"].includes(p?.code)) continue;
        x === d ? n++ : blind++;
        assert.match(p.text, /[Aa] raise|[Gg]oing all-in|If you raised|This size is a mistake here: it risks/, p.text);
        assert.doesNotMatch(p.text, /you need to win|house takes|folding would give up|more bets are coming/, p.text);
        assert.match(p.tip, /raise/, p.tip);
      }
    }
  }
  // A call worth nothing on balance is not said to make money.
  for await (const { d: solved } of sample(dir, 1, ["btn-bb4-Kd8c5h"])) if (solved.key.endsWith("|0.1.1.Ah.0.0.3c.0.1") && solved.hero.cards.join() === "44,40") {
    const d = Object.assign(Object.create(Object.getPrototypeOf(solved)), solved, { meet: { ...solved.meet, bets: solved.meet.bets.map(() => null) } });
    forget();
    const i = d.acts.findLastIndex((a) => model.isAggro(a));
    assert.match(about(d, i).text, /A call makes money here/);
    const call = d.ev[d.acts.findIndex((a) => a.t === "c")];
    const zero = Object.assign(Object.create(Object.getPrototypeOf(d)), d, { ev: d.ev.map((v, j) => (d.acts[j].t === "f" ? v : v - call)) });
    assert.match(about(zero, i).text, /A call only breaks even here/);
    blind += 100;
  }
  assert.ok(blind > 100, "the hand was there");
  assert.ok(n > 3 && blind > 103, `${n} and ${blind} wrong raises`);
});

test("what is said of the price fits the size of the bet", () => {
  // The same call against a bet of a third of the pot and against one of the whole pot, asked for often enough to hear every rule.
  const x = all.find(({ d, t }) => d.toCall > 0 && t.does === "c" && d.street === 3 && why(d, t.at).plain?.code === "price" && /The (smaller|bigger) the bet|You do not need/.test(why(d, t.at).plain.tip));
  const tips = (of) => {
    forget();
    const d = Object.assign(Object.create(Object.getPrototypeOf(x.d)), x.d, { toCall: (x.d.pot * of) / (1 + of) });
    return new Set([1, 2, 3, 4, 5, 6].map(() => why(d, x.t.at).plain.tip.slice(0, 40)));
  };
  const [small, big] = [tips(0.33), tips(1)].map((l) => [...l].join(" "));
  assert.match(small, /The smaller the bet, the less/);
  assert.doesNotMatch(small, /The bigger the bet/);
  assert.doesNotMatch(big, /The bigger the bet, the more often/, "true, but a reason to fold, and this is a call");
  assert.match(big, /You do not need to be sure/);
  assert.doesNotMatch(big, /The smaller the bet/);
  forget();
});

test("a hand named as an example must do what is said, and be on the right side", () => {
  const x = all.find(({ d, t }) => t.does === "r" && / like /.test(why(d, t.at).plain?.text) && why(d, t.at).plain.code === "value");
  const p = why(x.d, x.t.at).plain;
  assert.ok(plainPost(p, x.t, x.d, x.t.at, know).every((y) => y.ok !== false), p.text);
  const wrong = { ...p, text: p.text.replace(/ like .*? will/, " like 32 will") };
  assert.equal(plainPost(wrong, x.t, x.d, x.t.at, know).some((y) => y.ok === false), true);
});

test("a false sentence before the flop is found", async () => {
  const d = await decision("pf|f f f r2.5 f|100|8", "KhTh");
  await drills.rangeEquity(d);
  const t = await preTruth(d);
  const ok = (text) => plainPre({ text, tip: "" }, t, d)[0].ok;
  assert.equal(ok("BTN raises only its better hands here."), false);
  assert.equal(ok("When BTN raises here, it is mostly big pairs, ace-king and ace-queen."), false);
  assert.equal(ok("KTs is offsuit with a wide gap, so it seldom makes a straight or a flush."), false);
  assert.equal(ok("When BTN has a king or a ten too, the other card is usually better than yours."), false);
  assert.equal(ok("Suited cards are lucky."), false);
});

test("the hand next to it by TSolver's chart: what is said of it holds in the file", async () => {
  const { lineSay } = await load("plain.js");
  let n = 0;
  for (const line of ["f", "f f", "f f f"]) for (const hole of ["Kh4h", "Kh3d", "Jh9d", "AhAd", "Ah9d", "Qh8h", "Kh9d", "Th7h"]) {
    const d = await decision(`pf|${line}`, hole);
    await drills.rangeEquity(d);
    if (!lineSay(d)) continue;
    n++;
    const t = await preTruth(d);
    assert.equal(plainPre({ text: lineSay(d), tip: "" }, t, d, model.mainOf(d))[0].ok, true, `${line} ${hole}: ${lineSay(d)}`);
  }
  assert.ok(n >= 8, `${n}`);
});

test("the hand next to it: said where the charts are sure of both, and a wrong neighbour is found", async (t) => {
  globalThis.pokeyTsolver = "off"; // by our own charts, whose measurements this is about
  t.after(() => delete globalThis.pokeyTsolver);
  const { lineSay } = await load("plain.js");
  const at = async (key, hole) => { const d = await decision(key, hole); await drills.rangeEquity(d); return d; };
  const cases = [["pf|f f f|100", "Kh4h", /^Being suited makes the difference: K4o is a fold here\.$/], ["pf|f|100", "Kh3d", /^Offsuit kings are clearly worth raising here from KTo up\.$/], ["pf|f|100", "Jh9d", /^Even JTo is only close here\.$/], ["pf|f|100", "AhAd", /^$/]];
  for (const [key, hole, say] of cases) {
    const d = await at(key, hole);
    assert.match(lineSay(d), say);
    if (!lineSay(d)) continue;
    assert.ok(why(d, model.mainOf(d)).plain.text.includes(lineSay(d)), "shown under the answer");
    const t = await preTruth(d);
    const ok = (text) => plainPre({ text, tip: "" }, t, d, model.mainOf(d))[0].ok;
    assert.equal(ok(lineSay(d)), true, lineSay(d));
    for (const wrong of ["Being suited makes the difference: K9o is a fold here.", "Offsuit kings are clearly worth raising here from KQo up.", "Even AKo is only close here.", "Do not go much lower: QJo is a fold here."]) assert.equal(ok(wrong), false, wrong);
  }
});

test("the cards that make a straight are named, all of them and no others", () => {
  const d = { street: 1, hero: { cards: C.parse("7h6h") }, board: C.parse("Kh5s4d") };
  const say = (t) => cardsSaid(`Your straight draw is behind for now, but ${t} makes a straight.`, d);
  assert.match(say("a three or an eight"), /the next card can make a straight/);
  assert.equal(say("a three"), null);
  assert.equal(say("a three or a nine"), null);
});

test("before the flop, ahead means the favourite hand by hand, and a small pair is not simply behind", async () => {
  const d = await decision("pf|f f f f c|100", "2h2d");
  await drills.rangeEquity(d);
  const t = await preTruth(d);
  const i = d.acts.findIndex((a) => a.t === "x");
  const ok = (text) => plainPre({ text, tip: "" }, t, d, i)[0].ok;
  assert.equal(ok("If you raise and get called, it is mostly with hands that are ahead of 22."), false);
  assert.equal(ok("If you raise and get called, 22 is up against two bigger cards, about a coin flip, or a bigger pair, and then you are far behind."), true);
});

test("a wrong choice is answered, a right one is not told off", async () => {
  const d = await decision("pf|f f f|100", "AhAd");
  await drills.rangeEquity(d);
  const [f, r] = ["f", "r"].map((k) => d.acts.findIndex((a) => a.t === k));
  assert.match(why(d, f).plain.text, /^Folding is a mistake here\. If you folded for fear of a better hand: /);
  assert.doesNotMatch(why(d, r).plain.text, /Folding|feels safe/);
  let wrong = 0;
  for (const { d, t } of all.filter((x) => !seldom(x.d))) for (const i of d.acts.keys()) {
    const slip = /(?:^|\. )(If you (?:bet|raised|called|folded|checked) (?:because|to |so that|for )|It throws|Folding throws|You are behind right now|A fold (feels|looks)|It is tempting|A call (hopes|looks)|Just calling|Checking (is too|gives)|A check looks|A raise looks|Raising a decent|Betting (a hand|this draw)|Your hand is good enough to bet|A bluff only|A bet looks)/.test(why(d, i).plain?.text);
    if (i === t.at) assert.ok(!slip, why(d, i).plain?.text);
    else wrong += slip;
  }
  assert.ok(wrong >= 20, `${wrong} wrong choices answered`);
});

test("a surely wrong choice is told first what was wrong with the idea behind it, as an if", () => {
  let [n, said] = [0, 0];
  for (const { d, t } of all.filter((x) => !seldom(x.d))) for (const i of d.acts.keys()) {
    const g = model.grade(d, i);
    const p = why(d, i).plain;
    if (!p || !model.counts(g) || g.score >= 100 || model.kindOf(d.acts[i]) === model.kindOf(d.acts[t.at])) continue;
    n++;
    said += /mistake here\. (?:A smaller [^.]*\. )?If you (?:bet|raised|called|folded|checked) (?:because|to|so that|for) [^.:]*:/.test(p.text);
    assert.ok(p.text.length <= 420, p.text);
  }
  assert.ok(n >= 30 && said >= 0.7 * n, `${said} of ${n}`);
});

test("before the flop too, and short enough for a phone", async () => {
  for (const [key, hole, i, say] of [["pf|r2.5 f f f f", "5h4h", "f", /^Folding is .*mistake here\. If you folded because 54s looks weak: you win .*, and this price needs only /], ["pf|r2.5 f f f f", "Kh9d", "c", /mistake here\. If you called because K9o looks good enough: when UTG has a king or a nine too/]]) {
    const d = await decision(key, hole);
    await drills.rangeEquity(d);
    const text = why(d, d.acts.findIndex((a) => a.t === i)).plain.text;
    assert.match(text, say);
    assert.ok(text.length <= 305, text);
  }
});

test("a price is said as at the table", () => {
  assert.equal(times(0.2), "about one time in five");
  assert.equal(times(0.27), "a little more than one time in four");
  assert.equal(times(0.31), "about three times in ten");
  assert.equal(times(0.37), "a little less than two times in five");
});

/** Sentences that say where the hand stands or how close it is, and not why. */
const EMPTY = /^plain: (?:where the hand stands|a draw|equally good|the solver's play|as often one|which way it leans|both are fine|another size, too|a little ahead|no clear reason|the verdict)|^plain (?:slip|idea|rule|thought)/;
test("a river bet and a second barrel come with a reason, or the words say that there is none", () => {
  let [bets, bare] = [0, 0];
  for (const { d, t } of all.filter((x) => x.d.street > 1 && !(x.d.toCall > 0) && x.t.does === "r" && !seldom(x.d))) {
    const p = why(d, t.at).plain;
    const said = plainPost(p, t, d, t.at, know).filter((y) => y.text !== p.tip && !EMPTY.test(y.kind));
    bets++;
    if (!said.length) bare++, assert.match(p.text, /no clear reason to prefer the bet|cannot point to one clear reason/, p.text);
  }
  assert.ok(bets >= 8 && bare <= 0.1 * bets, `${bare} of ${bets} without a reason`);
});

test("short, without figures, and not the same words every hand", () => {
  forget();
  const run = all.filter(({ d }) => !seldom(d) && !model.turnDoubt(d)).slice(0, 30).map(({ d, t }) => why({ ...d, told: undefined }, t.at).plain);
  assert.equal(run.length, 30);
  assert.ok(run.every(Boolean));
  for (const p of run) {
    assert.doesNotMatch(p.text + p.tip, BANNED);
    assert.ok(p.text.length <= 400 && sentences(p.text).length <= 6, `${p.text.length}: ${p.text}`);
  }
  assert.equal(new Set(run.map((p) => p.text)).size, 30);
  assert.ok(new Set(run.map((p) => p.text.split(" ").slice(0, 3).join(" "))).size >= 10, "they begin in many ways");
  assert.ok(new Set(run.map((p) => p.tip)).size >= 10, `${new Set(run.map((p) => p.tip)).size} rules in 30 hands`);
});

test("the words fit the hand: a draw is no showdown hand, a hand that beats half is no bluff, nothing is said twice", () => {
  let n = 0;
  for (const { d } of all) for (const i of d.acts.keys()) {
    const p = why(d, i).plain;
    if (!p) continue;
    n++;
    const at = `${d.key} ${d.hero.cards}: ${p.text}`;
    const draw = d.street < 3 && /draw|gutshot/.test(p.text.match(/^.*?\bYour [^.]*/)?.[0] || "");
    if (draw) assert.doesNotMatch(p.text, /cheap showdown|pure bluff/, at);
    if (d.meet.beats >= 0.4) assert.doesNotMatch(p.text, /A bluff only works|while you are behind|You are behind right now/, at);
    assert.doesNotMatch(p.text, /\. But [^.]*\. But |, but [^.]*\. But [^.]*\. But /, at);
    assert.ok(!(/cheap showdown/.test(p.text) && /keep it small|keep the pot small/.test(p.text)), at);
    assert.ok(!(/Only a raise goes wrong/.test(p.text) && /raise (is fine|would be close)/.test(p.text)), at);
  }
  assert.ok(n > 200, `${n} texts`);
});

test("an answer in doubt is called that and not explained", () => {
  const l = all.filter(({ d }) => seldom(d));
  assert.ok(l.length > 3);
  for (const { d, t } of l) if (!settledPrice(t, d)) assert.match(why(d, t.at).plain.text, /^There is no sure answer here\..*uncertain\.$/);
});

test("Claude is told the words the player has read, and to keep to one number", () => {
  const { d, t } = all.find((x) => !seldom(x.d));
  const { note } = opening({ decision: d, chosen: t.at });
  assert.ok(note.includes(why(d, t.at).plain.text));
  assert.match(note, /At most one number/);
});

test("a wrong fold first in is not answered with a rule that asks for better hands", async () => {
  const tips = { fold: new Set(), raise: new Set() };
  for (const cards of ["KdJs", "Kd9s", "Td8d", "9s8s", "Qd9d", "KsJc", "Qh9h", "8d7d", "Ad8d", "Kh8h"]) for (const line of ["pf|f f", "pf|f f f"]) {
    const d = await decision(line, cards);
    const fold = d.acts.findIndex((a) => a.t === "f");
    if (model.grade(d, fold).score === 100) continue;
    await meetPre(d);
    for (const [k, i] of [["fold", fold], ["raise", model.mainOf(d)]]) for (let n = 0; n < 4; n++) { d.told = undefined; const w = await why(d, i); if (w?.plain?.code === "both") tips[k].add(w.plain.tip); }
  }
  assert.ok(tips.fold.size > 0);
  for (const t of tips.fold) assert.doesNotMatch(t, /the better your hand must be/);
  assert.ok([...tips.raise].some((t) => /the better your hand must be|from (?:UTG|every seat)/.test(t)), "after a raise it is about seats: " + [...tips.raise].join(" | "));
});

test("a right answer on a hand the habits get wrong begins with the play they make, and a plain one is its reason at a glance", async () => {
  const at = async (line, cards) => { const d = await decision(line, cards); await drills.rangeEquity(d); return [d, await preTruth(d), model.mainOf(d)]; };
  const [d, t, i] = await at("pf|f f", "Kd9d");
  const p = why(d, i).plain;
  assert.equal(p.lure, "fold");
  assert.match(p.text, /^Folding feels safe because K9s looks weak, but a raise wins the blinds right there /);
  const ok = (text) => plainPre({ ...p, text }, t, d, i)[0].ok;
  assert.ok(ok(p.text));
  assert.equal(ok("Folding feels safe because K9s looks weak, but a raise wins the blinds right there nine times in ten."), false);
  assert.equal(ok("Calling is tempting because K9s looks good enough, but it is mostly better hands that go on."), false);
  const [e, , j] = await at("pf|", "7d2c");
  assert.match(why(e, j).plain.short, /players still have to act behind you, and somebody goes on .*\. That is mostly with hands that are ahead of 72o\./, "nobody opens 72, and still it says why");
  assert.ok(why(e, j).plain.text.length > 40, "the whole reason is still there");
});

test("after a right answer a reason stands open, never a rule alone, and no sentence without the one it leans on", () => {
  let n = 0;
  for (const { d, t } of all) {
    const p = why(d, t.at).plain;
    if (p?.short === undefined) continue;
    n++;
    assert.ok(p.short.length > 30, `${p.short}|${p.text}`);
    assert.ok(p.short.length <= 340, p.short);
    assert.doesNotMatch(p.short, /^(?:It|They|That|This|And|So|But)\b/);
    for (const s of p.short.split(/(?<=[.!?]) (?=[A-Z0-9])/).slice(1)) if (/^(?:It|They|That|But)\b/.test(s)) assert.ok(p.text.includes(p.short.slice(Math.max(0, p.short.indexOf(s) - 25), p.short.indexOf(s) + s.length)), `"${s}" follows what it followed: ${p.text}`);
    assert.doesNotMatch(p.more, /^(?:So check|Just call)[^.]*\.$/);
  }
  assert.ok(n > 10, `${n} plain hands`);
});

test("a price that is missed by less than the count can tell is not the reason", async () => {
  const d = await decision("pf|f f f r2.5 f", "Qh4d");
  await drills.rangeEquity(d);
  for (const i of d.acts.keys()) assert.doesNotMatch(why(d, i).plain.text + why(d, i).lines.join(" "), /not win often enough|too little for a call/);
});

test("the talk knows what stands under the answer and what breaks the other plays", async () => {
  const { gather } = await load("tutor-facts.js");
  const d = await decision("pf|f f f r2.5 f", "Qh4d");
  const call = d.acts.findIndex((a) => a.t === "c");
  const facts = (await gather(d, call)).join("\n");
  assert.ok(facts.includes(why(d, call).plain.text));
  assert.match(facts, /If you raised because Q4o looks good enough: /);
});

test("words on hands that stay say which, never stand as the reason for a check, and the breaking of a thought names its own size", async () => {
  const { breaks } = await load("plain.js");
  let n = 0;
  for (const { d } of all) for (let i = 0; i < d.acts.length; i++) {
    const text = why(d, i).plain?.text || "";
    if (text) n++;
    assert.doesNotMatch(text, /If they stay, they pay you/);
    if (d.street < 3) assert.doesNotMatch(text, /still win the pot some of the time\. So check/);
    if (d.multi || !d.meet) continue;
    for (const x of breaks(d, i)) assert.ok(x.j === i || model.kindOf(d.acts[x.j]) !== model.kindOf(d.acts[i]), "of the player's own kind of play only their size is spoken of");
  }
  assert.ok(n > 100, `${n} answers`);
});
