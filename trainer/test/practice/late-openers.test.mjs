// Turns and rivers by who raised (LATE_OPENERS in trust.js): only hands solved ahead from TSolver's charts, with a stored verdict, in the pots of an opener that is on. Everything else stays without a grade, and off is off.
//   node --test trainer/test/practice/late-openers.test.mjs        The verdicts here are made up, as in late-agreed.test.mjs.
import test, { after } from "node:test";
import assert from "node:assert/strict";
globalThis.pokeyAllSpots = false;
const ON = { btn: { turn: "stored", turnFacing: "stored", open: "stored", facing: "stored" } };
globalThis.pokeyLateOpeners = ON; // before trust.js loads: which drills are sure is asked once
const { install, nested, rng, stopWorkers } = await import("../core/shim.mjs");
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
install({ library: "bare" });
nested.cores = 2;
Math.random = rng(5);
const files = globalThis.fetch;
let [R, theirs] = [null, true]; // `theirs`: are the streets said to be from TSolver's charts?
const kindOf = (a) => ({ f: "fold", x: "check", c: "call" })[a.t] || "raise";
const sum = (l) => l.reduce((a, b) => a + b, 0);
const pretend = (x) => {
  const { nodes } = R.openStreet(x);
  const lists = [0, 1].map((p) => [...new Set(nodes.filter((n) => n.player === p).flatMap((n) => [...n.hands.keys()]))].sort((a, b) => a - b));
  const a = Object.fromEntries(nodes.map((n) => {
    const kinds = [...new Set(n.acts.map(kindOf))];
    return [n.s.join("."), Object.fromEntries(kinds.map((k) => [k, lists[n.player].map((c) => {
      const h = n.hands.get(c);
      if (!h) return "0";
      const of = (q) => sum(n.acts.map((t, i) => (kindOf(t) === q ? h.freq[i] : 0)));
      return of(k) >= Math.max(...kinds.map(of)) - 1e-9 ? "1" : of(k) < 0.05 ? "2" : "0";
    }).join("")]))];
  }));
  // Ranges of its own, unlike ours, so that a mix-up of the two shows.
  return { ...x, a, ...(theirs && { t: "tsolver", o: lists.map((l) => l.map((c) => 1000 * (1 + ((c * 37) % 100)))) }) };
};
globalThis.fetch = async (u, how) => {
  const r = await files(u, how);
  if (!/data\/late\/\d+\.json$/.test(String(u))) return r;
  const j = await r.json();
  return { ok: true, status: 200, json: async () => (Array.isArray(j) ? j.map(pretend) : { ...j, streets: j.streets.map(pretend) }) };
};
R = await import("../../web/js/late-ready.js");
const [D, M, T, G, X, C, H, U] = await Promise.all(["drills", "model", "trust", "guessed-answers", "mix", "challenge-deal", "habits", "menu"].map((f) => import(`../../web/js/${f}.js`)));
after(stopWorkers);
await D.flopsIn;
const list = await R.readyList();
const mark = (on) => list.forEach((x) => (on ? (x.charts = "tsolver") : delete x.charts));
const LATE = ["turn-barrel", "turn-defence", "turn-probe", "river-bet"];
const set = (openers, charts = true) => { globalThis.pokeyLateOpeners = openers; mark(charts); D.offer(); };

test("off until main says otherwise, and with the switch off nothing is open", () => {
  for (const x of Object.values(T.LATE_OPENERS)) assert.deepEqual({ ...x }, { turn: "off", turnFacing: "off", open: "off", facing: "off" });
  set(undefined);
  for (const who of ["btn", "co", "hj", "utg", "other", undefined]) for (const p of ["turn", "turnFacing", "open", "facing"]) assert.equal(T.lateState(p, who), "off");
  assert.ok(!D.DRILLS.some((d) => LATE.includes(d.id)) && !C.hasLate() && !T.lateGraded());
});

