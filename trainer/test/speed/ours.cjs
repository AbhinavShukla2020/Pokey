// Where a module of the app is in a hosted copy, whose files of modules have several each (trainer/bundle.mjs).
const fs = require("fs");
const path = require("path");

/** The file that has this module: "tree.js" -> "js/lessons.js". */
exports.fileOf = (dir, f) => {
  const mark = `/* ${path.basename(f)} */\n`;
  const x = fs.readdirSync(path.join(dir, "js")).find((g) => fs.readFileSync(path.join(dir, "js", g), "utf8").includes(mark));
  if (!x) throw new Error(`${f} is in no file of ${dir}`);
  return "js/" + x;
};
/** The same as a pattern for the test host. */
exports.like = (dir, f) => exports.fileOf(dir, f).replace(".", "\\.");
/** For p.evaluate: the file, and the name that the module's exports have there. Only for modules that bundle.mjs names in SEEN, or that are imported later. */
exports.ours = (dir, f) => [exports.fileOf(dir, f), "$" + path.basename(f, ".js").replace(/-/g, "_")];
/** The text of the file with this module, without a name that js/app.js asks it for: such a page cannot start. (A name that only a later screen needs would be missed there, not here.) */
exports.lose = (dir, f) => {
  const file = exports.fileOf(dir, f);
  const text = fs.readFileSync(path.join(dir, file), "utf8");
  const asked = fs.readFileSync(path.join(dir, "js/app.js"), "utf8").match(new RegExp(`^import \\{ (.*) \\} from "\\./${path.basename(file).replace(".", "\\.")}";$`, "m"))?.[1].split(", ") || [];
  const at = text.lastIndexOf("\nexport { ");
  const names = text.slice(at + 10).split(" }")[0].split(", ");
  const i = names.findIndex((n) => asked.includes(n));
  if (at < 0 || i < 0) throw new Error(`js/app.js asks ${file} for nothing`);
  names[i] += " as wasCalledOtherwise";
  return `${text.slice(0, at)}\nexport { ${names.join(", ")} };\n`;
};
