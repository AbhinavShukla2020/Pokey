// More: calculators, the player's own hands, settings, storage, and what the solver can and cannot do.
import { h, fill, bb, pct, toast } from "./util.js";
import { go, icon } from "./app.js";
import { memoryPart } from "./tutor-memory-view.js";
import * as store from "./store.js";
import { settings, setSetting } from "./settings.js";
import { GAMES, OPENS, choose, differList, isBorrowed } from "./setup.js";
import { blinds } from "./table-money.js";
import { pages } from "./pages.js";
import { TOOLS, seg } from "./tools.js";
import { libraryIndex } from "./tree.js";
import { preflop } from "./engine.js";
import { card, tableTop } from "./table.js";

/** The page may not list this screen's styles yet. */
export function styles() {
  if (document.querySelector('link[href$="css/more.css"]')) return null;
  return new Promise((done) => document.head.append(h("link", { rel: "stylesheet", href: new URL("../css/more.css", import.meta.url).href, onload: done, onerror: done })));
}

const INFO = "M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v5M12 8v.01";

/* ---------- settings ---------- */

const name = (title, words) => h("span", h("b", title), words && h("small", words));
const toggle = (k, title, words) => {
  const box = h("input", { type: "checkbox", role: "switch" });
  box.checked = !!settings()[k];
  box.addEventListener("change", () => setSetting(k, box.checked));
  return h("label.mo-row", name(title, words), box);
};
const group = (title, ...rows) => h("section", h("h2", title), h("div.panel.mo-group", rows));

/** The daily goal: steps of five by thumb, any number by typing. */
function goalRow() {
  const goal = h("input", { type: "number", min: "1", max: "1000", inputmode: "numeric", "aria-label": "Daily goal in hands" });
  const show = () => (goal.value = String(settings().dailyGoal));
  const set = (v) => {
    if (v >= 1 && v <= 1000) setSetting("dailyGoal", v);
    show();
  };
  goal.addEventListener("change", () => set(Math.round(+goal.value)));
  const step = (by, sign, label) => h("button.btn", { type: "button", "aria-label": label, onclick: () => set(Math.max(1, Math.min(1000, by > 0 ? Math.floor(settings().dailyGoal / 5) * 5 + 5 : Math.ceil(settings().dailyGoal / 5) * 5 - 5))) }, sign);
  show();
  return h("div.mo-row", name("Daily goal", "Spots a day"), h("span.mo-step", step(-5, "\u2212", "Smaller goal"), goal, step(5, "+", "Bigger goal")));
}
const STAKES = ["NL2", "NL5", "NL10", "NL25", "NL50", "NL100"];
/** How the player plays: one choice sets the rest, and each part can still be changed. */
function gamePart() {
  const el = h("div");
  const parts = h("details.mo-row.mo-differ");
  const differs = h("details.mo-row.mo-differ");
  const draw = () => {
    const s = settings();
    const u = blinds(s.stakes);
    const live = s.game === "live12" || s.game === "live25";
    const set = (k) => (v) => (setSetting(k, v), draw());
    const pick = h("select", { "aria-label": "Your stakes", onchange: (e) => set("stakes")(e.target.value) }, (STAKES.includes(s.stakes) ? STAKES : [s.stakes, ...STAKES]).map((v) => h("option", { value: v, selected: v === s.stakes }, v.replace(/^live \$(\d+)\/\$(\d+)$/, "Live $1/$2"))));
    fill(differs, h("summary", h("b", "Where the charts differ from your game")), differList());
    const seatWords = h("span", "For charts in Study and hands you enter.");
    isBorrowed().then((b) => seatWords.append(b ? " Practice seats six." : " Practice before the flop and Play use it too."));
    fill(parts, h("summary", h("b", "Change one part")), h("div",
      h("div.mo-row.mo-wide", name("Seats at your table", seatWords), seg([[6, "6"], [7, "7"], [8, "8 or 9"]], s.seats, set("seats"), "Seats at your table")),
      u && h("div.mo-row.mo-wide", name("Amounts", "At every table and chart. Progress and win rates count in bb."), seg([[false, "Big blinds"], [true, "Dollars"]], !!s.money, set("money"), "Amounts")),
      h("div.mo-row.mo-wide", name("Usual opens at your table", "What others open to in Practice"), seg(OPENS, s.opens || 0, set("opens"), "Usual opens at your table"))));
    fill(el,
      h("div.mo-row.mo-wide", name("How you play", "Sets your stakes, players at the table and raise sizes"), seg(GAMES.map((g) => [g.id, g.name]), s.game, (id) => (choose(id), draw()), "How you play")),
      !live && h("label.mo-row", name("Your stakes", "For the tutor's advice and for amounts in dollars"), pick),
      parts,
      (live || s.opens > 0 || s.seats > 6) && differs);
  };
  draw();
  return el;
}
const settingsPart = () => [
  group("Look", h("div.mo-row.mo-wide", name("Theme"), seg([["light", "Light"], ["dark", "Dark"], ["device", "Match my device"]], settings().theme, (v) => setSetting("theme", v), "Theme")),
    toggle("marks", "Lines on actions", "Level lines on checks and calls, slanting ones on bets and raises, for when the colours look alike")),
  group("Your game", gamePart()),
  group("Each day", goalRow(), h("div.mo-row", name("Starting check", "Eight spots that set how hard your first hands are"), h("button.btn.small", { type: "button", onclick: () => go("home", { check: true }) }, store.get("meta", "check")?.right === undefined ? "Take it" : "Take it again"))),
  group("While you practise",
    h("div.mo-row.mo-wide", name("Time to decide"), seg([[0, "None"], [10, "10 s"], [20, "20 s"], [30, "30 s"]], settings().timer, (v) => setSetting("timer", v), "Time to decide")),
    toggle("autoNext", "Next hand by itself", "After a right answer"),
    toggle("showEv", "Show values", "What each action is worth, in bb"),
    toggle("askConfidence", "Ask how sure you are", "Finds the wrong ideas you trust most"),
  ),
  group("The tutor",
    h("div.mo-row.mo-wide", name("Speaks up under answers", "The solver's reasons always show. Claude adds to them, from your allowance."), seg([["all", "Every hand"], ["mistakes", "Mistakes"], ["ask", "When asked"]], settings().coach, (v) => setSetting("coach", v), "When the tutor speaks up")),
    toggle("socratic", "Question first", "It asks you one question before it explains"),
    memoryPart()),
];

