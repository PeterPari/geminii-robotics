// Portfolio data lives in a private GitHub repo; this talks to it with the team token (see unlock()).
// Works in the browser and in Node (for tests).
const REPO = "PeterPari/geminii-portfolio-data";
const API = `https://api.github.com/repos/${REPO}/contents/`;
let token = globalThis.localStorage?.getItem("ghToken") ?? "";
export let name = globalThis.localStorage?.getItem("name") ?? "";

export class AuthError extends Error {}

async function gh(path, opts = {}, accept = "application/vnd.github+json") {
  if (!token) throw new AuthError();
  const r = await fetch(API + path, {
    cache: "no-store",
    ...opts,
    headers: { authorization: `Bearer ${token}`, accept, "x-github-api-version": "2022-11-28", ...opts.headers },
  });
  if (r.status === 401) { forget(); throw new AuthError(); }
  return r;
}

const utf8 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
async function base64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const file = (n) => `pages/${String(n).padStart(2, "0")}.html`;

// ---------- login: key.json holds the token encrypted with the team password (made by lock.mjs)
export async function unlock(password, who, key) {
  const b = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const aes = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: b(key.salt), iterations: key.iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  try {
    token = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b(key.iv) }, aes, b(key.ct)));
  } catch {
    return false; // wrong password
  }
  name = who;
  globalThis.localStorage?.setItem("ghToken", token);
  globalThis.localStorage?.setItem("name", name);
  return true;
}
export function forget() { token = ""; globalThis.localStorage?.removeItem("ghToken"); }
export const setToken = (t) => (token = t); // tests only

// ---------- pages
export async function index() {
  return JSON.parse(utf8((await (await gh("pages/index.json")).json()).content));
}

/** { n: sha } for every page: one request, used to notice edits from other devices. */
export async function shas() {
  const list = await (await gh("pages")).json();
  return Object.fromEntries(list.filter((f) => f.name.endsWith(".html")).map((f) => [Number(f.name.slice(0, 2)), f.sha]));
}

export async function page(n) {
  const r = await gh(file(n));
  if (!r.ok) throw new Error(`page ${n}: ${r.status}`);
  const j = await r.json();
  return { html: utf8(j.content), sha: j.sha };
}

/** Saves if the page is still at `sha`. Returns { sha } or { conflict: { html, sha } } when someone else saved first. */
export async function save(n, html, sha) {
  for (let tries = 0; ; tries++) {
    const r = await gh(file(n), {
      method: "PUT",
      body: JSON.stringify({ message: `Edit page ${String(n).padStart(2, "0")}${name ? ` (${name})` : ""}`, content: await base64(new Blob([html])), sha }),
    });
    if (r.ok) return { sha: (await r.json()).content.sha };
    if (r.status !== 409 && r.status !== 422) throw new Error(`save ${n}: ${r.status}`);
    const cur = await page(n);
    // Same sha = the branch moved under us (another file saved at the same moment), not a real conflict.
    if (cur.sha !== sha || tries > 2) return { conflict: cur };
  }
}

// ---------- images: img/<id>/{low,std,high,full}, immutable, cached in the browser
const urls = new Map();
export function img(id, v) {
  const key = `img/${id}/${v}`;
  if (!urls.has(key)) urls.set(key, (async () => {
    const cache = await globalThis.caches?.open("portfolio-img");
    let r = await cache?.match(key);
    if (!r) {
      r = await gh(key, {}, "application/vnd.github.raw");
      if (!r.ok) throw new Error(`${key}: ${r.status}`);
      await cache?.put(key, r.clone());
    }
    return URL.createObjectURL(await r.blob());
  })());
  return urls.get(key);
}

export async function putImg(id, v, blob) {
  const r = await gh(`img/${id}/${v}`, { method: "PUT", body: JSON.stringify({ message: `Image ${id} ${v}${name ? ` (${name})` : ""}`, content: await base64(blob) }) });
  if (!r.ok && r.status !== 422) throw new Error(`upload ${id}/${v}: ${r.status}`); // 422 = already there (same picture)
}
