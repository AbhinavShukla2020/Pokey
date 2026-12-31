// The skill test on the screen: its front, one hand after another without a word about the answers, what a finished part shows, and the result.
// skill-test.js has the make-up and the rules, skill-deal.js the hands. practice.js opens it (mode "skill") and lends the words it uses itself (`words`).
import { h, fill, toast, troubleSay, uid } from "./util.js";
import { go, icon } from "./app.js";
import { CLASS, className, combo, prettyAll } from "./cards.js";
import { GRADES, STREETS, actColor, attempt, byKind, price } from "./model.js";
import { unit } from "./setup.js";
import { isBeginner } from "./beginner.js";
import { levelName, tests } from "./skill-card.js";
import * as store from "./store.js";
import { pokerTable } from "./table.js";
import { replay } from "./drills.js";
import { preflop } from "./engine.js";
import { Deck } from "./skill-deal.js";
import { FEW, JOBS, LENGTH, LEVELS, PART, PARTS, VERSION, answersOf, compare, dearest, findingsOf, layout, levelOf, nextStep, partOf, span, standing } from "./skill-test.js";

let css;
const styles = () => (css ??= new Promise((done) => document.head.append(h("link", { rel: "stylesheet", href: new URL("../css/skill.css", import.meta.url).href, onload: done, onerror: done }))));

const btn = (cls, text, onclick, extra = {}) => h("button.btn" + cls, { type: "button", onclick, ...extra }, text);
const many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const date = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const inTen = (x) => Math.round(10 * x);
const lower = (t) => t[0].toLowerCase() + t.slice(1);
const NOT_TESTED = ["Pots with a 3-bet or a 4-bet", "Pots with three or more players", "Raising first in from the small blind, and calling a raise outside the big blind", "Bet sizes: only whether you bet, call or fold", "Betting too much on the flop: our solver hardly ever calls a flop bet wrong", "Stacks other than 100 big blinds", "Reading real opponents, and keeping a clear head for hours"];
const DID = { f: "folded", x: "checked", c: "called", b: "bet", r: "raised", a: "raised" };
const didOf = (a) => DID[String(a.acts[a.a])[0]];
/** What the solver does most with the hand of a stored answer. */
function bestOf(a) {
  const by = {};
  a.acts.forEach((x, i) => ((k) => (by[k] = (by[k] || 0) + a.f[i]))({ f: "fold", x: "check", c: "call", b: "bet", r: "raise", a: "raise" }[x[0]]));
  return Object.keys(by).reduce((x, y) => (by[y] > by[x] ? y : x));
}

/** What the player may look at: the same figures as in Practice. */
export function figures(d) {
  const me = d.seats[d.hero.seat];
  const { num } = unit();
  return !d.street && !(d.view.raises > 0) ? [["Pot", num(d.pot)], ["Your stack", num(me.stack)], ["Still to act", String(d.seats.filter((x) => x !== me && !x.folded).length)]]
    : d.toCall > 0 ? [["To call", num(d.toCall)], isBeginner() ? ["You can win", num(price(d).win)] : ["Equity you need", `${Math.round(100 * price(d).need)}%`], ["Your stack", num(me.stack)]]
    : [["Pot", num(d.pot)], ["Your stack", num(me.stack)], ["Players in", String(d.seats.filter((x) => !x.folded).length)]];
}
/** What a button says for a kind of play, out of byKind(). challenge-view.js uses both. */
export const kindName = (d, x) => (x.kind !== "raise" ? { fold: "Fold", check: "Check", call: "Call" }[x.kind] : x.all.every((j) => d.acts[j].allin) ? "All-in" : d.acts[x.i].t === "b" ? "Bet" : "Raise");

