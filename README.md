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

## Limits

- Password-protected and encrypted PDFs are rejected.
- OCR can misread; check the result. It does not make the exported PDF searchable.
- PDF export does not carry over bookmarks, fillable form fields, document title and author, attachments,
  page labels or accessibility tags. Links between pages may stop working and signatures become invalid.

The original proof of concept is in `docs/poc.html`.
