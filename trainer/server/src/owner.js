// For the person who runs the server. Somebody who signs in with Google needs none of this: naming the address in OWNER_EMAILS is enough.
//   npm run owner -- ana@example.com          makes the password account with this address an owner, and gives it a new password
//   npm run owner -- allow ben@example.com    lets somebody make an account again who was switched off and then deleted theirs
import path from "node:path";
import readline from "node:readline/promises";
import { readConfig } from "./config.js";
import { openDb } from "./db.js";
import { hashPassword } from "./auth.js";
import { people } from "./people.js";

const allow = process.argv[2] === "allow";
const email = (process.argv[allow ? 3 : 2] || "").normalize("NFKC").trim().toLowerCase();
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
if (!email) stop("Say which account: npm run owner -- ana@example.com");
const cfg = readConfig();
const db = openDb(path.join(cfg.dataDir, "pokey.db"));
if (allow) {
  console.log(people(db, cfg, null).forgive(email) ? `${email} can make an account again.` : `${email} was not shut out.`);
  process.exit(0);
}
const user = db.q("SELECT id, created FROM users WHERE email = ?").get(email);
if (!user) stop(`There is no account for ${email} in ${cfg.dataDir}. Create it in the app first.`);
if (!cfg.ownerEmails.includes(email)) stop(`Nothing changed: put ${email} in OWNER_EMAILS as well, then run this again.`);
// Anybody can have signed up with this address. A new password, known only to whoever sits at the server, makes sure it is the right person.
console.log(`The account was made on ${new Date(user.created).toISOString().slice(0, 10)}. It gets a new password, and is signed out everywhere.`);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const pw = await rl.question("New password, at least 10 characters (it shows as you type): ");
rl.close();
if (pw.length < 10 || pw.length > 200) stop("Nothing changed: use 10 to 200 characters.");
const hash = await hashPassword(pw);
db.tx(() => {
  db.q("UPDATE users SET pw = ?, made_owner = 1 WHERE id = ?").run(hash, user.id);
  db.q("DELETE FROM sessions WHERE user = ?").run(user.id);
});
db.close();
console.log(`${email} is an owner now. Sign in with the new password.`);
