// Joins the modules of the hosted copy into fewer files: node --expose-internals trainer/bundle.mjs DIR     (pack.mjs runs it; web/ itself stays as it is)
//
// A version of the page may hold 512 files, and the modules were half of them. What comes out are modules again, with plain imports between them: nothing is loaded in
// another way than before, and no code of ours runs in between. Modules that the same parts of the app need go together, so nobody fetches much that is of no use to them
// (`split`). Names that two modules of a file share get a number (`rename`); a module that is imported later, or whole, is there as an object of its exports.
// Node brings the parser it uses itself, which is why this needs --expose-internals. What it does not know stops it, and nothing is written.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { SCREENS } from "./loads.mjs";

/** Plain scripts and the solver's: they stay files of their own. */
const ALONE = new Set(["loads.js", "start.js", "theme.js", "worker.js"]);
/** Modules the tests of the hosted copy look into. */
const SEEN = ["app.js", "tree.js", "store.js", "multiway-lib.js", "next-card.js"];
/** So many files of modules: those that Home needs, which every screen fetches, and the rest. */
export const MOST = [8, 40];
/** What opens a screen counts for more than a panel that somebody may open there. */
const SCREEN = 6;
const FIRST = "app.js"; // index.html names it, and start.js looks for it
/** Stands for the mark of the release in the names of the files, until everything is written. */
const MARK = "-@release@";

let acorn;
const parser = () => {
  try {
    acorn ??= createRequire(import.meta.url)("internal/deps/acorn/acorn/dist/acorn");
    if (typeof acorn.parse !== "function") throw new Error("it has no parse()");
  } catch (e) {
    throw new Error(`Node ${process.version} does not lend its parser any more (${e.message}). Run with --expose-internals, use an earlier Node, or give bundle.mjs a parser of its own.`);
  }
  return acorn;
};
const own = (n) => { const m = /^\.\/([\w-]+\.js)$/.exec(n.value); if (!m) throw new Error(`${n.value} is no module of ours`); return m[1]; };
const kids = (n) => Object.entries(n).flatMap(([k, v]) => (k === "type" ? [] : Array.isArray(v) ? v.filter((x) => x?.type).map((x) => [k, x]) : v?.type ? [[k, v]] : []));
/** The names a pattern makes. */
function made(p, out = []) {
  if (!p) return out;
  if (p.type === "Identifier") out.push(p.name);
  else if (p.type === "ObjectPattern") p.properties.forEach((x) => made(x.type === "RestElement" ? x.argument : x.value, out));
  else if (p.type === "ArrayPattern") p.elements.forEach((x) => made(x, out));
  else if (p.type === "AssignmentPattern") made(p.left, out);
  else if (p.type === "RestElement") made(p.argument, out);
  else throw new Error(`a pattern of an unknown kind: ${p.type}`);
  return out;
}
const isFunction = (n) => ["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"].includes(n.type);

