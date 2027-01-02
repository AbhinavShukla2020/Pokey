// More: the player's own hands and the calculators in front; settings, account and storage, and what the solver can and cannot do
// on pages of their own: go("more", {page: "settings" | "account" | "hands" | "solver"}).
import { figures, isBeginner, setBeginner } from "./beginner.js";
import { h, fill, bb, pct, toast } from "./util.js";
import { go, icon } from "./app.js";
import { memoryPart } from "./tutor-memory-view.js";
import * as store from "./store.js";
import { settings, setSetting } from "./settings.js";
import { GAMES, OPENS, choose, differList, isBorrowed } from "./setup.js";
import { lateGraded, onlySure, tsolverPre } from "./trust.js";
import { CHART_SAY } from "./tsolver.js";
import { gradedLink, gradedPage } from "./graded.js";
import { blinds } from "./table-money.js";
import { pages } from "./pages.js";
import { TOOLS, seg } from "./tools.js";
import { libraryIndex } from "./tree.js";
import { deviceFlops } from "./menu.js";
import { preflop } from "./engine.js";
import { card, tableTop } from "./table.js";

/** The page may not list this screen's styles yet. */
export function styles() {
  if (document.querySelector('link[href$="css/more.css"]')) return null;
  return new Promise((done) => document.head.append(h("link", { rel: "stylesheet", href: new URL("../css/more.css", import.meta.url).href, onload: done, onerror: done })));
}

const CARDS = "M13.5 8.2l4.7 1.2a1.5 1.5 0 011.1 1.8l-2 8a1.5 1.5 0 01-1.8 1.1l-6.2-1.5M5 3.8h7a1.5 1.5 0 011.5 1.5v11a1.5 1.5 0 01-1.5 1.5H5a1.5 1.5 0 01-1.5-1.5v-11A1.5 1.5 0 015 3.8z";
const GEAR = "M4 7h10M18 7h2M4 17h2M10 17h10M16 4.8v4.4M8 14.8v4.4";
const PERSON = "M12 4a4 4 0 100 8 4 4 0 000-8zM4.5 20c.6-3.8 3.6-5.6 7.5-5.6s6.9 1.8 7.5 5.6";
const BOOK = "M6.5 3.5H18a1 1 0 011 1v15a1 1 0 01-1 1H6.5A1.5 1.5 0 015 19V5a1.5 1.5 0 011.5-1.5zM5 17.5h14M9 8h6M9 11.5h4";
const CLOCK = "M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM12 7.5V12l3 2";
const INFO = "M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v5M12 8v.01";

/* ---------- settings ---------- */

