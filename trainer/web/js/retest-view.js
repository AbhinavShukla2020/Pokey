// What re-tests have shown, drawn: the section in Progress and the top of the summary after one. The figures are from retest.js.
import { h } from "./util.js";
import { go } from "./app.js";
import * as store from "./store.js";
import { flatten } from "./leaks.js";
import { focusesOf } from "./tutor-plan.js";
import { LEAST, SPOTS, resultsOf, saysOf, slowSay } from "./retest.js";

const DATE = { day: "numeric", month: "short" };
const date = (t) => new Date(t).toLocaleDateString("en-GB", DATE);
const many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const lower = (t) => t[0].toLowerCase() + t.slice(1);

/** How often it went wrong then and now, as two bars on one scale. */
function bars(r) {
  const row = (name, x, cls) => h("div.gt-bar", h("span", name), h("span.track", { "aria-hidden": "true" }, h("i", { class: cls, style: { width: `${(100 * x.o) / Math.max(1, x.n)}%` } })), h("b.num", `${x.o} of ${x.n}`));
  return h("div.gt-bars", row("Before", r.before, "was"), row("Now", r.now, "now"), h("p.soft", "Mistakes, out of the times you could make this one"));
}
const sureOf = () => h("details.gt-how", h("summary", "How this is worked out"),
  h("p", `A re-test is ${SPOTS} spots of the kind you were working on, mostly ones where the old habit is a clear mistake. In a few of them the old habit is right, so doing the opposite every time does not pass. Spots of the same kind from the week before it count too.`),
  h("p", "Before means your answers up to the day it became your focus, or your first 30 chances to go wrong if there were fewer."),
  h("p", "The cost compares like with like: what you lost on these spots, against what they would have cost at your old rate of mistakes. The old rate is an estimate from your earlier answers."),
  h("p", "It only says better when both have fallen by more than luck explains and the cost has at least halved. Before the flop there are no prices, so all mistakes in those spots are counted, and they must have fallen by at least three in ten. Checked on simulated players who had not changed at all, it still said better to about one in a hundred within six weeks. It says nothing about other spots."));

