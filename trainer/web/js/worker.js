// Runs the engine off the main thread. Messages: {id, req} in, {id, res | error} out.
let x;
let ready;
let from; // what to load again after a crash
const enc = new TextEncoder();
const dec = new TextDecoder();

const put = (b) => {
  const p = x.alloc(b.length);
  new Uint8Array(x.memory.buffer, p, b.length).set(b);
  return p;
};

/**
 * Rounds of a turn or river that can be done before it is worth measuring again. The distance falls about with the square of the rounds or a little
 * faster (nine turns and thirty rivers); the last two measurements tell. Three quarters of the way are taken blindly, less the `step` that is measured after it. Counts rounds, never seconds: the same spot
 * ends after the same rounds on every device.
 */
function unmeasured(was, now, target, step) {
  if (!now.iters) return 0;
  const pow = was?.iters ? Math.min(2.5, Math.max(2, Math.log(was.exploit / now.exploit) / Math.log(now.iters / was.iters) || 2)) : 2;
  return Math.max(0, Math.floor(0.75 * now.iters * ((now.exploit / target) ** (1 / pow) - 1)) - step);
}

function call(req) {
  if (typeof req.board === "string" && req.board.replace(/[\s,]/g, "").length > 10) throw new Error("a board has at most five cards");
  const b = enc.encode(JSON.stringify(req));
  const p = put(b);
  const r = BigInt.asUintN(64, x.call(p, b.length));
  x.free(p, b.length);
  const q = Number(r >> 32n);
  const n = Number(r & 0xffffffffn);
  const s = dec.decode(new Uint8Array(x.memory.buffer, q, n));
  x.free(q, n);
  const v = JSON.parse(s);
  if (v.error) throw new Error(v.error);
  return v;
}

let code; // the engine's bytes, handed on to helpers

/* ----- getting the files -----
   `m.kit`, if the page has one, names the files made by trainer/pack.mjs: {engine, tables: [charts at 100 bb, the rest], first}. Their
   names change with what is in them, so a copy kept here is never out of date and is never fetched twice, whatever the host says
   about keeping files. Without a kit the plain engine.wasm and preflop.bin are loaded, as from our own server and in the iPhone app. */

const KEPT = "pokey-data";
let got = {}; // address -> bytes so far, for the player who waits
let told = 0;
function tell(u, n) {
  got[u] = n;
  if (performance.now() - told < 150) return;
  told = performance.now();
  postMessage({ id: 0, coming: Object.values(got).reduce((a, b) => a + b, 0) });
}
const lost = (u) => `The ${/engine/.test(u) ? "solver" : "charts"} could not be fetched. Check your connection.`;
async function bytesOf(r, u) {
  if (r.ok === false) throw Object.assign(new Error(lost(u)), { gone: true });
  if (!r.body?.getReader) return new Uint8Array(await r.arrayBuffer());
  const parts = [];
  let n = 0;
  for (const from = r.body.getReader(); ; ) {
    const { done, value } = await from.read();
    if (done) break;
    parts.push(value);
    tell(u, (n += value.length));
  }
  const out = new Uint8Array(n);
  n = 0;
  for (const p of parts) out.set(p, n), (n += p.length);
  return out;
}
const pause = (ms) => new Promise((k) => setTimeout(k, ms));
/** The browser's cache, or null: a page in a frame may not even be allowed to look at it, and one that never answers is no help. */
const shelf = async () => {
  try {
    return await Promise.race([caches.open(KEPT), pause(3000)]) || null;
  } catch {
    return null;
  }
};
/** Is this the file its name promises (`engine-<start of its sum>.wasm`)? A name without a sum promises nothing. */
const sound = async (b, u) => {
  const want = /-([0-9a-f]{12})\.\w+$/.exec(u)?.[1];
  return !want || ["", want].includes((await hex(b)).slice(0, 12));
};
/** One file; a second try for a connection that broke. `keep`: hold on to it for the next visit. */
async function get(u, { keep, ...how } = {}) {
  const box = keep ? await shelf() : null;
  const had = await box?.match(u).then((r) => r?.arrayBuffer()).catch(() => null);
  if (had) {
    const b = new Uint8Array(had);
    if (await sound(b, u)) return b;
  }
  // A file that arrived short or as something else (the sign-in page of a hotel's network) must never be kept: it would stay for good.
  const ask = (how) => fetch(u, how).then((r) => bytesOf(r, u)).then(async (b) => { if (await sound(b, u)) return b; throw 0; }).catch((e) => { throw e.gone ? e : new Error(lost(u)); });
  const b = await ask(how).catch((e) => { if (e.gone || how.signal?.aborted) throw e; return pause(700).then(() => ask({ ...how, cache: "reload" })); });
  if (box) box.put(u, new Response(b)).catch(() => {}); // no room, or not allowed: it is fetched again next time
  return b;
}
/** Files of earlier versions go. */
async function tidy(names) {
  const box = await caches.open(KEPT);
  for (const k of await box.keys()) if (!names.includes(k.url)) await box.delete(k);
}

