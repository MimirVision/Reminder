// PDF pages for the attachment viewer. pdf.js is large, so it is only loaded when someone opens a PDF, and everything it needs (the
// worker, the picture decoders for scanned pages, the standard fonts) comes from Post's own files, never from another website.

type Pdfjs = typeof import('pdfjs-dist');
export type PdfDoc = import('pdfjs-dist').PDFDocumentProxy;

const decoders = import.meta.glob('/node_modules/pdfjs-dist/wasm/*.wasm', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>;
const fonts = import.meta.glob('/node_modules/pdfjs-dist/standard_fonts/*.{pfb,ttf}', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>;

/** Gives pdf.js the small files it asks for by name (fonts for PDFs that do not carry their own, decoders for scanned pictures). */
class Files {
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const dir = kind === 'wasmUrl' ? 'wasm' : kind === 'standardFontDataUrl' ? 'standard_fonts' : '';
    const find = (dir === 'wasm' ? decoders : dir ? fonts : {})[`/node_modules/pdfjs-dist/${dir}/${filename}`];
    if (!find) throw new Error(`${filename} is not part of Post`);
    const res = await fetch(await find());
    if (!res.ok) throw new Error(`${filename} could not be loaded`);
    return new Uint8Array(await res.arrayBuffer());
  }
}

let loading: Promise<Pdfjs> | null = null;

export function loadPdfjs(): Promise<Pdfjs> {
  loading ??= (async () => {
    // Phones from before 2024 do not have this, and pdf.js uses it.
    const P = Promise as unknown as { withResolvers?: () => unknown };
    if (!P.withResolvers) P.withResolvers = function <T>() { let resolve!: (v: T | PromiseLike<T>) => void, reject!: (e?: unknown) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
    const lib = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as Pdfjs;
    lib.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
    return lib;
  })();
  loading.catch(() => { loading = null; }); // a failed load (offline) is tried again next time
  return loading;
}

/** The PDF is locked: it needs a password (`wrong` false), or the one that was tried is not right (`wrong` true). */
export class PdfLocked extends Error {
  readonly wrong: boolean;
  constructor(wrong: boolean) { super(wrong ? 'That password is not right.' : 'This PDF is locked with a password.'); this.name = 'PdfLocked'; this.wrong = wrong; }
}

/**
 * Opens a PDF from its bytes (a copy is handed over, so the original stays usable for saving). `close` frees everything it holds.
 * A locked PDF throws `PdfLocked`; with the password given it opens (pdf.js knows every way a PDF can be locked: the old 40-bit one, 128-bit, AES-128 and AES-256).
 */
export async function openPdf(bytes: Uint8Array, password?: string): Promise<{ doc: PdfDoc; close: () => void }> {
  const lib = await loadPdfjs();
  const task = lib.getDocument({ data: bytes.slice(), ...(password ? { password } : {}), BinaryDataFactory: Files, useWorkerFetch: false, isEvalSupported: false, enableXfa: false } as Parameters<Pdfjs['getDocument']>[0]);
  try {
    const doc = await task.promise;
    return { doc, close: () => { void task.destroy().catch(() => {}); } };
  } catch (e) {
    void task.destroy().catch(() => {});
    const x = e as { name?: string; code?: number; message?: string };
    if (x?.name === 'PasswordException' || /password/i.test(String(x?.message ?? ''))) throw new PdfLocked(x?.code === 2 || !!password);
    throw e;
  }
}
