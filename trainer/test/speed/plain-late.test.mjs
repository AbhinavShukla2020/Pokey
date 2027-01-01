// The hosted copy's turns and rivers solved ahead, days of the challenge and pots of the lessons: rows of numbers that the app reads as the very same solutions, and nothing encoded goes out.
//   node --test trainer/test/speed/plain-late.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const R = await import("../../web/js/late-ready.js");
const C = await import("../../web/js/challenge.js");
const W = await import("../../web/js/rows.js");
const { codeOf } = await import("../../web/js/challenge-deal.js");
const { dayText, lateText, potsText } = await import("../../pack.mjs");
const { encoded, fault } = await import("../../encoded.mjs");
const data = (f) => new URL(`../../web/data/${f}`, import.meta.url);
const json = (f) => JSON.parse(fs.readFileSync(data(f), "utf8"));
const clean = (text, name) => assert.equal(fault("data/x.json", Buffer.from(text)), null, name);

test("200 hands solved ahead read the same from the rows as from web/, reasons too", { skip: !fs.existsSync(data("late/index.json")) }, () => {
  const list = R.openList(json("late/index.json"));
  const some = list.filter((_, i) => i % Math.max(1, Math.floor(list.length / 200)) === 0).slice(0, 200);
  assert.equal(some.length, 200);
  let why = 0;
  const flop = new Map(list.flatMap((x) => x.at.map((i) => [`${x.n}.${i}`, x.f.split("-").at(-1)])));
  for (const n of new Set(some.map((x) => x.n))) {
    const web = json(`late/${n}.json`);
    const text = lateText(web, R, web.map((_, i) => flop.get(`${n}.${i}`))); // compares every record to the last letter by itself
    clean(text, `late ${n}`);
    const { about, streets } = JSON.parse(text);
    assert.ok(about.length > 500);
    assert.equal(text.split("\n").length, web.length + 4, "one street a line");
    for (const x of some.filter((y) => y.n === n)) for (const i of x.at) {
      const [a, b] = [R.readStreet(web[i]), R.readStreet(streets[i])];
      assert.deepStrictEqual(b, a, x.name);
      why += a.nodes.some((y) => y.why);
    }
  }
  if (json("late/0.json").concat(json("late/1.json")).some((x) => x.y)) assert.ok(why > 0);
});
test("a street is written the short way with its board, and the long way where that is not told or hands that differ only by suits are not played alike", () => {
  const list = R.openList(json("late/index.json"));
  const x = list.find((y) => y.at.length && /^.(.).(.).(.)$/.test(y.f.split("-").at(-1)) && new Set(y.f.split("-").at(-1).replace(/[^cdhs]/g, "")).size === 1); // one suit on the flop, so that the others are alike
  const web = json(`late/${x.n}.json`)[x.at[0]];
  const board = x.f.split("-").at(-1) + web.k.split(".").filter((s) => /[cdhs]$/.test(s)).join("");
  const [short, long] = [R.plainStreet(web, board), R.plainStreet(web)];
  assert.ok(short.b === board && !long.b);
  assert.ok(JSON.stringify(short).length < 0.85 * JSON.stringify(long).length);
  for (const y of [short, long]) assert.deepStrictEqual(R.packedStreet(JSON.parse(JSON.stringify(y))), web);
  // One value of one hand changed: if the hand has a twin, no hand may stand for it any more. Nothing is rounded to fit.
  let other = 0;
  const d = Buffer.from(web.d, "base64");
  for (let i = d.length - 1; i > d.length - 60; i--) {
    const e = Buffer.from(d);
    e[i] ^= 1;
    const y = { ...web, d: e.toString("base64") };
    const z = R.plainStreet(y, board);
    other += !z.b;
    assert.deepStrictEqual(R.packedStreet(JSON.parse(JSON.stringify(z))), y);
  }
  assert.ok(other > 0);
  assert.throws(() => R.packedStreet({ ...short, r: short.r.map((r) => r.slice(1)) }), /not whole/);
  assert.throws(() => R.packedStreet({ ...short, h: [short.h[0].slice(1), short.h[1]] }), /not whole/);
});
test("every day of the challenge: the same code, the same hands, the same streets", () => {
  for (const d of json("day/index.json").days) {
    const web = json(`day/${d}.json`);
    const text = dayText(web, C, R);
    clean(text, d);
    const x = codeOf(JSON.parse(text));
    assert.equal(x.code, web.code);
    assert.deepEqual(Object.keys(x.streets), Object.keys(web.streets));
    for (const [q, l] of Object.entries(web.streets)) assert.deepStrictEqual(x.streets[q].map(R.readStreet), l.map(R.readStreet));
  }
});
test("the pots of the lessons: every start gives the same street", async () => {
  const web = json("late-spots.json");
  const text = potsText(web, W);
  clean(text, "pots");
  const { about, ...x } = JSON.parse(text);
  assert.ok(about.length > 100);
  const { streetOf, cardsFor } = await import("../../web/js/late.js");
  web.spots.forEach((s, i) => s.starts.forEach((a, k) => {
    const b = x.spots[i].starts[k];
    assert.deepEqual({ ...b, reach: 0 }, { ...a, reach: 0 });
    const card = cardsFor(a)[0];
    assert.deepStrictEqual(streetOf(b, card).ranges, streetOf(a, card).ranges);
  }));
});
test("a damaged record is noticed", () => {
  const x = R.plainStreet(json("late/0.json")[0]);
  assert.throws(() => R.openStreet({ ...x, r: [x.r[0].slice(1), ...x.r.slice(1)] }), /not whole/);
  assert.throws(() => R.openStreet({ ...x, r: [[[0, 1], ...x.r[0].slice(1)], ...x.r.slice(1)] }), /not whole/);
});
test("the export refuses what nobody can read", () => {
  const b64 = Buffer.from(Array.from({ length: 60 }, (_, i) => (i * 73) % 251)).toString("base64");
  const f = (name, x) => fault(name, Buffer.from(typeof x === "string" ? x : JSON.stringify(x)));
  assert.match(f("data/a.json", { l: [{ d: b64 }] }), /encoded letters under .l.d/);
  assert.match(f("data/a.json", { [b64]: 1 }), /encoded/);
  assert.match(f("data/a.json", { d: "A".repeat(80) }), /encoded/, "zeros");
  assert.match(f("data/a.json", { d: `see ${b64} there` }), /encoded/, "in the middle of a sentence");
  assert.match(f("js/a.js", `const x = "${b64.repeat(4)}";`), /encoded/);
  assert.match(f("data/a.bin", "x"), /not known/);
  assert.match(f("data/engine.wasm", "x"), /no engine/);
  assert.equal(f("data/a.json", { about: "What a digit means. ".repeat(20), row: "0123456780".repeat(30), file: "data/late/3-0123456789ab.json", l: [1, 2] }), null);
  assert.equal(encoded("-".repeat(300)), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-encoded-"));
  try {
    fs.mkdirSync(path.join(dir, "data"));
    fs.writeFileSync(path.join(dir, "data/a.json"), "[1]");
    execFileSync(process.execPath, [new URL("../../encoded.mjs", import.meta.url).pathname, dir]);
    fs.writeFileSync(path.join(dir, "data/b.json"), JSON.stringify([b64]));
    const r = spawnSync(process.execPath, [new URL("../../encoded.mjs", import.meta.url).pathname, dir], { encoding: "utf8" });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /data\/b\.json/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
