import { zipSync } from 'fflate';
import '@fontsource-variable/figtree';
import '@fontsource-variable/jetbrains-mono';
import { hydrateIcons, icon } from './icons';
import './style.css';
import { closeOnOutsideClick } from './dialogs';
import { assignColors, PAGE_COLORS } from './lib/colors';
import { buildPdf } from './lib/pdfExport';
import { formatRange, parseRange } from './lib/range';
import { estimateTokens, needsOcr, toMarkdown, toPlainText, type PageText } from './lib/text';
import { keyOf, type PageRef, type StoredDoc } from './lib/types';
import { groupByDocs, movePages, removedPages, restorePages } from './lib/workspace';
import { recognize, type OcrLanguage } from './ocr';
import { openPdf, pageLines, renderPage, type Pdf } from './pdf';
import * as store from './store';
import { createViewer } from './viewer';
import { PDFDocument } from 'pdf-lib';

type Format = 'pdf' | 'md' | 'txt' | 'png';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);
const input = (id: string) => $<HTMLInputElement>(id);
const dialog = (id: string) => $<HTMLDialogElement>(id);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

let docs: StoredDoc[] = []; // the library, in merge order
let pages: PageRef[] = []; // what is on the workbench
let history: PageRef[][] = [];
const selected = new Set<string>();
const pdfs = new Map<string, Pdf>();
const picked = new Set<string>(); // chosen in the Removed pages panel
let pickAnchor: string | null = null;
let anchor: string | null = null;
let colors = new Map<string, number>(); // file id -> color slot

const docOf = (id: string) => docs.find((d) => d.id === id)!;

function toast(message: string) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(Number(el.dataset.timer));
  el.dataset.timer = String(setTimeout(() => (el.hidden = true), 4000));
}

// ---------- Saving ----------
let storageWarned = false;
function storageFailed(error: unknown) {
  console.warn(error);
  if (!storageWarned) toast('This browser would not save the files. They will be gone after a reload.');
  storageWarned = true;
}
const persist = () => store.saveState({ order: docs.map((d) => d.id), pages, colors: [...colors] }).catch(storageFailed);

/** Every workbench change goes through here, so it can be undone and is saved. */
function commit(next: PageRef[]) {
  history.push(pages);
  if (history.length > 100) history.shift();
  pages = next;
  refresh();
}
function refresh() {
  const present = new Set(pages.map(keyOf));
  for (const key of selected) if (!present.has(key)) selected.delete(key);
  render();
  persist();
}
function undo() {
  const previous = history.pop();
  if (!previous) return;
  pages = previous;
  refresh();
}

// ---------- Thumbnails (rendered one at a time, only when scrolled into view) ----------
const thumbs = new Map<string, string>();
const queued = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();

function thumb(ref: PageRef): Promise<string> {
  const key = keyOf(ref);
  let result = queued.get(key);
  if (!result) {
    result = queue.then(async () => {
      const canvas = await renderPage(pdfs.get(ref.doc)!, ref.index, 360);
      const url = canvas.toDataURL('image/jpeg', 0.85);
      thumbs.set(key, url);
      return url;
    });
    queue = result.catch((error) => console.warn(error));
    queued.set(key, result);
  }
  return result;
}

const lazy = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      lazy.unobserve(target);
      const img = target as HTMLImageElement;
      thumb({ doc: img.dataset.doc!, index: Number(img.dataset.index) })
        .then((url) => (img.src = url))
        .catch(() => (img.alt = 'Could not render this page'));
    }
  },
  { rootMargin: '300px' },
);

function thumbImg(ref: PageRef) {
  const url = thumbs.get(keyOf(ref));
  return `<img class="thumb" alt="" draggable="false" data-doc="${ref.doc}" data-index="${ref.index}" ${url ? `src="${url}"` : ''}>`;
}

// ---------- Rendering ----------
const colorOf = (doc: string) => PAGE_COLORS[colors.get(doc) ?? 0];

