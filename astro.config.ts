import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import icon from "astro-icon";
import sitemap from "@astrojs/sitemap";
import compress from "@playform/compress";
import { execFileSync } from "node:child_process";

// Last commit date of the page's source file, for the sitemap's <lastmod>. Needs full git history (fetch-depth: 0 in CI).
// shortcut: edits to shared components/layouts don't bump a page's date; switch to content collections if that matters.
function lastModified(url: string): string | undefined {
  const slug = new URL(url).pathname.replace(/^\/|\/$/g, "") || "index";
  try {
    return execFileSync("git", ["log", "-1", "--format=%cI", "--", `src/pages/${slug}.astro`], { encoding: "utf8" }).trim() || undefined;
  } catch {
    return undefined;
  }
}

// https://astro.build/config
export default defineConfig({
  site: "https://geminii.browning.edu",

  vite: {
    plugins: [tailwindcss()],
  },

  redirects: {
    "/about": "/team/",
  },

  prefetch: {
    prefetchAll: true,
  },

  integrations: [
    icon(),
    sitemap({
      serialize: (item) => ({ ...item, lastmod: lastModified(item.url) }),
    }),
    compress({
      Image: false, // has issues with Deno
    }),
  ],
});
