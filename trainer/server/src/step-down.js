// In a container the server starts as root only to take over its data folder, and then gives root up for good.
import fs from "node:fs";
import path from "node:path";

/** Does nothing unless this is root and RUN_AS names a user. `p` and `f` are there for the tests. */
export function stepDown(dir, env = process.env, p = process, f = fs) {
  const user = env.RUN_AS;
  if (!user || p.getuid?.() !== 0) return false;
  const { uid, gid } = ids(user, f);
  f.mkdirSync(dir, { recursive: true });
  // lchown: a link in there must not hand over a file somewhere else.
  for (const x of [dir, ...f.readdirSync(dir).map((n) => path.join(dir, n))]) f.lchownSync(x, uid, gid);
  p.setgroups([gid]);
  p.setgid(gid);
  p.setuid(uid);
  if (p.getuid() === 0) throw new Error("Still root");
  return true;
}
function ids(user, f) {
  const line = f.readFileSync("/etc/passwd", "utf8").split("\n").map((l) => l.split(":")).find((l) => l[0] === user);
  if (!line || !(+line[2] > 0)) throw new Error(`RUN_AS: there is no user ${user} here`);
  return { uid: +line[2], gid: +line[3] };
}