function renderLibrary() {
  const present = new Set(pages.map(keyOf));
  $('files').innerHTML = docs
    .map((d, i) => {
      const all = Array.from({ length: d.pageCount }, (_, index) => ({ doc: d.id, index }));
      const missing = all.filter((p) => !present.has(keyOf(p))).length;
      return `<div class="doc" style="--c:${colorOf(d.id)}" data-doc="${d.id}">
        <div class="doc-head" draggable="true">
          <div><b title="${esc(d.name)}">${esc(d.name)}</b><span>${d.pageCount - missing} of ${plural(d.pageCount, 'page')} in use</span></div>
          <button class="icon-btn" data-do="up" title="Move file up" aria-label="Move file up" ${i ? '' : 'disabled'}>${icon('up')}</button>
          <button class="icon-btn" data-do="delete" title="Delete from library" aria-label="Delete from library">${icon('delete')}</button>
        </div>
      </div>`;
    })
    .join('');
  $('forget').hidden = !docs.length;
}

function renderGrid() {
  $('grid').innerHTML = pages.length
    ? pages
        .map((p, i) => {
          const d = docOf(p.doc);
          return `<div class="page" style="--c:${colorOf(p.doc)}" draggable="true" tabindex="0" role="option" data-key="${keyOf(p)}"
              aria-label="Position ${i + 1}, ${esc(d.name)} page ${p.index + 1}">
            <span class="tools">
              <button data-do="preview" title="Preview (Space)" aria-label="Preview">${icon('eye')}</button>
              <button data-do="remove" title="Remove from workbench" aria-label="Remove">${icon('close')}</button>
            </span>
            ${thumbImg(p)}
            <div class="meta"><b>${i + 1}</b><span class="name" title="${esc(d.name)}">${esc(d.name)} · p${p.index + 1}</span></div>
          </div>`;
        })
        .join('')
    : emptyState();
}

const FEATURES = [
  ['merge', 'Merge', 'Combine several PDFs into one, in the order you choose.'],
  ['reorder', 'Reorder', 'Drag pages into place, even across files.'],
  ['extract', 'Extract', 'Pick pages or type a range and save only those.'],
  ['spark', 'Send to AI', 'Export as compact Markdown, text or page images.'],
] as const;

function emptyState() {
  const cleared = docs.length > 0;
  return `<div class="empty">
    <div class="hero">
    <p class="page-meta">PDF tools that run in your browser</p>
    <h2 class="page-title">${cleared ? 'The workbench is empty' : 'Drop PDF files here'}</h2>
    <p class="page-lead">${cleared ? 'Your originals are still saved. Pick the pages you want under Removed pages.' : 'No account, no upload, no tracking. Nothing leaves your device.'}</p>
    <button class="primary" data-do="upload">${icon('upload')}Choose PDF files</button>
    </div>
    ${cleared ? '' : `<div class="features">${FEATURES.map(
      ([name, title, text], i) => `<div><span class="mono">0${i + 1}</span><b>${icon(name)}${title}</b><p>${text}</p></div>`,
    ).join('')}</div>`}
  </div>`;
}

function renderRemoved() {
  const removed = removedPages(pages, docs);
  const keys = new Set(removed.map(keyOf));
  for (const key of picked) if (!keys.has(key)) picked.delete(key);
  $('removedCount').textContent = String(removed.length);
  $('removed').classList.toggle('has-pages', removed.length > 0);
  $('removedList').innerHTML = removed.length
    ? docs
        .map((d) => {
          const mine = removed.filter((p) => p.doc === d.id);
          if (!mine.length) return '';
          return `<h3 title="${esc(d.name)}">${esc(d.name)}</h3>
            <div class="ghosts">${mine
              .map(
                (p) => `<div class="ghost" style="--c:${colorOf(d.id)}" data-removed="${keyOf(p)}">
                  <button class="ghost-pick" aria-pressed="false" aria-label="${esc(d.name)} page ${p.index + 1}">${thumbImg(p)}<span class="mono">p${p.index + 1}</span></button>
                  <button class="ghost-preview" data-do="preview" title="Preview (Space)" aria-label="Preview page ${p.index + 1}">${icon('eye', 14)}</button>
                </div>`,
              )
              .join('')}</div>`;
        })
        .join('')
    : '<p class="hint">Pages you remove from the workbench show up here.</p>';
  syncPicked();
}

