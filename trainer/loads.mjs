// Which modules each screen needs, so that the page can ask for all of them together: node trainer/loads.mjs [web folder]
// Run it after adding a module or an import. It writes js/loads.js and the list in index.html. A module that is missing there still
// loads, only later: one round trip to the host for every step in the chain of imports.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("./web/", import.meta.url));
/** screen: the modules it opens with, those it imports a moment later among them. */
export const SCREENS = {
  home: ["app.js", "home.js", "drills.js", "tutor-plan-view.js"],
  practice: ["practice.js"],
  study: ["study.js", "study-front.js", "study-preflop.js"],
  learn: ["learn.js"],
  tutor: ["tutor-screen.js"],
  progress: ["progress.js"],
  play: ["play.js"],
  quickfire: ["quickfire.js"],
  opening: ["opening-page.js"],
  range: ["range-practice.js"],
  more: ["more.js", "account.js"],
  friends: ["friends.js"],
};
const BEGIN = "<!-- the modules of Home, by trainer/loads.mjs -->\n";
const END = "<!-- end of modules -->\n";

/** Everything `roots` import, one behind the other. Imports made later (`await import`) are left out. */
export function needs(web, roots) {
  const found = new Set(roots);
  for (const f of found) {
    const text = fs.readFileSync(path.join(web, "js", f), "utf8");
    for (const m of text.matchAll(/^(?:import|export)\b[^;"]*?(?:from\s*)?"\.\/([\w-]+\.js)"/gm)) found.add(m[1]);
  }
  return [...found];
}
/** `where`: Map module -> the file that has it, in the hosted copy (bundle.mjs). */
export function lists(web = WEB, where = new Map()) {
  const at = (l) => [...new Set(l.map((f) => where.get(f) || f))];
  const home = needs(web, at(SCREENS.home));
  return Object.fromEntries(Object.entries(SCREENS).map(([k, r]) => [k, needs(web, at(r)).filter((f) => k === "home" || !home.includes(f)).sort()]));
}
/** The two files as they should be: {"js/loads.js": text, "index.html": text}. */
export function texts(web = WEB, where = new Map(), page = fs.readFileSync(path.join(web, "index.html"), "utf8")) {
  const all = lists(web, where);
  const [a, b] = [page.indexOf(BEGIN), page.indexOf(END)];
  if (a < 0 || b < a) throw new Error("index.html has lost its place for the modules");
  return {
    "js/loads.js": `// Written by trainer/loads.mjs: the modules each screen needs beyond those of Home, which index.html names itself.\nwindow.pokeyLoads = {\n${Object.entries(all).filter(([k]) => k !== "home").map(([k, l]) => `  ${k}: ${JSON.stringify(l)},\n`).join("")}};\n`,
    "index.html": page.slice(0, a + BEGIN.length) + all.home.map((f) => `<link rel="modulepreload" href="js/${f}">\n`).join("") + page.slice(b),
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const web = process.argv[2] || WEB;
  for (const [f, t] of Object.entries(texts(web))) fs.writeFileSync(path.join(web, f), t);
}
