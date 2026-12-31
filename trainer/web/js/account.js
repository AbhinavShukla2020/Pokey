// Signing in, sync status and account settings, as one element for the More screen. The locked door (gate.js) uses its forms as well.
import { h, fill, toast } from "./util.js";
import * as store from "./store.js";

/** The styles of everything about accounts; the page itself does not list them. */
export const styled = new Promise((done) => document.head.append(h("link", { rel: "stylesheet", href: new URL("../css/gate.css", import.meta.url).href, onload: done, onerror: done })));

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
export function form(send, main, ...kids) {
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

/* Who can see what: one text, shown before an account is made and for good in the account's settings. It has to stay true. */

const SEEN = [
  "Your practice hands: what you chose, how it was graded, and your results. Hands already on this device, or brought here from another place, count too if you add them.",
  "The spots you study or save, and the hands you enter from real games.",
  "Everything you write to the tutor, and what it answers.",
  "The challenges you play with friends, and the daily challenge.",
  "Your name and email address, and when you last used the site.",
];
export const noticeText = () => h("div.stackv.nt-who",
  h("p", "The person who runs this site can see what you do in Pokey:"),
  h("ul", SEEN.map((x) => h("li", x))),
  h("p", "They cannot see your password. What you ask the tutor also goes to Anthropic, whose AI, Claude, answers it."),
  h("p", h("b", "Other players here"), " see your name, or the part of your email before the @ if you have none, so that they can challenge you. In a challenge both of you get the same ten hands. When you have both finished, each sees what the other answered in those ten. The daily challenge has the same ten hands for everybody: once you have played it, the others who have played it see what you answered, and you see theirs. They see nothing else of yours: no other hands, no chats, no progress."),
  h("p", "You can take a copy of your data or delete your account at any time, in More under Account and data. Safety copies of the site may still hold what you deleted for some weeks; they are only for repairing the site."));
export const agreeBox = () => h("label.nt-agree", h("input", { type: "checkbox", name: "accept", required: true }), h("span", "I understand that the person who runs this site can see this, and I agree."));

/** Google's own mark in its own colours, as their rules for the button ask. */
function mark() {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 48 48");
  s.setAttribute("aria-hidden", "true");
  for (const [c, d] of [
    ["#EA4335", "M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"],
    ["#4285F4", "M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"],
    ["#FBBC05", "M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"],
    ["#34A853", "M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"],
  ]) {
    const p = document.createElementNS(s.namespaceURI, "path");
    p.setAttribute("fill", c);
    p.setAttribute("d", d);
    s.append(p);
  }
  return s;
}
/** In the iPhone app only where the site has the way in for it (IPHONE_SIGNIN, server/README.md). */
const byGoogle = (info) => info.google && (!window.pokeyApp || !!info.googleApp);
/** `before` runs just before the page leaves for Google. */
export function googleButton({ prove = false, before, text = "Continue with Google" } = {}) {
  const err = h("p.bad", { role: "alert", hidden: true });
  const b = h("button.btn.gg", { type: "button", onclick: async () => {
    b.disabled = true;
    err.hidden = true;
    try {
      before?.();
      await store.toGoogle(prove);
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
      b.disabled = false;
    }
  } }, mark(), h("span", text));
  addEventListener("pageshow", (e) => e.persisted && (b.disabled = false)); // back from Google by the back button
  return h("div.stackv", b, err);
}

/** What the way back from Google says, by the word in the address. */
export const BACK = {
  cancelled: "You left Google before finishing. Nothing was changed.",
  failed: "Google sign-in did not work this time. Please try again.",
  expired: "That took too long, or was started in another browser. Please try again.",
  busy: "Too many tries. Wait a few minutes and try again.",
  unverified: "Google has not confirmed that this email address is yours, so it cannot be used here.",
  full: "This site has as many accounts as it can hold. Ask the person who runs it.",
  closed: "There is no account for that Google address, and new accounts are closed to it. Ask the person who runs this site.",
  taken: "That email address already belongs to another Google account here. Ask the person who runs this site.",
  other: "That was a different Google account from the one you are signed in with. Nothing was changed.",
};
/** Read the word once and take it out of the address. */
export function cameBack() {
  const how = new URLSearchParams(location.search).get("signin");
  if (how !== null) history.replaceState(null, "", location.pathname + location.hash);
  return how;
}
const PROVED = "pokey-proved";
export const proved = () => { try { sessionStorage.setItem(PROVED, Date.now()); } catch { /* it is asked again */ } };
const isProved = () => { try { return Date.now() - sessionStorage.getItem(PROVED) < 9 * 60e3; } catch { return false; } };

/** The next person must not find the last one's table or chat still open. */
const afresh = () => store.status.stale && location.reload();

/** `view.tried`: offer signing in before a new account. */
export function signedOut(view) {
  const info = store.server.info;
  const ended = store.status.state === "signed-out" && store.status.user;
  const canJoin = /^(open|invite)$/.test(info.signups) && !ended;
  const hands = store.all("sessions").reduce((n, x) => n + (x.hands?.length || 0), 0);
  const some = !ended && ["sessions", "cards", "chats", "meta"].some((k) => store.all(k).length);
  let how = canJoin && !view.tried ? "signup" : "login";
  const body = h("div");
  const tabs = canJoin && h("div.seg", { role: "group", "aria-label": "Account" }, [["signup", "Create account"], ["login", "Sign in"]].map(([k, t]) =>
    h("button", { type: "button", "data-how": k, onclick: () => ((how = k), draw()) }, t)));
  const keep = h("input", { type: "checkbox", name: "adopt", checked: true });
  function draw() {
    tabs && [...tabs.children].forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.how === how)));
    const join = how === "signup";
    fill(body, form(async (v) => {
      await store.signIn(how, { email: v.email, password: v.password || v.next, ...(v.invite && { invite: v.invite }), ...(v.accept && { accept: true }) }, { adopt: !some || keep.checked });
      afresh();
      toast(join ? "Account created" : "Signed in");
    }, join ? { text: "Create account", busy: "Creating" } : { text: "Sign in", busy: "Signing in" },
    email(ended ? ended.email : undefined),
    join ? newPassword("Password") : oldPassword(),
    join && info.signups === "invite" && field("Invite code", "invite", { autocomplete: "off", autocapitalize: "none" }, "From the person who runs this server."),
    join && h("p.soft", h("small", "There is no way to reset a forgotten password by email, so keep it in your password manager.")),
    join && info.notice && [h("h3", "Who can see what you do here"), noticeText(), agreeBox()]));
  }
  draw();
  return [
    h("h2", ended ? "Sign in again" : "Your account"),
    h("p.soft", ended
      ? `Your sign-in as ${ended.email} has ended. Your history is still on this device, and new hands will sync once you are back in.`
      : canJoin ? "Your history is only on this device. With an account it is kept on this server and follows you between phone and computer."
        : info.signups === "list" ? "Your history is only on this device. Sign in to keep it on this server." : "Your history is only on this device. New accounts are closed on this server; sign in if you already have one."),
    some && h("label.nt-agree", keep, h("span", `Add what is on this device${hands ? ` (${s(hands, "hand")})` : ""} to the account`)),
    byGoogle(info) && [googleButton({ before: () => store.adoptLater(!some || keep.checked) }), h("p.nt-or", h("span", "or with email"))],
    tabs, body,
    byGoogle(info) && info.signups === "list" && !ended && h("p.soft", h("small", "New accounts are made with Google. The email form is for people who already have a password here.")),
    ended && h("div.wrap", h("button.btn.quiet", { type: "button", onclick: () => view.open("leave") }, "Use another account")),
  ];
}

