// Build-time SEO check: fails the deploy if a page loses its title, description, H1, canonical,
// alt text or schema, links over http://, or links to a page or #anchor that doesn't exist.
// Run after `deno task build`:  deno task check:seo   (tests: deno task test)
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

export const SITE = "https://geminii.browning.edu";
export const LIMITS = { title: 60, descMin: 70, descMax: 160 };

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) =>
	s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
		e[0] === "#" ? String.fromCodePoint(parseInt(e.slice(1).replace(/^x/i, "0x"))) : (ENTITIES[e.toLowerCase()] ?? m),
	);

/** Every start tag as { name, attrs }, ignoring what's inside <script>, <style> and comments. Handles unquoted (minified) attributes. */
export function parseTags(html) {
	const body = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)\b([^>]*)>[\s\S]*?<\/\1>/gi, "<$1$2>");
	const tags = [];
	for (const [, name, rest = ""] of body.matchAll(/<([a-z][\w-]*)(\s[^>]*)?>/gi)) {
		const attrs = {};
		for (const [, k, v = ""] of rest.matchAll(/([^\s=/>]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)) {
			attrs[k.toLowerCase()] = decode(v.replace(/^["']|["']$/g, ""));
		}
		tags.push({ name: name.toLowerCase(), attrs });
	}
	return tags;
}

/** Facts about one page that the checks need. */
export function analyzePage(html) {
	const tags = parseTags(html);
	const meta = (n) => tags.find((t) => t.name === "meta" && t.attrs.name === n)?.attrs.content;
	const title = html.match(/<title>([\s\S]*?)<\/title>/i);
	return {
		title: title ? decode(title[1]).trim() : undefined,
		description: meta("description"),
		robots: meta("robots") ?? "",
		canonical: tags.find((t) => t.name === "link" && t.attrs.rel === "canonical")?.attrs.href,
		h1Count: tags.filter((t) => t.name === "h1").length,
		imgsMissingAlt: tags.filter((t) => t.name === "img" && !("alt" in t.attrs)).map((t) => t.attrs.src ?? "?"),
		ids: new Set(tags.map((t) => t.attrs.id).filter(Boolean)),
		links: tags.flatMap((t) => ["href", "src"].filter((a) => a in t.attrs).map((a) => t.attrs[a])),
		jsonLd: [...html.matchAll(/<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]),
		isRedirect: /<meta[^>]+http-equiv=["']?refresh/i.test(html),
	};
}

/**
 * pages: { "/team/": html, ... } keyed by URL path. sitemapUrls: absolute URLs from the sitemap, or null to skip that check.
 * Returns a list of human-readable problems; empty means the site passes.
 */
export function checkSite(pages, sitemapUrls = null) {
	const errors = [];
	const info = Object.fromEntries(Object.entries(pages).map(([p, html]) => [p, analyzePage(html)]));
	const seen = { title: new Map(), description: new Map() };

	for (const [path, page] of Object.entries(info)) {
		const err = (msg) => errors.push(`${path}: ${msg}`);
		if (page.isRedirect) continue; // Astro's meta-refresh redirect stubs carry no content

		for (const src of page.imgsMissingAlt) err(`<img src=${src}> has no alt attribute (use alt="" if decorative)`);
		for (const link of page.links) {
			if (/^http:\/\//i.test(link)) err(`insecure http:// link: ${link}`);
			const target = internalTarget(link, path);
			if (!target) continue;
			if (!(target.path in info) && !target.isFile) err(`broken internal link: ${link}`);
			else if (target.hash && info[target.path] && !info[target.path].ids.has(target.hash)) err(`link to missing anchor: ${link}`);
		}
		for (const json of page.jsonLd) {
			try {
				JSON.parse(json);
			} catch {
				err("JSON-LD is not valid JSON");
			}
		}

		if (/noindex/i.test(page.robots)) continue; // the checks below are for pages meant to rank
		if (!page.title) err("missing <title>");
		else if ([...page.title].length > LIMITS.title) err(`title is ${[...page.title].length} chars (max ${LIMITS.title}): ${page.title}`);
		if (!page.description) err("missing meta description");
		else if (page.description.length < LIMITS.descMin || page.description.length > LIMITS.descMax)
			err(`meta description is ${page.description.length} chars (want ${LIMITS.descMin}–${LIMITS.descMax})`);
		if (page.h1Count !== 1) err(`has ${page.h1Count} <h1> tags (want exactly 1)`);
		if (page.canonical !== SITE + path) err(`canonical is ${page.canonical ?? "missing"}, want ${SITE + path}`);
		if (!page.jsonLd.length) err("no JSON-LD structured data");
		for (const key of ["title", "description"]) {
			if (!page[key]) continue;
			const other = seen[key].get(page[key]);
			if (other) err(`duplicate ${key} (same as ${other})`);
			else seen[key].set(page[key], path);
		}
		if (sitemapUrls && !sitemapUrls.includes(SITE + path)) err("indexable page is missing from the sitemap");
	}

	for (const url of sitemapUrls ?? []) {
		const path = url.replace(SITE, "");
		if (!info[path]) errors.push(`sitemap lists ${url}, which isn't a built page`);
		else if (/noindex/i.test(info[path].robots)) errors.push(`sitemap lists ${url}, which is noindex`);
	}
	return errors;
}

/** Resolve a same-site href/src to { path, hash, isFile }, or null for external/non-page links. */
function internalTarget(link, fromPath) {
	if (/^(mailto|tel|javascript|data):/i.test(link)) return null;
	const url = new URL(link, SITE + fromPath);
	if (url.origin !== SITE) return null;
	const isFile = /\.[a-z0-9]+$/i.test(url.pathname);
	const path = isFile || url.pathname.endsWith("/") ? url.pathname : url.pathname + "/";
	return { path, hash: url.hash ? decodeURIComponent(url.hash.slice(1)) : "", isFile };
}

/** Search-engine ownership files (e.g. Google's google<hex>.html in public/) are plain text, not pages. */
export const isVerificationFile = (name) => /^google[0-9a-f]+\.html$|^BingSiteAuth\.xml$/i.test(name);

/** Read every built HTML page in dist/ as { "/team/": html } (404.html stays "/404.html"). */
export function loadDist(dist) {
	const pages = {};
	const walk = (dir) => {
		for (const name of readdirSync(dir)) {
			const file = join(dir, name);
			if (statSync(file).isDirectory()) walk(file);
			else if (name.endsWith(".html") && !isVerificationFile(name)) {
				const rel = "/" + relative(dist, file).split(sep).join("/");
				pages[rel.replace(/index\.html$/, "")] = readFileSync(file, "utf8");
			}
		}
	};
	walk(dist);
	return pages;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const dist = process.argv[2] ?? "dist";
	if (!existsSync(dist)) {
		console.error(`No ${dist}/ folder. Run the build first.`);
		process.exit(1);
	}
	const pages = loadDist(dist);
	const sitemapFile = join(dist, "sitemap-0.xml");
	const sitemapUrls = existsSync(sitemapFile)
		? [...readFileSync(sitemapFile, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
		: null;
	const errors = checkSite(pages, sitemapUrls).concat(missingFiles(pages, dist));
	if (errors.length) {
		console.error(`SEO check failed (${errors.length}):\n  ${errors.join("\n  ")}`);
		process.exit(1);
	}
	console.log(`SEO check passed: ${Object.keys(pages).length} pages, ${sitemapUrls?.length ?? 0} sitemap URLs.`);
}

/** Internal links to files (images, the robot model, robots.txt…) that aren't in dist/. */
function missingFiles(pages, dist) {
	const errors = [];
	for (const [path, html] of Object.entries(pages)) {
		for (const link of analyzePage(html).links) {
			const t = internalTarget(link, path);
			if (t?.isFile && !existsSync(join(dist, decodeURIComponent(t.path)))) {
				errors.push(`${path}: link to missing file: ${link}`);
			}
		}
	}
	return errors;
}
