// Signing in, sync status and account settings, as one element for the More screen.
import { h, fill, toast } from "./util.js";
import * as store from "./store.js";

const s = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

const RED = { color: "var(--bad)" };
let ids = 0;
function field(label, name, attrs = {}, hint) {
  const id = `acc-${name}-${++ids}`;
  return h("div", h("label", { for: id }, label), h("input", { id, name, required: true, ...attrs }), hint && h("small.soft", hint));
}
const email = (value) => field("Email", "email", { type: "email", autocomplete: "username", autocapitalize: "none", spellcheck: "false", value });
const oldPassword = (label = "Password") => field(label, "password", { type: "password", autocomplete: "current-password", maxlength: "200" });
const newPassword = (label) => field(label, "next", { type: "password", autocomplete: "new-password", minlength: "10", maxlength: "200" }, "At least 10 characters.");

/** A form that shows its own errors and cannot be sent twice. `send` gets the fields by name. */
function form(send, main, ...kids) {
  const err = h("p.bad", { role: "alert", hidden: true });
  const btn = h(main.danger ? "button.btn" : "button.btn.main", { type: "submit", style: main.danger && RED }, main.text);
  let busy = false;
  const onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = btn.disabled = true;
    btn.textContent = main.busy;
    err.hidden = true;
    try {
      await send(Object.fromEntries(new FormData(e.target)));
    } catch (x) {
      err.textContent = x.message;
      err.hidden = false;
    }
    busy = btn.disabled = false;
    btn.textContent = main.text;
  };
  return h("form.stackv", { onsubmit, method: "post", style: { "max-width": "480px" } }, kids, err, h("div.wrap", btn, main.cancel && h("button.btn", { type: "button", onclick: main.cancel }, "Cancel")));
}

/** The next person must not find the last one's table or chat still open. */
const afresh = () => store.status.stale && location.reload();

function signedOut(view) {
  const info = store.server.info;
  const ended = store.status.state === "signed-out" && store.status.user;
  const canJoin = info.signups !== "closed" && !ended;
  const hands = store.all("sessions").reduce((n, x) => n + (x.hands?.length || 0), 0);
  const some = !ended && ["sessions", "cards", "chats", "meta"].some((k) => store.all(k).length);
  let how = canJoin && !view.tried ? "signup" : "login";
  const body = h("div");
  const tabs = canJoin && h("div.seg", { role: "group", "aria-label": "Account" }, [["signup", "Create account"], ["login", "Sign in"]].map(([k, t]) =>
    h("button", { type: "button", "data-how": k, onclick: () => ((how = k), draw()) }, t)));
  function draw() {
    tabs && [...tabs.children].forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.how === how)));
    const join = how === "signup";
    const keep = h("input", { type: "checkbox", name: "adopt", checked: true, style: { width: "20px", "min-height": "20px", flex: "none" } });
    fill(body, form(async (v) => {
      await store.signIn(how, { email: v.email, password: v.password || v.next, ...(v.invite && { invite: v.invite }) }, { adopt: !some || !!v.adopt });
      afresh();
      toast(join ? "Account created" : "Signed in");
    }, join ? { text: "Create account", busy: "Creating" } : { text: "Sign in", busy: "Signing in" },
    email(ended ? ended.email : undefined),
    join ? newPassword("Password") : oldPassword(),
    join && info.signups === "invite" && field("Invite code", "invite", { autocomplete: "off", autocapitalize: "none" }, "From the person who runs this server."),
    some && h("label", { class: "wrap", style: { "flex-wrap": "nowrap", "min-height": "44px" } }, keep, h("span", `Add what is on this device${hands ? ` (${s(hands, "hand")})` : ""} to the account`)),
    join && h("p.soft", h("small", "There is no way to reset a forgotten password by email, so keep it in your password manager."))));
  }
  draw();
  return [
    h("h2", ended ? "Sign in again" : "Your account"),
    h("p.soft", ended
      ? `Your sign-in as ${ended.email} has ended. Your history is still on this device, and new hands will sync once you are back in.`
      : canJoin ? "Your history is only on this device. With an account it is kept on this server and follows you between phone and computer."
        : "Your history is only on this device. New accounts are closed on this server; sign in if you already have one."),
    tabs, body,
    ended && h("div.wrap", h("button.btn.quiet", { type: "button", onclick: () => view.open("leave") }, "Use another account")),
  ];
}

function account(view) {
  const user = store.status.user;
  const line = h("p", { role: "status" });
  const problem = h("p.warn", { hidden: true });
  const update = () => {
    const { state, pending } = store.status;
    const wait = pending && `${s(pending, "change")} waiting to sync`;
    line.textContent = state === "starting" ? "Connecting to the server." : state === "offline"
      ? `Offline. ${wait ? wait + "." : "Everything so far is on your account."} It will sync when the connection is back.`
      : wait ? wait + "." : "Everything is synced.";
    problem.textContent = store.status.problem;
    problem.hidden = !problem.textContent;
  };
  update();
  view.update = update;
  const now = h("button.btn", { type: "button", onclick: async () => {
    now.disabled = true;
    const left = await store.syncNow();
    now.disabled = false;
    toast(store.status.state === "offline" ? "No connection to the server" : left ? `${s(left, "change")} could not sync` : "Synced");
  } }, "Sync now");
  return [
    h("h2", "Your account"),
    h("div.acc-who", h("span.acc-mark", { "aria-hidden": "true" }, user.email[0]?.toUpperCase()), h("div", h("p", "Signed in as ", h("strong", { style: { "overflow-wrap": "anywhere" } }, user.email)), line, problem)),
    h("div.acc-acts", now, h("button.btn", { type: "button", onclick: () => view.open("leave") }, "Sign out"),
      h("button.btn.quiet", { type: "button", onclick: () => view.open("password") }, "Change password"), h("button.btn.quiet", { type: "button", onclick: () => view.open("delete") }, "Delete account")),
  ];
}

