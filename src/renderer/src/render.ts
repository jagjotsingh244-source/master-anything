// The hidden page-drawing window (src/main/index.ts, prompts/look.md): the main process
// hands it a PDF once, then asks for pages one at a time, each back as a PNG data URL.
// It runs the same PDF.js the app reads text with (unpdf), with this window's canvas.
import { getDocumentProxy, renderPageAsImage } from 'unpdf';

type Doc = Awaited<ReturnType<typeof getDocumentProxy>>;
const open = new Map<string, Doc>();

const w = window as unknown as Record<string, unknown>;
w.hasPdf = (id: string) => open.has(id);
w.loadPdf = async (id: string, b64: string) => {
  for (const [k, d] of open) { open.delete(k); await (d as unknown as { destroy(): Promise<void> }).destroy(); } // one document at a time
  open.set(id, await getDocumentProxy(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
};
// About 2,000 pixels on the longer side: handwriting stays readable, the picture stays small.
w.drawPage = async (id: string, n: number): Promise<string> => {
  const pdf = open.get(id);
  if (!pdf) throw new Error('No document loaded');
  const v = (await pdf.getPage(n)).getViewport({ scale: 1 });
  const scale = Math.min(4, 2000 / Math.max(v.width, v.height));
  return await renderPageAsImage(pdf, n, { scale, toDataURL: true }) as string;
};
