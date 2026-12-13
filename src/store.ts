// Everything is kept in this browser's IndexedDB. Nothing is sent anywhere.
import type { PageRef, StoredDoc } from './lib/types';

export interface SavedState {
  order: string[];
  pages: PageRef[];
  colors?: [string, number][];
}

let db: Promise<IDBDatabase> | null = null;

function connect() {
  return (db ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('pdf-workbench', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('docs', { keyPath: 'id' });
      request.result.createObjectStore('meta');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

async function run<T>(name: 'docs' | 'meta', mode: IDBTransactionMode, action: (s: IDBObjectStore) => IDBRequest<T>) {
  const tx = (await connect()).transaction(name, mode);
  const request = action(tx.objectStore(name));
  return new Promise<T>((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}

export const saveDoc = (doc: StoredDoc) => run('docs', 'readwrite', (s) => s.put(doc));
export const deleteDoc = (id: string) => run('docs', 'readwrite', (s) => s.delete(id));
export const loadDocs = () => run<StoredDoc[]>('docs', 'readonly', (s) => s.getAll());
export const saveState = (state: SavedState) => run('meta', 'readwrite', (s) => s.put(state, 'state'));
export const loadState = () => run<SavedState | undefined>('meta', 'readonly', (s) => s.get('state'));
export async function clearAll() {
  await run('docs', 'readwrite', (s) => s.clear());
  await run('meta', 'readwrite', (s) => s.clear());
}
