# PDF Workbench

Privacy-first PDF tool that runs entirely in the browser. Files are never uploaded.

- Merge PDFs, reorder pages by drag and drop (Alt + arrows from the keyboard), extract pages
- Preview a page with the eye icon or Space, with zoom (mouse wheel or buttons) and a hand tool
- Each file gets one of 8 colors; none repeats with 8 files or fewer
- Text recognition (OCR) for scanned pages in Markdown and text exports, English and Indonesian
- File library: originals are kept in the browser (IndexedDB)
- Removed pages panel: pick exactly which pages to add back
- **Export PDF** button; its arrow opens the options: page range, Markdown for AI, plain text or PNG page images

```sh
pnpm install
pnpm dev      # http://localhost:5183
pnpm test
pnpm build    # static site in dist/
```

The build is a static site; serve `dist/` over HTTP (opening `index.html` from disk will not work).

## Deploy to Cloudflare

Served from Cloudflare Workers static assets at `pdfworkbench.itsbeta.dev` (same setup as the other
itsbeta tools). `wrangler.jsonc` uploads `dist/` and attaches the custom domain; `public/_headers` sets
the security and caching headers. The `itsbeta.dev` zone must be in the same Cloudflare account.

From this machine:

```sh
pnpm build
npx wrangler login    # once
npx wrangler deploy
```

Or connect the GitHub repository under **Workers & Pages → Create → Import a repository**:

| Setting | Value |
| --- | --- |
| Project name | `pdf-workbench` (must match `wrangler.jsonc`) |
| Production branch | `main` |
| Build command | `pnpm build` |
| Deploy command | `npx wrangler deploy` |
| Build variables | `PNPM_VERSION=12.16.1` (`.node-version` sets Node) |

## Limits

- Password-protected and encrypted PDFs are rejected.
- OCR can misread; check the result. It does not make the exported PDF searchable.
- PDF export does not carry over bookmarks, fillable form fields, document title and author, attachments,
  page labels or accessibility tags. Links between pages may stop working and signatures become invalid.

The original proof of concept is in `docs/poc.html`.