/** Runs in `el`. words: {way, story} of practice.js, `review(el, attempt, exit, back)` and `keep(attempt)`. Returns {place, stop}. */
export function startSkill(el, { words, review, keep, exit }) {
  let gone = false;
  let deck = null;
  let now = null; // the hand on the table
  let doc = null;
  const save = () => store.put("meta", doc.id, doc);
  const quit = () => (stopDeck(), exit());
  const stopDeck = () => (deck?.stop(), (deck = null), (now = null));
  /** The hand that was left open, if it belongs to the part under way. */
  const left1 = () => (doc.open && standing(doc).left.includes(doc.open.q) ? doc.open : null);
  /** The hands of the part that comes: those solved while the page before it was read, or a new deck. */
  function dealer() {
    if (deck?.of === doc.id) return deck;
    stopDeck();
    const { part, left } = standing(doc);
    const open = left1()?.q;
    const seen = doc.hands;
    const used = { avoid: new Set(seen.filter((a) => !a.s).map((a) => `${a.k}:${className(CLASS[combo(...a.c)])}`)), flops: seen.filter((a) => a.s).map((a) => a.k.split("|")[0]) };
    const later = doc.order.map((_, q) => q).filter((q) => q >= (part + 1) * PART && !doc.none?.includes(q));
    return (deck = Object.assign(new Deck(doc.order, left.filter((q) => q !== open), used, later), { of: doc.id }));
  }
  /** A page of its own: a bar with the way back and the content. */
  const page = (title, back, ...kids) => {
    now = null;
    fill(el, h("div.tz", h("div.tz-top", h("button.btn.small.quiet", { type: "button", onclick: back }, "Back"), h("h1", { tabindex: "-1" }, title)), kids));
    scrollTo(0, 0);
    el.querySelector("h1").focus({ preventScroll: true });
  };

  /* ---------- before a part ---------- */

  function front() {
    const { done, open } = tests();
    doc = open;
    if (open) return between();
    if (done.length) return result(done[0]);
    page("Skill test", quit, h("div.tz-body",
      h("p.tz-lead", "An honest look at how well you play, and what to work on."),
      h("ul.tz-facts",
        h("li", h("b", `${LENGTH} hands in ${PARTS} parts.`), " About four minutes a part. Stop after any hand and go on later."),
        h("li", h("b", "No hints."), " You see what was right when a part is done."),
        h("li", h("b", "Hard on purpose."), " Most hands look better or worse than they are. Getting many of them wrong is normal."),
        h("li", h("b", "Not in your averages."), " It counts for this test only, not for your streak or goal.")),
      h("div.tz-go", btn(".main", "Start part 1", begin)),
      limits()));
  }
  const limits = () => h("details.tz-more", h("summary", "What it does not test"), h("ul", NOT_TESTED.map((x) => h("li", x))), h("p.soft", "We have no results of real players to compare with. So it cannot say what stakes you could beat or how you rank among people."));
  function begin() {
    const id = "skill-" + uid();
    doc = { id, kind: "skill", v: VERSION, start: Date.now(), order: layout(), hands: [], none: [] };
    save();
    run();
  }
  /** Where a test stands between two parts, or when it was left in the middle of one. */
  function between() {
    const { part, left } = standing(doc);
    const fresh = left.length === PART;
    page("Skill test", quit, h("div.tz-body",
      h("div.tz-parts", { role: "img", "aria-label": `${part} of ${PARTS} parts done` }, Array.from({ length: PARTS }, (_, i) => h("i", { class: i < part ? "past" : i === part ? "now" : "" }))),
      h("p.tz-lead", fresh && part ? `Part ${part} is done. The result comes after part ${PARTS}.` : `Part ${part + 1} of ${PARTS}, ${many(left.length, "hand")} to go.`),
      h("div.tz-go", btn(".main", fresh ? `Start part ${part + 1}` : "Go on", run), btn("", "Later", quit)),
      Array.from({ length: part }, (_, i) => part - 1 - i).map((i) => partList(i, i === part - 1)),
      h("div.tz-over", leaveIt())));
    // Turns and rivers of the part to come are solved while this is read. Not before the charts are here, or every hand would fail.
    const mine = doc;
    preflop([]).then(() => !gone && doc === mine && !mine.left && el.querySelector(".tz-parts") && dealer(), () => {});
  }
  /** Giving a test up takes two taps, since it cannot be undone. */
  const leaveIt = () => {
    let sure = false;
    const b = btn(".small.quiet", "Throw this test away", () => {
      if (!sure) return (sure = true), (b.textContent = "Tap again to throw it away");
      doc = { ...doc, left: true };
      save();
      doc = null;
      toast("Thrown away. It leaves no result.");
      quit();
    });
    return b;
  };
  const partList = (i, open) => ((l) => l.length > 0 && h("details.tz-part", { open }, h("summary", `Part ${i + 1}: ${l.filter((x) => GRADES[x.g].score === 100).length} of ${l.length} right`), list(l)))(partOf(doc, i));

  /** Stored answers as rows; a tap opens the hand with the solver's view of it. */
  const list = (l) => h("ul.tz-hands", l.map((a) => {
    const ok = GRADES[a.g].score === 100;
    return h("li", h("button", { type: "button", onclick: () => look(a) },
      h("span.ck-mark", { class: a.g === "unsure" ? "soft" : ok ? "ok" : "bad" }, icon(ok ? "check" : "cross")),
      h("span", h("b", a.s ? `${prettyAll(a.c)} on ${prettyAll(a.b)}` : `${className(CLASS[combo(...a.c)])}, ${a.n}`),
        h("small", `You ${didOf(a)}.${ok ? "" : a.g === "unsure" ? " Not graded." : ` Better: ${bestOf(a)}.`}`)),
      icon("next")));
  }));
  let from = null; // the page a hand was opened from
  function look(a) {
    const at = scrollY;
    const back = from || front;
    stopDeck();
    review(el, a, () => (back(), scrollTo(0, at)), "Back to the test");
  }

  /* ---------- the hands ---------- */

  function run() {
    from = null;
    const { part } = standing(doc);
    if (part >= PARTS) return finish();
    const bar = h("div.pr-bar");
    const stage = h("div.pr-stage");
    const side = h("div.pr-side.split-side");
    const dock = h("div.pr-dock");
    fill(el, h("div.pr.split.tz-run", bar, stage, side, dock));
    scrollTo(0, 0);
    const again = left1();
    const mine = dealer();
    const paint = () => {
      const done = PART - standing(doc).left.length;
      fill(bar, btn(".small.quiet.pr-end", "Stop", () => (stopDeck(), between())), h("b.pr-name", { role: "heading", "aria-level": "1" }, `Skill test, part ${part + 1} of ${PARTS}`), h("span.pr-stats.num", h("span", `${Math.min(PART, done + 1)} of ${PART}`)));
    };
    const wait = () => {
      const t = setTimeout(() => !gone && mine === deck && !now && fill(stage, h("div.load", { role: "status" }, h("p", "Dealing the next hand"), h("div.bar", h("i", { style: { width: "12%" } })))), 250);
      fill(dock);
      return () => clearTimeout(t);
    };
    async function next(first) {
      now = null;
      if (standing(doc).part !== part) return stopDeck(), standing(doc).part >= PARTS ? finish() : ((from = between), between());
      paint();
      const still = wait();
      let got;
      try {
        await preflop([]).catch(() => {}); // the charts first, or every hand would fail at once
        const d = first && (await replay(first, { signal: mine.stopped.signal }).catch(() => null));
        got = d ? { q: first.q, d } : await mine.next();
        // The hand that was left open cannot be had again: another one takes its place.
        if (!got && standing(doc).left.length) got = await (deck = new Deck(doc.order, standing(doc).left, mine.used)).next();
      } catch (e) {
        still();
        if (gone || mine.stopped.signal.aborted) return;
        fill(stage, h("div.load", { role: "alert" }, h("h2", "No hand this time"), h("p", troubleSay(e))));
        fill(dock, e?.newer ? btn(".main", "Load the page again", () => (window.pokeyLoad || (() => location.reload()))((x) => toast(x))) : btn(".main", "Try again", run), btn("", "Later", quit));
        return;
      }
      still();
      if (gone || (mine !== deck && mine.stopped.signal.aborted)) return;
      if (!got) return next();
      if (!got.d) {
        doc.none = [...(doc.none || []), got.q];
        save();
        return next();
      }
      ask(got);
    }
    function ask({ q, d }) {
      const slot = d.slot || doc.open?.slot || doc.order[q];
      // Kept with its cards, so that leaving does not bring an easier one.
      const { g, l, ...plain } = attempt(d, 0, { sm: 1 });
      doc.open = { ...plain, q, slot };
      save();
      const kinds = byKind(d);
      fill(stage, h("div.pr-spot", h("b", d.title), h("span.soft", words.story(d))), pokerTable(d, { deal: true, num: unit().num }));
      fill(side, h("div.pr-wait", h("dl.bignums.pr-figs", figures(d).map(([t, v]) => h("div", h("dt", t), h("dd", v)))), h("section.pr-how", h("h3", "How you got here"), words.way(d)),
        h("p.pr-wide.pr-keys.soft", "Keys: ", h("kbd", "1"), " to ", h("kbd", String(kinds.length)), " for an action, or ", h("kbd", "f"), " ", h("kbd", "c"), " ", h("kbd", "r"))));
      const at = performance.now();
      const pick = (x, ev) => {
        // The next hand's buttons stand where these were: the second half of a double tap must not answer it.
        if (!now || (ev?.detail > 0 && performance.now() - at < 300)) return;
        now = null;
        doc.hands = [...doc.hands, attempt(d, x.i, { sm: 1, slot, q, ms: Math.round(performance.now() - at) })];
        delete doc.open;
        save();
        next();
      };
      fill(dock, h("div.acts", kinds.map((x, i) => h("button.act", { type: "button", style: { "--c": x.kind === "raise" ? "var(--bet2)" : actColor(d.acts[x.i], d.acts) }, onclick: (ev) => pick(x, ev) }, kindName(d, x), h("small", x.kind === "call" ? unit().chips(d.toCall) : "", h("kbd", String(i + 1)))))));
      now = { kinds, pick, d };
      scrollTo(0, 0);
    }
    next(again);
  }
  const onKey = (ev) => {
    if (!now || ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey || ev.target.closest?.("input,select,textarea,[role=dialog],dialog")) return;
    const k = ev.key.toLowerCase();
    const x = /^[1-9]$/.test(k) ? now.kinds[+k - 1] : now.kinds.find((y) => ({ f: ["fold"], c: ["call", "check"], x: ["check"], r: ["raise"], b: ["raise"] })[k]?.includes(y.kind));
    if (x) ev.preventDefault(), now.pick(x);
  };
  document.addEventListener("keydown", onKey);

  /* ---------- the result ---------- */

  function finish() {
    stopDeck();
    if (!doc.end) {
      doc.end = Date.now();
      save();
    }
    result(doc);
  }
  /** A share as a bar: the light part is where the truth most likely lies, the line is what was seen. */
  const bar = ({ n, right }) => ((s) => h("span.tz-bar", { "aria-hidden": "true" }, h("i", { style: { "inset-inline-start": `${100 * s[0]}%`, width: `${100 * (s[1] - s[0])}%` } }), h("b", { style: { "inset-inline-start": `${(100 * right) / Math.max(1, n)}%` } })))(span(right, n));
  const row = (name, x, more) => h("li.tz-line", h("span", h("b", name), more && h("small", more)), bar(x), h("span.num", `${x.right} of ${x.n}`));
  const SAYS = { yes: "You do this well.", no: "Not there yet.", open: "Somewhere in the middle.", few: "Too few hands to say." };
  const WAYS = {
    calls: ["You call too much.", "You pay with hands that should fold, far more often than you fold hands that should go on."],
    folds: ["You fold too much.", "You give up hands that should go on, far more often than you pay with hands that should fold."],
    bets: ["You bet too much.", "On the turn and river you bet hands that should check, and seldom miss a bet."],
    checks: ["You check too much.", "You miss bets that the solver makes, and seldom bet where it checks."],
  };
  const COMPARE = {
    better: "Better than last time, by more than luck explains.", worse: "Worse than last time, by more than luck explains.",
    same: "No clear change since last time. The difference is small enough to be luck.",
  };

  function result(t) {
    doc = t;
    from = () => result(t);
    const a = answersOf(t);
    const l = levelOf(a);
    const { done, open } = tests();
    if (!l) return page("Skill test", quit, h("div.tz-body", h("p.tz-lead", "Too few of the hands could be graded, so there is no result."), h("div.tz-go", btn(".main", "Take the test again", begin)), all()));
    const f = findingsOf(a);
    const step = nextStep(a, f);
    const before = done.find((x) => x.end < t.end);
    const than = compare(t, before);
    const low = LEVELS[l.low];
    const wrong = dearest(a);
    page("Skill test", quit, h("div.tz-body.tz-result",
      h("section.tz-head",
        h("h2", levelName(l)),
        h("ol.tz-steps", { "aria-label": `Your range: ${levelName(l)}` }, LEVELS.map((x, i) => h("li", { class: i >= l.low && i <= l.high ? "in" : "" }, x.name))),
        h("p", h("b", "Proven: "), low.least),
        h("p", h("b", "Open: "), l.high === LEVELS.length - 1 ? (l.low < l.high ? `You could be as good as "${lower(LEVELS[l.high].name)}", but ${LENGTH} hands do not prove it.` : "Whether that holds outside the spots of this test.") : LEVELS[l.high].best),
        l.held && h("p", `You missed ${l.plain.n - l.plain.right} of ${l.plain.n} plain hands. That keeps the lower end down.`),
        than && h("p", h("b", COMPARE[than]), ` Last test: ${date(before.end)}.`)),
      h("section", h("h2", "The two sorts of hand"), h("ul.tz-lines",
        row("Plain hands", l.plain, "They are what they look like."),
        row("Hands that fool people", l.hard, `They look better or worse than they are. In the long run you would get ${inTen(l.hard.from) === inTen(l.hard.to) ? `about ${inTen(l.hard.from)}` : `between ${inTen(l.hard.from)} and ${inTen(l.hard.to)}`} in 10 right.`)),
        h("p.soft", "The line is your share here. The light part around it is what your real share may be.")),
      h("section", h("h2", "What stands out"),
        f.way ? h("p", h("b", WAYS[f.way][0]), ` ${WAYS[f.way][1]}`) : h("p", a.filter((x) => !x.ok).length < 3 ? "Next to nothing went wrong." : "You do not lean to one side: not clearly too many calls, folds or bets."),
        f.weak !== null && h("p", h("b", `The ${STREETS[f.weak].toLowerCase()} is behind the rest.`), " By more than luck explains."),
        h("ul.tz-lines", f.kinds.map((k) => row(k.name, k, SAYS[k.verdict])))),
      step ? h("section.tz-next", h("h2", "Do this next"), h("p", h("b", `${JOBS[step.job].name}. `), step.sure ? `It is where that habit shows most: ${step.missed} of ${step.n} went wrong.` : `You missed ${step.missed} of ${step.n} there. That is few hands, so take it as a place to start, not as proven.`), h("div.tz-go", btn(".main", "Practise this", () => go("practice", { drill: step.drill }))))
        : h("section.tz-next", h("h2", "Do this next"), h("p", "There is nothing here to repair. The spots this test leaves out are the ones to look at now."), h("div.tz-go", btn(".main", "Endless practice", () => go("practice", { mode: "endless" })))),
      wrong.length > 0 && h("section", h("h2", "Your most costly mistakes"), h("p.soft", "Tap one to see why."), list(wrong.map((x) => x.h)), saver(wrong.map((x) => x.h))),
      h("section", h("h2", "By street"), h("ul.tz-lines", f.streets.map((s) => row(STREETS[s.street], s))), f.weak === null && h("p.soft", "The streets are too close to tell apart with so few hands on each."),
        h("details.tz-more", h("summary", "By kind of decision"), h("ul.tz-lines", f.jobs.map((j) => row(j.name, j))), h("p.soft", `Fewer than ${FEW} hands of most kinds. One or two more right would change the picture, so do not read much into it.`))),
      h("section", h("h2", "How far to trust this"),
        h("p", "We let made-up players of known strength take this test hundreds of times. Their true level was inside the range at least nine times in ten. One test cannot tell close neighbours apart: a player one step better got a clearly better result only about one time in four, a player two steps better nearly nine times in ten."),
        limits()),
      h("section", h("h2", "All hands"), all()),
      done.length > 1 && h("section", h("h2", "Your tests"), h("ul.tz-old", done.map((x) => h("li", h("button", { type: "button", "aria-current": String(x.id === t.id), onclick: () => result(x) }, h("b", date(x.end)), h("span", ((y) => (y ? levelName(y) : "No result"))(levelOf(answersOf(x))))))))),
      h("section.tz-over", h("p.soft", "A new test has new hands and is just as hard. It shows a change only after real work, so give it a few weeks."), btn(".quiet", open ? "Go on with the new test" : "Take a new test", () => (open ? ((doc = open), between()) : begin())))));
  }
  const all = () => Array.from({ length: PARTS }, (_, i) => partList(i, false));
  function saver(l) {
    const b = btn(".small", l.length > 1 ? `Bring these ${l.length} back in Review mistakes` : "Bring it back in Review mistakes", () => {
      l.forEach(keep);
      b.disabled = true;
      b.textContent = "They come back from tomorrow";
    });
    return h("div.tz-save", b);
  }

  styles().then(() => gone || front());
  return {
    place: () => ({ mode: "skill" }),
    stop() {
      gone = true;
      stopDeck();
      document.removeEventListener("keydown", onKey);
    },
  };
}
