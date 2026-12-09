// Shared by the editor and the print page.
const BASE = "<style>body>div{position:relative}.ed-over{outline:3px solid #c62828!important;outline-offset:-3px}[contenteditable]:hover{outline:1px dashed #047878}[contenteditable]:focus{outline:2px solid #047878}img[data-img]{cursor:pointer}</style>";

// Stored pages say src="/img/<id>/std"; images come from the private repo, so they load later (loadImages).
export const withImages = (html, v) => html.replace(/src="\/img\/([a-f0-9]{16})\/std"/g, `data-img="$1" data-v="${v}"`);

export const pageDoc = (html, v = "std") =>
  `<!doctype html><html><head><meta charset="utf-8">${BASE}</head><body>${withImages(html, v)}</body></html>`;

export const loadImages = (root, img) =>
  Promise.all([...root.querySelectorAll("img[data-img]")].map(async (el) => (el.src = await img(el.dataset.img, el.dataset.v))));

// True if any text runs past the page edge or out of a clipped box. `mark` outlines offenders.
export function offPage(d, mark) {
  const page = d.body.querySelector(":scope > div");
  if (!page) return false;
  const p = page.getBoundingClientRect();
  let bad = false;
  for (const el of d.body.querySelectorAll("[contenteditable], p, h1, h2, h3, li, td, span, b, div")) {
    if (el.closest("svg") || ![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
    const r = el.getBoundingClientRect();
    const over = r.bottom > p.bottom + 0.5 || r.right > p.right + 0.5 || el.scrollHeight > el.clientHeight + 2 && getComputedStyle(el).overflow !== "visible";
    if (mark) el.classList.toggle("ed-over", over);
    bad ||= over;
  }
  return bad;
}
