// node --test test/speed/bundle.test.mjs     The modules of the hosted copy in fewer files (bundle.mjs): what they do stays the same.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const run = (dir, more = "") => execFileSync(process.execPath, ["--expose-internals", "--input-type=module", "-e", `
  import fs from "node:fs"; import { join } from ${JSON.stringify(pathToFileURL(here("../../bundle.mjs")).href)};
  const dir = ${JSON.stringify(dir)}; const l = fs.readdirSync(dir).filter((f) => !["loads.js", "start.js", "theme.js", "worker.js"].includes(f));
  const { files, where } = join(Object.fromEntries(l.map((f) => [f, fs.readFileSync(dir + "/" + f, "utf8")]))${more});
  console.log(JSON.stringify({ files, where: [...where] }));`], { encoding: "utf8", maxBuffer: 1e8 });

const APP = {
  "app.js": `import { n, up, pick as choose } from "./a.js"; import * as all from "./a.js"; import { twice } from "./b.js"; import { again } from "./more.js"; import "./does.js";
const list = [1, 2]; let own = 0;
export const go = async () => {
  const out = { n, choose: choose({ n: 5 }), list };
  up(); out.after = n; out.live = all.n; out.keys = Object.keys(all).sort(); out.has = "up" in all;
  { const n = 9; out.inner = n; } out.args = ((twice, list = twice) => [twice, list])(3);
  out.twice = twice(4); out.again = again(1); for (const own of [7]) out.loop = own; own++; out.own = own; var late = typeof hoisted; out.late = late;
  try { throw new Error("x"); } catch ({ message: up }) { out.caught = up; }
  const m = await import("./far.js"); out.far = m.list; out.show = m.show(); out.same = (await import("./far.js")) === m; out.miss = m.nothing; out.does = globalThis.does;
  return out; };
function hoisted() {}`,
  "a.js": `export let n = 1; export const up = () => { n += 1; }; const list = "a"; export function pick({ n = 2, list: l = list }) { return [n, l]; }`,
  "b.js": `import { pick } from "./a.js"; const list = "b"; export const twice = (n) => [n * 2, list, pick({})]; export { twice as again };`,
  "more.js": `export { again } from "./b.js";`,
  "does.js": `globalThis.does = (globalThis.does || 0) + 1;`,
  "far.js": `import { up, n } from "./a.js"; import { ring } from "./ring.js"; export const list = ["far"]; class Up { up = n; static of() { return new Up().up; } } export const show = () => { up(); return [n, Up.of(), ring()]; };`,
  "ring.js": `import { list } from "./far.js"; export const ring = () => list.length;`,
};
const load = async (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-bundle-"));
  fs.writeFileSync(path.join(dir, "package.json"), '{"type":"module"}');
  for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), t);
  delete globalThis.does;
  try { return await (await import(pathToFileURL(path.join(dir, "app.js")))).go(); } finally { fs.rmSync(dir, { recursive: true }); }
};
test("joined modules do what they did: names that hide others, names two modules share, values that change, whole modules, circles", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-bundle-"));
  try {
    for (const [f, t] of Object.entries(APP)) fs.writeFileSync(path.join(dir, f), t);
    const was = await load(APP);
    for (const [most, count] of [[[1, 1], 2], [[9, 9], null]]) {
      const { files } = JSON.parse(run(dir, `, { home: ["app.js"] }, ${JSON.stringify(most)}`));
      if (count) assert.equal(Object.keys(files).length, count);
      assert.deepEqual(await load(files), was);
    }
  } finally { fs.rmSync(dir, { recursive: true }); }
});
test("a release in which a module has changed shares no file but app.js with the one before; the same modules give the same files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-bundle-"));
  try {
    const make = (more) => { for (const [f, t] of Object.entries({ ...APP, ...more })) fs.writeFileSync(path.join(dir, f), t); return Object.keys(JSON.parse(run(dir, ', { home: ["app.js"] }')).files).sort(); };
    const was = make();
    assert.ok(was.length > 2 && was.every((f) => f === "app.js" || /^in-[\w-]+-[0-9a-f]{8}\.js$/.test(f)), was.join());
    assert.deepEqual(make(), was);
    assert.deepEqual(make({ "far.js": `${APP["far.js"]} export const more = 1;` }).filter((f) => was.includes(f)), ["app.js"]);
  } finally { fs.rmSync(dir, { recursive: true }); }
});
test("what it does not know stops it", () => {
  for (const [bad, says] of [['export default 1;', /ExportDefaultDeclaration/], ['const f = "./a.js"; import(f);', /worked out/], ['import { nobody } from "./a.js"; nobody();', /has no nobody/], ['import x from "node:fs";', /a default import/]]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-bundle-"));
    fs.writeFileSync(path.join(dir, "app.js"), bad);
    fs.writeFileSync(path.join(dir, "a.js"), "export const a = 1;");
    assert.throws(() => run(dir, ', { home: ["app.js"] }'), (e) => says.test(e.stderr?.toString() || e.message), bad);
    fs.rmSync(dir, { recursive: true });
  }
});
test("Node still lends its parser (after an update of Node: see parser() in bundle.mjs), and says so plainly where it does not", () => {
  const say = 'import { read } from ' + JSON.stringify(pathToFileURL(here("../../bundle.mjs")).href) + '; console.log(read("export const a = 1;").exports.get("a"));';
  assert.equal(execFileSync(process.execPath, ["--expose-internals", "--input-type=module", "-e", say], { encoding: "utf8" }).trim(), "a");
  assert.throws(() => execFileSync(process.execPath, ["--input-type=module", "-e", say], { stdio: "pipe" }), /does not lend its parser/);
});
test("the source stays as it is: single modules, which the dev server and the tests use", () => {
  assert.ok(!fs.readdirSync(here("../../web/js")).some((f) => f.startsWith("in-")));
  assert.match(fs.readFileSync(here("../../web/js/app.js"), "utf8"), /^import .* from "\.\/util\.js";$/m);
});
test("the app: every module is in one file, Home's files have nothing of others, and few files are left", () => {
  const { files, where } = JSON.parse(run(here("../../web/js")));
  assert.ok(Object.keys(files).length <= 48);
  assert.equal(new Set(where.map(([f]) => f)).size, fs.readdirSync(here("../../web/js")).length - 4);
  assert.ok(where.every(([f, w]) => files[w].includes(`/* ${f} */`)));
  assert.equal(new Map(where).get("app.js"), "app.js");
  const plain = new Set(where.map(([f]) => f));
  assert.ok(Object.keys(files).every((f) => f === "app.js" || !plain.has(f)), "no file has the name of a module that it is not");
});