const name = (title, words) => h("span", h("b", title), words && h("small", words));
const toggle = (k, title, words, then, now = () => settings()[k]) => {
  const box = h("input", { type: "checkbox", role: "switch" });
  box.checked = !!now();
  if (now === figures) box.dataset.now = k;
  box.addEventListener("change", () => (setSetting(k, box.checked), then?.()));
  return h("label.mo-row", name(title, words), box);
};
/** Beginner mode. "Show values" follows it, so its switch is put right as well. */
const beginnerRow = () => {
  const box = h("input", { type: "checkbox", role: "switch" });
  box.checked = isBeginner();
  box.addEventListener("change", () => (setBeginner(box.checked), box.closest(".mo-cols")?.querySelectorAll("[data-now]").forEach((x) => (x.checked = figures()))));
  return h("label.mo-row", name("Beginner mode", "Clear hands first, short reasons, fewer figures. Mistakes are still called mistakes."), box);
};
const kept = new Map(); // by group: opened or closed by the player, until the app is closed
/** One group. On a phone it is a row that says what is set now (`now()`), closed but for the first one; a wide screen has room for all of them. */
const group = (id, title, now, ...rows) => {
  const said = h("small");
  const el = h("details.mo-fold", { "data-group": id, open: kept.get(id) ?? (id === "game" || matchMedia("(min-width:981px)").matches) },
    h("summary", { onclick: () => kept.set(id, !el.open) }, h("span", h("h2", title), said)), h("div.panel.mo-group", rows));
  const say = () => (said.textContent = now());
  say();
  for (const t of ["click", "change"]) el.addEventListener(t, () => setTimeout(say));
  return el;
};
const SAYS = {
  game: () => [GAMES.find((g) => g.id === settings().game)?.name || "Not chosen", `${settings().seats > 7 ? "8 or 9" : settings().seats} seats`, isBeginner() && "beginner mode"].filter(Boolean).join(", "),
  look: () => ({ light: "Light", dark: "Dark", device: "As on my device" })[settings().theme],
  day: () => `${settings().dailyGoal} spots`,
  practise: () => `${settings().timer ? `${settings().timer} seconds to decide` : "No time limit"}, ${settings().allSpots ? "every kind of spot" : "the spots we checked most"}`,
  tutor: () => ({ all: "Speaks up after every answer", mistakes: "Speaks up after mistakes", ask: "Speaks up when asked" })[settings().coach],
};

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
    const known = s.game === "online" || !!s.game && s.stakes !== "NL10"; // stakes nobody chose are not shown as theirs
    const set = (k) => (v) => (setSetting(k, v), draw());
    const pick = h("select", { "aria-label": "Your stakes", onchange: (e) => set("stakes")(e.target.value) }, (STAKES.includes(s.stakes) ? STAKES : [s.stakes, ...STAKES]).map((v) => h("option", { value: v, selected: v === s.stakes }, v.replace(/^live \$(\d+)\/\$(\d+)$/, "Live $1/$2").replace(/^NL.*/, (t) => `${t} ($${(blinds(t).sb).toFixed(2)}/$${blinds(t).bb.toFixed(2)})`))));
    fill(differs, h("summary", h("b", "Where the charts differ from your game")), differList());
    const seatWords = h("span", "For charts in Study and hands you enter.");
    isBorrowed().then((b) => seatWords.append(!b ? " Practice and Play use it too." : onlySure() ? " Practice uses it too, with the first seats folding." : " Practice seats six."));
    fill(parts, h("summary", h("b", "Change one part")), h("div",
      h("div.mo-row.mo-wide", name("Seats at your table", seatWords), seg([[6, "6"], [7, "7"], [8, "8 or 9"]], s.seats, set("seats"), "Seats at your table")),
      u && (known || live || s.money) && h("div.mo-row.mo-wide", name("Amounts", `At every table and chart. Progress and win rates count in bb.${live ? " Bets are shown in whole dollars; the solver counts exactly." : ""}`), seg([[false, "Big blinds"], [true, "Dollars"]], !!s.money, set("money"), "Amounts")),
      h("div.mo-row.mo-wide", name("Usual opens at your table", "For the raises on offer in Play. Practice asks about raises to 2, 2.5 and 3 bb, where we can grade your answer"), seg(OPENS, s.opens || 0, set("opens"), "Usual opens at your table"))));
    fill(el,
      h("div.mo-row.mo-wide", name("How you play", "Sets your stakes, players at the table and raise sizes"), seg(GAMES.map((g) => [g.id, g.name]), s.game, (id) => (choose(id), draw()), "How you play")),
      !live && known && h("label.mo-row", name("Your stakes", "For the tutor's advice and for amounts in dollars"), pick),
      parts,
      (live || s.opens > 0 || s.seats > 6) && differs);
  };
  draw();
  return el;
}
const settingsPart = () => [
  group("game", "Your game", SAYS.game, gamePart(), beginnerRow()),
  group("look", "Look", SAYS.look, h("div.mo-row.mo-wide", name("Theme"), seg([["light", "Light"], ["dark", "Dark"], !window.pokeyApp && ["device", "Match my device"]].filter(Boolean), settings().theme, (v) => setSetting("theme", v), "Theme")),
    toggle("marks", "Lines on actions", "Tells checks and calls from bets where the colours look alike"),
    toggle("words", "Explain poker words", "Tap a word with a dotted line to see what it means. Lessons always have it.")),
  group("day", "Each day", SAYS.day, goalRow(), h("div.mo-row", name("Starting check", "Eight spots that set how hard your first hands are"), h("button.btn.small", { type: "button", onclick: () => go("home", { check: true }) }, store.get("meta", "check")?.right === undefined ? "Take it" : "Take it again"))),
  group("practise", "While you practise", SAYS.practise,
    h("div.mo-row.mo-wide", name("Time to decide"), seg([[0, "None"], [10, "10 s"], [20, "20 s"], [30, "30 s"]], settings().timer, (v) => setSetting("timer", v), "Time to decide")),
    toggle("autoNext", "Next hand by itself", "After a right answer"),
    toggle("showEv", "Show values", "What each action is worth", undefined, figures),
    toggle("askConfidence", "Ask how sure you are", "Finds the wrong ideas you trust most"),
    // Which spots count is decided in trust.js; the list of drills has to follow the answer.
    toggle("allSpots", "Every kind of spot", `Off: only the spots we checked most. On: also three or more players after the flop, where they are rougher${lateGraded() ? "" : ", and turns and rivers without a grade"}.`, () => import("./drills.js").then((m) => m.offer())),
    h("button.mo-row.mo-to", { type: "button", onclick: () => go("practice", { door: "options" }) }, name("Your reason first, and spots per run", "These two are set on the Practice page"), icon("next")),
  ),
  group("tutor", "The tutor", SAYS.tutor,
    h("div.mo-row.mo-wide", name("Speaks up under answers", "Claude adds to the solver's reasons, from your allowance. Those always show."), seg([["all", "Always"], ["mistakes", "Mistakes"], ["ask", "When asked"]], settings().coach, (v) => setSetting("coach", v), "When the tutor speaks up")),
    h("div.mo-row.mo-wide", name("Explain spots in Study by itself", "Short: the app's own reasons, free and offline. Full: Claude adds a fuller one once you stay on a spot, from your allowance."), seg([["full", "Full"], ["short", "Short"], ["off", "Off"]], settings().studyExplain, (v) => setSetting("studyExplain", v), "Explain spots in Study by itself")),
    toggle("socratic", "Question first", "It asks you one question before it explains"),
    toggle("lowStakes", "At low stakes", "What to do differently against the players there. A judgement, not a solver result, and it never changes your grade."),
    memoryPart()),
];

