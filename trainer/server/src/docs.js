// The player's documents. Each account has its own counter: every accepted write takes the next
// number, and "everything after number N" is what a device asks for. Clocks never decide what is sent.
import { tallyOf } from "./tally.js";

export const KINDS = new Set(["sessions", "cards", "chats", "meta"]);
export const ID = /^[A-Za-z0-9_-]{1,128}$/;
const LATEST = 8.64e15; // the largest time a Date can hold

/** Deeper than anything the app writes. SQLite's own JSON functions, which the owner's page uses, give up at 1,000. */
const DEEP = 100;
const tooDeep = (v, left = DEEP) => !!v && typeof v === "object" && (left === 0 || Object.values(v).some((x) => tooDeep(x, left - 1)));

export class DocError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function docs(db, { maxDocBytes, maxUserBytes, maxUserDocs, syncPageBytes }) {
  return {
    /** Keep a document if it is newer than the one we have. */
    put(user, kind, id, doc) {
      if (!KINDS.has(kind)) throw new DocError(400, "Unknown kind of document.", "bad_kind");
      if (typeof id !== "string" || !ID.test(id)) throw new DocError(400, "That id is not allowed.", "bad_id");
      if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new DocError(400, "The document is missing.", "bad_doc");
      if (!Number.isSafeInteger(doc.at) || doc.at < 0 || doc.at > LATEST) throw new DocError(400, "The document has no valid time.", "bad_doc");
      // A device from before January 2027 calls what the tutor should not remember `gone`. Others like it would take that for a
      // deletion, so it gets its new name here too (mend in web/js/join.js).
      if (kind === "meta" && id === "tutor-memory" && doc.gone && typeof doc.gone === "object") {
        const { gone, ...rest } = doc;
        doc = { ...rest, dropped: { ...gone, ...rest.dropped } };
      }
      if (tooDeep(doc)) throw new DocError(400, "The document is nested too deeply.", "bad_doc");
      let body;
      try {
        body = JSON.stringify(doc.gone === true ? { gone: true, at: doc.at } : doc);
      } catch {
        throw new DocError(400, "The document is nested too deeply.", "bad_doc");
      }
      const size = Buffer.byteLength(body);
      if (size > maxDocBytes) throw new DocError(413, "That document is too large.", "doc_too_large");
      return db.tx(() => {
        const old = db.q("SELECT at, length(CAST(body AS BLOB)) AS size FROM docs WHERE user = ? AND kind = ? AND id = ?").get(user, kind, id);
        if (old && old.at >= doc.at) return { kept: false };
        const u = db.q("SELECT seq, bytes, ndocs FROM users WHERE id = ?").get(user);
        if (!u) throw new DocError(401, "Sign in first.", "signed_out"); // deleted while this was on its way
        const bytes = u.bytes + size - (old?.size || 0);
        const n = u.ndocs + (old ? 0 : 1);
        // Shrinking and deleting always work, so a full account can be tidied.
        if ((bytes > maxUserBytes && size > (old?.size || 0) && doc.gone !== true) || (n > maxUserDocs && !old)) throw new DocError(413, "This account is full.", "account_full");
        const seq = u.seq + 1;
        db.q("UPDATE users SET seq = ?, bytes = ?, ndocs = ? WHERE id = ?").run(seq, bytes, n, user);
        db.q(`INSERT INTO docs (user, kind, id, at, seq, body) VALUES (?,?,?,?,?,?)
              ON CONFLICT (user, kind, id) DO UPDATE SET at = excluded.at, seq = excluded.seq, body = excluded.body`).run(user, kind, id, doc.at, seq, body);
        const t = tallyOf(kind, doc);
        if (t) db.q("INSERT OR REPLACE INTO tally (user, kind, id, n, graded, good, wrong, last) VALUES (?,?,?,?,?,?,?,?)").run(user, kind, id, t.n, t.graded, t.good, t.wrong, t.last);
        else db.q("DELETE FROM tally WHERE user = ? AND kind = ? AND id = ?").run(user, kind, id);
        return { kept: true };
      });
    },
    /** Documents written after `since`, oldest first, as JSON text. A long list comes in pages. */
    since(user, since) {
      // Reads run to the end without yielding, so no write can land in the middle of a page.
      const top = db.q("SELECT seq FROM users WHERE id = ?").get(user).seq;
      if (since > top) since = 0; // the database was restored from an older copy
      const out = [];
      let size = 0;
      let now = top;
      let more = false;
      for (const r of db.q("SELECT kind, id, seq, body FROM docs WHERE user = ? AND seq > ? ORDER BY seq").iterate(user, since)) {
        if (size > syncPageBytes) {
          more = true;
          break;
        }
        out.push(`{"kind":"${r.kind}","id":"${r.id}","doc":${r.body}}`);
        size += r.body.length;
        now = r.seq;
      }
      return `{"now":${more ? now : top},"more":${more},"docs":[${out.join(",")}]}`;
    },
  };
}
