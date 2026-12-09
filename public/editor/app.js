// Portfolio editor: click text or images on the page to edit. Every save is a commit to the private data repo.
import { pageDoc, loadImages, offPage } from "./page.js";
import * as gh from "./gh.js";

const $ = (s) => document.querySelector(s);
const frame = $("#page"), rail = $("#rail"), sync = $("#sync");
let pages = [];          // [{n, title, file, html, sha}]
let cur = 0, dirty = false, timer = 0, queue = Promise.resolve(), saveSeq = 0;
const SAVE_DELAY = 3000; // each save is a commit; GitHub allows ~500 commits an hour per token

// ---------- login: password unlocks the GitHub token in key.json
async function call(fn) {
  for (;;) {
    try { return await fn(); } catch (e) { if (!(e instanceof gh.AuthError)) throw e; await login(); }
  }
}

function login() {
  const dlg = $("#loginDlg"), form = $("#loginForm");
  form.name.value = gh.name;
  if (!dlg.open) dlg.showModal();
  return new Promise((done) => {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const key = await (await fetch("./key.json", { cache: "no-store" })).json();
      const ok = await gh.unlock(form.password.value, form.name.value.trim(), key);
      $("#loginErr").hidden = ok;
      form.password.setAttribute("aria-invalid", String(!ok));
      if (!ok) return;
      form.password.value = "";
      dlg.close();
      done();
    };
  });
}

const setSync = (s) => (sync.dataset.state = s);

// ---------- rendering
function thumb(n) {
  const b = rail.children[n], f = b.querySelector("iframe");
  f.srcdoc = pageDoc(pages[n].html, "low");
  f.onload = async () => {
    await loadImages(f.contentDocument, gh.img);
    b.classList.toggle("over", offPage(f.contentDocument, false));
  };
}

function buildRail() {
  rail.innerHTML = pages.map((p) => `<button class="thumb" aria-label="${p.title}">
    <div class="box"><iframe tabindex="-1" aria-hidden="true"></iframe></div>
    <span class="num">${p.n ? String(p.n).padStart(2, "0") : "◆"}</span><i class="warn" data-lucide="triangle-alert"></i></button>`).join("");
  lucide.createIcons();
  [...rail.children].forEach((b, n) => { b.onclick = () => show(n); thumb(n); });
}

function fit() {
  const w = Math.min(1, ($("#stage").clientWidth - 16) / 816);
  frame.style.transform = `scale(${w})`;
  Object.assign($("#wrap").style, { width: `${816 * w}px`, height: `${1056 * w}px` });
}

async function show(n) {
  if (dirty || timer) await flush();
  cur = n;
  [...rail.children].forEach((b, i) => (i === n ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  frame.srcdoc = pageDoc(pages[n].html);
}

frame.onload = async () => {
  const d = frame.contentDocument;
  for (const el of d.body.querySelectorAll("*")) {
    if (el.closest("svg, [contenteditable]") || ["STYLE", "SCRIPT", "IMG", "BR"].includes(el.tagName)) continue;
    if ([...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) el.contentEditable = "true";
  }
  d.addEventListener("input", changed);
  // Plain text only: paste as text, no drops, no bold/italic shortcuts (plaintext-only forces pre-wrap, which print would not match).
  d.addEventListener("paste", (e) => { e.preventDefault(); d.execCommand("insertText", false, e.clipboardData.getData("text/plain").replace(/\s*\n\s*/g, " ")); });
  d.addEventListener("drop", (e) => e.preventDefault());
  d.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && /^[biu]$/i.test(e.key)) return e.preventDefault();
    if (e.key !== "Enter" || !e.target.isContentEditable) return;
    e.preventDefault(); // default Enter would insert a <div>
    const sel = d.getSelection(), r = sel.getRangeAt(0), br = d.createElement("br");
    r.deleteContents(); r.insertNode(br); r.setStartAfter(br); r.collapse(true);
    sel.removeAllRanges(); sel.addRange(r);
    changed();
  });
  d.addEventListener("click", (e) => { if (e.target.dataset?.img) editImage(e.target); });
  await call(() => loadImages(d, gh.img));
  check();
};

function check() {
  rail.children[cur].classList.toggle("over", offPage(frame.contentDocument, true));
}

// ---------- saving
function serialize() {
  const body = frame.contentDocument.body.cloneNode(true);
  body.querySelectorAll("[contenteditable]").forEach((e) => e.removeAttribute("contenteditable"));
  body.querySelectorAll(".ed-over").forEach((e) => { e.classList.remove("ed-over"); if (!e.classList.length) e.removeAttribute("class"); });
  body.querySelectorAll("img[data-img]").forEach((e) => {
    e.setAttribute("src", `/img/${e.dataset.img}/std`);
    e.removeAttribute("data-img"); e.removeAttribute("data-v");
  });
  return body.innerHTML;
}

function changed() {
  dirty = true;
  check();
  clearTimeout(timer);
  timer = setTimeout(flush, SAVE_DELAY);
}

function flush() {
  clearTimeout(timer);
  timer = 0;
  return (queue = queue.then(save));
}

async function save() {
  if (!dirty) return;
  const n = cur, html = serialize();
  dirty = false;
  saveSeq++;
  setSync("busy");
  try {
    const r = await call(() => gh.save(n, html, pages[n].sha));
    if (r.conflict) return conflict(n, html, r.conflict);
    Object.assign(pages[n], { html, sha: r.sha });
    setSync("ok");
    thumb(n);
  } catch (e) {
    console.error(e);
    dirty = true;
    setSync("err");
  }
}

