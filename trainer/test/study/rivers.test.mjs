// "River cards" in Study: the averages counted another way, every lesson and every figure in its sentence, and that flops solved again are left out.
// node --test trainer/test/study/rivers.test.mjs   (SHOW=1 prints what the page says)
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { load, stop } from "../tutor/app.mjs";
const [R, T, K, M] = await Promise.all(["rivers", "tree", "turns", "model"].map((f) => load(`${f}.js`)));
after(stop);
const file = JSON.parse(fs.readFileSync(new URL("../../web/data/rivers.json", import.meta.url)));
const list = await T.libraryIndex();
const IDS = K.CARDS.map(([id]) => id);
const near = (a, b, by, t) => assert.ok(Math.abs(a - b) <= by, `${t}: ${a} ${b}`);
const sum = (l) => l.reduce((a, b) => a + b, 0);

test("a flop's row: every kind of river next to the other rivers of the same turns", () => {
  const card = (kind, w, eq) => ({ kind, w, eq, very: [eq / 2, 0.1], strong: [eq, 0.2] });
  // One turn comes three times as often as the other, and only it has a flush card.
  const r = R.record([{ w: 3, d: { eq: 0.5, cards: [card("flush", 1, 0.3), card("blank", 3, 0.6)] } }, { w: 1, d: { eq: 0.4, cards: [card("pair", 1, 0.2), card("blank", 1, 0.5)] } }]);
  assert.equal(r.eq, 475);
  assert.deepEqual(r.kinds.flush.slice(0, 2), [188, 300]);
  assert.equal(r.kinds.flush[6], 600, "the turn without a flush card says nothing about it");
  near(r.kinds.blank[0], 688, 1, "blank");
  near(r.kinds.blank[6], Math.round(((0.5625 * 0.3 + 0.125 * 0.2) / 0.6875) * 1000), 1, "others weigh as the blanks of their own turn do");
  assert.equal(r.kinds.over, undefined);
});

test("averages, lessons and sentences are what the rows show", () => {
  const seen = {};
  for (const match of Object.keys(file)) {
    const x = list.find((y) => y.match === match), [foe, who] = x.seats.map((s) => M.seatsOf(x)[s]);
    const lines = R.linesOf(file, match, list);
    assert.ok(lines.length >= 4);
    for (const l of lines) {
      const rows = file[match].map(([board, w, is, ways]) => ({ board, w, is, r: ways[l.key] })).filter((y) => y.r);
      assert.equal(rows.length, l.flops.length, "every flop is one the app has as it was solved");
      for (const y of rows) { const s = sum(y.r.slice(2, 7).map((k) => (k ? k[0] : 0))); assert.ok(s > 990 && s < 1010 || y.r.slice(2, 7).filter(Boolean).length < 2, `${y.board} ${s}`); assert.ok(y.r[0] <= 6); }
      const said = R.sentences(l.lessons, { who, foe });
      if (process.env.SHOW) console.log(`${match} ${l.key}: ${l.flops.length} flops; ${IDS.map((id) => l.kinds[id] && `${id} ${(l.kinds[id].up * 100).toFixed(1)} (${l.kinds[id].same}/${l.kinds[id].flops})`).filter(Boolean).join(", ")}${said.map((s) => `\n   ${s.head}. ${s.text} ${s.figures}`).join("")}`);
      IDS.forEach((id, i) => {
        const k = rows.filter((y) => y.r[2 + i]).map((y) => ({ w: y.w * y.r[2 + i][0], k: y.r[2 + i] }));
        const g = l.kinds[id], lesson = l.lessons.find((z) => z.id === id);
        if (k.length < 8) { assert.equal(g, null); assert.ok(!lesson); return; }
        const avg = (f) => sum(k.map((y) => y.w * f(y.k))) / sum(k.map((y) => y.w)) / 1000;
        const up = avg((r) => r[1] - r[6]);
        near(g.up, up, 1e-9, "points");
        const same = k.filter((y) => (y.k[1] - y.k[6]) * up > 0).length;
        const clear = Math.abs(up) >= 0.02 && same >= (k.length < 20 ? 0.9 * k.length : Math.floor(0.8 * k.length) + 1);
        assert.equal(!!lesson, clear && l.enough, `${match} ${l.key} ${id}`);
        if (!lesson) return;
        const s = said.find((z) => z.id === id), me = up > 0 ? who : foe;
        seen[`${id} ${up > 0 ? "raiser" : "BB"} ${lesson.why}`] = (seen[`${id} ${up > 0 ? "raiser" : "BB"} ${lesson.why}`] || 0) + 1;
        assert.ok(s.head.endsWith(`is good for ${me}`));
        assert.ok(s.text.includes(same === k.length ? `on all ${k.length} flops` : `on ${same} of ${k.length} flops`));
        const [a, b] = [avg((r) => r[1]), avg((r) => r[6])].map((e) => Math.round((up > 0 ? e : 1 - e) * 100));
        assert.ok(s.figures.startsWith(`${me} wins ${a}% of the time there, ${b}% on other rivers.`), s.figures);
        if (lesson.why) {
          const c = lesson.why === "very" ? 2 : 4, at = (q) => [avg((r) => r[c + q]), avg((r) => r[c + 5 + q])];
          const [mine, his] = up > 0 ? [at(1 - 1), at(1)] : [at(1), at(0)];
          assert.ok(mine[0] - his[0] - (mine[1] - his[1]) >= (c === 2 ? 0.03 : 0.04) - 1e-9, "the edge grows");
          const m = /^(\S+) has .* (more|less) often/.exec(s.text), who2 = m[1] === me ? mine : his;
          assert.equal(m[2] === "more", who2[0] > who2[1]);
        }
        assert.doesNotMatch(`${s.head} ${s.text} ${s.figures}`, /undefined|NaN|null|  /);
      });
    }
  }
  console.log(seen);
});