function account(view) {
  const user = store.status.user;
  const me = store.server.info.user;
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
    h("div.acc-who", h("span.acc-mark", { "aria-hidden": "true" }, user.email[0]?.toUpperCase()), h("div", h("p", "Signed in as ", h("strong", { style: { "overflow-wrap": "anywhere" } }, user.email), me.google && " with Google"), line, problem)),
    h("div.acc-acts", now, h("button.btn", { type: "button", onclick: () => view.open("leave") }, "Sign out"),
      me.password !== false && h("button.btn.quiet", { type: "button", onclick: () => view.open("password") }, "Change password"), others(), takeAway(), h("button.btn.quiet", { type: "button", onclick: () => view.open("delete") }, "Delete account")),
    store.server.info.notice && h("div.nt-stand", h("h3", "Who can see what you do here"), noticeText(), me.accepted && h("p.soft", h("small", `You agreed to this on ${new Date(me.accepted).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`))),
  ];
}
/** For a phone that was lost or lent. */
const others = () => {
  const b = h("button.btn.quiet", { type: "button", onclick: async () => {
    b.disabled = true;
    try {
      await store.signOutOthers();
      toast("Your other devices are signed out");
    } catch (e) {
      toast(e.message);
    }
    b.disabled = false;
  } }, "Sign out my other devices");
  return b;
};
/** Everything the server holds about this person, as one file. The iPhone app has no downloads; Phone settings saves a copy there. */
export const takeAway = () => !window.pokeyApp && h("a.btn.quiet", { href: "api/export", download: "pokey-my-data.json" }, "Download my data");

/* The door and the iPhone app's More screen both end a first sign-in with Google here. */
const plain = (label, attrs) => {
  const id = "gate-" + attrs.name;
  return h("div", h("label", { for: id }, label), h("input", { id, required: true, ...attrs }));
};