/** What one module has: {text, body, imports: Map name -> [module, name | "*"], exports: Map name -> own name, or [module, name], top, inner, free, uses: [{name, start, end, short, member}], later, needs}. */
export function read(text) {
  const body = parser().parse(text, { ecmaVersion: "latest", sourceType: "module" }).body;
  const m = { text, body, imports: new Map(), exports: new Map(), top: new Set(), inner: new Set(), free: new Set(), uses: [], later: [], needs: [], cut: [] };
  const top = m.top;
  const vars = (n, set) => { // var goes up to its function
    if (n.type === "VariableDeclaration" && n.kind === "var") n.declarations.forEach((d) => made(d.id).forEach((x) => set.add(x)));
    if (!isFunction(n)) kids(n).forEach(([, x]) => vars(x, set));
  };
  const lets = (list, set) => list.forEach((n) => {
    const d = n.type === "ExportNamedDeclaration" && n.declaration ? n.declaration : n;
    if (d.type === "VariableDeclaration" && d.kind !== "var") d.declarations.forEach((x) => made(x.id).forEach((y) => set.add(y)));
    if (d.type === "FunctionDeclaration" || d.type === "ClassDeclaration") set.add(d.id.name);
  });
  const go = (n, scopes, key, up) => {
    const inside = (names) => { names.forEach((x) => m.inner.add(x)); return [...scopes, names]; };
    switch (n.type) {
      case "Identifier": {
        const at = scopes.findLastIndex((s) => s.has(n.name));
        if (at < 0) m.free.add(n.name);
        if (at === 0) m.uses.push({ name: n.name, start: n.start, end: n.end, short: up?.type === "Property" && up.shorthand, member: up?.type === "MemberExpression" && key === "object" && !up.computed && !up.optional ? up : null });
        return;
      }
      case "MemberExpression": go(n.object, scopes, "object", n); if (n.computed) go(n.property, scopes); return;
      case "Property": if (n.computed) go(n.key, scopes); go(n.value, scopes, "value", n); return;
      case "AssignmentPattern": go(n.left, scopes, key, up); go(n.right, scopes); return; // {a = 1}: the name is the property's
      case "MethodDefinition": case "PropertyDefinition": if (n.computed) go(n.key, scopes); if (n.value) go(n.value, scopes); return;
      case "LabeledStatement": go(n.body, scopes); return;
      case "BreakStatement": case "ContinueStatement": case "MetaProperty": return;
      case "ImportExpression":
        if (n.source.type !== "Literal") throw new Error(`an import that is worked out: ${text.slice(n.start, n.end)}`);
        m.later.push({ of: own(n.source), start: n.start, end: n.end });
        return;
      case "FunctionDeclaration": case "FunctionExpression": case "ArrowFunctionExpression": {
        if (n.type === "FunctionDeclaration") go(n.id, scopes);
        const names = new Set(n.type === "FunctionExpression" && n.id ? [n.id.name] : []);
        n.params.forEach((p) => made(p).forEach((x) => names.add(x)));
        if (n.body.type === "BlockStatement") vars({ type: "", body: n.body }, names), lets(n.body.body, names);
        const s = inside(names);
        n.params.forEach((p) => go(p, s));
        if (n.body.type === "BlockStatement") n.body.body.forEach((x) => go(x, s));
        else go(n.body, s);
        return;
      }
      case "ClassDeclaration": case "ClassExpression": {
        if (n.type === "ClassDeclaration") go(n.id, scopes);
        const s = n.type === "ClassExpression" && n.id ? inside(new Set([n.id.name])) : scopes;
        if (n.superClass) go(n.superClass, s);
        n.body.body.forEach((x) => go(x, s));
        return;
      }
      case "BlockStatement": case "StaticBlock": { const s = new Set(); if (n.type === "StaticBlock") vars({ type: "", body: n.body }, s); lets(n.body, s); const l = inside(s); n.body.forEach((x) => go(x, l)); return; }
      case "SwitchStatement": { go(n.discriminant, scopes); const s = new Set(); n.cases.forEach((c) => lets(c.consequent, s)); const l = inside(s); n.cases.forEach((c) => { if (c.test) go(c.test, l); c.consequent.forEach((x) => go(x, l)); }); return; }
      case "CatchClause": { const l = inside(new Set(made(n.param))); if (n.param) go(n.param, l); go(n.body, l); return; }
      case "ForStatement": case "ForInStatement": case "ForOfStatement": { const s = new Set(); const d = n.init || n.left; if (d?.type === "VariableDeclaration") lets([d], s); const l = inside(s); kids(n).forEach(([k, x]) => go(x, l, k, n)); return; }
      default: kids(n).forEach(([k, x]) => go(x, scopes, k, n));
    }
  };
  for (const n of body) {
    if (n.type === "ImportDeclaration") for (const s of n.specifiers) {
      if (s.type === "ImportDefaultSpecifier") throw new Error("a default import");
      m.imports.set(s.local.name, [own(n.source), s.type === "ImportNamespaceSpecifier" ? "*" : s.imported.name]);
      top.add(s.local.name);
    }
  }
  lets(body, top);
  vars({ type: "", body }, top);
  for (const n of body) {
    if (n.source) m.needs.push(own(n.source));
    if (n.type === "ImportDeclaration") m.cut.push([n.start, n.end]);
    else if (n.type === "ExportNamedDeclaration") {
      if (n.declaration) {
        m.cut.push([n.start, n.declaration.start]);
        const d = n.declaration;
        (d.type === "VariableDeclaration" ? d.declarations.flatMap((x) => made(x.id)) : [d.id.name]).forEach((x) => m.exports.set(x, x));
        go(d, [top]);
      } else {
        m.cut.push([n.start, n.end]);
        n.specifiers.forEach((s) => m.exports.set(s.exported.name, n.source ? [own(n.source), s.local.name] : s.local.name));
      }
    } else if (n.type.startsWith("Export")) throw new Error(`${n.type} is not known here`);
    else go(n, [top]);
  }
  return m;
}

