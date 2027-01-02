// The lower part of the Practice page: every way to practise, by what the player wants. Five doors with one sentence each, one open at a time,
// and a search through all of them. practice.js draws what is above (today's session, Endless) and runs what is chosen.
//
//   chooser(o) -> {recent, el, draw()}   `recent`: what was played last, or null. `draw()` again when the list of drills has changed.
//   o: {begin(o), play(drill), row(drill, extra), line(title, words, end, onclick, extra), weak: [leak], pairs(), remover(drill, done), builder(done, cancel),
//       hard: node or null, startHard(), isHard(), options: [node], tests: [node], friends: [node] (optional: rows under Whole hands, as a challenge)}
//
// A new drill needs a place in GOALS and nothing else here. Ids of drills, `go("practice", {drill})` and stored sessions know nothing of doors and goals.
import { h, fill } from "./util.js";
import { SCREENS, go, icon } from "./app.js";
import * as store from "./store.js";
import * as D from "./drills.js";
import { narrow } from "./beginner.js";
import { hasRanges } from "./range-spots.js";
import { skillShut } from "./skill-card.js";
import { SURE, onlySure, closedSay, lateBack, lateGraded, lateOwn } from "./trust.js";
import { gradedLink } from "./graded.js";

const ONLY = (...ids) => (d) => ids.includes(d.id);
/** One kind of decision: which drills belong together. `more()`: drills that are not in DRILLS. `find`: words a player may search by. */
export const GOALS = [
  { id: "pre", name: "Before the flop", find: "choose hands preflop open raise 3-bet blinds starting hands", has: (d) => d.group === "Preflop" && d.id !== "short" },
  { id: "bet", name: "Bet or check", find: "bluff value c-bet barrel continuation", has: ONLY("cbet-ip", "cbet-oop", "turn-barrel", "turn-probe", "river-bet") },
  { id: "face", name: "Facing a bet", find: "raise call fold defend bluff-catch", has: ONLY("vs-cbet", "vs-raise", "draws", "turn-defence", "river-call") },
  // Turn and river drills by decision (late-drills.js). While all of them are closed (trust.js) the kind is not shown, as any other without a drill; the line under the list leads to why.
  { id: "late", name: "Turn and river", find: "bluff catch call fold barrel give up thin value medium hand how much size sizes sizing bet too small too big", has: () => false, more: () => (!D.noFlops() && !narrow() && D.lateDrills()) || [] },
  { id: "multi", name: "Three or more players", find: "pots multiway callers live", has: (d) => d.multi },
  { id: "deep", name: "Big pots", find: "all-in 3-bet 4-bet", has: ONLY("3bet-pots", "4bet-pots", "short") },
];

/** Other words by which somebody may look for a drill that is closed. */
const OTHER = { limpers: "limp limped limping", squeeze: "squeeze", "live-pots": "limp limped callers", blinds: "bvb small blind sb", "vs-4bet": "4-bet", short: "short stack shove push 20 40 bb deep" };

/** Kept while this visit lasts. */
const at = { door: null, goal: null, q: "" };

/** Practice opens with this kind of decision unfolded: go("practice", {goal: "late"}). */
export const lookAt = (goal) => Object.assign(at, { door: "one", goal, q: "" });
/** Practice opens with this door open: go("practice", {door: "options"}). */
export const openAt = (door) => Object.assign(at, { door, q: "" });

/** What was played last, newest first and each once: [{name, go}]. Endless and today's session have their own place above. */
export function lately(o, most = 3) {
  const out = [];
  const had = new Set();
  const modes = { hand: "Play the hand out", ranges: "Think in ranges", "which-hand": "Which is the better call" };
  for (const s of store.all("sessions").filter((x) => x.hands?.length || x.asks?.length).sort((a, b) => b.start - a.start)) {
    const id = modes[s.mode] ? s.mode : s.mode === "drill" && s.drill;
    if (!id || had.has(id)) continue;
    had.add(id);
    if (modes[id]) out.push({ name: modes[id], go: () => o.begin({ mode: id, title: modes[id] }) });
    else {
      const d = D.drill(id);
      if (d && d.available !== false && (d.custom || !onlySure() || SURE.has(id))) out.push({ name: d.name, go: () => o.play(d) });
    }
    if (out.length === most) break;
  }
  return out;
}