/** Signing out needs no question unless something would be lost. */
function leaving(view) {
  const box = h("div.stackv", h("p.soft", { role: "status" }, "Syncing your last changes."));
  const back = () => view.open(null);
  const go = async (force) => {
    try {
      const r = await store.signOut({ force });
      if (r.ok) return afresh(), toast("Signed out");
      fill(box,
        r.only && h("p", "This removes the history on this device. What reached your account comes back when you sign in to it again. If the server has lost that account, this copy is the only one."),
        r.left > 0 && h("p", `${s(r.left, "change")} ${r.left === 1 ? "has" : "have"} not reached your account. If you sign out now, ${r.left === 1 ? "it is" : "they are"} deleted from this device and lost.`),
        store.status.problem && h("p.warn", store.status.problem),
        h("div.wrap", h("button.btn.main", { type: "button", onclick: back }, r.only ? "Keep it" : "Stay signed in"), h("button.btn", { type: "button", style: RED, onclick: () => go(true) }, r.only ? "Remove it" : `Sign out and lose ${r.left === 1 ? "it" : "them"}`)));
    } catch (e) {
      fill(box, h("p.bad", { role: "alert" }, `You are still signed in. ${e.message}`), h("div.wrap", h("button.btn", { type: "button", onclick: back }, "Back")));
    }
  };
  go(false);
  return [h("h2", "Sign out"), box];
}

const PAGES = {
  leave: leaving,
  password: (view) => [
    h("h2", "Change password"),
    h("p.soft", "Your other devices will be signed out."),
    form(async (v) => {
      await store.changePassword(v.password, v.next);
      view.open(null);
      toast("Password changed");
    }, { text: "Change password", busy: "Changing", cancel: () => view.open(null) },
    h("input", { type: "text", name: "username", autocomplete: "username", value: store.status.user?.email, hidden: true, readonly: true }), oldPassword("Current password"), newPassword("New password")),
  ],
  delete: (view) => [
    h("h2", "Delete account"),
    h("p", "This deletes your account and all of its hands, cards, chats and reports from the server and this device. It cannot be undone."),
    form(async (v) => {
      await store.deleteAccount(v.password);
      afresh();
      toast("Account deleted");
    }, { text: "Delete for good", busy: "Deleting", danger: true, cancel: () => view.open(null) }, oldPassword()),
  ],
};

function elsewhere() {
  const { where, state, server, user } = store.status;
  const title = h("h2", "Where your history is kept");
  if (window.claude) {
    if (state === "starting") return [title, h("p.soft", "Opening your account.")];
    return [title, where === "claude"
      ? h("p", "Your hands, reviews and chats are kept privately with your Claude account. Open this page on any device where you are signed in to Claude and they will be there.")
      : h("p", "This page could not open the storage of your Claude account, so your history is only in this browser for now. Reload the page to try again.")];
  }
  if (state === "starting") return [title, h("p.soft", "Looking for the server.")];
  if (user) return [h("h2", "Your account"), h("p", `Offline, signed in as ${user.email || "you"}. New hands are kept on this device and sync when the server can be reached.`)];
  if (window.pokeyApp && server !== "unreachable") return [title, h("p", "Your hands, reviews and chats are kept in this app on your phone, and your phone's backup includes them. Deleting the app deletes them, so save a copy first.")];
  return [title, h("p", server === "unreachable"
    ? "The server cannot be reached right now, so your history is kept in this browser. You can create an account or sign in once it is back."
    : "This copy of the app runs without a server, so your history is kept in this browser only. Clearing the browser's data deletes it.")];
}

/** In the iPhone app (ios/), the way to its own settings: saving and adding copies, the tutor's key, the server. */
const phone = () => window.pokeyApp && h("div", h("button.btn", { type: "button", onclick: () => window.pokeyApp.open() }, "Phone settings"), h("p.soft", h("small", "Save or add a copy of your history, give the tutor a Claude key, or use your own server.")));

/** An element that keeps itself up to date for as long as it is on the page. */
export function accountPanel() {
  const root = h("section.panel.stackv.acc", { "aria-label": "Account" });
  let page = null;
  let shown;
  let placed = false;
  const view = { tried: false, update: null, open(p) {
    page = p;
    shown = null;
    draw();
    root.querySelector("form input:not([hidden])")?.focus();
  } };
  function draw() {
    placed ||= root.isConnected;
    if (placed && !root.isConnected) return stop();
    const st = store.status;
    const mode = window.claude || !store.server.info ? "elsewhere" : store.server.info.user && st.where === "server" ? "in" : "out";
    // Only a real change of view redraws, so nothing being typed is lost when a sync comes in.
    const key = [mode, st.user?.id, mode === "elsewhere" && [st.where, st.state, st.server], mode === "out" && st.state].join("|");
    if (shown === key) return view.update?.();
    if (shown !== null && shown !== undefined) page = null;
    shown = key;
    view.update = null;
    if (mode === "in") view.tried = true;
    fill(root, mode === "elsewhere" ? elsewhere() : page ? PAGES[page](view) : mode === "in" ? account(view) : signedOut(view), phone());
  }
  const stop = store.watch(draw);
  draw();
  return root;
}
