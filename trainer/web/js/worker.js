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
   `m.kit`, if the page has one, names the files made by trainer/pack.mjs: {engine, charts: [first part, the rest], bytes, sum}. Their
   names change with what is in them, so a copy kept here is never out of date and is never fetched twice, whatever the host says
   about keeping files. Without a kit, or in a browser that cannot unpack, the plain engine.wasm and preflop.bin are loaded. */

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
/** One file; a second try for a connection that broke. `keep`: hold on to it for the next visit. */
async function get(u, { keep, ...how } = {}) {
  const box = keep && typeof caches === "object" ? await caches.open(KEPT).catch(() => null) : null;
  const had = await box?.match(u).catch(() => null);
  if (had) return new Uint8Array(await had.arrayBuffer());
  const ask = (how) => fetch(u, how).then((r) => bytesOf(r, u)).catch((e) => { throw e.gone ? e : new Error(lost(u)); });
  const b = await ask(how).catch((e) => { if (e.gone) throw e; return pause(700).then(() => ask({ ...how, cache: "reload" })); });
  if (box) box.put(u, new Response(b)).catch(() => {}); // no room, or not allowed: it is fetched again next time
  return b;
}
/** Files of earlier versions go. */
async function tidy(names) {
  const box = await caches.open(KEPT);
  for (const k of await box.keys()) if (!names.includes(k.url)) await box.delete(k);
}

/* ----- the charts, packed -----
   A part holds some of the entries of preflop.bin (bot/src/blueprint.rs): version, count, then the number of actions of each, the keys
   (six bytes, lowest first, each byte in a run of its own), every column but the first, and 255 minus each hand's sum, from which the
   first column follows. Hands go pairs, offsuit, suited. All of it deflated. What comes out is preflop.bin to the last byte. */

const ORDER = (() => {
  const [pairs, off, suited] = [[], [], []];
  for (let hi = 0; hi < 13; hi++) {
    pairs.push(hi * 14);
    for (let lo = 0; lo < hi; lo++) off.push(lo * 13 + hi), suited.push(hi * 13 + lo);
  }
  return Uint8Array.from([...pairs, ...off, ...suited]);
})();
const canUnpack = () => {
  try {
    return !!new DecompressionStream("deflate-raw");
  } catch {
    return false; // Safari before 16.4, Chrome before 103, Firefox before 113
  }
};
const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());