/* ----- the charts as plain tables -----
   Some hosts hand out no file of raw bytes, so there the charts are JSON that anybody can read (written by trainer/plain.mjs, which says
   what is in it). The first line has the head, then every line is one chart. What comes out is preflop.bin to the last byte. */

/** The place of a hand such as "AKs" in a chart of preflop.bin. */
const handAt = (h) => {
  const [a, b] = [...h].map((c) => "23456789TJQKA".indexOf(c));
  return h[2] === "o" ? b * 13 + a : a * 13 + b;
};
/** {version, list}: every entry as preflop.bin has it. One line is read at a time, because all of them at once need much memory. */
function tables(b) {
  const text = dec.decode(b);
  let at = text.indexOf("\n");
  const head = JSON.parse(text.slice(0, at) + "]}");
  const places = head.hands.map(handAt);
  const all = places.map((_, i) => i);
  const list = [];
  for (;;) {
    const to = text.indexOf("\n", at + 1);
    if (to < 0) break;
    const { spot, hands = all, round, rows } = JSON.parse(text.slice(at + 1, text[to - 1] === "," ? to - 1 : to));
    at = to;
    const na = rows.length + 1;
    const raw = new Uint8Array(10 + na * 169);
    const key = spot.reduce((k, v, i) => k * 2 ** head.spot[i][1] + v, 1);
    const see = new DataView(raw.buffer);
    see.setUint32(0, key % 4294967296, true);
    see.setUint32(4, Math.floor(key / 4294967296), true);
    raw[8] = na;
    raw[9] = 169;
    hands.forEach((h, i) => {
      const k = 10 + places[h];
      let left = 255 - round[i];
      for (let a = 1; a < na; a++) left -= raw[k + a * 169] = rows[a - 1][i];
      raw[k] = left; // the lowest byte counts: that is exact for any sum
    });
    list.push({ raw, size: raw.length, key });
  }
  if (list.length !== head.count) throw new Error("the charts are not whole");
  return { version: head.version.charCodeAt(0), list };
}
/** The entries of preflop.bin itself; null for a file that is not of this kind, which the engine then judges as a whole. */
function plainEntries(b) {
  const see = new DataView(b.buffer, b.byteOffset, b.length);
  const list = [];
  let o = 12;
  if (b.length < 12) return null;
  for (let n = see.getUint32(8, true); n; n--) {
    if (o + 10 > b.length) return null;
    const size = 10 + b[o + 8] * b[o + 9];
    list.push({ raw: b.subarray(o, o + size), size, at100: (b[o] & 3) === 2 });
    o += size;
  }
  return o === b.length ? list : null;
}
/** A file of these entries. `version` is the last letter of its first eight. `room(bytes)` gives the place to write to. */
function file(version, list, room = (n) => new Uint8Array(n)) {
  const out = room(12 + list.reduce((a, e) => a + e.size, 0));
  const see = new DataView(out.buffer, out.byteOffset, out.length);
  out.set(enc.encode("POKEYBP"));
  out[7] = version;
  see.setUint32(8, list.length, true);
  let o = 12;
  for (const e of list) out.set(e.raw, o), (o += e.size);
  return out;
}
/** Parts put together as preflop.bin has them (trainer/pack.mjs checks with this that they are the same). */
const build = (parts) => file(parts[0].version, parts.flatMap((p) => p.list).sort((x, y) => x.key - y.key));

