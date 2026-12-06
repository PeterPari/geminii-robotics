import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import icon from "astro-icon";
import sitemap from "@astrojs/sitemap";
import compress from "@playform/compress";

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
    sitemap(),
    compress({
      Image: false, // has issues with Deno
    }),
  ],
});
