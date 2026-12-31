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
/** The text of a file that no longer has one of the names the others ask it for. */
exports.lose = (text) => {
  const at = text.lastIndexOf("\nexport { ");
  const names = text.slice(at + 10).split(" }")[0].split(", ");
  const i = names.findIndex((n) => !n.startsWith("$") && !n.includes(" as "));
  if (at < 0 || i < 0) throw new Error("no name to lose");
  names[i] += " as wasCalledOtherwise";
  return `${text.slice(0, at)}\nexport { ${names.join(", ")} };\n`;
};
