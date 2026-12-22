// The tutor's memory in the settings: every line it keeps about the player, to change, delete or add to.
import { h, fill, ago, toast } from "./util.js";
import { setSetting } from "./settings.js";
import { add, drop, edit, forgetAll, memory, remembers } from "./tutor-memory.js";
import { dropNote, notes } from "./coach-notes.js";

const HEAD = { likes: "How you like explanations", struggled: "What you found hard", explained: "What it has explained", own: "Your own notes to it" };

export function memoryPart() {
  const box = h("div.tm-memory");
  let open = null; // the line being changed
  let all = false;
  const row = (x) => {
    if (open === x.id) {
      const input = h("input", { type: "text", maxlength: 200, value: x.text, "aria-label": "Change this note" });
      input.value = x.text;
      const done = () => (edit(x.id, input.value), (open = null), draw());
      setTimeout(() => input.focus());
      return h("li", h("form.tm-edit", { onsubmit: (e) => (e.preventDefault(), done()) }, input, h("button.btn.small.main", { type: "submit" }, "Save"), h("button.btn.small.quiet", { type: "button", onclick: () => ((open = null), draw()) }, "Cancel")));
    }
    return h("li", h("span", x.text, " ", h("small.soft", `${ago(x.t)}${x.own && x.kind !== "own" ? ", changed by you" : ""}`)),
      x.edit !== false && h("button.btn.small.quiet", { type: "button", "aria-label": `Edit: ${x.text}`, onclick: () => ((open = x.id), draw()) }, "Edit"),
      h("button.btn.small.quiet", { type: "button", "aria-label": `Delete: ${x.text}`, onclick: () => (x.del ? x.del() : drop(x.id), draw()) }, "Delete"));
  };
  function draw() {
    const m = memory();
    const on = h("input", { type: "checkbox", role: "switch" });
    on.checked = remembers();
    on.addEventListener("change", () => (setSetting("tutorMemory", on.checked), draw()));
    const parts = Object.keys(HEAD).map((k) => [HEAD[k], m.list.filter((x) => x.kind === k).sort((a, b) => b.t - a.t)]);
    parts.splice(2, 0, ["Habits from practice", notes().map((x) => ({ ...x, edit: false, del: () => dropNote(x.id) }))]);
    const any = parts.some(([, l]) => l.length);
    const own = h("input", { type: "text", maxlength: 200, placeholder: "I play 1/2 live on Fridays", "aria-label": "Something the tutor should know" });
    const shown = all ? 99 : 4;
    fill(box,
      h("label.set-row", h("span", h("b", "Remember our talks"), h("span", "Short notes, written by the app on your account. Claude reads them when you ask something.")), on),
      any ? parts.filter(([, l]) => l.length).map(([t, l]) => h("div", h("h4", t), h("ul", l.slice(0, shown).map(row)), l.length > shown && h("button.btn.small.quiet", { type: "button", onclick: () => ((all = true), draw()) }, `Show ${l.length - shown} more`))) : h("p.soft", "Nothing yet. Notes appear once you have talked with the tutor."),
      h("form.tm-edit", { onsubmit: (e) => (e.preventDefault(), own.value.trim() && (add(own.value), draw())) }, own, h("button.btn.small", { type: "submit" }, "Add")),
      m.list.length > 1 && wipe());
  }
  const wipe = () => {
    const b = h("button.btn.small.quiet", { type: "button", onclick: () => (b.dataset.sure ? (forgetAll(), toast("Forgotten"), draw()) : ((b.dataset.sure = 1), (b.textContent = "Tap again to forget everything"))) }, "Forget everything");
    return b;
  };
  draw();
  return box;
}
