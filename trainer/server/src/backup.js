// A whole copy of the database in one file, made while the server runs:  node src/backup.js [file]
// It holds everybody's history, addresses and scrambled passwords. Keep it as you would keep those.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { readConfig } from "./config.js";

const dir = path.resolve(readConfig().dataDir);
const from = path.join(dir, "pokey.db");
const to = path.resolve(process.argv[2] || path.join(dir, "backup.db"));
if (!fs.existsSync(from)) {
  console.error(`There is no database in ${dir}.`);
  process.exit(1);
}
if ([from, from + "-wal", from + "-shm"].includes(to)) {
  console.error("That is the database itself. Name another file.");
  process.exit(1);
}
// Only an earlier copy with the usual name is replaced.
if (!process.argv[2]) fs.rmSync(to, { force: true });
if (fs.existsSync(to)) {
  console.error(`${to} is already there. Name another file.`);
  process.exit(1);
}
fs.closeSync(fs.openSync(to, "wx", 0o600));
const db = new DatabaseSync(from);
db.exec("PRAGMA busy_timeout = 10000");
try {
  db.prepare("VACUUM INTO ?").run(to);
} catch (e) {
  fs.rmSync(to, { force: true }); // half a copy is of no use, and on a full disk it would keep the site from saving anything
  console.error(`No copy was made: ${e.message}.`);
  process.exit(1);
}
const n = db.prepare("SELECT count(*) AS n FROM users").get().n;
db.close();
console.log(`${n} account${n === 1 ? "" : "s"} copied to ${to} (${(fs.statSync(to).size / 1e6).toFixed(1)} MB).`);
