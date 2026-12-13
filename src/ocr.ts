// Text recognition for scanned pages. Runs on this device, with files served by this app.
import type { Worker } from 'tesseract.js';

export type OcrLanguage = 'eng' | 'ind' | 'eng+ind';

const asset = (path: string) => new URL(`tesseract/${path}`, document.baseURI).href;

let current: { language: OcrLanguage; worker: Promise<Worker> } | null = null;

async function start(language: OcrLanguage): Promise<Worker> {
  const { createWorker, OEM } = await import('tesseract.js'); // only loaded when needed
  return new Promise<Worker>((resolve, reject) => {
    createWorker(language, OEM.LSTM_ONLY, {
      workerPath: asset('worker.min.js'),
      corePath: asset('core'),
      langPath: asset('lang'),
      workerBlobURL: false,
      cacheMethod: 'none', // the files are local already
      errorHandler: reject,
    }).then(resolve, reject);
  });
}

function workerFor(language: OcrLanguage): Promise<Worker> {
  if (current?.language !== language) {
    current?.worker.then((w) => w.terminate()).catch(() => {});
    const worker = start(language);
    current = { language, worker };
    worker.catch(() => (current = null)); // try again next time
  }
  return current!.worker;
}

let queue: Promise<unknown> = Promise.resolve();

/** One page at a time: a single engine cannot work on two images at once. */
export function recognize(image: () => Promise<HTMLCanvasElement>, language: OcrLanguage): Promise<string> {
  const result = queue.then(async () => (await (await workerFor(language)).recognize(await image())).data.text.trim());
  queue = result.catch(() => {});
  return result;
}
