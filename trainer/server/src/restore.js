// Putting a copy back: it lies in the data folder as restore.db when the server starts, and takes the place of the database.
// The database that was there is kept beside it, so nothing is lost by restoring the wrong one.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

/** Returns a sentence for the log, or "" when there is nothing to put back. A file that is not a whole Pokey database is left alone. */
export function restore(dir, now = new Date()) {
  const from = path.join(dir, "restore.db");
  const to = path.join(dir, "pokey.db");
  if (!fs.existsSync(from)) return "";
  let n;
  try {
    const db = new DatabaseSync(from);
    try {
      if (db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw new Error("damaged");
      n = db.prepare("SELECT count(*) AS n FROM users").get().n;
      db.prepare("SELECT count(*) AS n FROM docs").get();
      db.exec("DELETE FROM sessions"); // a sign-in ended since the copy was made, on a lost phone for example, must not come back
      db.exec("PRAGMA journal_mode = DELETE"); // so that all of it is in the one file
    } finally {
      db.close();
    }
  } catch {
    const aside = path.join(dir, `not-restored-${now.getTime()}.db`);
    fs.renameSync(from, aside);
    return `restore.db is not a whole copy of a Pokey database. Nothing was changed; it is now ${path.basename(aside)}.`;
  }
  const kept = `before-restore-${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}.db`;
  if (fs.existsSync(to)) {
    const old = new DatabaseSync(to);
    old.exec("PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE");
    old.close();
    fs.renameSync(to, path.join(dir, kept));
  }
  for (const x of ["-wal", "-shm"]) fs.rmSync(to + x, { force: true });
  fs.renameSync(from, to);
  fs.chmodSync(to, 0o600);
  return `Restored: ${n} account${n === 1 ? "" : "s"}. The database from before is kept as ${kept}.`;
}
