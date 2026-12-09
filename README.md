# Geminii Robotics Website

This repository houses the website for Geminii Robotics, The Browning School's FTC team built for beginners, deployed at <https://geminii.browning.edu>. It started as a copy of the [Ultro Robotics](https://ultro.browning.edu) site; the legacy Ultro pages that used to live under `/old/` were removed and can be recovered from git commit `a6e601f`.

Our website uses the [Astro](https://astro.build/) web framework, as well as [Tailwind CSS](https://tailwindcss.com/) and [daisyUI](https://daisyui.com/) for styling. The typeface is Arvo, self-hosted under `public/assets/fonts/`.

## Project Structure

```text
/
├── public/
│   ├── assets/
│   │   ├── brand/
│   │   │   └── { GEMINII wordmark SVGs }
│   │   └── fonts/
│   │       └── { Arvo woff2 files and OFL license }
│   └── { favicons and other non-processed public assets }
├── src/
│   ├── assets/
│   │   └── { buildtime-processed assets }
│   ├── components/
│   │   └── { custom components used }
│   ├── layouts/
│   │   └── { base layouts used across different types of pages }
│   ├── pages/
│   │   └── { individual pages, plus the robots.txt endpoint }
│   └── styles/
│       └── { global css properties, tailwind/daisyui config, GEMINII theme }
└── package.json
```

## License

### Code
The code in this repository is licensed under the GNU General Public License v3.0 or later (GPL-3.0-or-later). See the [LICENSE](LICENSE) file for details.

### Assets & Content
The image assets in this repository, located under `public/**` and `src/assets/*`, documentation, and/or other written content are licensed under the Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0). See the [LICENSE-CC-BY-SA-4.0](LICENSE-CC-BY-SA-4.0) file for details.

## Copyright
Copyright © Ultro Robotics

# Portfolio editor
`/editor/` (files in `public/editor/`, not linked or indexed) edits the engineering portfolio. Pages and images live in the private repo `PeterPari/geminii-portfolio-data`; every save is a commit there, not here. The team password unlocks a GitHub token stored encrypted in `public/editor/key.json`. To change the password or a renewed token, run `node lock.mjs` in `Engineering-Portfolio/portfolio-editor/`, then commit `key.json`.

# Development
Install dependencies:
```bash
deno i
```

Run development server:
```bash
deno run dev
```

Or double-click `server.command` (macOS): restarts the dev server on port 4321 and opens it in the browser.

Build site pages (located in `dist/`):
```bash
deno run build
```

Preview built site:
```bash
deno run preview
```

# Deployment
Every push to `main` builds the site and publishes `dist/` to GitHub Pages via `.github/workflows/deploy.yml`. In the repo's **Settings → Pages**, **Source** must be set to **GitHub Actions** (not "Deploy from a branch", which serves the raw Astro source and 404s). The custom domain is kept in `public/CNAME`.

# SEO
Every page gets its title, meta description, canonical URL, Open Graph/Twitter card tags and JSON-LD structured data from `src/layouts/BaseLayout.astro`. Pass `title` and `description` when adding a page; `image`, `noindex` and `schema` (extra schema.org nodes, e.g. the Team page's FAQ) are optional. The sitemap (`/sitemap-index.xml`) is linked from `/robots.txt`, and each deploy submits it to IndexNow (Bing and others). The default share image is `public/og-image.png` (1200×630).

Google Analytics and the Search Console / Bing verification tags turn on when these GitHub repository variables are set: `PUBLIC_GA_MEASUREMENT_ID`, `PUBLIC_GOOGLE_SITE_VERIFICATION`, `PUBLIC_BING_SITE_VERIFICATION`.

The keyword map, audit results and setup steps are in [docs/SEO.md](docs/SEO.md).

Check SEO on the built site (titles, descriptions, H1s, canonicals, alt text, links, sitemap; the deploy runs this too and fails on any problem):
```bash
deno task check:seo
```

Run the SEO check's tests:
```bash
deno task test
```

# TODO
- [x] finish building content pages
- [ ] convert navbar to use CSS scroll-driven animations instead of JS
- [ ] View Transition API
- [ ] inline critical css (see [@playform/inline](https://github.com/PlayForm/Inline))