/* ---------- data ---------- */

function dataPart() {
  const el = h("section.panel.stackv", h("h2", "Your data"));
  const now = h("p", { role: "status" });
  const out = h("div");
  const copy = async () => {
    const all = Object.fromEntries(["sessions", "cards", "chats", "meta"].map((k) => [k, store.all(k)]));
    const text = JSON.stringify({ app: "pokey", saved: new Date().toISOString(), ...all });
    try {
      await navigator.clipboard.writeText(text);
      fill(out);
      toast("Copied. Paste it into a file to keep it.");
    } catch {
      // Some views do not let a page write to the clipboard; then the player copies it by hand.
      const area = h("textarea", { rows: "6", readonly: true, "aria-label": "Your data" });
      area.value = text;
      fill(out, h("p", "This view does not allow copying by button. Select the text below and copy it."), area);
      area.focus();
      area.select();
    }
  };
  const draw = () => {
    const s = store.all("sessions");
    const n = s.reduce((t, x) => t + (x.hands?.length || 0), 0);
    fill(now, store.status.problem && h("span.bad", store.status.problem, " "), `${store.statusText()}. `, n ? `${n} answer${n === 1 ? "" : "s"} from ${s.length} session${s.length === 1 ? "" : "s"}, ${store.all("cards").length} hands kept for review.` : "Nothing to keep yet: play a hand first.");
  };
  draw();
  el.append(now, h("p.soft", h("small", "The copy is plain text for your own records: answers, reviews, chats and settings.")), h("div", h("button.btn", { type: "button", onclick: copy }, "Copy my data")), out);
  return { el, draw };
}

/* ---------- about the solver ---------- */

