// For the owner of the server, when someone has forgotten their password:
//   npm run set-password -- ana@example.com
// It asks for the new password and signs that account out everywhere.
import path from "node:path";
import readline from "node:readline/promises";
import { readConfig } from "./config.js";
import { openDb } from "./db.js";
import { hashPassword } from "./auth.js";

const email = (process.argv[2] || "").trim().toLowerCase();
const cfg = readConfig();
const db = openDb(path.join(cfg.dataDir, "pokey.db"));
const user = db.q("SELECT id FROM users WHERE email = ?").get(email);
if (!user) {
  console.error(email ? `There is no account for ${email} in ${cfg.dataDir}.` : "Say which account: npm run set-password -- ana@example.com");
  process.exit(1);
}
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const pw = await rl.question("New password, at least 10 characters (it shows as you type): ");
rl.close();
if (pw.length < 10 || pw.length > 200) {
  console.error("Nothing changed: use 10 to 200 characters.");
  process.exit(1);
}
const hash = await hashPassword(pw);
db.tx(() => {
  db.q("UPDATE users SET pw = ? WHERE id = ?").run(hash, user.id);
  db.q("DELETE FROM sessions WHERE user = ?").run(user.id);
});
db.close();
console.log(`Password changed for ${email}.`);