/* ---------- data ---------- */

function dataPart() {
  const el = h("section.panel.stackv", h("h2", "Your data"));
  const now = h("p", { role: "status" });
  const out = h("div");
  const copy = async () => {
    const text = store.copyOut();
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
  const acts = h("div.wrap", h("button.btn", { type: "button", onclick: copy }, "Copy my data"));
  // Where the page is allowed to hand over a file, that is easier than a long text. The host says so late, or never.
  window.claude?.use?.("downloads").then((d) => d && acts.prepend(h("button.btn", { type: "button", onclick: async () => {
    try {
      await d.save({ filename: "pokey-my-data.json", data: store.copyOut() });
      toast("Saved. Look in your downloads.");
    } catch {
      toast("No file was saved. You can use Copy my data instead.");
    }
  } }, "Save my data as a file"))).catch(() => {});
  const draw = () => {
    const s = store.all("sessions");
    const n = s.reduce((t, x) => t + (x.hands?.length || 0), 0);
    fill(now, store.status.problem && h("span.bad", store.status.problem, " "), `${store.statusText()}. `, n ? `${n} answer${n === 1 ? "" : "s"} from ${s.length} session${s.length === 1 ? "" : "s"}, ${store.all("cards").length} hands kept for review.` : "Nothing to keep yet: play a hand first.");
  };
  draw();
  el.append(now, h("p.soft", h("small", "The copy is plain text: answers, reviews, chats and settings. Keep it, or add it where else you use Pokey.")), acts, out, !window.pokeyApp && bringIn());
  return { el, draw };
}

/** A copy from another place where the player used Pokey: a file, or the text of "Copy my data". */
function bringIn() {
  const said = h("div", { role: "status" });
  const area = h("textarea", { rows: "4", spellcheck: "false", autocapitalize: "none", "aria-label": "The copied text" });
  const s = (n, one) => `${n.toLocaleString("en-GB")} ${one}${n === 1 ? "" : "s"}`;
  let busy = false;
  async function add(text) {
    if (busy) return;
    busy = true;
    try {
      const r = store.copyIn(text);
      if (!r.taken) return void fill(said, h("p", r.hands ? `Everything in this copy (${s(r.hands, "answer")}) is here already.` : "There is nothing in this copy that is not here already."));
      area.value = "";
      // Sent before the page is left: a long history may not fit into this browser, and then the account has the only copy.
      let left = store.status.pending;
      for (let still = 0; left && still < 3; ) {
        fill(said, h("p", `Adding it to your account. ${s(left, "record")} to go. Keep this page open.`));
        const now = await store.flush(4000);
        still = now < left ? 0 : still + 1;
        left = now;
      }
      fill(said, left
        ? h("p.warn", `Added here, but ${s(left, "record")} ${left === 1 ? "has" : "have"} not reached your account yet. ${store.status.problem || "Keep this page open while you have a connection, and look here again."}`)
        : h("p", `Added: ${s(r.hands, "practice answer")} from the copy, with its reviews, chats and settings.${store.status.where === "device" ? " They are kept in this browser." : " They are on your account."} ${store.status.problem}`),
      !left && h("button.btn", { type: "button", onclick: () => location.reload() }, "Open Pokey with them"));
    } catch (e) {
      fill(said, h("p.bad", { role: "alert" }, e.message));
    } finally {
      busy = false;
    }
  }
  const file = h("input", { type: "file", accept: ".json,.txt,application/json,text/plain", "aria-label": "A file with your data", onchange: async () => {
    const f = file.files[0];
    file.value = "";
    if (f) add(await f.text().catch(() => ""));
  } });
  return h("details", h("summary", h("b", "Bring your history here")), h("div.stackv",
    h("p", "Played somewhere else before, for example on claude.ai? Open More, Account and data there and save or copy your data. Then choose the file here, or paste the text."),
    h("p.soft", h("small", "Nothing here is deleted. Adding the same copy twice changes nothing.")),
    file, area, h("div", h("button.btn", { type: "button", onclick: () => (area.value.trim() ? add(area.value) : area.focus()) }, "Add the pasted text")), said));
}

/* ---------- about the solver ---------- */

function solverPage() {
  const flops = h("p", "Counting the solved flops.");
  libraryIndex().then((l) => {
    const pots = {}; // by kind of pot: 1,004 in raised pots, 325 in 3-bet pots
    l.forEach((x) => (pots[x.pot_type] = (pots[x.pot_type] || 0) + 1));
    const kinds = Object.entries(pots).map(([k, n]) => `${n} in ${k.toLowerCase().replace(/pot$/, "pots")}`);
    const worst = Math.max(...l.map((x) => x.exploit));
    fill(flops, l.length ? `This copy holds ${l.length} solved flop${l.length === 1 ? "" : "s"}: ${kinds.join(", ")}. The least exact one is within ${pct(worst, 1)} of the pot of perfect play for its bet sizes.` : "This copy holds no solved flops yet.");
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
    h("p", "The charts come from one long training run by self-play, for 2 to 8 players and stacks from 20 to 200 bb. It is an approximation with a few raise sizes."),
    tsolverPre() && h("p", `We grade by another chart where it has the spot: six players, or the last six seats at a bigger table, with 100 big blinds and raises to 2.5. ${CHART_SAY} We chose to trust it and did not check it.`), open,
    h("p", "Common spots are well trained. Rare lines, such as cold 4-bets or unusual stacks, were seen less often, so their percentages are noisy. Read 60% as \"mostly\", not as exactly six in ten. With more than two players no strategy is guaranteed to be unbeatable, even an exact equilibrium."),
    h("p", "Except from the small blind, the solver itself never limps first. When somebody else does, it assumes a loose, passive player. That range is our model, not a measurement."),
    h("h2", "After the flop"), flops,
    h("p", `Turns and rivers are solved on your device when they are needed. ${deviceFlops() ? "So are other flops." : "Other flops are not, because this device cannot solve a flop well enough to go by."} Each tree has two players, a few bet sizes and ranges taken from the preflop charts. Real opponents use other sizes and other ranges, and both change the answer.`),
    h("p", "Pots with three or more players take too long for a phone. A small set is solved beforehand, under Multiway in Study. With that many players no solver can promise a perfect answer, so each one says how far to trust it, from a rough guide to nearly exact."),
    h("h2", "Rake"),
    h("p", "The solver subtracts rake of 5% of the pot, up to 4 bb. Your site's rake may be higher or lower, which matters most for weak hands in small pots."),
    h("h2", "How answers are graded"),
    h("p", "After the flop the grade follows how many big blinds you lost compared with the best action. Before the flop, where most lines have no such value, an answer is graded by how often the solver picks your action. Many decisions are close, and two good solutions can mix them differently. An action the solver takes often is never marked wrong."),
    h("p", "How much you bet is hardly graded. On some flops we can say that your size is fine, which means about as good as any other on offer. We never call a flop size wrong. Elsewhere only the play itself is graded."),
    h("p", "Much is not graded at all, because our answers there did not pass our own test."), h("p", gradedLink()),
    h("h2", "What it does not know"),
    h("p", "It does not know who you play against. A balanced answer limits what a strong opponent can take from you. Against a weak one, straying on purpose earns more. The last lesson shows how. Advice about how low-stakes players tend to play is common opinion among coaches. We found no good measurements for the smallest games."));
}

/* ---------- the screen ---------- */

/** A tile that opens one of the pages in here. */
const tile = (pg, id, name, words, d) => h("button.mo-tile", { type: "button", onclick: () => pg.open(id) }, icon(d), h("span", h("b", name), h("small", words)));

/** The same for one that is a screen of its own. */
const link = (d, name, words, onclick, cls = "") => h("button.mo-tile" + cls, { type: "button", onclick }, icon(d), h("span", h("b", name), h("small", words)));

export async function show(el, opt = {}) {
  await styles();
  let leave = null;
  let run = 0;
  const pg = pages("more", (id) => draw(id));
  /** The calculators and the page of opening hands: in front on a wide screen, one level down on a phone, where they made More two screens long. */
  const tools = () => [TOOLS.map((t) => tile(pg, t.id, t.name, t.blurb, t.icon)), link("study", "Opening hands on one page", "Four seats to learn by heart, or to print from a computer", () => go("opening", { from: "more" }))];
  const back = () => h("button.btn.quiet.small.back", { type: "button", onclick: () => pg.close() }, icon("M15 5l-7 7 7 7"), "More");
  async function draw(id) {
    const me = ++run;
    leave?.();
    leave = null;
    const tool = TOOLS.find((t) => t.id === id);
    if (tool) return void fill(el, back(), h("div.head", h("div", h("h1", tool.name), h("p.soft", tool.blurb + "."))), tool.make());
    if (id === "tools") return void fill(el, back(), h("div.head", h("h1", "Calculators and charts")), h("div.mo-tiles", tools()));
    if (id === "solver") return void fill(el, back(), solverPage());
    if (id === "graded") return void fill(el, back(), gradedPage());
    if (id === "hands" || id?.startsWith("hand:")) {
      const at = h("div");
      fill(el, at);
      const m = await import("./handhistory.js");
      if (me === run) leave = m.show(at, { exit: () => pg.close(), key: id.slice(5), open: (k, page) => pg.open(page ? k : "hand:" + k), close: () => pg.close() });
      return;
    }
    if (id === "again") {
      const at = h("div");
      fill(el, at);
      const [m, { unitOf }] = await Promise.all([import("./own-again.js"), import("./handhistory.js")]);
      if (me === run) leave = m.show(at, { unitOf, icon, open: (k) => pg.open(k), close: () => pg.close() });
      return;
    }
    if (id === "live" || id?.startsWith("live:")) {
      const at = h("div");
      fill(el, at);
      const m = await import("./live-log.js");
      if (me === run) leave = m.show(at, { id: id.slice(5), open: (k) => pg.open(k), close: () => pg.close() });
      return;
    }
    const m = () => import("./handhistory.js");
    if (id === "settings") {
      const own = h("div");
      fill(el, back(), h("div.head", h("h1", "Settings")), h("div.mo-cols", ((p) => [h("div", p.slice(0, 3)), h("div", p.slice(3), own)])(settingsPart())));
      if (window.claude || window.pokeyApp || !navigator.serviceWorker) return; // only our own server has it
      const m = await import("./keep-all.js").catch(() => null);
      if (!m || me !== run) return;
      const row = m.keepAllRow();
      own.append(row.el);
      leave = row.stop;
      return;
    }
    if (id !== "account") {
      const enter = () => m().then((x) => x.enterHand((k) => pg.open("hand:" + k))).catch(() => toast("That could not be loaded. Check the connection."));
      return void fill(el, h("div.head", h("h1", "More")),
        h("div.mo-top",
          h("button.mo-hands", { type: "button", onclick: enter }, h("span.pr-art", { "aria-hidden": "true" }, tableTop(), h("span.cards.mine", card(34), card(33))), h("b", "Enter a hand from tonight"), h("span", "Tap it in from memory and see what the solver thinks of each decision.")),
          h("div.mo-tiles", link("progress", "Progress", "How it is going and your biggest weakness", () => go("progress"), ".phone-only"),
            tile(pg, "hands", "My hands", "The ones you entered, or import from a poker site", CARDS),
            tile(pg, "live", "Session log", "Your live sessions: hours, results, and a warm-up before", CLOCK),
            link(BOOK, "My playbook", "Your own plans, checked and drilled", () => go("playbook")),
            h("button.mo-tile.phone-only", { type: "button", onclick: () => pg.open("tools") }, icon(TOOLS[0].icon), h("span", h("b", "Calculators and charts"), h("small", "Equity, pot odds, combinations, opening hands"))))),
        h("h2.mo-also.mo-front", "Look up and work out"), h("div.mo-tiles.mo-tools.mo-front", tools()),
        h("h2.mo-also", "Pokey itself"), h("div.mo-tiles.mo-tools", tile(pg, "settings", "Settings", "Your game, light or dark, practice and the tutor", GEAR),
          tile(pg, "account", "Account and data", store.status.problem ? h("span.bad", store.status.problem) : "Where your history is kept, and Pokey on your phone", PERSON),
          tile(pg, "solver", "What the solver is", "Where the answers come from, and their limits", INFO), tile(pg, "graded", "What gets a grade", "What is graded today, what is not, and why", "M5 12.5l4.5 4.5L19 7.5"),
          store.server.info?.user?.owner && link("friends", "Friends", "Who plays here, their hands and tutor chats, and what the tutor costs", () => go("friends"))));
    }
    const data = dataPart();
    const account = h("div");
    const install = h("div");
    import("./account.js").then((m) => me === run && fill(account, m.accountPanel({ page: opt.sub }))).catch(() => {});
    import("./install.js").then((m) => me === run && m.installHint && fill(install, m.installHint())).catch(() => {});
    fill(el, back(), h("div.head", h("h1", "Account and data")), h("div.mo-cols", h("div", account, data.el), h("div", install)));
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
