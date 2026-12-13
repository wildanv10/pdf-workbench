// Lucide icons, as on tools.itsbeta.dev. Bundled, so nothing is fetched at runtime.
import {
  ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Eye, FileOutput, Hand, Layers, Moon, MousePointer2, MoveHorizontal,
  PanelRight, Plus, Scissors, Sparkles, Sun, Trash2, Undo2, Upload, X, ZoomIn, ZoomOut, type IconNode,
} from 'lucide';

const ICONS = {
  add: Plus, close: X, delete: Trash2, export: FileOutput, eye: Eye, extract: Scissors,
  hand: Hand, merge: Layers, moon: Moon, next: ChevronRight, pointer: MousePointer2, prev: ChevronLeft,
  reorder: MoveHorizontal, spark: Sparkles, sun: Sun, undo: Undo2, up: ArrowUp,
  chevron: ChevronDown, panel: PanelRight,
  upload: Upload, zoomIn: ZoomIn, zoomOut: ZoomOut,
} satisfies Record<string, IconNode>;

export type IconName = keyof typeof ICONS;

export function icon(name: IconName, size = 16): string {
  const body = ICONS[name]
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`)
    .join('');
  return `<svg class="icon icon-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/** Fills the <i data-icon="…"> placeholders in the static HTML. */
export function hydrateIcons() {
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
    el.outerHTML = icon(el.dataset.icon as IconName, Number(el.dataset.size ?? 16));
  });
}
