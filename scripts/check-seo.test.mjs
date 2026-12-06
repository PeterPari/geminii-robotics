// Run: deno task test
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSite, isVerificationFile, parseTags, SITE } from "./check-seo.mjs";

const desc = "A description that is comfortably long enough to pass the minimum length check for this test page.";
const page = (path, { title = `Page ${path}`, description = `${desc} ${path}`, body = "<h1>Hi</h1>", head = "" } = {}) =>
	`<html><head><title>${title}</title><meta name=description content="${description}"><link href=${SITE}${path} rel=canonical>` +
	`<script type=application/ld+json>{"@type":"WebPage"}</script>${head}</head><body>${body}</body></html>`;

const errorsFor = (pages, sitemap) => checkSite(pages, sitemap).join("\n");

test("a clean site passes", () => {
	const pages = { "/": page("/", { body: '<h1>Home</h1><a href="/team/#faq">x</a><img src=/a.png alt="">' }), "/team/": page("/team/", { body: "<h1 id=faq>Team</h1>" }) };
	assert.deepEqual(checkSite(pages, [`${SITE}/`, `${SITE}/team/`]), []);
});

test("parses minified, unquoted attributes and ignores tags inside scripts", () => {
	const tags = parseTags(`<img alt class="a b" src=/x.png loading=lazy><script>const s = "<h1>";</script>`);
	assert.equal(tags.filter((t) => t.name === "h1").length, 0);
	assert.deepEqual(tags[0].attrs, { alt: "", class: "a b", src: "/x.png", loading: "lazy" });
});

test("flags missing or bad on-page basics", () => {
	const out = errorsFor({ "/": page("/", { title: "x".repeat(61), description: "short", body: "<h1>a</h1><h1>b</h1><img src=/p.png>" }) });
	assert.match(out, /title is 61 chars/);
	assert.match(out, /meta description is 5 chars/);
	assert.match(out, /has 2 <h1> tags/);
	assert.match(out, /<img src=\/p.png> has no alt/);
});

test("flags duplicate titles and descriptions across pages", () => {
	const same = { title: "Same", description: desc };
	assert.match(errorsFor({ "/a/": page("/a/", same), "/b/": page("/b/", same) }), /\/b\/: duplicate title \(same as \/a\/\)[\s\S]*duplicate description/);
});

test("flags http links, broken links and missing anchors", () => {
	const out = errorsFor({ "/": page("/", { body: '<h1>x</h1><a href="http://example.com">a</a><a href=/gone/>b</a><a href="/#nope">c</a>' }) });
	assert.match(out, /insecure http:\/\/ link/);
	assert.match(out, /broken internal link: \/gone\//);
	assert.match(out, /link to missing anchor: \/#nope/);
});

test("checks the canonical and the sitemap both ways", () => {
	const pages = { "/": page("/"), "/x/": page("/x/").replace(`${SITE}/x/`, `${SITE}/y/`), "/hidden/": page("/hidden/", { head: '<meta name=robots content="noindex, follow">' }) };
	const out = errorsFor(pages, [`${SITE}/`, `${SITE}/hidden/`, `${SITE}/ghost/`]);
	assert.match(out, /\/x\/: canonical is https:\/\/geminii.browning.edu\/y\//);
	assert.match(out, /\/x\/: indexable page is missing from the sitemap/);
	assert.match(out, /sitemap lists .*\/hidden\/, which is noindex/);
	assert.match(out, /sitemap lists .*\/ghost\/, which isn't a built page/);
});

test("noindex pages skip ranking checks but still need alt text", () => {
	const out = errorsFor({ "/404.html": page("/404.html", { title: "", body: "<img src=/a.png>", head: "<meta name=robots content=noindex>" }) });
	assert.doesNotMatch(out, /title|canonical|h1/);
	assert.match(out, /has no alt/);
});

test("search-engine verification files aren't treated as pages", () => {
	assert.ok(isVerificationFile("google1470fda808335998.html"));
	assert.ok(!isVerificationFile("index.html"));
	assert.ok(!isVerificationFile("google.html"));
});