function syncPicked() {
  document.querySelectorAll<HTMLElement>('.ghost').forEach((el) => {
    el.querySelector('.ghost-pick')!.setAttribute('aria-pressed', String(picked.has(el.dataset.removed!)));
  });
  button('restore').textContent = picked.size ? `Add back ${plural(picked.size, 'page')}` : 'Add back';
  button('restore').disabled = button('pickNone').disabled = !picked.size;
  button('pickAll').disabled = !document.querySelector('.ghost');
}

function render() {
  colors = assignColors(docs.map((d) => d.id), colors);
  // A color only helps when there is another file to tell apart.
  document.body.classList.toggle('many-files', docs.length > 1);
  lazy.disconnect();
  renderLibrary();
  renderGrid();
  renderRemoved();
  document.querySelectorAll('img.thumb:not([src])').forEach((img) => lazy.observe(img));
  syncSelection();
}

/** Reflects the selection without rebuilding the page, so focus and scroll stay put. */
function syncSelection() {
  document.querySelectorAll<HTMLElement>('.page').forEach((el) => {
    const on = selected.has(el.dataset.key!);
    el.classList.toggle('selected', on);
    el.setAttribute('aria-selected', String(on));
  });
  const range = input('range');
  if (document.activeElement !== range) {
    range.value = formatRange(pages.flatMap((p, i) => (selected.has(keyOf(p)) ? [i + 1] : [])));
    range.classList.remove('invalid');
  }
  range.disabled = !pages.length;
  $('count').textContent = !pages.length ? '' : selected.size ? `${selected.size} of ${pages.length} selected` : plural(pages.length, 'page');
  button('extract').disabled = button('del').disabled = button('none').disabled = !selected.size;
  button('all').disabled = button('export').disabled = button('exportMore').disabled = !pages.length;
  button('undo').disabled = !history.length;
}

// ---------- Library ----------
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

async function addFiles(list: Iterable<File>) {
  const problems: string[] = [];
  const added: PageRef[] = [];
  let restored = pages;
  for (const file of list) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const existing = docs.find((d) => sameBytes(d.bytes, bytes));
      if (existing) {
        restored = restorePages(restored, existing.id, Array.from({ length: existing.pageCount }, (_, i) => i));
        toast(`${file.name} is already in the library. Missing pages were added back.`);
        continue;
      }
      const pdf = await openPdf(bytes);
      await PDFDocument.load(bytes, { updateMetadata: false }); // fail now rather than at export
      const doc: StoredDoc = { id: crypto.randomUUID(), name: file.name, pageCount: pdf.numPages, bytes, addedAt: Date.now() };
      pdfs.set(doc.id, pdf);
      docs.push(doc);
      added.push(...Array.from({ length: doc.pageCount }, (_, index) => ({ doc: doc.id, index })));
      await store.saveDoc(doc).catch(storageFailed);
    } catch (error) {
      console.warn(error);
      const locked = /password|encrypt/i.test(`${(error as Error).name} ${(error as Error).message}`);
      problems.push(`${file.name}: ${locked ? 'password-protected or encrypted PDFs are not supported' : 'not a readable PDF'}`);
    }
  }
  if (added.length || restored !== pages) commit([...restored, ...added]);
  if (problems.length) toast(problems.join(' · '));
}