test("each opener and part stands by itself; a river facing a bet stays shut", () => {
  set({ btn: { turn: "stored", open: "off" }, co: { turn: "off", open: "stored", facing: "stored" } });
  assert.deepEqual(["btn", "co", "hj", "other"].map((w) => [T.lateState("turn", w), T.lateState("open", w), T.lateState("facing", w)].join()), ["agreed,off,off", "off,agreed,off", "off,off,off", "off,off,off"]);
  assert.ok(T.drillShut("river-call") && T.drillShut("how-much") && !T.drillShut("turn-barrel") && T.drillShut("turn-defence"), "a turn facing a bet is a part of its own");
  assert.ok(T.lateBack().includes("turns facing a bet and rivers facing a bet"), T.lateBack());
  assert.deepEqual(["btn-bb-Kd8c5h|0.1", "play-co-bb-Kd8c5h|0", "f:f-f-f-r2.5-f-c:100:Kd8c5h|0", "btn-bb5-Kd8c5h|0", "btn-bb3-Kd8c5h|0", "sb-bb-Kd8c5h|0", "f:f-f-f-r2.5-f-c:60:Kd8c5h|0"].map(U.openerOf), ["btn", "co", "btn", "other", "other", "other", "other"]);
});

test("the drills deal hands of that opener alone, graded by the stored verdict; a street of ours has none", async () => {
  set(ON);
  for (const id of LATE) {
    assert.ok(D.DRILLS.some((d) => d.id === id), id);
    for (let k = 0; k < 6; k++) {
      const d = await D.drill(id).make({ level: 2, avoid: new Set(), flops: [] });
      assert.ok(d.ready && U.openerOf(d.key) === "btn" && d.view.opener === "btn", d.key);
      assert.ok(H.lookOf(d).clear && !M.isLate(d));
      const a = M.attempt(d, 0);
      assert.ok(a.av && !G.lateGone(a));
      for (let i = 0; i < d.acts.length; i++) assert.ok(!("size" in M.grade(d, i)), "no grade for a size");
      // The same decision without its charts' name, or after another raise, has no grade.
      const other = (o) => ({ ...d, view: Object.assign(Object.create(Object.getPrototypeOf(d.view)), d.view, o) });
      for (const o of [{ charts: undefined }, { opener: "co" }]) assert.ok(d.acts.every((_, i) => !M.counts(M.grade(other(o), i))));
      assert.ok(G.lateGone({ ...a, k: a.k.replace("btn-bb", "co-bb").replace("f-f-f-r2.5-f-c", "f-f-r2.5-f-f-c") }));
    }
  }
  set(ON, false);
  assert.ok(!LATE.some((id) => D.DRILLS.some((d) => d.id === id)), "without such streets there is nothing to deal");
  set({ hj: { turn: "stored" } });
  assert.ok(!D.DRILLS.some((d) => d.id === "river-bet"));
});

test("Endless deals them, on Hard too, each with a grade, and no river facing a bet", { timeout: 300000 }, async () => {
  const store = await import("../../web/js/store.js");
  set(ON);
  for (const hardness of ["adapts", "hard"]) {
    store.put("meta", "settings", { ...store.get("meta", "settings"), hardness });
    const mix = X.endlessMix();
    const [stop, avoid, flops] = [new AbortController(), new Set(), []];
    const n = [0, 0, 0, 0];
    for (let k = 0; k < 40; k++) {
      const d = await mix.source({ avoid, flops, signal: stop.signal, fast: true });
      avoid.add(d.sig);
      if (d.flop) flops.push(d.flop);
      if (d.multi || d.kind === "question") continue;
      n[d.street]++;
      if (d.street > 1) assert.ok(d.ready && !M.isLate(d) && !(d.street === 3 && d.toCall > 0), d.key);
    }
    stop.abort();
    assert.ok(n[2] + n[3] > 3, `${hardness}: ${n}`);
  }
  store.put("meta", "settings", { ...store.get("meta", "settings"), hardness: "adapts" });
});

test("a challenge deals them and the friend's copy opens the very same decision; with the switch off it is not asked", { timeout: 200000 }, async () => {
  set(ON);
  assert.ok(C.hasLate());
  for (const street of ["turn", "river"]) {
    const d = await C.dealOne("late", street, C.dealing());
    assert.ok(d && d.street === (street === "turn" ? 2 : 3) && C.fits(d), `${street}: ${d?.key}`);
    const x = C.handOf(d);
    const back = await C.openHand(x);
    assert.ok(back && C.handOf(back).m === x.m && back.view.charts === "tsolver", x.k);
    set({});
    assert.equal(await C.openHand(x), null);
    set(ON);
  }
});

