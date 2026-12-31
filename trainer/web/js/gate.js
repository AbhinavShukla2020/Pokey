// The door of a server that asks for an account: signing in, what a new person has to know first, and nothing else.
// Hosted on claude.ai and in the iPhone app there is no door (store.gate()).
import { h, fill } from "./util.js";
import * as store from "./store.js";
import { card, tableTop } from "./table.js";
import { BACK, PAGES, cameBack, finish, held, proved, signedOut, styled } from "./account.js";

/**
 * index.html asks for some of the solver's figures ahead, and at the door they are refused. Safari keeps that refusal and hands it to the page that comes
 * next, which would then do without them. So they are fetched once more, past what the browser kept, and then the page loads.
 */
let going;
const afresh = () => (going ??= Promise.race([
  Promise.all([...document.querySelectorAll("link[rel=preload][as=fetch]")].map((l) => fetch(l.href, { cache: "reload" }).then((r) => r.arrayBuffer()).catch(() => {}))),
  new Promise((r) => setTimeout(r, 5000)), // a slow connection does not hold anybody up for longer
]).then(() => location.reload()));

export async function gate(app) {
  await styled;
  const box = h("div.gt-box");
  const word = h("p.gt-word", { role: "alert", hidden: true });
  const say = (t) => ((word.textContent = t || ""), (word.hidden = !t));
  app.className = "gated";
  fill(app, h("main.gt", { id: "main" },
    h("div.gt-art", { "aria-hidden": "true" }, tableTop(), h("span.cards", card(39), card(32))),
    h("section.gt-side", h("p.gt-brand", h("span.logo", { "aria-hidden": "true" }, h("i"), h("i")), "Pokey"), word, box)));

  const how = cameBack();
  if (how === "proved") proved();
  say(BACK[how]);
  let pending = how === "join" || how === "link" ? await store.server.call("google/pending").catch(() => null) : null;
  if (how && !pending?.kind && (how === "join" || how === "link")) say(BACK.expired);
  let page = how === "proved" ? "delete" : null;
  let shown;
  // Enough of the account panel's own view for its parts to work here.
  const view = { tried: true, update: null, open(p) {
    page = p;
    shown = null;
    draw();
  } };
  function draw() {
    const g = store.gate();
    const st = store.status;
    // In: everything starts afresh with the right person's history.
    if (!g && st.state !== "starting") return void afresh();
    const key = [g, page, pending?.kind, store.server.info?.user?.id].join("|");
    if (!g || key === shown) return;
    shown = key;
    if (g === "away") return void fill(box, h("h1", "No connection"), h("p.soft", "The server cannot be reached right now. Once you have signed in on this device, the app also opens without a connection."),
      h("button.btn.main", { type: "button", onclick: () => location.reload() }, "Try again"));
    if (page) return void fill(box, PAGES[page](view));
    if (g === "in" && pending?.kind) return void fill(box, finish(pending, () => ((pending = null), say(""), draw())));
    if (g === "in") {
      const parts = signedOut(view).filter(Boolean);
      const [title, text] = parts;
      const ended = st.state === "signed-out";
      return void fill(box, ended ? title : h("h1", "Sign in to play"), ended ? text : h("p.soft", "Decide the hand, then see what the solver would do, and why."), parts.slice(2));
    }
    fill(box, held(view));
  }
  store.watch(draw);
  draw();
  box.querySelector("h1,h2")?.setAttribute("tabindex", "-1");
}