function conflict(n, mine, theirs) {
  const dlg = $("#conflictDlg");
  dlg.showModal();
  return new Promise((done) => {
    $("#reloadBtn").onclick = () => {
      Object.assign(pages[n], theirs);
      if (n === cur) frame.srcdoc = pageDoc(theirs.html);
      thumb(n); setSync("ok"); dlg.close(); done();
    };
    $("#keepBtn").onclick = () => {
      Object.assign(pages[n], { sha: theirs.sha, html: mine });
      dirty = true; dlg.close(); done(); flush();
    };
  });
}

// ---------- sync from other devices (one request: the sha of every page)
async function poll() {
  if (dirty || timer || document.querySelector("dialog[open]")) return;
  const seq = saveSeq;
  const shas = await call(gh.shas);
  for (const p of pages) {
    if (shas[p.n] === p.sha) continue;
    const fresh = await call(() => gh.page(p.n));
    if (seq !== saveSeq || dirty) return; // a save started meanwhile; next poll decides
    Object.assign(p, fresh);
    thumb(p.n);
    if (p.n === cur) frame.srcdoc = pageDoc(fresh.html);
  }
}
setInterval(() => poll().catch(console.error), 20000);
addEventListener("focus", () => poll().catch(console.error));
addEventListener("beforeunload", (e) => { if (dirty || timer) { flush(); e.preventDefault(); } });

// ---------- images
const QUAL = { low: 1000, std: 2000, high: 3200 };
let cropper = null, newFile = null, target = null;

async function editImage(img) {
  target = img; newFile = null;
  $("#altInput").value = img.alt;
  $("#imgErr").hidden = true;
  const ci = $("#cropImg");
  ci.src = await call(() => gh.img(img.dataset.img, "full"));
  $("#imgDlg").showModal();
  cropper?.destroy();
  cropper = new Cropper(ci, { aspectRatio: img.clientWidth / img.clientHeight, viewMode: 1, autoCropArea: 1, background: false });
}

$("#replaceBtn").onclick = () => $("#fileInput").click();
$("#fileInput").onchange = (e) => {
  newFile = e.target.files[0];
  if (newFile) cropper.replace(URL.createObjectURL(newFile));
  e.target.value = "";
};
$("#imgCancel").onclick = () => $("#imgDlg").close();
$("#imgDlg").onclose = () => { cropper?.destroy(); cropper = null; };

// Encode a canvas; shrink until under ~5.5 MB so uploads stay quick.
async function encode(canvas, type) {
  for (let c = canvas; ; ) {
    const b = await new Promise((r) => c.toBlob(r, type, 0.92));
    if (b.size < 5.5e6) return b;
    const s = document.createElement("canvas");
    s.width = c.width * 0.85; s.height = c.height * 0.85;
    s.getContext("2d").drawImage(c, 0, 0, s.width, s.height);
    c = s;
  }
}

const isPng = async (blob) => new Uint8Array(await blob.slice(0, 4).arrayBuffer()).join() === "137,80,78,71";

function imgErr(msg) {
  const e = $("#imgErr"); e.hidden = false; e.querySelector("span").textContent = msg;
}

$("#imgSave").onclick = async () => {
  const btn = $("#imgSave");
  btn.setAttribute("aria-busy", "true");
  try {
    const src = cropper.image; // the full-size <img> Cropper renders from
    if (!src.naturalWidth) return imgErr("Unsupported image");
    const blobs = {};
    if (newFile) {
      const s = Math.min(1, 3200 / Math.max(src.naturalWidth, src.naturalHeight));
      const c = Object.assign(document.createElement("canvas"), { width: src.naturalWidth * s, height: src.naturalHeight * s });
      c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
      blobs.full = await encode(c, newFile.type === "image/png" ? "image/png" : "image/jpeg");
    } else blobs.full = await (await fetch(src.src)).blob();
    const type = (await isPng(blobs.full)) ? "image/png" : "image/jpeg";
    for (const [v, px] of Object.entries(QUAL))
      blobs[v] = await encode(cropper.getCroppedCanvas({ maxWidth: px, maxHeight: px, imageSmoothingQuality: "high" }), type);
    const hash = await crypto.subtle.digest("SHA-256", await blobs.high.arrayBuffer());
    const id = [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
    for (const [v, b] of Object.entries(blobs)) await call(() => gh.putImg(id, v, b));
    Object.assign(target.dataset, { img: id, v: "std" });
    target.src = URL.createObjectURL(blobs.std);
    target.alt = $("#altInput").value;
    $("#imgDlg").close();
    changed();
  } catch (e) {
    console.error(e);
    imgErr("Upload failed");
  } finally {
    btn.removeAttribute("aria-busy");
  }
};

// ---------- PDF
$("#pdfBtn").onclick = async () => { await flush(); $("#pdfDlg").showModal(); };
$("#pdfDlg").onclick = (e) => {
  if (e.target.dataset.q) open(`./print.html?q=${e.target.dataset.q}`);
  if (e.target.dataset.q || e.target === e.currentTarget) $("#pdfDlg").close();
};

// ---------- start
lucide.createIcons();
addEventListener("resize", fit);
const list = await call(gh.index);
pages = await call(() => Promise.all(list.map(async (p) => ({ ...p, ...(await gh.page(p.n)) }))));
buildRail();
fit();
show(0);