/** Which modules go into one file: [[module, ...]], each list in the order they have to run. No file has modules of Home and others. `screens`: what each screen opens with (loads.mjs). */
export function split(mods, screens, most = MOST) {
  const names = Object.keys(mods);
  const roots = new Set(Object.values(screens).flat());
  const entries = [...new Set([FIRST, ...roots, ...names.flatMap((f) => mods[f].later.map((x) => x.of))])];
  const weight = new Map(entries.map((e) => [e, roots.has(e) ? SCREEN : 1]));
  const reach = (l) => { const s = new Set(l); for (const f of s) mods[f].needs.forEach((x) => s.add(x)); return s; };
  const home = reach([FIRST, ...screens.home]);
  const by = new Map(names.map((f) => [f, new Set()]));
  for (const e of entries) for (const f of reach([e])) by.get(f).add(e);
  const lost = names.filter((f) => !by.get(f).size);
  if (lost.length) throw new Error(`nothing imports ${lost.join(", ")}`);
  const order = [];
  const seen = new Set();
  const visit = (f) => { if (seen.has(f)) return; seen.add(f); mods[f].needs.forEach(visit); order.push(f); };
  entries.forEach(visit);
  const groups = new Map();
  for (const f of order) { const k = [home.has(f), ...[...by.get(f)].sort()].join(); if (!groups.has(k)) groups.set(k, { files: [], on: by.get(f), size: 0, home: home.has(f) }); const g = groups.get(k); g.files.push(f); g.size += mods[f].text.length; }
  let list = [...groups.values()];
  const link = () => { const of = new Map(list.flatMap((g) => g.files.map((f) => [f, g]))); return new Map(list.map((g) => [g, new Set(g.files.flatMap((f) => mods[f].needs.map((x) => of.get(x))).filter((x) => x !== g))])); };
  const leads = (to, a, b) => { const s = new Set([...to.get(a)].filter((x) => x !== b)); for (const g of s) { if (g === b) return true; to.get(g).forEach((x) => s.add(x)); } return false; }; // from a to b by way of another file
  const more = (x, y) => x.size * [...y.on].reduce((n, e) => n + (x.on.has(e) ? 0 : weight.get(e)), 0); // what those who need y only would fetch besides
  for (const at of [true, false]) while (list.filter((g) => g.home === at).length > most[at ? 0 : 1]) {
    const to = link();
    const all = list.filter((g) => g.home === at);
    let best = null;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const [a, b] = [all[i], all[j]];
      const cost = at ? a.size + b.size : more(a, b) + more(b, a); // Home fetches all of its own: files of about one size
      if ((!best || cost < best.cost) && !leads(to, a, b) && !leads(to, b, a)) best = { cost, a, b };
    }
    if (!best) break;
    const { a, b } = best;
    list = list.filter((g) => g !== a && g !== b);
    list.push({ files: order.filter((f) => a.files.includes(f) || b.files.includes(f)), on: new Set([...a.on, ...b.on]), size: a.size + b.size, home: at });
  }
  return list.map((g) => g.files);
}

