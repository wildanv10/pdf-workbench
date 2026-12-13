export interface StoredDoc {
  id: string;
  name: string;
  pageCount: number;
  bytes: Uint8Array<ArrayBuffer>;
  addedAt: number;
}

/** One page of a stored document, as placed in the workbench. */
export interface PageRef {
  doc: string;
  index: number;
}

export const keyOf = (p: PageRef) => `${p.doc}:${p.index}`;