async function deleteDocument(id: string) {
  const doc = docOf(id);
  const sure = await confirmDialog(
    'Delete from library?',
    `"${doc.name}" will be removed from this browser. To use it again you would have to upload it.`,
    'Delete file',
  );
  if (!sure) return;
  await pdfs.get(id)?.loadingTask.destroy();
  pdfs.delete(id);
  docs = docs.filter((d) => d.id !== id);
  pages = pages.filter((p) => p.doc !== id);
  history = []; // older states point at a file that no longer exists
  for (const key of [...thumbs.keys(), ...queued.keys()])
    if (key.startsWith(`${id}:`)) {
      thumbs.delete(key);
      queued.delete(key);
    }
  await store.deleteDoc(id).catch(storageFailed);
  refresh();
}

/** Our own dialog instead of the browser's confirm() popup. */
function confirmDialog(title: string, message: string, action: string): Promise<boolean> {
  const box = dialog('confirm');
  $('cfTitle').textContent = title;
  $('cfText').textContent = message;
  $('cfYes').textContent = action;
  box.returnValue = ''; // Esc leaves it untouched, which must mean "no"
  box.showModal();
  return new Promise((resolve) => box.addEventListener('close', () => resolve(box.returnValue === 'yes'), { once: true }));
}
$('cfNo').onclick = () => dialog('confirm').close();
$('cfYes').onclick = () => dialog('confirm').close('yes');

function moveDocument(id: string, to: number) {
  const from = docs.findIndex((d) => d.id === id);
  if (from < 0 || to < 0 || from === to) return;
  docs.splice(to, 0, ...docs.splice(from, 1));
  commit(groupByDocs(pages, docs.map((d) => d.id)));
}

$('add').onclick = () => input('picker').click();
input('picker').onchange = async () => {
  const picker = input('picker');
  await addFiles([...picker.files!]);
  picker.value = '';
};

$('files').addEventListener('click', (event) => {
  const target = (event.target as Element).closest<HTMLButtonElement>('button');
  const id = target?.closest<HTMLElement>('.doc')?.dataset.doc;
  if (!target || !id) return;
  const action = target.dataset.do;
  if (action === 'up') moveDocument(id, docs.findIndex((d) => d.id === id) - 1);
  if (action === 'delete') deleteDocument(id);
});

$('forget').onclick = async () => {
  const sure = await confirmDialog(
    'Delete all stored files?',
    'Every file in the library is removed from this browser and the workbench is cleared. This cannot be undone.',
    'Delete all',
  );
  if (!sure) return;
  await Promise.all([...pdfs.values()].map((pdf) => pdf.loadingTask.destroy()));
  [pdfs, thumbs, queued, selected, picked].forEach((c) => c.clear());
  docs = [];
  pages = [];
  history = [];
  await store.clearAll().catch(storageFailed);
  render();
};

// ---------- Selection ----------
function select(key: string, shift: boolean) {
  const keys = pages.map(keyOf);
  const from = keys.indexOf(anchor ?? '');
  const to = keys.indexOf(key);
  if (shift && from >= 0) keys.slice(Math.min(from, to), Math.max(from, to) + 1).forEach((k) => selected.add(k));
  else {
    selected.has(key) ? selected.delete(key) : selected.add(key);
    anchor = key;
  }
  syncSelection();
}
const remove = (keys: Set<string>) => {
  commit(pages.filter((p) => !keys.has(keyOf(p))));
  if (panelPreference() === null) setPanel(true, true); // show where they went, the first time
  toast(`Removed ${plural(keys.size, 'page')}. Add them back from Removed pages.`);
};

input('range').addEventListener('input', () => {
  const range = input('range');
  const { positions, invalid } = parseRange(range.value, pages.length);
  selected.clear();
  positions.forEach((n) => selected.add(keyOf(pages[n - 1])));
  range.classList.toggle('invalid', invalid);
  syncSelection();
});
input('range').addEventListener('blur', syncSelection); // tidy up what was typed
input('range').addEventListener('keydown', (e) => e.key === 'Enter' && input('range').blur());

$('all').onclick = () => {
  pages.forEach((p) => selected.add(keyOf(p)));
  syncSelection();
};
$('none').onclick = () => {
  selected.clear();
  syncSelection();
};
$('del').onclick = () => remove(new Set(selected));
$('undo').onclick = undo;