/** {name of the file: text}, and `where`: Map module -> file. */
export function join(texts, screens = SCREENS, most = MOST) {
  const mods = Object.fromEntries(Object.entries(texts).map(([f, t]) => { try { return [f, read(t)]; } catch (e) { throw new Error(`${f}: ${e.message}`); } }));
  const files = split(mods, screens, most);
  const where = new Map();
  for (const l of files) {
    const later = new Set(Object.values(mods).flatMap((m) => m.later.map((x) => x.of)));
    // "in-" before the name: a page of the version before may still ask for js/practice.js, which must not be something else by then. And the mark of the release after it: which
    // modules share a file, and the names they give each other, are others in every release, so a page that is still open must never be handed a file of the next one.
    const name = l.includes(FIRST) ? FIRST : "in-" + (l.filter((f) => later.has(f)).sort((a, b) => mods[b].text.length - mods[a].text.length)[0] || [...l].sort((a, b) => mods[b].text.length - mods[a].text.length)[0]).replace(/\.js$/, `${MARK}.js`);
    l.forEach((f) => where.set(f, name));
  }
  /** Where an export really is: [module, its name there], or [module, "*"]. */
  const find = (f, x) => {
    if (x === "*") return [f, "*"];
    const e = mods[f]?.exports.get(x);
    if (!e) throw new Error(`${f} has no ${x}`);
    if (Array.isArray(e)) return find(...e);
    const i = mods[f].imports.get(e);
    return i ? find(...i) : [f, e];
  };
  // Every name on the top of a module has one name in the whole app. It is no name that stands inside any function or comes from the browser: then nothing can come in between.
  const taken = new Set(Object.values(mods).flatMap((m) => [...m.inner, ...m.free]));
  const given = new Map(Object.keys(mods).map((f) => [f, new Map()]));
  const give = (f, x) => { let n = x; for (let i = 2; taken.has(n); i++) n = `${x}$${i}`; taken.add(n); given.get(f).set(x, n); };
  for (const f of Object.keys(mods)) for (const x of mods[f].top) if (!mods[f].imports.has(x)) give(f, x);
  const whole = new Set([...SEEN.filter((f) => mods[f]), ...Object.values(mods).flatMap((m) => m.later.map((x) => x.of))]);
  const nameOf = ([f, x]) => (x === "*" ? (whole.add(f), `$${f.slice(0, -3).replace(/-/g, "_")}`) : given.get(f).get(x));
  const parts = new Map(); // module -> {code, asks: Map name -> module}
  for (const [f, m] of Object.entries(mods)) {
    const asks = new Map();
    const say = (target) => { const n = nameOf(target); if (where.get(target[0]) !== where.get(f)) asks.set(n, target[0]); return n; };
    const edits = m.cut.map(([a, b]) => [a, b, ""]);
    for (const u of m.uses) {
      const i = m.imports.get(u.name);
      let to;
      let end = u.end;
      if (!i) to = given.get(f).get(u.name);
      else {
        let t = find(...i);
        if (t[1] === "*" && u.member && mods[t[0]].exports.has(u.member.property.name)) (t = find(t[0], u.member.property.name)), (end = u.member.end);
        to = say(t);
      }
      if (to !== m.text.slice(u.start, end)) edits.push([u.start, end, u.short ? `${u.name}: ${to}` : to]);
    }
    for (const l of m.later) {
      const n = nameOf([l.of, "*"]);
      edits.push([l.start, l.end, `import("./${where.get(l.of)}").then((m) => m.${n})`]);
    }
    let code = "";
    let at = 0;
    for (const [a, b, t] of edits.sort((x, y) => x[0] - y[0])) { if (a < at) throw new Error(`${f}: two changes in one place`); code += m.text.slice(at, a) + t; at = b; }
    parts.set(f, { code: (code + m.text.slice(at)).trim(), asks });
  }
  const objects = new Map(); // module -> the object of its exports
  for (const f of whole) for (const x of mods[f].exports.keys()) { const t = find(f, x); if (t[1] === "*") nameOf(t); }
  for (const f of whole) {
    const { asks } = parts.get(f);
    const l = [...mods[f].exports.keys()].sort().map((x) => { const t = find(f, x); const n = nameOf(t); if (where.get(t[0]) !== where.get(f)) asks.set(n, t[0]); return `get ${x}() { return ${n}; }`; });
    objects.set(f, `const ${nameOf([f, "*"])} = Object.freeze({ __proto__: null, ${l.join(", ")} });`);
  }
  const wanted = new Map(); // file -> the names others ask of it
  for (const p of parts.values()) for (const [n, f] of p.asks) { const w = where.get(f); if (!wanted.has(w)) wanted.set(w, new Set()); wanted.get(w).add(n); }
  const out = {};
  for (const l of files) {
    const name = where.get(l[0]);
    const from = new Map();
    for (const f of l) {
      for (const [n, g] of parts.get(f).asks) { const w = where.get(g); if (!from.has(w)) from.set(w, new Set()); from.get(w).add(n); }
      for (const g of mods[f].needs) if (where.get(g) !== name && !from.has(where.get(g))) from.set(where.get(g), new Set()); // for what it does when it runs
    }
    const gives = new Set(wanted.get(name) || []);
    for (const f of l) if (whole.has(f)) gives.add(nameOf([f, "*"]));
    const list = [...gives].sort();
    if (name === FIRST) for (const x of mods[FIRST].exports.keys()) { const n = nameOf(find(FIRST, x)); if (where.get(find(FIRST, x)[0]) === FIRST && !(gives.has(n) && n === x)) list.push(n === x ? x : `${n} as ${x}`); }
    out[name] = [
      ...[...from].sort().map(([w, s]) => (s.size ? `import { ${[...s].sort().join(", ")} } from "./${w}";` : `import "./${w}";`)),
      ...l.filter((f) => objects.has(f)).map((f) => objects.get(f)),
      ...l.map((f) => `/* ${f} */\n${parts.get(f).code}`),
      ...(list.length ? [`export { ${list.join(", ")} };`] : []),
    ].join("\n") + "\n";
    parser().parse(out[name], { ecmaVersion: "latest", sourceType: "module" }); // a name that is there twice stops it here
  }
  if (Object.values(texts).some((t) => t.includes(MARK))) throw new Error(`a module has ${MARK} in it`);
  const mark = "-" + createHash("sha256").update(JSON.stringify(out)).digest("hex").slice(0, 8);
  const named = (t) => t.replaceAll(MARK, mark);
  return { files: Object.fromEntries(Object.entries(out).map(([f, t]) => [named(f), named(t)])), where: new Map([...where].map(([f, w]) => [f, named(w)])) };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const js = path.join(process.argv[2], "js");
  const all = fs.readdirSync(js).filter((f) => !ALONE.has(f));
  const { files, where } = join(Object.fromEntries(all.map((f) => [f, fs.readFileSync(path.join(js, f), "utf8")])));
  for (const f of all) fs.rmSync(path.join(js, f));
  for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(js, f), t);
  fs.writeFileSync(path.join(process.argv[2], "where.json"), JSON.stringify(Object.fromEntries(where)));
  console.log(`${all.length} modules in ${Object.keys(files).length} files`);
}
