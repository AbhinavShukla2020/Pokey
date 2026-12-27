// Files of solved flops and pots kept on this device, so that the hosted copy does not fetch them again. (Our own server has js/sw.js for
// that, and the iPhone app ships its files.) A file is known by its name, which holds the start of its sum; js/stored.js checks that each
// time. Together they take MOST bytes at most: what was not opened for longest goes first. Where a page may not store anything, or nothing
// fits any more, every call here says no and the app fetches as before.

export const MOST = 80e6;
const SLOW = 1500; // an iPhone sometimes never answers; then the network is quicker

let base;
const db = () => (base ??= new Promise((res) => {
  try {
    const q = indexedDB.open("pokey-files", 1);
    q.onupgradeneeded = () => (q.result.createObjectStore("notes", { keyPath: "name" }), q.result.createObjectStore("files"));
    q.onsuccess = () => {
      q.result.onclose = () => (base = null);
      res(q.result);
    };
    q.onerror = q.onblocked = () => res(null);
  } catch {
    res(null);
  }
}));
/** Runs `fn(notes, files)` in one transaction: {done, value}, or null when it did not go through. */
async function act(mode, fn) {
  const d = await db();
  if (!d) return null;
  return new Promise((res) => {
    try {
      const t = d.transaction(["notes", "files"], mode);
      const q = fn(t.objectStore("notes"), t.objectStore("files"));
      t.oncomplete = () => res({ done: true, value: q?.result });
      t.onerror = t.onabort = () => res(null);
    } catch {
      base = null; // the connection was cut in the background: opened anew next time
      res(null);
    }
  });
}
const soon = (p) => {
  let t;
  return Promise.race([p, new Promise((r) => (t = setTimeout(r, SLOW, null)))]).finally(() => clearTimeout(t));
};

/** The bytes of a file, or null. */
export async function take(name) {
  const b = (await soon(act("readonly", (_, f) => f.get(name))))?.value;
  if (!b) return null;
  act("readwrite", (n) => n.put({ name, size: b.byteLength, at: Date.now() }));
  return b;
}
export const drop = (name) => act("readwrite", (n, f) => (n.delete(name), f.delete(name)));

let line = Promise.resolve(); // one after the other, or two files at once would both count the same room as free
/** Keep a file. `most` is the room for all of them. Resolves to whether it is kept; never fails. */
export const keep = (name, bytes, most = MOST) => (line = line.then(async () => {
  if (bytes.byteLength > most / 4) return false; // one file must not push out all the others
  const old = ((await act("readonly", (n) => n.getAll()))?.value || []).filter((x) => x.name !== name).sort((a, b) => a.at - b.at);
  const free = async (room) => {
    let all = old.reduce((s, x) => s + x.size, 0);
    while (old.length && all > room) {
      const x = old.shift();
      all -= x.size;
      await drop(x.name);
    }
  };
  const put = () => act("readwrite", (n, f) => (n.put({ name, size: bytes.byteLength, at: Date.now() }), f.put(bytes, name)));
  await free(most - bytes.byteLength);
  if (await put()) return true;
  // The device is fuller than we may be: make do with half, once.
  if (!old.length) return false;
  await free(old.reduce((s, x) => s + x.size, 0) / 2);
  return !!(await put());
}).catch(() => false));