/** The second half of signing in with Google for the first time. */
export function finish(p, back) {
  const again = h("p", h("button.btn.quiet", { type: "button", onclick: back }, "Use another way to sign in"));
  if (p.kind === "link") return [
    h("h1", "You already have an account"),
    h("p.soft", h("strong", p.email), " has an account here with a password. Enter that password once, and from then on Google signs you in to it."),
    form((v) => store.signIn("google/link", { password: v.password }), { text: "Continue", busy: "Checking" },
      h("input", { type: "text", name: "username", autocomplete: "username", value: p.email, hidden: true, readonly: true }),
      plain("Password", { name: "password", type: "password", autocomplete: "current-password", maxlength: "200" })),
    h("p.soft", h("small", "If you never made an account here, somebody else used your address. Ask the person who runs this site.")), again,
  ];
  return [
    h("h1", "One thing before you start"),
    h("p.soft", "You are joining as ", h("strong", p.email), "."),
    form((v) => store.signIn("google/join", { accept: !!v.accept, ...(v.invite && { invite: v.invite }) }), { text: "Create my account", busy: "Creating" },
      p.invite && plain("Invite code, from the person who runs this site", { name: "invite", autocomplete: "off", autocapitalize: "none" }),
      h("h2", "Who can see what you do here"), noticeText(), agreeBox()),
    again,
  ];
}

/** The iPhone app has no door: what is left to do stands on the More screen. */
let pending = null;
export const pend = (p) => (pending = p);

/** The server waits: for a yes to the notice, or because access was switched off. */
export function held(view) {
  const me = store.server.info.user;
  const foot = h("div.acc-acts", takeAway(), h("button.btn.quiet", { type: "button", onclick: () => view.open("delete") }, "Delete my account"),
    h("button.btn.quiet", { type: "button", onclick: async () => {
      try {
        await store.signOut({ force: true });
        location.reload();
      } catch (e) {
        toast(e.message);
      }
    } }, "Sign out"));
  if (me.wait === "off") return [h("h2", "Your access has been switched off"), h("p", `The person who runs this site has switched off access for ${me.email}. Ask them if you think that is a mistake. You can still take your data with you or delete your account.`), foot];
  return [h("h2", "Who can see what you do here"), noticeText(),
    form(async () => {
      await store.agree();
      toast("Thank you. You are in.");
    }, { text: "Continue", busy: "Opening your account" }, agreeBox()), foot];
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

export const PAGES = {
  google: (view) => (pending ? finish(pending, () => ((pending = null), view.open(null))) : signedOut(view)),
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
    h("p", "This deletes your account and all of its hands, cards, chats and reports from the server and this device. It cannot be undone. Safety copies of the site may hold it for some weeks more."),
    store.server.info.user?.wait !== "off" && h("p.soft", h("small", "If you used the tutor today, or have a limit of your own for it, a scrambled fingerprint of your address stays with that number, so that a new account does not start afresh.")),
    store.server.info.user?.wait === "off" && h("p.soft", "Because your access is switched off, a scrambled fingerprint of your address stays, so that a new account does not switch it on again."),
    store.server.info.user?.password === false && !isProved() ? [h("p", "Confirm with Google that it is you. You come back here to delete the account."), byGoogle(store.server.info) ? googleButton({ prove: true, text: "Confirm with Google" }) : h("p.soft", "Do this in a browser: this site has no Google sign-in for the app."), h("div.wrap", h("button.btn", { type: "button", onclick: () => view.open(null) }, "Cancel"))]
      : form(async (v) => {
      await store.deleteAccount(v.password);
      afresh();
      toast("Account deleted");
    }, { text: "Delete for good", busy: "Deleting", danger: true, cancel: () => view.open(null) }, store.server.info.user?.password === false ? null : oldPassword()),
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
const phone = () => window.pokeyApp && h("div", h("button.btn", { type: "button", onclick: () => window.pokeyApp.open() }, "Phone settings"), h("p.soft", h("small", "Save or add a copy of your history, a daily reminder, the address of your Pokey site, and a Claude key for the tutor.")));

/** An element that keeps itself up to date for as long as it is on the page. */
export function accountPanel({ page: first = null } = {}) {
  const root = h("section.panel.stackv.acc", { "aria-label": "Account" });
  let page = first;
  let shown;
  let last;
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
    const mode = window.claude || !store.server.info ? "elsewhere" : store.server.info.user?.wait ? "held" : store.server.info.user && st.where === "server" ? "in" : "out";
    // Only a real change of view redraws, so nothing being typed is lost when a sync comes in.
    const key = [mode, st.user?.id, mode === "elsewhere" && [st.where, st.state, st.server], mode === "out" && st.state].join("|");
    if (shown === key) return view.update?.();
    if (shown && last !== "elsewhere") page = null; // before the server has answered nothing was chosen yet
    last = mode;
    shown = key;
    view.update = null;
    if (mode === "in") view.tried = true;
    fill(root, mode === "elsewhere" ? elsewhere() : page ? PAGES[page](view) : mode === "held" ? held(view) : mode === "in" ? account(view) : signedOut(view), phone());
  }
  const stop = store.watch(draw);
  draw();
  return root;
}