// ---------- Removed pages panel ----------
function panelPreference(): string | null {
  try {
    return localStorage.getItem('removed-panel');
  } catch {
    return null;
  }
}
function setPanel(open: boolean, remember = false) {
  if (remember)
    try {
      localStorage.setItem('removed-panel', open ? 'open' : 'closed');
    } catch {
      // Storage is blocked: the choice just lasts until reload.
    }
  $('removed').classList.toggle('open', open);
  $('removedToggle').setAttribute('aria-expanded', String(open));
  $('removedBody').hidden = !open;
}
$('removedToggle').onclick = () => setPanel(!$('removed').classList.contains('open'), true);
setPanel(panelPreference() === 'open');

function previewRemoved(key: string) {
  const list = removedPages(pages, docs);
  openPreview(list, list.findIndex((p) => keyOf(p) === key));
}

$('removedList').addEventListener('click', (event) => {
  const target = event.target as Element;
  const key = target.closest<HTMLElement>('.ghost')?.dataset.removed;
  if (!key) return;
  if (target.closest('[data-do="preview"]')) return previewRemoved(key);
  const keys = removedPages(pages, docs).map(keyOf);
  const from = keys.indexOf(pickAnchor ?? '');
  const to = keys.indexOf(key);
  if (event.shiftKey && from >= 0) keys.slice(Math.min(from, to), Math.max(from, to) + 1).forEach((k) => picked.add(k));
  else {
    picked.has(key) ? picked.delete(key) : picked.add(key);
    pickAnchor = key;
  }
  syncPicked();
});
$('pickAll').onclick = () => {
  removedPages(pages, docs).forEach((p) => picked.add(keyOf(p)));
  syncPicked();
};
$('pickNone').onclick = () => {
  picked.clear();
  syncPicked();
};
$('restore').onclick = () => {
  const chosen = removedPages(pages, docs).filter((p) => picked.has(keyOf(p)));
  let next = pages;
  for (const d of docs) next = restorePages(next, d.id, chosen.filter((p) => p.doc === d.id).map((p) => p.index));
  picked.clear();
  commit(next);
  toast(`Added back ${plural(chosen.length, 'page')}.`);
};

// ---------- Grid ----------
const pageElement = (key: string) => document.querySelector<HTMLElement>(`.page[data-key="${key}"]`);
const previewKey = (key: string) => openPreview(pages, pages.findIndex((p) => keyOf(p) === key));

$('grid').addEventListener('click', (event) => {
  const target = event.target as Element;
  const action = target.closest<HTMLElement>('[data-do]')?.dataset.do;
  if (action === 'upload') return input('picker').click();
  const key = target.closest<HTMLElement>('.page')?.dataset.key;
  if (!key) return;
  if (action === 'preview') previewKey(key);
  else if (action === 'remove') remove(new Set([key]));
  else {
    select(key, event.shiftKey);
    pageElement(key)?.focus();
  }
});
$('grid').addEventListener('dblclick', (event) => {
  const target = event.target as Element;
  const key = target.closest<HTMLElement>('.page')?.dataset.key;
  if (key && !target.closest('button')) previewKey(key);
});
$('grid').addEventListener('keydown', (event) => {
  const el = event.target as HTMLElement;
  if (!el.classList.contains('page')) return;
  const key = el.dataset.key!;
  if (event.key === 'Enter') select(key, event.shiftKey);
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const i = pages.findIndex((p) => keyOf(p) === key);
  const other = pages[i + step];
  if (!other) return;
  if (event.altKey) commit(movePages(pages, new Set([key]), keyOf(other), step > 0));
  pageElement(event.altKey ? key : keyOf(other))?.focus();
});