/* The engine turns a file into tables, and while it does it needs room for both. A phone may give it too little for the whole file twice,
   so it gets the entries in pieces, each of which is gone before the next one comes. An engine without `load_more` takes one piece. */
const PIECE = 256 * 1024;
function* pieces(list) {
  let from = 0;
  let size = 0;
  for (let i = 0; i < list.length; i++) {
    if (size > PIECE && x.load_more) yield list.slice(from, i), (from = i), (size = 0);
    size += list[i].size;
  }
  yield list.slice(from);
}
/** Put a piece into the engine's own memory, let it read it, and take it away. */
function give(how, make) {
  let p = 0;
  const n = make((n) => ((p = x.alloc(n)), new Uint8Array(x.memory.buffer, p, n))).length;
  const ok = x[how](p, n);
  x.free(p, n);
  if (!ok) throw new Error(REFUSED);
}
/** All of these entries, in place of what the engine has. Without a pause, since a question in between would get wrong answers. */
function feed(version, list) {
  let how = "load";
  for (const some of pieces(list)) give(how, (room) => file(version, some, room)), (how = "load_more");
}
const hex = async (b) => (self.crypto?.subtle ? [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((v) => v.toString(16).padStart(2, "0")).join("") : "");

/* ----- starting ----- */

const alone100 = (r) => (r.stacks ? r.stacks.every((s) => s === 100) : (r.stack ?? 100) === 100);
const NO_CHARTS = /^(equity|names|solve|solveTo|more|node|exploit|why|locked|multi\w*)$/;
const REFUSED = "the preflop strategy could not be read";
let up; // {engine, first, all()}: promises of what this start has loaded

/** While the first hand solved ahead is fetched, the engine and the charts wait for it, for it needs neither: on a slow line they would share it. What is less than half here is let go of and begun again after it. The page says when that is over (beforeCharts in drills.js), and after 20 seconds it is in any case. */
let held = null; // {over, go}
const flying = new Set(); // what is on its way: {u, half: bytes, stop}
async function patient(u, half) {
  for (;;) {
    await held?.over;
    const me = { u, half, stop: new AbortController() };
    flying.add(me);
    got[u] = 0;
    try {
      return await get(u, { keep: true, signal: me.stop.signal });
    } catch (e) {
      if (!me.stop.signal.aborted) throw e;
    } finally {
      flying.delete(me);
    }
  }
}
function hold(on) {
  if (!on) return held?.go(), void (held = null);
  if (held) return;
  const me = (held = {});
  for (const f of flying) if ((got[f.u] || 0) < f.half) f.stop.abort();
  me.over = new Promise((go) => (me.go = go));
  setTimeout(() => held === me && hold(false), 20000);
}

/** Starts what the page needs: the engine, then the charts, which are of no use before it. Resolves when questions at 100 bb can be answered. */
function boot(m) {
  const kit = m.kit?.tables && m.preflop ? m.kit : null;
  const engine = (async () => {
    const bytes = m.bytes || (code = await (m.kit?.engine ? patient(m.kit.engine, 540e3) : get(m.wasm)));
    x = (await WebAssembly.instantiate(bytes, { env: { now_ms: () => performance.now() } })).instance.exports;
  })();
  const me = (up = { engine, first: engine, all: () => me.first });
  if (!m.preflop) return engine;
  const plain = async () => {
    let b = await get(m.preflop);
    await engine;
    for (let again = false; ; again = true) {
      const list = plainEntries(b);
      try {
        return list ? feed(b[7], m.cramped ? list.filter((e) => e.at100) : list) : give("load", (room) => { const r = room(b.length); r.set(b); return r; });
      } catch (e) {
        if (again || e.message !== REFUSED) throw e;
      }
      b = await get(m.preflop, { cache: "reload" }); // an old copy of it beside a new engine, or the other way round
    }
  };
  // Out of memory: the engine is lost with it, so it starts again and keeps to the charts for 100 bb.
  const cramped = (e) => {
    if (e instanceof WebAssembly.RuntimeError && up === me && !m.cramped) (ready = boot((from = { ...m, cramped: true }))).catch(() => {});
    throw e;
  };
  const TIGHT = "This device has too little memory for the charts of other stacks. Those for 100 bb work.";
  if (!kit) {
    me.first = plain().catch(cramped);
    if (m.cramped) me.all = () => me.first.then(() => Promise.reject(new Error(TIGHT)));
    return me.first;
  }
  const part = (i) => (i ? get(kit.tables[i], { keep: true }) : patient(kit.tables[i], 1450e3)).then(tables);
  let whole;
  let one = engine.catch(() => {}).then(() => part(0));
  me.first = Promise.all([one, engine]).then(([a]) => {
    feed(a.version, a.list);
    if (x.load_more) one = null; // not needed any more
  }).catch(cramped);
  /** The other stack sizes: with the first question that needs them, or when it is quiet. */
  me.all = () => m.cramped ? me.first.then(() => Promise.reject(new Error(TIGHT))) : (whole ??= (async () => {
    await me.first;
    if (up !== me) return up.all();
    const b = await part(1);
    if (up !== me) return up.all();
    if (!x.load_more) return feed(b.version, [...(await one).list, ...b.list]);
    // Questions at 100 bb may come in between: nothing that is added here changes their answers.
    for (const some of pieces(b.list)) {
      if (up !== me) return up.all();
      give("load_more", (room) => file(b.version, some, room));
      await pause(0);
    }
  })().catch((e) => ((whole = null), cramped(e))));
  me.first.then(() => setTimeout(() => up === me && !m.saving && !m.cramped && me.all().then(() => tidy([kit.engine, ...kit.tables])).catch(() => {}), 2500), () => {});
  return me.first;
}

/* ----- a flop or turn shared between workers -----
   Every helper is this same script holding the same spot, and does some of the next cards. They only send
   each other messages, because shared memory needs page headers that the hosted page cannot set. */

const [CARDS, OWN, BEGIN, WORK, ADD, END, ADVANCE, PART, TAKE, GIVE, COPY, NOTES, RESUME] = Array(13).keys();
/** One step of the engine's `share`; takes and gives bytes holding floats. */
function share(op, a = 0, b = 0, data) {
  const p = data ? put(new Uint8Array(data)) : 0;
  const r = BigInt.asUintN(64, x.share(op, a, b, p, data ? data.byteLength : 0));
  if (data) x.free(p, data.byteLength);
  if (!r) throw new Error("the solver lost its place");
  const q = Number(r >> 32n);
  const n = Number(r & 0xffffffffn);
  const out = n ? new Uint8Array(x.memory.buffer, q, n).slice().buffer : null;
  x.free(q, n);
  return out;
}

/** What a helper does for the worker that started it. */
function help({ op, a, b, data }) {
  const t0 = performance.now();
  const out = share(op, a, b, data);
  return { out, ms: performance.now() - t0 };
}

let crew; // helpers, kept for the next flop
let alone = false; // set once they have failed
/** Turns are shared on computers only: every helper takes memory of its own, and a phone has little. The answer is the same, digit for digit. */
/** An iPad calls itself a Mac, and only the page can tell (`tablet`). */
const phone = () => !!from?.tablet || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
const SHARED_MB = 300; // a turn bigger than this is solved here alone: at the end all of it is here, beside the helpers' parts
/** Enough helpers for this device, leaving some of it to the page. */
const wanted = () => Math.min(6, Math.ceil((navigator.hardwareConcurrency || 2) * 0.6)) - 1;

function recruit() {
  const w = new Worker(self.location.href);
  const wait = [];
  const h = {
    /** Messages are answered in the order they were sent. */
    ask: (m) => new Promise((res, rej) => {
      if (h.broken) return rej(h.broken);
      wait.push({ res, rej });
      w.postMessage(m);
    }),
    end: () => w.terminate(),
  };
  w.onmessage = ({ data: m }) => {
    const p = wait.shift();
    m.error ? p?.rej(new Error(m.error)) : p?.res(m.res);
  };
  w.onerror = (e) => {
    h.broken = new Error(e.message || "a helper stopped");
    wait.splice(0).forEach((p) => p.rej(h.broken));
  };
  h.up = h.ask({ boot: true, bytes: code });
  return h;
}

/* A phone freezes the whole page, workers too, while another app is in front, and then lets it go on. That time must not
   count against a solve or a helper: the solve would end on the spot, far from done. So only time that was lived through
   is counted, in steps too short to hide a pause. */
const STEP = 5000; // longer than one step of any solver, also on a slow phone
function stopwatch() {
  let spent = 0;
  let last = performance.now();
  return () => {
    const now = performance.now();
    spent += Math.min(now - last, STEP);
    last = now;
    return spent;
  };
}
/** Give `p` this long, not counting time spent frozen: every tick is worth a second, however late it comes. */
const within = (p, ms) => new Promise((res, rej) => {
  let left = ms;
  let t;
  const tick = () => {
    if (left <= 0) return rej(new Error("a helper took too long"));
    t = setTimeout(tick, Math.min(left, 1000));
    left -= 1000;
  };
  tick();
  p.then(res, rej).finally(() => clearTimeout(t));
});

/** Solve the flop or turn that has just been set up here together with helpers, for at most `maxMs` on the stopwatch. `each(result)` is told how it is
    going and may throw to end it. Throws `{lost: true}` if a helper fails; the spot is then half done. */
async function together(q, target, spentMs, maxMs, each) {
  const lost = (e) => Object.assign(e, { lost: true });
  const safe = (p, ms = 20000) => within(p, ms).catch((e) => { throw lost(e); });
  try {
    crew ||= Array.from({ length: wanted() }, recruit);
  } catch (e) {
    throw lost(e); // a page can also be forbidden to start them
  }
  await safe(Promise.all(crew.map((h) => h.up)), 4000);
  await safe(Promise.all(crew.map((h) => h.ask({ id: 1, req: { ...q, op: "solve" } }))));
  const turn = q.board.length > 6;
  const n = new Float32Array(share(CARDS))[0];
  const all = [null, ...crew]; // this worker comes first
  const of = Array.from({ length: n }, (_, c) => c % all.length); // who has which card
  await safe(Promise.all(crew.map((h, k) => Promise.all(of.map((o, c) => h.ask({ help: { op: OWN, a: c, b: +(o === k + 1) } }))))));
  of.forEach((o, c) => share(OWN, c, +(o === 0)));
  let spent = all.map(() => 0);
  let told = performance.now();
  /** Once through for both players; with `check` = 1 nothing is learned, only measured (turns). */
  const round = async (check) => {
    for (const p of [0, 1]) {
      const reach = share(BEGIN, p, check);
      const parts = crew.map((h) => h.ask({ help: { op: PART, a: p, b: check, data: reach } }));
      parts.forEach((x) => x.catch(() => {})); // this worker's own share below may fail first, and then nobody waits for these
      const t0 = performance.now();
      share(WORK, p, check);
      spent[0] += performance.now() - t0;
      for (const [k, r] of (await safe(Promise.all(parts))).entries()) {
        share(ADD, p, check, r.out);
        spent[k + 1] += r.ms;
      }
      share(END, p, check);
    }
  };
  const step = 8;
  let last = { exploit: 1, iters: 0 };
  let due = step; // the round after which a turn is measured next, the same as for one worker alone
  for (let i = 1; ; i++) {
    await round(0);
    share(ADVANCE);
    const moved = crew.map((h) => h.ask({ help: { op: ADVANCE } }));
    moved.forEach((m) => m.catch(() => {})); // a failure shows with the next request
    const now = performance.now();
    const over = spentMs() > maxMs;
    if (turn ? i === due || over : now - told > 400 || i % 8 === 0 || over) {
      told = now;
      await safe(Promise.all(moved));
      if (turn) await round(1);
      const r = call({ op: "more", iters: 0 });
      each(r);
      if (r.exploit <= target || over) {
        // A solved turn can be asked about its rivers, so all of them come back here.
        if (turn) for (const [c, k] of of.entries()) if (k) share(GIVE, c, 0, (await safe(all[k].ask({ help: { op: TAKE, a: c } }))).out);
        return r;
      }
      due = i + unmeasured(last, r, target, step) + step;
      last = r;
    } else if (turn && i % step === 0) each({ ...last, iters: i });
    // Processors differ in speed and get busy with other things: give everyone what they can manage.
    if ([2, 5, 10].includes(i) || i % 20 === 0) {
      const have = all.map((_, k) => of.filter((o) => o === k).length);
      const speed = have.map((c, k) => (c ? c / Math.max(spent[k], 0.1) : 0));
      const sum = speed.reduce((a, b) => a + b);
      const fair = speed.map((s) => Math.max(1, Math.round((n * s) / sum)));
      const slow = Math.max(...have.map((c, k) => c / speed[k]));
      if (slow > 1.1 * Math.max(...fair.map((c, k) => c / speed[k]))) {
        for (let c = 0; c < n; c++) {
          const a = of[c];
          if (have[a] <= fair[a]) continue;
          const b = have.findIndex((x, k) => x < fair[k]);
          if (b < 0) break;
          const data = a ? (await safe(all[a].ask({ help: { op: TAKE, a: c } }))).out : share(TAKE, c);
          if (b) await safe(all[b].ask({ help: { op: GIVE, a: c, data } }));
          else share(GIVE, c, 0, data);
          of[c] = b;
          have[a]--;
          have[b]++;
        }
      }
      spent = all.map(() => 0);
    }
  }
}

/* ----- a long solve that outlives the page -----
   A phone ends a page whenever it wants its memory, and that must not cost half an hour. So a flop solved by this worker alone is written down every
   few minutes and goes on from there, bit for bit as if nothing had happened (`taken_up_again...` in bot/src/live.rs). It goes straight from the
   engine's memory into a file of the page's own (OPFS): through IndexedDB the same took the page 900 MB more. Two files take turns, and the head of a file is written
   last, so a page that ends in the middle still has the one before. flop-job.js throws them away when the solve is over.
   A file: 1024 bytes of JSON {id, of, iters, ms, at, sizes}, then the flop and every turn card. */

const EVERY = 180000; // of time lived through, between two copies: one is as large as the solve, a few hundred MB
const FIRST = 45000;
const HEAD = 1024;
let hurry = false; // the page is about to be put away
const digits = (b) => { let [h, k] = [7, 11]; for (const v of b) (h = (Math.imul(h, 31) + v) | 0), (k = (Math.imul(k, 1000003) ^ v) | 0); return `${b.length}.${h}.${k}`; };
function notebook(id, q) {
  // Another engine may lay its numbers out in another way, and another question has another answer.
  const of = digits(code || []) + "|" + digits(enc.encode(JSON.stringify(q)));
  const open = async (n) => (await (await navigator.storage.getDirectory()).getFileHandle("pokey-flop-going-" + n, { create: true })).createSyncAccessHandle();
  const headOf = async (h) => {
    try {
      const b = new Uint8Array(HEAD);
      h.read(b, { at: 0 });
      const v = JSON.parse(dec.decode(b).replace(/[\0 ]+$/, ""));
      return v.sizes.reduce((x, y) => x + y, HEAD) === (await h.getSize()) ? v : null;
    } catch {
      return null;
    }
  };
  let next = 0; // the file that may be written over
  const use = async (n, fn) => {
    const h = await open(n);
    try {
      return await fn(h);
    } finally {
      await h.close();
    }
  };
  return {
    /** Takes up what is written down for this very question; gives {iters, ms} or null. The spot has just been set up. */
    async read() {
      const heads = [await use(0, headOf), await use(1, headOf)].map((v) => (v?.id === id && v.of === of ? v : null));
      const best = heads[0] && !(heads[1]?.iters > heads[0].iters) ? 0 : heads[1] ? 1 : -1;
      if (best < 0) return null;
      const v = heads[best];
      next = 1 - best;
      await use(best, (h) => {
        let at = HEAD;
        for (const [i, n] of v.sizes.entries()) {
          const p = x.alloc(n);
          h.read(new Uint8Array(x.memory.buffer, p, n), { at });
          const r = BigInt.asUintN(64, i ? x.share(GIVE, i - 1, 0, p, n) : x.share(RESUME, v.iters, 0, p, n));
          x.free(p, n);
          if (!r) throw new Error("the notes do not fit");
          x.free(Number(r >> 32n), Number(r & 0xffffffffn));
          at += n;
        }
      });
      return { iters: v.iters, ms: v.ms };
    },
    async write(iters, ms) {
      const cards = new Float32Array(share(CARDS))[0];
      await use(next, async (h) => {
        await h.truncate(0);
        let at = HEAD;
        const sizes = [];
        for (let c = -1; c < cards; c++) {
          const r = BigInt.asUintN(64, c < 0 ? x.share(NOTES, 0, 0, 0, 0) : x.share(COPY, c, 0, 0, 0));
          const [q, n] = [Number(r >> 32n), Number(r & 0xffffffffn)];
          const put = h.write(new Uint8Array(x.memory.buffer, q, n), { at });
          x.free(q, n);
          if (!r || put !== n) throw new Error("no room");
          sizes.push(n);
          at += n;
        }
        await h.flush();
        h.write(enc.encode(JSON.stringify({ id, of, iters, ms, at: Date.now(), sizes }).padEnd(HEAD)), { at: 0 });
        await h.flush();
      }).catch(async (e) => {
        await use(next, (h) => h.truncate(0)).catch(() => {}); // what is half written only takes room
        throw e;
      });
      next = 1 - next;
      await use(next, (h) => h.truncate(0)).catch(() => {});
    },
  };
}
/** Makes room for a solve in one piece, or fails before anything is begun (`reserve` in engine/src/lib.rs). */
function reserve(mb) {
  if (!x.reserve(Math.ceil(mb * 1.05e6) + 16e6)) throw new Error("not enough memory");
}

let stopped = 0;
onmessage = async ({ data: m }) => {
  if (m.boot) {
    from = m;
    ready = boot(m);
    ready.then(() => postMessage({ id: 0, res: true }), (e) => postMessage({ id: 0, error: String(e.message || e) }));
    return;
  }
  if (m.hold !== undefined) return hold(m.hold);
  if (m.hurry) {
    hurry = true;
    return;
  }
  if (m.stop) {
    stopped = m.stop;
    return;
  }
  try {
    // A start that failed (say, on a bad connection) is tried again for each new question.
    // Sums and solves need no chart, and most questions about charts only the first part of them.
    const enough = () => (m.help || !from.preflop || NO_CHARTS.test(m.req.op) ? up.engine : m.req.op === "preflop" && alone100(m.req) ? up.first : up.first.then(() => up.all()));
    const was = up;
    await enough().catch(async () => {
      // Without the engine or its first charts it starts afresh; when only the rest is missing, that alone is fetched again.
      if (up === was && !(await was.first.then(() => true, () => false)) && up === was) (ready = boot(from)).catch(() => {});
      return enough();
    });
    if (m.help) {
      const res = help(m.help);
      return postMessage({ res }, res.out ? [res.out] : []);
    }
    if (m.req.op === "solveTo") {
      // Solve in slices so progress can be shown and a newer request can take over.
      // `alone`: by this worker only, in as little memory as it takes; `id`: written down under this name, and taken up again if it was left half done.
      const { target = 0.006, maxMs = 20000, maxIters = Infinity, alone: single = false, id: name, ...q } = m.req;
      const lived = stopwatch();
      let before = 0; // what was lived through on earlier pages
      const spent = () => before + lived();
      const info = call({ ...q, op: "solve" });
      const book = single && name ? notebook(name, q) : null;
      let r = { exploit: 1, iters: 0 };
      let saved = 0; // the time up to which it is written down; null when this browser does not keep it
      let due = FIRST;
      const tell = (r) => postMessage({ id: m.id, progress: { ...r, ms: spent(), target, ...(book && { saved }) } });
      if (single) {
        reserve(info.mb);
        const had = await book?.read().catch(() => (call({ ...q, op: "solve" }), null)); // what cannot be read is begun again
        if (had) {
          before = saved = had.ms;
          due = saved + EVERY;
          r = { ...r, ...call({ op: "more", iters: 0 }) };
          tell(r);
        }
      }
      const shared = !single && (q.board.length === 6 || (q.board.length === 8 && !phone() && info.mb <= SHARED_MB));
      if (shared && !alone && typeof Worker === "function" && wanted() > 0) {
        try {
          r = await together(q, target, spent, maxMs, (r) => {
            tell(r);
            if (stopped >= m.id) throw new Error("stopped");
          });
          return postMessage({ id: m.id, res: { ...info, ...r } });
        } catch (e) {
          if (!e.lost) throw e;
          // Go on without helpers, from the start.
          alone = true;
          crew?.forEach((h) => h.end());
          crew = null;
          call({ ...q, op: "solve" });
        }
      }
      const step = q.board.length > 8 ? 40 : 8;
      // Flop iterations can be cut anywhere, which keeps slices short on slow phones.
      const ms = q.board.length > 6 ? 1e7 : 400;
      const breathe = async (r) => {
        tell(r);
        await new Promise((k) => setTimeout(k));
        if (stopped >= m.id) throw new Error("stopped");
        if (book && r.exploit > target && spent() > (hurry ? saved + 10000 : due)) {
          const now = spent();
          due = now + EVERY;
          saved = await book.write(r.iters, now).then(() => now, () => saved || null);
          tell(r);
        }
        hurry = false;
      };
      let was;
      while (r.exploit > target && spent() < maxMs && r.iters < maxIters) {
        // To measure how far it is costs as much as two rounds or more, so while the goal is surely not reached yet nothing is measured.
        for (let n = q.board.length > 6 ? unmeasured(was, r, target, step) : 0; n > 0 && spent() < maxMs; n -= step) {
          await breathe({ ...r, ...call({ op: "more", iters: Math.min(n, step), blind: true }) });
        }
        was = r;
        r = call({ op: "more", iters: step, ms });
        await breathe(r);
      }
      postMessage({ id: m.id, res: { ...info, ...r } });
    } else postMessage({ id: m.id, res: call(m.req) });
  } catch (e) {
    // A crash leaves the engine unusable, so start a new one for the next question.
    const crash = e instanceof WebAssembly.RuntimeError;
    if (crash) (ready = boot(from)).catch(() => {});
    postMessage({ id: m.id, error: crash ? "The solver could not handle that spot." : String(e.message || e) });
  }
};
