# amenur.github.io

Personal notebook-style blog built with **Astro 5 + MDX + Tailwind CSS v4**, designed as an interactive ruled open notebook with scrapbook photo pages.

## Local development

```bash
npm install
npm run dev       # http://localhost:4321
npm run check     # Astro + TypeScript check
npm run build     # Static site in dist/
```

## Writing a new post

Create a file in `src/content/thoughts/my-post.mdx`:

```mdx
---
title: "My post title"
date: 2026-12-05
summary: "One-line summary for RSS and meta tags."
lang: es
---

Regular text is handwritten in blue ink. **Bold text** gets underlined in pen,
and *italics* get highlighted in yellow marker.
```

Optional scrapbook components inside any `.mdx` post:
- `<ScrapPage>...</ScrapPage>` — starts a dedicated collage page.
- `<Polaroid src="/images/..." alt="..." caption="..." left="4%" top="5%" width="50%" rotate="-2.5deg" sticker="heart|star|spark" />`
- `<TapePhoto src="/images/..." alt="..." left="38%" top="48%" width="56%" rotate="3deg" />`
- `<Signature name="amenur" />`

## Deploying to GitHub Pages (0 €/month)

1. Create public repo **`amenur/amenur.github.io`** and push `main`.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Every push to `main` automatically deploys to `https://amenur.github.io`.