/** The entries of one unpacked part: where each one's numbers are. */
function entries(b) {
  const n = new DataView(b.buffer, b.byteOffset).getUint32(1, true);
  const acts = b.subarray(5, 5 + n);
  const key = (i) => { let k = 0; for (let j = 5; j >= 0; j--) k = k * 256 + b[5 + n * (j + 1) + i]; return k; };
  let at = 5 + n * 7;
  const list = Array.from(acts, (na, i) => {
    const e = { b, na, key: key(i), at, sums: 0 };
    at += (na - 1) * 169;
    return e;
  });
  for (const e of list) (e.sums = at), (at += 169);
  if (at !== b.length) throw new Error("the charts are damaged");
  return list;
}
/** Parts put together as preflop.bin has them. `room(bytes)` gives the place to write to. */
function build(parts, room = (n) => new Uint8Array(n)) {
  const list = parts.flatMap(entries).sort((x, y) => x.key - y.key);
  const out = room(12 + list.reduce((a, e) => a + 10 + e.na * 169, 0));
  const see = new DataView(out.buffer, out.byteOffset);
  out.set(enc.encode("POKEYBP"));
  out[7] = parts[0][0];
  see.setUint32(8, list.length, true);
  let o = 12;
  for (const { b, na, key, at, sums } of list) {
    see.setUint32(o, key % 4294967296, true);
    see.setUint32(o + 4, Math.floor(key / 4294967296), true);
    out[o + 8] = na;
    out[o + 9] = 169;
    o += 10;
    for (let i = 0; i < 169; i++) {
      const k = ORDER[i];
      let left = 255 - b[sums + i];
      for (let a = 1; a < na; a++) left -= out[o + a * 169 + k] = b[at + (a - 1) * 169 + i];
      out[o + k] = left; // the lowest byte counts: that is exact for any sum
    }
    o += na * 169;
  }
  return out;
}
const hex = async (b) => (self.crypto?.subtle ? [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((v) => v.toString(16).padStart(2, "0")).join("") : "");

/* ----- starting ----- */

const alone100 = (r) => (r.stacks ? r.stacks.every((s) => s === 100) : (r.stack ?? 100) === 100);
const NO_CHARTS = /^(equity|names|solve|solveTo|more|node|exploit|multi\w*)$/;
const REFUSED = "the preflop strategy could not be read";
let up; // {engine, first, all()}: promises of what this start has loaded

/** Starts everything that can be started at once. Resolves when questions at 100 bb can be answered. */
function boot(m) {
  const kit = m.kit?.charts && m.preflop && canUnpack() ? m.kit : null;
  const engine = (async () => {
    const bytes = m.bytes || (code = await get(m.kit?.engine || m.wasm, { keep: !!m.kit }));
    x = (await WebAssembly.instantiate(bytes, { env: { now_ms: () => performance.now() } })).instance.exports;
  })();
  const me = (up = { engine, first: engine, all: () => me.first });
  if (!m.preflop) return engine;
  /** Give the engine what `write(room)` puts together, straight into its own memory and without leaving a copy there. */
  const hand = (make) => {
    let p = 0;
    const n = make((n) => ((p = x.alloc(n)), new Uint8Array(x.memory.buffer, p, n))).length;
    return { ok: x.load(p, n), n, copy: () => new Uint8Array(x.memory.buffer, p, n).slice(), free: () => x.free(p, n) };
  };
  const plain = async () => {
    let b = await get(m.preflop);
    await engine;
    for (let again = false; ; again = true) {
      const h = hand((room) => { const r = room(b.length); r.set(b); return r; });
      h.free();
      if (h.ok) return;
      if (again) throw new Error(REFUSED);
      b = await get(m.preflop, { cache: "reload" }); // an old copy of it beside a new engine, or the other way round
    }
  };
  if (!kit) {
    me.first = plain();
    return me.first;
  }
  const part = (i) => get(kit.charts[i], { keep: true }).then(inflate);
  let whole;
  /** Packed files that are missing or damaged: the plain one has the same numbers. Not when there is no connection. */
  const instead = (e) => {
    if (/fetch/.test(e.message) && !e.gone) throw e;
    return (whole = plain());
  };
  const one = part(0);
  me.first = Promise.all([one, engine]).then(([a]) => {
    const h = hand((room) => build([a], room));
    h.free();
    if (!h.ok) throw new Error(REFUSED);
  }).catch(instead);
  /** The other stack sizes: with the first question that needs them, or when it is quiet. */
  me.all = () => (whole ??= (async () => {
    await me.first;
    if (up !== me) return up.all();
    try {
      const [a, b] = await Promise.all([one, part(1)]);
      const h = hand((room) => build([a, b], room));
      const same = h.n === kit.bytes && [kit.sum, ""].includes(await hex(h.copy()));
      h.free();
      if (!h.ok || !same) throw new Error(REFUSED);
    } catch (e) {
      if (/fetch/.test(e.message) && !e.gone) throw e;
      await plain();
    }
  })().catch((e) => ((whole = null), Promise.reject(e))));
  me.first.then(() => setTimeout(() => up === me && !m.saving && me.all().then(() => tidy([kit.engine, ...kit.charts])).catch(() => {}), 2500), () => {});
  return me.first;
}

/* ----- a flop shared between workers -----
   Every helper is this same script holding the same spot, and does some of the turn cards. They only send
   each other messages, because shared memory needs page headers that the hosted page cannot set. */

const [CARDS, OWN, BEGIN, WORK, ADD, END, ADVANCE, PART, TAKE, GIVE] = Array(10).keys();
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

/** Solve the flop that has just been set up here together with helpers, for at most `maxMs` on the stopwatch. `each(result)` is told how it is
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
  const n = new Float32Array(share(CARDS))[0];
  const all = [null, ...crew]; // this worker comes first
  const of = Array.from({ length: n }, (_, c) => c % all.length); // who has which card
  await safe(Promise.all(crew.map((h, k) => Promise.all(of.map((o, c) => h.ask({ help: { op: OWN, a: c, b: +(o === k + 1) } }))))));
  of.forEach((o, c) => share(OWN, c, +(o === 0)));
  let spent = all.map(() => 0);
  let told = performance.now();
  for (let i = 1; ; i++) {
    for (const p of [0, 1]) {
      const reach = share(BEGIN, p);
      const parts = crew.map((h) => h.ask({ help: { op: PART, a: p, data: reach } }));
      const t0 = performance.now();
      share(WORK, p);
      spent[0] += performance.now() - t0;
      for (const [k, r] of (await safe(Promise.all(parts))).entries()) {
        share(ADD, p, 0, r.out);
        spent[k + 1] += r.ms;
      }
      share(END, p);
    }
    share(ADVANCE);
    const moved = crew.map((h) => h.ask({ help: { op: ADVANCE } }));
    moved.forEach((m) => m.catch(() => {})); // a failure shows with the next request
    const now = performance.now();
    const over = spentMs() > maxMs;
    if (now - told > 400 || i % 8 === 0 || over) {
      told = now;
      const r = call({ op: "more", iters: 0 });
      await safe(Promise.all(moved));
      each(r);
      if (r.exploit <= target || over) return r;
    }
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

let stopped = 0;
onmessage = async ({ data: m }) => {
  if (m.boot) {
    from = m;
    ready = boot(m);
    ready.then(() => postMessage({ id: 0, res: true }), (e) => postMessage({ id: 0, error: String(e.message || e) }));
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
      const { target = 0.006, maxMs = 20000, ...q } = m.req;
      const spent = stopwatch();
      const info = call({ ...q, op: "solve" });
      let r = { exploit: 1, iters: 0 };
      const tell = (r) => postMessage({ id: m.id, progress: { ...r, ms: spent(), target } });
      if (q.board.length === 6 && !alone && typeof Worker === "function" && wanted() > 0) {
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
      while (r.exploit > target && spent() < maxMs) {
        r = call({ op: "more", iters: step, ms });
        tell(r);
        await new Promise((k) => setTimeout(k));
        if (stopped >= m.id) throw new Error("stopped");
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