test("a flop that was solved again since is left out", () => {
  const match = Object.keys(file)[0], id = `${match}-${file[match][0][0]}`;
  const had = R.linesOf(file, match, list).flatMap((l) => l.flops).filter((f) => f.id === id).length;
  const now = list.map((x) => (x.id === id ? { ...x, root: { ...x.root, ev: x.root.ev + 0.01 } } : x));
  assert.ok(had && !R.linesOf(file, match, now).flatMap((l) => l.flops).some((f) => f.id === id));
});

test("what to do: every figure is the average of the flops, exact enough, and nothing of a 130% flop bet", () => {
  let named = 0;
  for (const match of Object.keys(file)) {
    const x = list.find((y) => y.match === match), [foe, who] = x.seats.map((s) => M.seatsOf(x)[s]);
    const lines = R.linesOf(file, match, list), play = R.playOf(lines);
    assert.equal(play.length, 6, `${match}: three lines, two ways each`);
    assert.ok(R.earlier(play), "the earlier betting moves the bets more than any kind of river");
    for (const p of play) {
      assert.notEqual(p.flop, "0.3.1");
      const rows = file[match].map(([, w, , ways]) => [w, ways[p.key]?.[7]]).filter(([, r]) => r);
      assert.equal(rows.length, p.flops);
      const avg = (v, w) => { const l = rows.filter(([, r]) => w(r) > 0); return sum(l.map(([a, r]) => a * r[0] * w(r) * v(r))) / sum(l.map(([a, r]) => a * r[0] * w(r))) / 1000; };
      near(p.bet, avg((r) => r[2], (r) => r[1]), 1e-9, "bets");
      near(p.lead, avg((r) => r[3], () => 1), 1e-9, "leads");
      p.folds.forEach(({ f }, i) => f !== null && near(f, avg((r) => r[4][i][0], (r) => (r[4][i] ? r[1] * r[4][i][1] : 0)), 1e-9, "folds"));
      const [a, b, c] = p.folds.map((y) => y.f);
      assert.ok(a < b && b < c, "the bigger the bet, the more folds");
      const other = play.find((y) => y.flop === p.flop && y.way !== p.way), says = R.playSays(p, other, { who, foe, line: lines.find((l) => l.key === p.key) });
      if (process.env.SHOW) console.log(`${match} ${p.key} bet ${p.bet.toFixed(3)} lead ${p.lead.toFixed(3)} folds ${p.folds.map((y) => y.f?.toFixed(3))} very ${p.very.map((v) => v.toFixed(3))}\n   ${Object.values(says).filter(Boolean).map((s) => `${s.head}. ${s.text} (${s.figures})`).join("\n   ")}`);
      if (/few of them left/.test(says.raiser.text)) assert.ok(p.very[0] < p.very[1] && p.very[0] < other.very[0] - 0.03);
      if (/Nobody has bet yet/.test(says.raiser.text)) { assert.equal(p.key, "0.0 x"); assert.ok(p.lead > 0.3 && play.filter((y) => y.way === "x" && y !== p).every((y) => y.bet < p.bet - 0.04)); }
      else if (p.way === "x") assert.match(says.raiser.text, /few of them left/);
      if (/still has them/.test(says.raiser.text)) assert.ok(p.very[0] > other.very[0], "bet the turn: more strong hands than after a check");
      if (/check more often than you bet/.test(says.raiser.head)) assert.ok(p.bet < 0.45);
      if (/check nearly always/.test(says.caller.head)) assert.ok(p.lead < 0.1);
      else assert.ok(p.lead > 0.3);
      if (says.card) { named++; assert.equal(says.card.id, "over"); assert.equal(match, "utg-bb"); assert.match(says.card.figures, /about 10 points more often/); }
      for (const s of Object.values(says).filter(Boolean)) assert.doesNotMatch(`${s.head} ${s.text} ${s.figures}`, /undefined|NaN|null|  /);
    }
  }
  assert.equal(named, 2, "only the two gaps that are big enough");
});

test("a figure needs 8 flops, and flops that agree", () => {
  assert.equal(R.figure(Array(7).fill([0.4, 1])), null);
  near(R.figure(Array(8).fill([0.4, 1])).v, 0.4, 1e-9, "eight");
  assert.equal(R.figure([...Array(4).fill([0.1, 1]), ...Array(4).fill([0.8, 1])]), null);
});