const STATE = { better: "Better", ready: "Re-test ready", again: "Not clear yet", training: "In training" };
/** How far it is to the next re-test, as a bar. */
const way = (w) => !w.due.held && w.due.need > 0 && h("div.gt-bars", h("div.gt-bar", h("span", "Spots"), h("span.track", { "aria-hidden": "true" }, h("i.now", { style: { width: `${(100 * w.due.met) / w.due.need}%` } })), h("b.num", `${w.due.met} of ${w.due.need}`)));
/** When the next re-test comes, or what stands in for it. */
const wait = (w) => {
  if (w.due.shut) return "These spots are not graded any more: our solutions are too rough there. So there is no re-test.";
  if (w.due.held) return "Practice leaves these spots out for now, because the answers there are rougher. With Every kind of spot on in Settings, a re-test can come.";
  const more = w.due.need - w.due.met;
  const need = [more > 0 && many(more, "more spot") + " of this kind", w.due.days > 0 && many(w.due.days, "day")].filter(Boolean).join(" and ");
  return [`${w.last ? "The next re-test" : "A re-test"} comes after ${need}.`, slowSay(w.id)].filter(Boolean).join(" ");
};
function row(w) {
  const r = w.last;
  const say = r && saysOf(r);
  return h("li.gt-row", { class: `gt-${w.state}` },
    h("div.gt-top", h("h3", w.title), h("span.gt-state", STATE[w.state])),
    r && bars(r),
    !r && w.state === "training" && way(w),
    r ? h("p", h("b", `${say.sure} `), say.cost, say.other && ` ${say.other}`) : w.rarer && h("p", h("b", "In your daily spots it has become rarer. "), w.rarer.text),
    w.state === "better" ? h("p.soft", `Re-test on ${date(r.t)}.${w.still ? " It has shown up again since, so it is back among the things to work on." : " Answers from before no longer count against you here."}`)
      : w.state === "ready" ? h("div.wrap", h("button.btn.main", { type: "button", onclick: () => go("practice", { mode: "retest", focus: w.id }) }, "Take the re-test"), h("span.soft", `${SPOTS} spots, about six minutes`))
      : h("p.soft", wait(w)));
}
/** When the re-test of the focus of the week comes, for its card, or false. id: the finding behind it. */
export function whenLine(works, id) {
  const w = (works || []).find((x) => x.id === id && x.state === "training" && !x.due.held);
  return !!w && h("p.soft", slowSay(id) ? wait(w) : `${wait(w)} It shows whether the work is paying off.`);
}
/** What has got better, in one line for the top of Progress, or false: shown by a re-test, else by the daily spots alone (gains() in tutor-plan.js, as strict). */
export function wonLine(works) {
  const won = (works || []).filter((w) => w.state === "better" && !w.still).sort((a, b) => b.last.t - a.last.t);
  const rarer = (works || []).filter((w) => w.state !== "better" && w.rarer && !w.still).sort((a, b) => b.rarer.z - a.rarer.z)[0];
  if (!won.length && rarer) return h("p", h("b", "One thing did get better: "), `${lower(rarer.title)}. ${rarer.rarer.text}`);
  // A leak that is no longer named would otherwise vanish without a word. That it does not show is a fact, that it has gone is not.
  const quiet = (works || []).find((w) => w.state !== "better" && !w.rarer && !w.named);
  if (!won.length && quiet) return h("p", h("b", "No longer stands out: "), `${lower(quiet.title)}. That can be luck, so it is not proof that it has gone. ${quiet.state === "ready" ? "Its re-test is ready and will tell." : quiet.due.held || quiet.due.shut ? "More of these spots will tell." : "Its re-test will tell."}`);
  return won.length > 0 && h("p", h("b", "Better, shown by a re-test: "), `${lower(won[0].title)}${won.length > 1 ? `, and ${won.length - 1} more` : ""}.`);
}
/** The section in Progress, or false while nothing has been a focus. works: tutor-plan.js. next: the week's focus, {id, title}. */
export function worksView(works, next) {
  if (!works?.some((w) => w.state !== "training" || w.rarer)) return false;
  const rank = { ready: 0, better: 1, again: 2, training: 3 };
  const list = [...works].sort((a, b) => rank[a.state] - rank[b.state] || b.at - a.at);
  const won = list.filter((w) => w.state === "better");
  const ready = list.find((w) => w.state === "ready");
  const say = won.length ? `${won.length === 1 ? "One weakness has" : `${won.length} weaknesses have`} got better, and a re-test has shown it.` : "Nothing is proven yet. A habit takes weeks to go, and a re-test shows when it has.";
  const then = ready ? "take the re-test that is ready" : next ? `go on with this week's focus, ${lower(next.title)}` : "";
  const [few, more] = [list.slice(0, 3), list.slice(3)];
  return h("section.gt", h("h2", "Is the work paying off?"), h("p.gt-say", say, then && ` Next: ${then}.`),
    h("ul.gt-list", few.map(row)), more.length > 0 && h("details", h("summary", `${more.length} more`), h("ul.gt-list", more.map(row))), sureOf());
}

/** A weakness that is or was a focus, from the stored plan: {id, title, at} or null. */
export const focusOn = (id) => focusesOf(store.get("meta", "plan")?.plan).find((x) => x.id === id) || null;
/** The result of a re-test that has just ended, for the top of its summary. */
export function testView(id) {
  const sessions = store.all("sessions");
  const f = focusOn(id);
  const r = f && resultsOf(f, flatten(sessions), sessions).at(-1);
  if (!r || Date.now() - r.t > 864e5) {
    const last = sessions.filter((s) => s.mode === "retest" && s.focus === id).sort((a, b) => b.start - a.start)[0];
    // One with enough answers counts as taken (takenOf), so it is not on offer again at once.
    const taken = last?.hands?.length >= LEAST;
    return h("div.panel.gt-end", h("h2", "Too few spots for a result"), h("p", taken ? "Too few of these hands could show this habit, so we cannot say whether it has gone. The next re-test comes in about a week." : "The re-test stays on offer. It takes a few minutes in one go."));
  }
  const say = saysOf(r);
  return h("div.panel.gt-end", h("h2", r.better ? "It has got better" : "Not clear yet"), h("p", f.title), bars(r), h("p", h("b", `${say.sure} `), say.cost, say.other && ` ${say.other}`),
    h("p.soft", r.better ? "Keep an eye on it: your ordinary spots go on counting." : slowSay(id) || "Go on with these spots in your daily session. The next re-test comes in about a week."));
}