export function chooser(o) {
  const { begin, play, row, line, weak } = o;
  const extra = ([t, w, f]) => line(t, w, null, f);
  const form = h("div");
  const build = h("button.btn.small", { type: "button", onclick: () => (form.firstChild ? fill(form) : (fill(form, o.builder(() => (fill(form), build.focus()))), form.scrollIntoView({ block: "start" }))) }, "Build a drill");

  const goals = () => [
    ...GOALS.map((g) => ({ ...g, drills: [...(g.id === "face" ? o.pairs() : []), ...(g.more?.() || []), ...D.DRILLS.filter(g.has)] })),
    { id: "own", name: "Your own drills", own: true, drills: D.customDrills(), foot: () => [!D.customDrills().length && h("p.soft", "Build one here, or ask the tutor to make one for you."), h("div", build), form] },
  ].filter((g) => g.own || g.drills.length || g.foot?.());
  const whole = () => [
    !D.noFlops() && ["Play the hand out", `One hand from before the flop to the river, or to the flop where somebody 3-bets. You hear at the end ${lateBack() ? "how you played before the flop and on it" : "what each street was worth"}`, () => begin({ mode: "hand", title: "Play the hand out" }), "whole full hand streets 3-bet pot reraised"],
    SCREENS.play && ["Play against bots", "A cash table for as long as you like", () => go("play"), "table game computer"],
  ].filter(Boolean);
  const skills = () => [
    hasRanges(D.flops()) && ["Play the whole range", !lateOwn("turn") ? "Bet, check or both, for every kind of hand you hold. On a flop, in a minute" : "Bet, check or both, for every kind of hand you hold. On a flop or a turn, in a minute", () => go("range"), "range paint build"],
    ["Think in ranges", "Questions about everything a player can hold", () => begin({ mode: "ranges", title: "Whole ranges" }), "range"],
    !narrow() && ["Which is the better call?", "Two hands in the same spot before the flop. Pick the one worth more", () => begin({ mode: "which-hand", title: "Which is the better call" }), "preflop compare two hands domination suited hard"],
    SCREENS.quickfire && ["Quickfire skill games", "Pot odds, outs, reading boards, against the clock", () => go("quickfire"), "odds equity math games"],
  ].filter(Boolean);
  const lines = (l) => l.length > 0 && h("ul.pr-lines", l);

  /* one kind of decision: the kinds as buttons, the drills of one beside or under them */
  const nav = h("div.pr-goals", { role: "group", "aria-label": "Which decision?" });
  const list = h("div.pr-found");
  function drawGoals() {
    const all = goals();
    const now = all.find((g) => g.id === at.goal) || all[0];
    fill(nav, all.map((g) => h("button", { type: "button", "aria-pressed": String(g === now), onclick: () => ((at.goal = g.id), drawGoals(), nav.querySelector("[aria-pressed=true]")?.focus({ preventScroll: true })) }, g.name)));
    fill(list, h("h3.sr", now.name), lines(now.drills.map((d) => row(d, d.custom && o.remover(d, drawGoals)))), now.foot?.());
  }

  const hardText = () => (o.isHard() ? "On now, for Endless and drills. Switch it off here." : "Hands that simple rules get wrong");
  const DOORS = [
    { id: "weak", art: "leak", name: "Work on a weakness", text: () => (weak.length ? `First: ${weak[0].title[0].toLowerCase()}${weak[0].title.slice(1)}` : skillShut() ? "What you get wrong most" : "What you get wrong, and a skill test"),
      body: () => [weak.length ? lines(weak.map((l) => line(l.title, l.detail, null, () => play(D.drill(l.drill))))) : h("p.soft", "No weakness is proven yet. Your answers in today's session and in Endless will show one."), o.tests] },
    { id: "one", art: "goal", name: "One kind of decision", text: () => "Pick one situation, play only that", cls: ".morerow", body: () => (drawGoals(), h("div.pr-more-body", nav, list, !narrow() && h("p.pr-graded", gradedLink()))) },
    { id: "whole", art: "play", name: "Whole hands", text: () => "Play a hand out, bots, or a friend", body: () => [lines(whole().map(extra)), o.friends] },
    { id: "skills", art: "bolt", name: "Ranges and quick games", text: () => "Whole ranges, pot odds, the clock", body: () => lines(skills().map(extra)) },
    o.hard && { id: "hard", art: "progress", name: "Hard hands", text: hardText, body: () => [o.hard, h("div", h("button.btn.pr-hardgo", { type: "button", onclick: o.startHard }, "Start hard hands")), h("p.soft", "Hard stays on until you set it back to Adapts.")] },
    { id: "options", art: "more", name: "Options", text: () => "Your reason first, spots per run",
      body: () => o.options },
  ].filter(Boolean);

  const parts = DOORS.map((d) => {
    const words = h("small", d.text());
    const body = h("div.pr-door-in", { id: "pr-in-" + d.id, hidden: true });
    const head = h("button.pr-door" + (d.cls || ""), { type: "button", "aria-expanded": "false", "aria-controls": body.id, onclick: () => ((at.door = at.door === d.id ? null : d.id), show()) }, icon(d.art), h("span", h("b", d.name), words), icon("next"));
    return { d, head, body, words, el: h("li", head, body) };
  });
  const doors = h("ul.pr-doors", parts.map((x) => x.el));
  const show = () => parts.forEach(({ d, head, body, words }) => {
    const open = at.door === d.id;
    head.setAttribute("aria-expanded", String(open));
    if (open) fill(body, d.body());
    body.hidden = !open;
    words.textContent = d.text();
  });

  /* the search goes through every door */
  const note = h("p.sr", { role: "status" });
  const hitsBox = h("div.pr-found.pr-hits", { hidden: true });
  const find = h("input", { type: "search", placeholder: "Find a drill", "aria-label": "Find a drill or a game", value: at.q, oninput: () => ((at.q = find.value), search()) });
  function search() {
    const words = at.q.toLowerCase().split(/\s+/).filter(Boolean);
    doors.hidden = words.length > 0;
    hitsBox.hidden = !words.length;
    if (!words.length) return void ((note.textContent = ""), fill(hitsBox));
    const plain = (t) => t.replaceAll("-", ""); // "3bet" finds a 3-bet
    const fits = (...t) => words.every((w) => plain(t.join(" ").toLowerCase()).includes(plain(w)));
    const hits = [
      ...goals().flatMap((g) => g.drills.filter((d) => fits(d.name, d.blurb, g.name, g.find || "")).map((d) => row(d))),
      ...[...whole(), ...skills(), ...(skillShut() ? [] : [["Skill test", "How good are you, honestly?", () => go("practice", { mode: "skill" }), "level exam"]])].filter(([t, w, , more]) => fits(t, w, more)).map(extra),
      ...(o.hard && fits("Hard hands difficult", hardText()) ? [line("Hard hands", hardText(), null, o.startHard)] : []),
    ];
    note.textContent = hits.length ? `${hits.length} found` : "Nothing found";
    // Somebody who looks for what is closed learns why it is not here: once, also where several such drills fit.
    const late = lateBack() && words.some((w) => /^(turns?|rivers?|barrels?|probe)$/.test(w)) && lateBack();
    const shut = [...new Set([late, ...D.closedDrills().filter((d) => fits(d.name, OTHER[d.id] || "")).map((d) => closedSay(d.id))])].filter(Boolean);
    fill(hitsBox, h("h3", hits.length ? `Found for "${at.q.trim()}"` : "Nothing by that name"), shut.length > 0 && [shut.map((t) => h("p.soft", t)), h("p", gradedLink())], lines(hits) || (!shut.length && h("p.soft", `Try another word, such as bluff, blind or ${lateGraded() ? "river" : "flop"}.`)));
  }
  const last = lately(o);
  show();
  search();
  return {
    recent: last.length > 0 && h("nav.pr-recent", { "aria-label": "Played lately" }, h("span.soft", "Again"), last.map((x) => h("button.chip-btn", { type: "button", onclick: x.go }, h("span", x.name)))),
    el: h("section.pr-ways", { "aria-label": "Choose what to practise" }, h("div.pr-ways-top", h("h2", "Choose for yourself"), h("div.pr-find", find)), note, hitsBox, doors),
    draw: () => (parts.forEach(({ d, words }) => (words.textContent = d.text())), at.door === "one" && drawGoals(), at.q && search()),
  };
}