function solverPage() {
  const flops = h("p", "Counting the solved flops.");
  libraryIndex().then((l) => {
    const kinds = [...new Set(l.map((x) => `${x.who}, ${x.pot_type}`))];
    const worst = Math.max(...l.map((x) => x.exploit));
    fill(flops, l.length ? `This copy holds ${l.length} solved flop${l.length === 1 ? "" : "s"}: ${kinds.join("; ")}. The least exact one is within ${pct(worst, 1)} of the pot of perfect play for its bet sizes.` : "This copy holds no solved flops yet.");
  }).catch(() => fill(flops, "The list of solved flops could not be read."));
  const open = h("p", "");
  preflop(["f", "f", "f"]).then((pf) => {
    const a = pf.acts.find((x) => x.t === "r");
    if (a) fill(open, `For example, the button may fold or raise to ${bb(a.to)} bb when first in, and nothing else.`);
  }).catch(() => {});
  return h("article.lesson",
    h("header", h("h1", "What the solver is"), h("p.soft", "And what it cannot tell you")),
    h("p", "A solver plays a hand against itself many times and shifts each decision towards what would have earned more. The result approaches an equilibrium: a pair of strategies where neither side can gain by changing alone. That is what players call GTO."),
    h("h2", "Before the flop"),
    h("p", "The charts come from one long training run by self-play, for 2 to 8 players and stacks from 20 to 200 bb. It is an approximation with a few raise sizes."), open,
    h("p", "Common spots are well trained. Rare lines, such as cold 4-bets or unusual stacks, were seen less often, so their percentages are noisy. Read 60% as \"mostly\", not as exactly six in ten. With more than two players no strategy is guaranteed to be unbeatable, even an exact equilibrium."),
    h("p", "Except from the small blind, the solver itself never limps first. When somebody else does, it assumes a loose, passive player. That range is our model, not a measurement."),
    h("h2", "After the flop"), flops,
    h("p", "Other flops, and turns and rivers, are solved on your device when they are needed. Each tree has two players, a few bet sizes and ranges taken from the preflop charts. Real opponents use other sizes and other ranges, and both change the answer."),
    h("p", "Pots with three or more players take too long for a phone. A small set is solved beforehand, under Multiway in Study. With that many players no solver can promise a perfect answer, so each one says how far to trust it, from a rough guide to nearly exact, and practice only marks an answer wrong when it costs clearly more than the solution could be off by."),
    h("h2", "Rake"),
    h("p", "The solver subtracts rake of 5% of the pot, up to 4 bb. Your site's rake may be higher or lower, which matters most for weak hands in small pots."),
    h("h2", "How answers are graded"),
    h("p", "After the flop the grade follows how many big blinds you lost compared with the best action. Before the flop, where most lines have no such value, an answer is graded by how often the solver picks your action. Many decisions are close, and two good solutions can mix them differently. An action the solver takes often is never marked wrong."),
    h("h2", "What it does not know"),
    h("p", "It does not know who you play against. A balanced answer limits what a strong opponent can take from you. Against a weak one, straying on purpose earns more. The last lesson shows how. Advice about how low-stakes players tend to play is common opinion among coaches. We found no good measurements for the smallest games."));
}

/* ---------- the screen ---------- */

/** A tile that opens one of the pages in here. */
const tile = (pg, id, name, words, d) => h("button.mo-tile", { type: "button", onclick: () => pg.open(id) }, icon(d), h("span", h("b", name), h("small", words)));

export async function show(el, opt = {}) {
  await styles();
  let leave = null;
  let run = 0;
  const pg = pages("more", (id) => draw(id));
  const back = () => h("button.btn.quiet.small.back", { type: "button", onclick: () => pg.close() }, icon("M15 5l-7 7 7 7"), "More");
  async function draw(id) {
    const me = ++run;
    leave?.();
    leave = null;
    const tool = TOOLS.find((t) => t.id === id);
    if (tool) return void fill(el, back(), h("div.head", h("div", h("h1", tool.name), h("p.soft", tool.blurb + "."))), tool.make());
    if (id === "solver") return void fill(el, back(), solverPage());
    if (id === "hands" || id?.startsWith("hand:")) {
      const at = h("div");
      fill(el, at);
      const m = await import("./handhistory.js");
      if (me === run) leave = m.show(at, { exit: () => pg.close(), key: id.slice(5), open: (k) => pg.open("hand:" + k), close: () => pg.close() });
      return;
    }
    const data = dataPart();
    const account = h("div");
    const install = h("div");
    const parts = settingsPart(); // the tutor's group opens the second column
    import("./account.js").then((m) => me === run && fill(account, m.accountPanel())).catch(() => {});
    import("./install.js").then((m) => me === run && m.installHint && fill(install, m.installHint())).catch(() => {});
    fill(el, h("div.head", h("h1", "More")),
      h("div.mo-top",
        h("button.mo-hands", { type: "button", onclick: () => pg.open("hands") }, h("span.pr-art", { "aria-hidden": "true" }, tableTop(), h("span.cards.mine", card(34), card(33))), h("b", "Review my hands"), h("span", "Paste hands from PokerStars or GGPoker and compare them with the solver.")),
        h("div.mo-tiles", h("button.mo-tile.phone-only", { type: "button", onclick: () => go("progress") }, icon("progress"), h("span", h("b", "Progress"), h("small", "How it is going and your biggest weakness"))), TOOLS.map((t) => tile(pg, t.id, t.name, t.blurb, t.icon)), tile(pg, "solver", "What the solver is", "Where the answers come from, and their limits", INFO))),
      h("div.mo-cols", h("div", parts.slice(0, -1)), h("div", parts.at(-1), account, data.el, install)));
    leave = store.watch(data.draw);
  }
  if (opt.page) pg.open(opt.page);
  else draw(pg.now());
  return () => {
    run++;
    leave?.();
    pg.stop();
  };
}
