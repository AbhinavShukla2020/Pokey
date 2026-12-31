// "Keep all hands on this device": every solved flop, pot, turn and river at once, for playing without a connection. Only where our own server is
// behind the page: its service worker (sw.js) keeps the files and answers the questions asked here. Not on claude.ai, not in the iPhone app.
//   onDevice()     the ids of the solved flops and pots that are here, or null where nobody can say
//   goOn()         a moment after the start: what a new version brought is fetched too, if everything is wanted
//   keepAllRow()   the line in the settings. Hidden where there is no such worker
import { h, fill } from "./util.js";

const worker = () => (globalThis.window?.claude || globalThis.window?.pokeyApp ? null : globalThis.navigator?.serviceWorker?.controller || null);
/** Ask the worker. Null when it does not answer: an older one, or one the browser has stopped. */
function ask(m, ms = 60000) {
  const w = worker();
  if (!w) return Promise.resolve(null);
  return new Promise((done) => {
    const c = new MessageChannel();
    const late = setTimeout(done, ms, null);
    c.port1.onmessage = (e) => (clearTimeout(late), c.port1.close(), done(e.data));
    w.postMessage(m, [c.port2]);
  });
}

export async function onDevice() {
  const s = await ask({ keep: "state" }, 4000);
  return s && new Set(s.kept.map((p) => /^data\/(?:flops|multi)\/(.+)\.bin$/.exec(p)?.[1]).filter(Boolean));
}

let now = null; // {files, bytes, have, on, all, why, need, free}: the same for every view of it
let run = null; // what is under way: {stop}
const views = new Set();
const tell = () => views.forEach((f) => f());
async function look() {
  const s = await ask({ keep: "state" }, 8000);
  if (s) now = { why: now?.why, need: now?.need, free: now?.free, files: s.files, bytes: s.bytes, have: s.have, left: s.todo.length, todo: s.todo, all: s.all };
  tell();
  return s && now;
}

const AT_ONCE = 4;
let busy = Promise.resolve();
const start = () => (run ? busy : (busy = fetchAll().catch(() => (run = null, tell()))));
async function fetchAll() {
  const me = (run = { stop: false });
  const end = async (why) => {
    if (run !== me) return;
    run = null;
    await look();
    if (now) now.why = why;
    tell();
  };
  if (now) now.why = null;
  tell();
  await navigator.storage?.persist?.().catch(() => {}); // so that the browser does not clear it away when room runs short
  if (!(await look())) return end("away");
  const { quota, usage } = (await navigator.storage?.estimate?.().catch(() => null)) || {};
  const need = now.bytes - now.have;
  if (quota !== undefined && quota - usage < need * 1.05) {
    Object.assign(now, { need, free: Math.max(0, quota - usage) });
    return end("room");
  }
  if (me.stop) return end();
  await ask({ keep: "want", on: true });
  const todo = [...now.todo].reverse();
  let why = null;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let x; !why && !me.stop && (x = todo.pop()); ) {
      const r = await ask({ keep: "spot", path: x[0] });
      if (r?.ok) (now.have += x[1]), now.left--, tell();
      else why ||= r?.why || "away";
    }
  }));
  await end(why);
}
async function stop() {
  if (run) run.stop = true;
  await ask({ keep: "want", on: false });
}
async function clear() {
  if (run) run.stop = true;
  await busy; // or a file on its way would come after all
  await ask({ keep: "clear" });
  if (now) now.why = null;
  await look();
}

export async function goOn() {
  if (navigator.connection?.saveData) return;
  const s = await look();
  if (s?.all && s.left) await start();
}

/* The line in the settings */

const mb = (n) => Math.max(1, Math.round(n / 1e6));
function words() {
  const { have, bytes, left, why, need, free } = now;
  const part = `${mb(have)} of ${mb(bytes)} MB`;
  if (run) return `${have ? part : `0 of ${mb(bytes)} MB`}. Leave the app open. You can go on playing.`;
  if (why === "room") return free === undefined ? `This device has no room for more. ${have ? `${part} are here and can be played offline.` : ""}` : `This device has no room for them: ${mb(need)} MB more are needed and the browser gives ${free < 1e6 ? "none" : `${mb(free)} MB`}. Delete something else on the device, then try again.`;
  if (!left) return "All are here. You can play without a connection.";
  if (why === "away") return `The connection broke off. ${have ? `${part} are here.` : "Nothing is here yet."}`;
  if (why === "account") return "Sign in first.";
  if (why === "newer") return "There is a new version of Pokey. Load the page again, then go on.";
  return have >= 5e5 ? `${part} are here. Any other hand needs a connection.` : "Off. A hand you have opened stays here anyway; any other needs a connection.";
}
export function keepAllRow() {
  const el = h("section.ka", { hidden: true }, h("h2", "Without a connection"));
  const say = h("small", { role: "status" });
  const title = h("b");
  const bar = h("progress", { max: 1, value: 0, "aria-label": "Kept on this device" });
  const acts = h("span.ka-acts");
  el.append(h("div.panel.mo-group", h("div.mo-row.mo-wide", h("span", title, say, bar), acts)));
  let shown = "";
  const draw = () => {
    if (!now?.files) return;
    el.hidden = false;
    title.textContent = `Keep all hands on this device for offline play (about ${mb(now.bytes)} MB)`;
    const text = words();
    if (say.textContent !== text) say.textContent = text;
    bar.hidden = !run;
    bar.value = now.have / now.bytes;
    // The buttons change only when what can be done does, so that none goes away under a finger.
    const key = [!!run, !!now.left, now.have > 0, now.why].join();
    if (key === shown) return;
    shown = key;
    const b = (t, f, cls = "") => h("button.btn.small" + cls, { type: "button", onclick: f }, t);
    fill(acts, run ? b("Stop", stop) : [now.left > 0 && b(now.why ? "Try again" : now.have >= 5e5 ? "Keep the rest" : "Keep all", start), now.have > 0 && b("Remove from this device", clear, ".quiet")]);
  };
  views.add(draw);
  draw();
  look();
  // On a first visit the worker takes over a moment after the page is there.
  const later = () => look();
  navigator.serviceWorker?.addEventListener("controllerchange", later);
  return { el, stop() { views.delete(draw); navigator.serviceWorker?.removeEventListener("controllerchange", later); } };
}