// Space previews the focused page, or else the first selected one.
document.addEventListener('keydown', (event) => {
  if (document.querySelector('dialog[open]')) return;
  const el = event.target as HTMLElement;
  if ((event.ctrlKey || event.metaKey) && event.key === 'z' && el.tagName !== 'INPUT') {
    event.preventDefault();
    return undo();
  }
  if (event.key !== ' ') return;
  const ghost = el.closest<HTMLElement>('.ghost');
  if (ghost) {
    event.preventDefault();
    return previewRemoved(ghost.dataset.removed!);
  }
  // Leave Space alone where it already means something (buttons, text fields).
  if (el.closest('button, input')) return;
  const key = el.closest<HTMLElement>('.page')?.dataset.key ?? pages.map(keyOf).find((k) => selected.has(k));
  if (!key) return;
  event.preventDefault();
  previewKey(key);
});

// ---------- Drag and drop ----------
let dragged: { pages?: Set<string>; doc?: string } | null = null;
const clearMarks = () =>
  document.querySelectorAll('.drop-before, .drop-after').forEach((n) => n.classList.remove('drop-before', 'drop-after'));

document.addEventListener('dragstart', (event) => {
  const target = event.target as Element;
  const page = target.closest?.<HTMLElement>('.page');
  const head = target.closest?.('.doc-head');
  if (page) {
    const key = page.dataset.key!;
    dragged = { pages: selected.has(key) ? new Set(selected) : new Set([key]) };
    setTimeout(() => dragged?.pages?.forEach((k) => pageElement(k)?.classList.add('dragging')));
  } else if (head) dragged = { doc: head.closest<HTMLElement>('.doc')!.dataset.doc };
  else return;
  event.dataTransfer!.setData('text/plain', ''); // Firefox needs data to start a drag
});
document.addEventListener('dragend', () => {
  dragged = null;
  clearMarks();
  document.querySelectorAll('.dragging').forEach((n) => n.classList.remove('dragging'));
});
document.addEventListener('dragover', (event) => {
  event.preventDefault();
  clearMarks();
  const el = (event.target as Element).closest?.<HTMLElement>('.page');
  if (!el || !dragged?.pages) return;
  const box = el.getBoundingClientRect();
  el.classList.add(event.clientX < box.left + box.width / 2 ? 'drop-before' : 'drop-after');
});
document.addEventListener('drop', (event) => {
  event.preventDefault(); // never let the browser navigate to a dropped file
  if (event.dataTransfer?.files.length) return void addFiles([...event.dataTransfer.files]);
  const target = event.target as Element;
  const page = target.closest?.<HTMLElement>('.page');
  const doc = target.closest?.<HTMLElement>('.doc');
  if (dragged?.pages && page) {
    const next = movePages(pages, dragged.pages, page.dataset.key!, page.classList.contains('drop-after'));
    if (next !== pages) commit(next);
  } else if (dragged?.doc && doc) moveDocument(dragged.doc, docs.findIndex((d) => d.id === doc.dataset.doc));
  dragged = null;
});

// ---------- Preview ----------
const viewer = createViewer({
  describe: (ref) => docOf(ref.doc).name,
  render: (ref, longEdge) => renderPage(pdfs.get(ref.doc)!, ref.index, longEdge),
  placeholder: (ref) => thumbs.get(keyOf(ref)),
  closed: (ref) => pageElement(keyOf(ref))?.focus(),
});
const openPreview = viewer.open;

