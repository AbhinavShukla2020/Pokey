// What the Tutor screen offers before the first question, besides tutor-screen.js: the plan, quizzes and a look back.
import { h } from "./util.js";
import { icon } from "./app.js";
import { quizTopics, startQuiz } from "./tutor-quiz.js";
import { lastRun, openReview } from "./tutor-review.js";
import { latest, startLesson, weakest } from "./tutor-lesson.js";
import { planPart } from "./tutor-plan-view.js";
import { topic } from "./tutor-topics.js";
import { SURE, onlySure } from "./trust.js";

/** Sections of the Tutor screen before the first question. `use(chat)` opens a chat there. */
export function front({ off }) {
  const run = lastRun();
  const weak = weakest(latest());
  const sure = (t) => !onlySure() || t.drills.some((id) => SURE.has(id));
  const some = ["turn-barrel", "cbet", "facing-cbet", "bb-defence", "river-call", "limpers"].filter((id) => sure(topic(id))); // the others wait under "Another idea"
  const pick = h("select", { "aria-label": "Another idea to be quizzed on", onchange: (e) => e.target.value && startQuiz(e.target.value) },
    h("option", { value: "" }, "Another idea"), quizTopics().filter((t) => !some.includes(t.id)).map((t) => h("option", { value: t.id }, cap(t.name))));
  return [
    planPart({ off }),
    h("section.tm-quizzes", h("h3", "Quiz me"), h("p.soft", "Real spots to answer in the chat, graded by the solver. They get harder as you get them right."),
      h("div.wrap", h("button.chip-btn", { type: "button", onclick: () => startQuiz("mix") }, "What I miss most"), quizTopics().filter((t) => some.includes(t.id)).map((t) => h("button.chip-btn", { type: "button", onclick: () => startQuiz(t.id) }, cap(t.name))), pick)),
    (run || weak) && h("section", h("h3", "Look back"), h("ul.tf-rows", weak && h("li", h("button.tf-row", { type: "button", onclick: startLesson },
      h("span.tf-mark", icon("learn") || icon("review")), h("span", h("b", "A short lesson from your last mistakes"), h("span.soft", `${cap(weak.topic.name)}: your own hands, what to change, and one to try`)))), run && h("li", h("button.tf-row", { type: "button", onclick: () => openReview(run.list, { title: run.title }) },
      h("span.tf-mark", icon("review")), h("span", h("b", `The costliest decisions of your last run`), h("span.soft", run.words)))))),
  ];
}
const cap = (t) => t[0].toUpperCase() + t.slice(1);
