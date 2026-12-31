// The first thing the page runs, before its styles and modules are here. A plain script, in this order:
//   1. The solver starts loading at once, beside everything else (js/engine.js takes it over).
//   2. The modules of the screen the address names are asked for together, not one behind the other (js/loads.js).
//   3. Until the app stands, this looks after the page: what is slow is said, and what does not arrive can be tried again.
//   4. Later it checks that no script came from an older version in the browser's store.
(() => {
  const root = new URL(".", document.baseURI).href;
  const own = (f) => root + f;
  const say = (id, text) => { const e = document.getElementById(id); if (e) e.textContent = text; };

  let kit = null;
  try {
    kit = JSON.parse(document.querySelector('meta[name="pokey-data"]')?.content || "null");
  } catch { /* the plain files are used */ }
  window.pokeyData = kit;

  /* 1. The solver */
  try {
    const w = new Worker(own("js/worker.js"));
    const early = (window.pokeyEarly = { w, mail: [] });
    w.onmessage = (e) => early.mail.push(["message", { data: e.data }]);
    w.onerror = (e) => early.mail.push(["error", { message: e.message }]);
    w.postMessage({ boot: true, wasm: own("data/engine.wasm"), preflop: own("data/preflop.bin"), ...(kit && { kit: { ...kit, engine: own(kit.engine), tables: kit.tables?.map(own) } }), saving: !!navigator.connection?.saveData });
  } catch { /* js/engine.js tries again and says what is wrong */ }

  /* 2. The modules */
  const asked = new Set();
  /** Ask for the modules of a screen. They are only fetched and read, not run. */
  const fetchFor = (screen) => {
    for (const f of window.pokeyLoads?.[screen] || []) {
      if (asked.has(f)) continue;
      asked.add(f);
      document.head.append(Object.assign(document.createElement("link"), { rel: "modulepreload", href: own("js/" + f) }));
    }
  };
  window.pokeyFetch = fetchFor;
  const screen = location.hash.slice(1) || "home";
  fetchFor(screen);

  // The page does not wait for its typefaces: another host has them. Until they are here the device's own are used.
  const fonts = document.getElementById("fonts");
  if (fonts) {
    const sheet = Object.assign(document.createElement("link"), { rel: "stylesheet", href: fonts.href, media: "print" });
    sheet.onload = () => (sheet.media = "all");
    document.head.append(sheet);
  }

  /* 3. Until the app stands */
  const NAMES = { practice: "Practice", study: "Study", learn: "Learn", tutor: "Tutor", progress: "Progress", quickfire: "Quickfire", play: "Play", opening: "Opening hands", more: "More" };
  let failed = false;
  const here = () => (document.readyState !== "loading" ? NAMES[screen] && say("first-name", NAMES[screen]) : 0);
  document.addEventListener("readystatechange", here);
  const slow = setTimeout(() => !failed && say("first-say", "Still loading. The connection is slow, but it goes on."), 6000);
  const wrong = (e) => {
    const t = e.target;
    const file = t !== window && t?.localName === "script";
    // A module that lacks what another one asks for: two versions of the app were mixed.
    // Or one of ours stopped while it was starting, which an old file beside new ones can also cause.
    const mixed = !file && (/export|import|module|Unexpected|SyntaxError/i.test(e.message || "") || !!e.filename?.startsWith(own("js/")));
    if (failed || (!file && !mixed)) return;
    failed = true;
    if (mixed && !again()) return void renew().then(() => location.reload());
    const show = () => {
      const box = document.getElementById("first");
      if (!box) return;
      box.classList.add("failed");
      say("first-say", mixed ? "The app could not start. Your history is safe." : "Part of the app did not arrive. Check your connection. Your history is safe.");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn main";
      b.textContent = "Try again";
      b.onclick = () => window.pokeyRetry(mixed, (text) => say("first-say", text));
      document.getElementById("first-say").after(b);
    };
    document.readyState === "loading" ? document.addEventListener("readystatechange", show, { once: true }) : show();
  };
  addEventListener("error", wrong, true);
  // A style sheet that broke off: the app works without it, so it is only fetched again, a little later each time.
  const tries = new Map();
  addEventListener("error", (e) => {
    const l = e.target;
    if (l?.localName !== "link" || l.rel !== "stylesheet" || !l.href.startsWith(root)) return;
    const n = tries.get(l.href) || 0;
    tries.set(l.href, n + 1);
    if (n < 5) setTimeout(() => l.isConnected && l.replaceWith(l.cloneNode()), 700 * 3 ** n);
  }, true);
  /** The app calls this as soon as its frame is drawn. */
  window.pokeyUp = () => {
    clearTimeout(slow);
    removeEventListener("error", wrong, true);
  };

  /* Trying again, and versions */
  const store = { get(k) { try { return sessionStorage.getItem(k); } catch { return "blocked"; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* not here */ } } };
  /** Has the page already mended itself in the last minutes? Then not a second time, or it would go round and round. */
  const again = () => {
    const at = store.get("pokey-mended");
    if (at === "blocked" || Date.now() - at < 5 * 60000) return true;
    store.set("pokey-mended", Date.now());
    return store.get("pokey-mended") === null;
  };
  // (Not every browser lists the solver's script among what the page has loaded.)
  const worker = own("js/worker.js");
  const loaded = () => [...new Set([worker, ...performance.getEntriesByType("resource").map((r) => r.name.split("#")[0]).filter((u) => /\/(js|css)\/[\w-]+\.(js|css)$/.test(u) && u.startsWith(root))])];
  /** Fetch every script and style again, past the browser's store, which then has the present ones. */
  const renew = () => Promise.race([
    Promise.all([location.href.split("#")[0], ...loaded()].map((u) => fetch(u, { cache: "reload" }).then((r) => r.arrayBuffer()).catch(() => {}))),
    new Promise((r) => setTimeout(r, 15000)), // one that hangs must not hold up the page for good
  ]);
  let passed = ""; // the version pokeyFresh() saw at the host, where it was another one than this page's
  /** Asked before the page loads itself again because of that. It counts as having tried that version: a host whose list never fits its page would have the player do it once more. */
  window.pokeyMended = () => {
    const no = again();
    if (!no && passed) store.set("pokey-tried", kit.set + passed);
    return no;
  };
  window.pokeyRenew = async () => !again() && (await renew(), location.reload(), true);
  /** Load the page again, but only when there is a connection: without one the player would be left with nothing. */
  window.pokeyRetry = async (mixed, tell) => {
    tell?.("Trying again");
    const app = (cache) => fetch(own("js/app.js"), { cache }).then((r) => (r.ok ? r.text() : null)).catch(() => null);
    const now = await app("no-store");
    if (now === null) return void tell?.("There is still no connection. Your history is safe.");
    // An old js/app.js in the browser's store asks for files that the host no longer has. That looks like a broken connection, and loading alone would end there again.
    if (mixed || (await app("force-cache")) !== now) await renew();
    location.reload();
  };

  let newer = ""; // the version at the host, once it is another one than this page
  let looked = 0;
  /** Has a new version taken the place of this page's? Many files lost at once ask once. No answer means no, and so does a page that came back the same after pokeyLoad(). (On our own server sw.js looks after that.) */
  window.pokeyNewer = async () => {
    if (!kit?.set || newer || Date.now() - looked < 500) return !!newer;
    const list = await fetch(own("files.json"), { cache: "no-store", signal: window.AbortSignal?.timeout?.(5000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (list) looked = Date.now();
    if (list?.set && list.set !== kit.set && ![kit.set + list.set, "blocked"].includes(store.get("pokey-tried"))) newer = list.set;
    return !!newer;
  };
  /** Load the page again to get that version. */
  window.pokeyLoad = (tell) => {
    if (newer) store.set("pokey-tried", kit.set + newer);
    return window.pokeyRetry(true, tell);
  };

  /** Resolves to true when a script on this page was an old one from the browser's store. All of them are current afterwards. */
  window.pokeyFresh = async () => {
    const seen = (() => { try { return localStorage.getItem("pokey-files"); } catch { return null; } })();
    if (!kit?.set || seen === kit.set || !window.crypto?.subtle) return false;
    // Only what came out of the store can be old. (Safari tells it by a size of 0, and does not say whether the host was asked.)
    const kept = new Set(performance.getEntriesByType("resource").filter((r) => r.transferSize === 0 || r.encodedBodySize === 0).map((r) => r.name));
    const list = await fetch(own("files.json"), { cache: "no-store" }).then((r) => (r.ok ? r.json() : null));
    if (!list) return false;
    let old = list.set !== kit.set; // the page itself
    if (old) passed = list.set;
    for (const u of loaded().filter((u) => u === worker || kept.has(u))) {
      if (old) break;
      const want = list.files[u.slice(root.length)];
      const b = await fetch(u, { cache: "force-cache" }).then((r) => r.arrayBuffer());
      const is = [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((v) => v.toString(16).padStart(2, "0")).join("").slice(0, 16);
      old = !!want && want !== is;
    }
    if (old) await renew();
    else try { localStorage.setItem("pokey-files", kit.set); } catch { /* it looks again next time */ }
    return old;
  };
})();
