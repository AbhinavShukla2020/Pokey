// More: calculators, the player's own hands, settings, storage, and what the solver can and cannot do.
import { h, fill, bb, pct, toast } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { settings, setSetting } from "./settings.js";
import { pages } from "./pages.js";
import { TOOLS, seg } from "./tools.js";
import { libraryIndex } from "./tree.js";
import { preflop } from "./engine.js";

const HANDS = "M4 5h16v14H4zM8 9h8M8 13h5";
const INFO = "M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v5M12 8v.01";

/* ---------- settings ---------- */

const toggle = (k, title, words) => {
  const box = h("input", { type: "checkbox", role: "switch" });
  box.checked = !!settings()[k];
  box.addEventListener("change", () => setSetting(k, box.checked));
  return h("label.set-row", h("span", h("b", title), h("span", words)), box);
};
const choice = (k, title, words, opts) => h("div.set-row", h("span", h("b", title), h("span", words)), seg(opts, settings()[k], (v) => setSetting(k, v), title));

function settingsPart() {
  const goal = h("input", { type: "number", min: "1", max: "1000", step: "5", inputmode: "numeric", "aria-label": "Daily goal in hands" });
  goal.value = String(settings().dailyGoal);
  goal.addEventListener("change", () => {
    const v = Math.round(+goal.value);
    if (v >= 1 && v <= 1000) setSetting("dailyGoal", v);
    goal.value = String(settings().dailyGoal);
  });
  return h("section", h("h2", "Settings"), h("div.set-list",
    h("label.set-row", h("span", h("b", "Daily goal"), h("span", "Hands you want to practise in a day")), goal),
    choice("stakes", "Your stakes", "The tutor shapes its advice to them. The solver's answers do not change.", [...["NL2", "NL5", "NL10", "NL25", "NL50"].map((x) => [x, x]), ["$1/$2 live", "$1/$2"], ["$2/$5 live", "$2/$5"]]),
    toggle("showEv", "Show values", "What each action is worth in bb (its EV), where the solver has it"),
    toggle("autoNext", "Next hand by itself", "Moves on after a right answer"),
    choice("timer", "Time to decide", "In practice", [[0, "None"], [10, "10 s"], [20, "20 s"], [30, "30 s"]]),
    toggle("askConfidence", "Ask how sure you are", "Shows which wrong ideas you trust most"),
    choice("coach", "Tutor under your answers", "The reasons from the solver always show. This is when Claude adds to them. It uses your Claude allowance.", [["all", "Every hand"], ["mistakes", "Mistakes"], ["ask", "When asked"]]),
    toggle("socratic", "Question first", "The tutor asks you one question before it explains")));
}

/* ---------- data ---------- */

function dataPart() {
  const el = h("section", h("h2", "Your data"));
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
  el.append(now, h("p.soft", "The copy holds your answers, reviews, chats and settings as text. It is for your own records."), h("div", h("button.btn", { type: "button", onclick: copy }, "Copy my data")), out);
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
    h("p", "The charts come from one long training run by self-play, for 2 to 6 players and different stacks. It is an approximation with a few raise sizes."), open,
    h("p", "Common spots are well trained. Rare lines, such as cold 4-bets or unusual stacks, were seen less often, so their percentages are noisy. Read 60% as \"mostly\", not as exactly six in ten. With more than two players no strategy is guaranteed to be unbeatable, even an exact equilibrium."),
    h("p", "Except from the small blind, the solver itself never limps first. When somebody else does, it assumes a loose, passive player. That range is our model, not a measurement."),
    h("h2", "After the flop"), flops,
    h("p", "Turns and rivers beyond that are solved on your device when you ask. Each tree has two players, a few bet sizes and ranges taken from the preflop charts. Real opponents use other sizes and other ranges, and both change the answer."),
    h("p", "Flops outside the list cannot be solved here. Pots with three or more players after the flop cannot either."),
    h("h2", "Rake"),
    h("p", "The solver subtracts rake of 5% of the pot, up to 4 bb. Your site's rake may be higher or lower, which matters most for weak hands in small pots."),
    h("h2", "How answers are graded"),
    h("p", "When the solver has a value for each action, the grade follows how many big blinds you lost compared with the best one. That is so after the flop. Before the flop, a line without values is graded by how often the solver picks your action. Many decisions are close, and two good solutions can mix them differently. An action the solver takes often is never marked wrong."),
    h("h2", "What it does not know"),
    h("p", "It does not know who you play against. A balanced answer limits what a strong opponent can take from you. Against a weak one, straying on purpose earns more. The last lesson shows how. Advice about how low-stakes players tend to play is common opinion among coaches. We found no good measurements for the smallest games."));
}

/* ---------- the screen ---------- */

const link = (pg, id, name, words, d) => h("li", h("button.lesson-row", { type: "button", onclick: () => pg.open(id) }, h("span.no", icon(d)), h("span", h("b", name), h("span.soft", words))));

export function show(el, opt = {}) {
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
      fill(el, id === "hands" && back(), at);
      const m = await import("./handhistory.js");
      if (me === run) leave = m.show(at, { key: id.slice(5), open: (k) => pg.open("hand:" + k), close: () => pg.close() });
      return;
    }
    const data = dataPart();
    const account = h("div");
    const install = h("div");
    import("./account.js").then((m) => me === run && fill(account, m.accountPanel())).catch(() => {});
    import("./install.js").then((m) => me === run && m.installHint && fill(install, m.installHint())).catch(() => {});
    fill(el, h("div.head", h("h1", "More")), h("div.more-cols",
      h("div.stackv.wide",
        h("section.phone-only", h("ul.lessons", h("li", h("button.lesson-row", { type: "button", onclick: () => go("progress") }, h("span.no", icon("progress")), h("span", h("b", "Progress"), h("span.soft", "Your score, habits and costliest mistakes")))))),
        h("section", h("h2", "Your own hands"), h("ul.lessons", link(pg, "hands", "Review my hands", "Paste PokerStars or GGPoker hands and compare them with the solver", HANDS))),
        h("section", h("h2", "Calculators"), h("ul.lessons", TOOLS.map((t) => link(pg, t.id, t.name, t.blurb, t.icon)))),
        h("section", h("h2", "Good to know"), h("ul.lessons", link(pg, "solver", "What the solver is", "Where the answers come from, and their limits", INFO)))),
      h("div.stackv.wide", settingsPart(), account, install, data.el)));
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
