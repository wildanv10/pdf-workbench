// The page preview popup: paging, zoom and hand tool.
import type { PageRef } from './lib/types';

interface Source {
  describe(ref: PageRef): string;
  render(ref: PageRef, longEdge: number): Promise<HTMLCanvasElement>;
  placeholder(ref: PageRef): string | undefined;
  closed(ref: PageRef): void;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 6;
const SHARP_EDGE = 1800;
const MAX_EDGE = 4096;

export function createViewer(source: Source) {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const dialog = $<HTMLDialogElement>('preview');
  const stage = $('pvStage');
  const img = $<HTMLImageElement>('pvImg');

  let list: PageRef[] = [];
  let at = 0;
  let zoom = 1; // 1 = the whole page fits
  let hand = false;
  let renderedEdge = 0;
  let sharpenTimer = 0;
  let request = 0;

  function layout() {
    if (!img.naturalWidth) return;
    const ratio = img.naturalWidth / img.naturalHeight;
    const fit = Math.min(stage.offsetWidth - 2, (stage.offsetHeight - 2) * ratio);
    img.style.width = `${fit * zoom}px`;
    img.style.height = `${(fit * zoom) / ratio}px`;
    $('zoomFit').textContent = `${Math.round(zoom * 100)}%`;
  }

  /** Zooms around a point on screen, by default the middle of the stage. */
  function zoomTo(next: number, x?: number, y?: number) {
    const frame = stage.getBoundingClientRect();
    const px = x ?? frame.left + frame.width / 2;
    const py = y ?? frame.top + frame.height / 2;
    const before = img.getBoundingClientRect();
    const fx = (px - before.left) / (before.width || 1);
    const fy = (py - before.top) / (before.height || 1);
    zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
    layout();
    const after = img.getBoundingClientRect();
    stage.scrollLeft += after.left + fx * after.width - px;
    stage.scrollTop += after.top + fy * after.height - py;
    clearTimeout(sharpenTimer);
    sharpenTimer = window.setTimeout(sharpen, 250);
  }

  async function draw(longEdge: number) {
    const ref = list[at];
    const run = ++request;
    try {
      const canvas = await source.render(ref, longEdge);
      if (run !== request) return;
      renderedEdge = longEdge;
      img.src = canvas.toDataURL('image/png');
    } catch (error) {
      console.warn(error);
      img.alt = 'Could not render this page';
    }
  }

  /** Renders again with more pixels once zooming in would look blurry. */
  function sharpen() {
    const needed = Math.min(MAX_EDGE, Math.ceil(Math.max(img.offsetWidth, img.offsetHeight) * devicePixelRatio));
    if (dialog.open && needed > renderedEdge) draw(needed);
  }

  function show() {
    const ref = list[at];
    $('pvTitle').textContent = source.describe(ref);
    $('pvPos').textContent = `page ${ref.index + 1} · ${at + 1} of ${list.length}`;
    $<HTMLButtonElement>('pvPrev').disabled = at === 0;
    $<HTMLButtonElement>('pvNext').disabled = at === list.length - 1;
    clearTimeout(sharpenTimer);
    img.alt = `Page ${ref.index + 1}`;
    img.removeAttribute('style');
    zoom = 1;
    renderedEdge = 0;
    stage.scrollTo(0, 0);
    $('zoomFit').textContent = '100%';
    const small = source.placeholder(ref); // shown until the sharp version is ready
    small ? (img.src = small) : img.removeAttribute('src');
    draw(SHARP_EDGE);
  }

  function step(by: number) {
    if (!list[at + by]) return;
    at += by;
    show();
  }

  function setHand(on: boolean) {
    hand = on;
    stage.classList.toggle('hand', on);
    $('toolHand').setAttribute('aria-pressed', String(on));
    $('toolPointer').setAttribute('aria-pressed', String(!on));
  }

  img.addEventListener('load', layout);
  window.addEventListener('resize', () => dialog.open && layout());
  $('pvPrev').onclick = () => step(-1);
  $('pvNext').onclick = () => step(1);
  $('pvClose').onclick = () => dialog.close();
  $('toolPointer').onclick = () => setHand(false);
  $('toolHand').onclick = () => setHand(true);
  $('zoomIn').onclick = () => zoomTo(zoom * 1.25);
  $('zoomOut').onclick = () => zoomTo(zoom / 1.25);
  $('zoomFit').onclick = () => zoomTo(1);

  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      // Trackpad pinches arrive as ctrl + wheel with much smaller steps.
      zoomTo(zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX, e.clientY);
    },
    { passive: false },
  );

  let drag: { x: number; y: number; left: number; top: number } | null = null;
  stage.addEventListener('pointerdown', (e) => {
    if (!hand || e.button !== 0 || e.pointerType === 'touch') return;
    drag = { x: e.clientX, y: e.clientY, left: stage.scrollLeft, top: stage.scrollTop };
    stage.setPointerCapture(e.pointerId);
    stage.classList.add('grabbing');
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag) return;
    stage.scrollLeft = drag.left - (e.clientX - drag.x);
    stage.scrollTop = drag.top - (e.clientY - drag.y);
  });
  const release = () => {
    drag = null;
    stage.classList.remove('grabbing');
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);

  dialog.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) return; // leave browser shortcuts alone
    const actions: Record<string, () => void> = {
      ArrowLeft: () => step(-1),
      ArrowRight: () => step(1),
      ' ': () => dialog.close(),
      '+': () => zoomTo(zoom * 1.25),
      '=': () => zoomTo(zoom * 1.25),
      '-': () => zoomTo(zoom / 1.25),
      '0': () => zoomTo(1),
      h: () => setHand(true),
      v: () => setHand(false),
    };
    const action = actions[e.key];
    if (!action) return;
    e.preventDefault();
    action();
  });
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  dialog.addEventListener('close', () => {
    request++;
    if (list[at]) source.closed(list[at]);
  });

  return {
    open(pages: PageRef[], start: number) {
      if (!pages[start]) return;
      list = pages;
      at = start;
      dialog.showModal();
      show();
    },
  };
}