// ---------- Export ----------
const choice = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)!.value;
const exportPages = () => (choice('scope') === 'selected' ? pages.filter((p) => selected.has(keyOf(p))) : pages);
const fileName = () => input('filename').value.trim().replace(/[\\/:*?"<>|]+/g, '-') || 'document';

const textCache = new Map<string, PageText>();
async function extractText(list: PageRef[]) {
  const out: PageText[] = [];
  for (const ref of list) {
    let page = textCache.get(keyOf(ref));
    if (!page) {
      page = { docName: docOf(ref.doc).name, pageNumber: ref.index + 1, lines: await pageLines(pdfs.get(ref.doc)!, ref.index) };
      textCache.set(keyOf(ref), page);
    }
    out.push(page);
  }
  return out;
}

const ocrCache = new Map<string, string>();
async function ocrPage(ref: PageRef, language: OcrLanguage) {
  const key = `${keyOf(ref)}:${language}`;
  let text = ocrCache.get(key);
  if (text === undefined) {
    text = await recognize(() => renderPage(pdfs.get(ref.doc)!, ref.index, 2500), language);
    ocrCache.set(key, text);
  }
  return text;
}

let described = 0;
let exportData: PageText[] = []; // the text behind the current Markdown or text export
const textOf = (format: Format) =>
  format === 'md' ? toMarkdown(exportData, fileName()) : toPlainText(exportData);

async function describeExport() {
  const run = ++described; // any later change makes this run give up
  const format = choice('format') as Format;
  const list = exportPages();
  const info = $('exInfo');
  const isText = format === 'md' || format === 'txt';
  $('ext').textContent = format === 'png' && list.length > 1 ? '.zip' : `.${format}`;
  $('copy').hidden = !isText;
  $('pdfNote').hidden = format !== 'pdf';
  $('ocrRow').hidden = true;
  button('save').disabled = button('copy').disabled = isText || !list.length;
  if (!isText) {
    info.textContent =
      format === 'png'
        ? `${plural(list.length, 'image')}${list.length > 1 ? ' in one ZIP file' : ''}. Images use far more AI tokens than Markdown.`
        : `${plural(list.length, 'page')} in one PDF.`;
    return;
  }
  info.textContent = 'Reading text…';
  try {
    const data = await extractText(list);
    if (run !== described) return;
    const scans = data.flatMap((p, i) => (needsOcr(p.lines) ? [i] : []));
    const useOcr = input('ocr').checked && scans.length > 0;
    $('ocrRow').hidden = !scans.length;
    let problem = '';
    let read = 0;
    if (useOcr) {
      const language = $<HTMLSelectElement>('lang').value as OcrLanguage;
      try {
        for (const [n, i] of scans.entries()) {
          info.textContent = `Recognizing text, page ${n + 1} of ${scans.length}…`;
          const text = await ocrPage(list[i], language);
          if (run !== described) return;
          // Keep the page's own text if recognition found less.
          if (text.length > data[i].lines.map((l) => l.text).join('').length) {
            data[i] = { ...data[i], ocr: text };
            read++;
          }
        }
      } catch (error) {
        console.warn(error);
        if (run !== described) return;
        problem = ' Text recognition failed, so scanned pages are not included.';
      }
    }
    exportData = data;
    const empty = data.filter((p) => !p.ocr && !p.lines.length).length;
    info.textContent =
      `About ${estimateTokens(textOf(format)).toLocaleString('en-US')} tokens.` +
      (read ? ` ${plural(read, 'page')} read by OCR, so check for mistakes.` : '') +
      (empty ? ` ${plural(empty, 'page')} without text${useOcr ? '' : ': turn on OCR or use page images'}.` : '') +
      problem;
    button('save').disabled = button('copy').disabled = false;
  } catch (error) {
    console.warn(error);
    if (run === described) info.textContent = 'Could not read the text from these pages.';
  }
}

function openExport(scope: 'all' | 'selected', format?: string) {
  if (format) document.querySelector<HTMLInputElement>(`input[name="format"][value="${format}"]`)!.checked = true;
  $('nAll').textContent = `(${pages.length})`;
  $('nSel').textContent = `(${selected.size})`;
  const radios = document.querySelectorAll<HTMLInputElement>('input[name="scope"]');
  radios.forEach((r) => (r.checked = r.value === scope));
  radios[1].disabled = !selected.size;
  input('filename').value = scope === 'selected' ? 'extracted' : workbenchName();
  dialog('exporter').showModal();
  describeExport();
}

/** The file's own name when the workbench holds just one file. */
function workbenchName() {
  const used = new Set(pages.map((p) => p.doc));
  return used.size === 1 ? docOf(pages[0].doc).name.replace(/\.pdf$/i, '') : 'merged';
}

function download(data: BlobPart, type: string, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

async function pageImages(list: PageRef[], name: string) {
  const files: Record<string, Uint8Array> = {};
  const digits = String(list.length).length;
  for (const [i, ref] of list.entries()) {
    $('exInfo').textContent = `Rendering image ${i + 1} of ${list.length}…`;
    const canvas = await renderPage(pdfs.get(ref.doc)!, ref.index, 1568);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image'))), 'image/png'),
    );
    files[`${name}-${String(i + 1).padStart(digits, '0')}.png`] = new Uint8Array(await blob.arrayBuffer());
  }
  const names = Object.keys(files);
  if (names.length === 1) download(files[names[0]] as BlobPart, 'image/png', `${name}.png`);
  else download(zipSync(files, { level: 0 }) as BlobPart, 'application/zip', `${name}.zip`); // PNG is already compressed
}

$('save').onclick = async () => {
  const format = choice('format') as Format;
  const list = exportPages();
  const name = fileName();
  button('save').disabled = true;
  try {
    if (format === 'pdf') download(await buildPdf(list, (id) => docOf(id).bytes), 'application/pdf', `${name}.pdf`);
    else if (format === 'png') await pageImages(list, name);
    else download(textOf(format), 'text/plain;charset=utf-8', `${name}.${format}`);
    dialog('exporter').close();
    toast('Saved to your downloads.');
  } catch (error) {
    console.warn(error);
    $('exInfo').textContent = `Export failed: ${(error as Error).message}`;
    button('save').disabled = false;
  }
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(textOf(choice('format') as Format));
    dialog('exporter').close();
    toast('Copied. Paste it into your AI chat.');
  } catch {
    $('exInfo').textContent = 'The browser blocked clipboard access. Use Download instead.';
  }
};
dialog('exporter').addEventListener('change', (e) => (e.target as HTMLElement).id !== 'filename' && describeExport());
dialog('exporter').addEventListener('close', () => described++); // stops recognition
$('exClose').onclick = $('exX').onclick = () => dialog('exporter').close();
closeOnOutsideClick(dialog('exporter'));

// The main button saves the PDF straight away; the arrow opens the export popup.
$('export').onclick = async () => {
  button('export').disabled = true;
  const name = workbenchName();
  try {
    download(await buildPdf(pages, (id) => docOf(id).bytes), 'application/pdf', `${name}.pdf`);
    toast(`Saved ${name}.pdf. Bookmarks, form fields and signatures are not carried over.`);
  } catch (error) {
    console.warn(error);
    toast(`Export failed: ${(error as Error).message}`);
  }
  syncSelection();
};

$('exportMore').onclick = () => openExport('all');
$('extract').onclick = () => openExport('selected');

// ---------- Theme ----------
const root = document.documentElement;
const showTheme = () => $('theme').setAttribute('aria-pressed', String(root.dataset.theme === 'dark'));
$('theme').onclick = () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem('theme', root.dataset.theme);
  } catch {
    // Storage is blocked: the choice just lasts until reload.
  }
  showTheme();
};
showTheme();
hydrateIcons();

// ---------- Start: bring back what was stored ----------
async function start() {
  try {
    const [stored, state] = await Promise.all([store.loadDocs(), store.loadState()]);
    const rank = (d: StoredDoc) => {
      const i = state?.order.indexOf(d.id) ?? -1;
      return i < 0 ? Number.MAX_SAFE_INTEGER : i;
    };
    for (const doc of stored.sort((a, b) => rank(a) - rank(b) || a.addedAt - b.addedAt)) {
      pdfs.set(doc.id, await openPdf(doc.bytes));
      docs.push(doc);
    }
    pages = (state?.pages ?? []).filter((p) => pdfs.has(p.doc));
    colors = new Map(state?.colors);
  } catch (error) {
    storageFailed(error);
  }
  render();
  button('add').disabled = false;
}
button('add').disabled = true;
render();
start();
