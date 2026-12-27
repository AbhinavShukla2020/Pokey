// The door of a server that asks for an account: signing in, what a new person has to know first, and nothing else.
// Hosted on claude.ai and in the iPhone app there is no door (store.gate()).
import { h, fill } from "./util.js";
import * as store from "./store.js";
import { card, tableTop } from "./table.js";
import { BACK, PAGES, agreeBox, cameBack, form, googleButton, held, noticeText, proved, signedOut, styled } from "./account.js";

const field = (label, attrs) => {
  const id = "gate-" + attrs.name;
  return h("div", h("label", { for: id }, label), h("input", { id, required: true, ...attrs }));
};

/** The second half of signing in with Google for the first time. */
function finish(p, back) {
  const again = h("p", h("button.btn.quiet", { type: "button", onclick: back }, "Use another way to sign in"));
  if (p.kind === "link") return [
    h("h1", "You already have an account"),
    h("p.soft", h("strong", p.email), " has an account here with a password. Enter that password once, and from then on Google signs you in to it."),
    form((v) => store.signIn("google/link", { password: v.password }), { text: "Continue", busy: "Checking" },
      h("input", { type: "text", name: "username", autocomplete: "username", value: p.email, hidden: true, readonly: true }),
      field("Password", { name: "password", type: "password", autocomplete: "current-password", maxlength: "200" })),
    h("p.soft", h("small", "If you never made an account here, somebody else used your address. Ask the person who runs this site.")), again,
  ];
  return [
    h("h1", "One thing before you start"),
    h("p.soft", "You are joining as ", h("strong", p.email), "."),
    form((v) => store.signIn("google/join", { accept: !!v.accept, ...(v.invite && { invite: v.invite }) }), { text: "Create my account", busy: "Creating" },
      p.invite && field("Invite code, from the person who runs this site", { name: "invite", autocomplete: "off", autocapitalize: "none" }),
      h("h2", "Who can see what you do here"), noticeText(), agreeBox()),
    again,
  ];
}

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
    if (!g && st.state !== "starting") return void location.reload();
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
