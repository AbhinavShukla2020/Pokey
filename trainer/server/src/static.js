// Serves the app's files: right types, compressed, checked by ETag, never outside the folder.
import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { promisify } from "node:util";

const br = promisify(zlib.brotliCompress);
const gz = promisify(zlib.gzip);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json; charset=utf-8", ".svg": "image/svg+xml; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm", ".bin": "application/octet-stream", ".png": "image/png", ".ico": "image/x-icon", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2",
};
const PACK = new Set([".html", ".js", ".mjs", ".css", ".json", ".webmanifest", ".svg", ".txt", ".wasm", ".bin"]);
/** Solved spots, which a device stores only when they are opened (FLOPS in web/sw.js): flops, pots, and the turns, rivers and days solved ahead. Their lists belong to the app. */
export const SPOTS = /^data\/((flops|multi)\/.*\.bin|(late|next|turns|day)\/(?!index\.json$).+\.json)$/;
const KEEP = 64 * 1024 * 1024; // memory for compressed copies
const BIG = 1 << 18; // from here on the best compression takes seconds, and somebody is waiting
const squeeze = (bytes, quality) => br(bytes, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: bytes.length } });
const nameOf = (bytes) => crypto.createHash("sha256").update(bytes).digest("base64url").slice(0, 22);

/** Compress everything once, while the container is built, so that a small machine never has to (src/prepack.js). */
export async function prepack(root, to) {
  await fs.mkdir(to, { recursive: true });
  let count = 0;
  const files = (await fs.readdir(root, { recursive: true, withFileTypes: true })).filter((e) => e.isFile() && PACK.has(path.extname(e.name)));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let e; (e = files.pop()); ) {
      const bytes = await fs.readFile(path.join(e.parentPath, e.name));
      if (bytes.length <= 512) continue;
      await fs.writeFile(path.join(to, nameOf(bytes) + ".br"), await squeeze(bytes, 10));
      count++;
    }
  }));
  return count;
}

export function statics(root, packDir = "") {
  root = path.resolve(root);
  const known = new Map(); // file -> {stamp, promise of hash}
  const packed = new Map(); // hash + encoding -> promise of bytes, oldest first
  let held = 0;

  async function hashOf(file, st) {
    const stamp = `${st.mtimeMs}:${st.size}`;
    const k = known.get(file);
    if (k?.stamp === stamp) return k.p;
    const p = fs.readFile(file).then(nameOf);
    known.set(file, { stamp, p });
    p.catch(() => known.delete(file));
    return p;
  }

  /** Compress once per version of a file and remember the result. */
  function pack(hash, enc, file, size) {
    const key = hash + enc;
    const hit = packed.get(key);
    if (hit) {
      packed.delete(key);
      packed.set(key, hit);
      return hit.p;
    }
    const big = size > BIG;
    const now = () => fs.readFile(file).then((bytes) => (enc === "br" ? squeeze(bytes, big ? 6 : 10) : gz(bytes, { level: big ? 6 : 9 })));
    const p = packDir && enc === "br" ? fs.readFile(path.join(packDir, hash + ".br")).catch(now) : now();
    const item = { p, size: 0 };
    packed.set(key, item);
    p.then((b) => {
      item.size = b.length;
      held += b.length;
      for (const [k, v] of packed) {
        if (held <= KEEP) break;
        if (k === key || !v.size) continue;
        packed.delete(k);
        held -= v.size;
      }
    }, () => packed.delete(key));
    return p;
  }

  /** Turn a request path into a file inside root, or null. */
  async function locate(pathname) {
    let p;
    try {
      p = decodeURIComponent(pathname);
    } catch {
      return null;
    }
    if (/[\0\\]/.test(p) || p.split("/").some((s) => s.startsWith("."))) return null;
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(root, p);
    if (!file.startsWith(root + path.sep) || !TYPES[path.extname(file)]) return null;
    try {
      const real = await fs.realpath(file);
      const base = await fs.realpath(root);
      if (!real.startsWith(base + path.sep)) return null;
      const st = await fs.stat(real);
      return st.isFile() ? { file: real, st } : null;
    } catch {
      return null;
    }
  }

  /** `mayData`: may this visitor have the solver's files? They are told by where the file really lies, however its address was written. */
  async function serve(req, res, pathname, mayData = true) {
    const at = await locate(pathname);
    if (!at) return false;
    if (!mayData && /^data[\\/]/i.test(path.relative(await fs.realpath(root), at.file))) return "account";
    const ext = path.extname(at.file);
    const hash = await hashOf(at.file, at.st);
    const accepts = String(req.headers["accept-encoding"] || "").toLowerCase();
    const takes = (e) => new RegExp(`(^|,)\\s*${e}\\s*(;\\s*q=(?!0(\\.0*)?\\s*(,|$))[\\d.]+\\s*)?(,|$)`).test(accepts);
    const enc = PACK.has(ext) && at.st.size > 512 ? (takes("br") ? "br" : takes("gzip") ? "gzip" : "") : "";
    const etag = `W/"${hash}"`;
    res.setHeader("ETag", etag);
    res.setHeader("Vary", "Accept-Encoding");
    // Always ask whether the copy is current: an answer of "yes" costs almost nothing, and a
    // stale mix of modules would break the app. The service worker keeps launches instant.
    res.setHeader("Cache-Control", mayData === "account" ? "private, no-cache, no-transform" : "no-cache, no-transform");
    if (String(req.headers["if-none-match"] || "").split(",").some((t) => t.trim().replace(/^W\//, "") === `"${hash}"`)) {
      res.writeHead(304).end();
      return true;
    }
    const body = enc && (await pack(hash, enc, at.file, at.st.size));
    res.setHeader("Content-Type", TYPES[ext]);
    if (enc) res.setHeader("Content-Encoding", enc);
    const size = enc ? body.length : at.st.size;
    res.setHeader("Content-Length", size);
    res.writeHead(200);
    if (enc || !size || req.method === "HEAD") res.end(req.method === "HEAD" || !size ? undefined : body);
    // Straight from the disk, so that slow readers do not each hold a whole file in memory.
    else pipeline(createReadStream(at.file, { end: size - 1 }), res, () => {});
    return true;
  }

  /** What the service worker keeps: [path, version, bytes]; solved spots are listed apart, as they are fetched when opened. */
  let list = { until: 0 };
  async function precache() {
    if (list.until > Date.now()) return list.text;
    const shell = [];
    const flops = [];
    const walk = async (dir) => {
      for (const e of (await fs.readdir(path.join(root, dir), { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const rel = dir + e.name;
        if (e.name.startsWith(".") || e.name === "node_modules") continue;
        if (e.isDirectory()) await walk(rel + "/");
        else if (e.isFile() && TYPES[path.extname(e.name)] && rel !== "sw.js" && rel !== "package.json") {
          const file = path.join(root, rel);
          const st = await fs.stat(file);
          (SPOTS.test(rel) ? flops : shell).push([rel, await hashOf(file, st), st.size]);
        }
      }
    };
    await walk("");
    const version = crypto.createHash("sha256").update(JSON.stringify([shell, flops])).digest("base64url").slice(0, 16);
    list = { until: Date.now() + 2000, text: JSON.stringify({ version, shell, flops }) };
    return list.text;
  }

  return { serve, precache };
}