test("the reasons after a turn or river use the ranges that street was solved with, not those of our flop", async () => {
  set(ON);
  const { meet } = await import("../../web/js/because.js");
  for (const id of LATE) {
    const d = await D.drill(id).make({ level: 2, avoid: new Set(), flops: [] });
    const at = d.steps.slice(0, d.steps.findLastIndex((s) => typeof s === "string") + 1).join(".");
    const street = d.tree.given.get(at);
    assert.ok(street.reach, "the street brings its ranges");
    const start = d.tree.cache.get(at);
    for (const p of [0, 1]) assert.deepEqual([...start.reach[p]], [...street.reach[p]], `${id}: player ${p}`);
    d.meet = undefined;
    const m = await meet(d);
    const has = d.view.reach[1 - d.view.player];
    assert.ok(m && m.bets.filter(Boolean).every((b) => [...b.stay, ...b.folds].every(([c]) => has[c] > 0)));
  }
});

test("with a hundred hands to choose from no way of playing by the cards alone is right much more than half the time", async () => {
  const W = await import("../../web/js/choose-flop.js");
  // Kinds of hands as the stored turns have them: many that are what they look like.
  const supply = { "pair:r0x1": 29, "pair+gut:r0x1": 14, "top:r1x0": 12, "air+draw:r1x0": 10, "top:r0x1": 5, "pair:r1x0": 4, "air:r1x0": 3, "two:r1x0": 3, "pair+draw:r0x1": 8, "air+draw:r0x1": 2, "air:r0x1": 2 };
  for (const few of [1, 0.3]) {
    const l = Object.fromEntries(Object.entries(supply).map(([t, n]) => [t, Math.ceil(n * few)]));
    const w = W.weigh(l, { most: 0.5, least: 1, asked: Object.values(l).reduce((a, b) => a + b) / 4 });
    const all = Object.values(w).reduce((a, b) => a + b, 0);
    assert.ok(all > 0.9);
    W.HABITS.own.forEach((h, i) => assert.ok(Object.entries(w).reduce((a, [t, x]) => a + (W.rightBy(t)[i] ? x : 0), 0) / all < 0.56, h.id));
  }
});

test("the page of what is graded says whose raise, and that turns facing a bet are apart", async () => {
  const P = await import("../../web/js/graded.js");
  set({ btn: { turn: "stored" } });
  const { yes, no } = P.gradedLists();
  assert.match(yes.map((x) => x.join(" ")).join("\n"), /Turns with no bet yet, with two players After a raise from BTN .*TSolver/);
  assert.match(no[0][0], /Turns facing a bet, rivers with no bet yet and rivers facing a bet/);
  set({});
  assert.match(P.gradedLists().no[0][0], /^Turns and rivers/);
});

test("the better play is named without a size, and the tutor's card of such an answer keeps its grade", async () => {
  set(ON);
  const S = await import("../../web/js/tutor-spotcard.js");
  for (const id of LATE) {
    const d = await D.drill(id).make({ level: 2, avoid: new Set(), flops: [] });
    assert.ok(M.sizeless(d));
    d.acts.forEach((a) => assert.equal(M.betterName(d, a, "with 75%"), M.isAggro(a) ? (a.t === "b" ? "bet" : "raise") : "with 75%"));
    const q = S.pack(d);
    d.acts.forEach((_, i) => {
      const g = M.grade(d, i);
      assert.equal(S.gradeOf(q, i).grade === "unsure", g.grade === "unsure", id);
      const a = S.answered(q, i);
      assert.equal(a.sa, "tsolver");
      assert.ok(!G.noLonger(a) && !G.noLonger(M.attempt(d, i)), "a wrong bet stays in the count");
      const back = S.unpack(JSON.parse(JSON.stringify(a)));
      assert.equal(S.gradeOf(back, i).grade === "unsure", g.grade === "unsure", "kept and read again");
      assert.ok(M.sizeless(S.thin(back)));
    });
  }
  const flop = await D.drill("cbet-ip").make({ level: 2, avoid: new Set(), flops: [] });
  assert.ok(!M.sizeless(flop), "a flop is told as before");
});
