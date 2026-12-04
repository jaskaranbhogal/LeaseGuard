import { useEffect, useRef, useState } from 'react';
import {
  AnnotationMode,
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
  type RenderTask,
} from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useAuth } from '../../src/context/AuthContext';
import { Button, Feedback } from './ui';

GlobalWorkerOptions.workerSrc = worker;

export default function PdfPreview({
  name,
  fetchPdf,
  close,
}: {
  name: string;
  fetchPdf: (signal: AbortSignal) => Promise<Blob>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [drawing, setDrawing] = useState(true);
  const { checking, sessionError } = useAuth();

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);

  useEffect(() => {
    if (sessionError) close();
  }, [close, sessionError]);

  useEffect(() => {
    const controller = new AbortController();
    let task: PDFDocumentLoadingTask | undefined;
    fetchPdf(controller.signal)
      .then(blob => blob.arrayBuffer())
      .then(bytes => {
        if (controller.signal.aborted) return;
        task = getDocument({
          data: new Uint8Array(bytes),
          useWasm: false,
          enableXfa: false,
          disableFontFace: true,
          useSystemFonts: true,
          maxImageSize: 18_000_000,
          stopAtErrors: true,
          disableWorkerRendering: true,
        });
        return task.promise;
      })
      .then(document => {
        if (!controller.signal.aborted && document) setPdf(document);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('This PDF could not be previewed. Try downloading it.');
      });
    return () => {
      controller.abort();
      task?.destroy().catch(() => {});
    };
  }, [fetchPdf]);

  useEffect(() => {
    if (!pdf) return;
    let active = true;
    let render: RenderTask | undefined;
    setDrawing(true);
    pdf
      .getPage(page)
      .then(async sheet => {
        const target = canvas.current;
        if (!active || !target) return;
        const original = sheet.getViewport({ scale: 1 });
        const scale = Math.min(
          1000 / original.width,
          1400 / original.height,
          2,
        );
        const viewport = sheet.getViewport({ scale });
        target.width = Math.ceil(viewport.width);
        target.height = Math.ceil(viewport.height);
        render = sheet.render({
          canvas: target,
          viewport,
          annotationMode: AnnotationMode.DISABLE,
        });
        try {
          await render.promise;
        } finally {
          sheet.cleanup();
        }
      })
      .then(() => {
        if (active) setDrawing(false);
      })
      .catch(() => {
        if (active) {
          setDrawing(false);
          setError(
            'This page could not be previewed. Try downloading the PDF.',
          );
        }
      });
    return () => {
      active = false;
      render?.cancel();
    };
  }, [page, pdf]);
  return (
    <dialog
      ref={dialog}
      className="dw-dialog dw-pdf-dialog"
      aria-label="PDF preview"
      onCancel={close}
      inert={checking}
    >
      <div className="dw-section-title">
        <h2>{name}</h2>
        <Button autoFocus onClick={close}>
          Close preview
        </Button>
      </div>
      <Feedback error={error} />
      {!error && (!pdf || drawing) && <p role="status">Rendering preview…</p>}
      {pdf && !error && (
        <div className="dw-stack-tight">
          <div className="dw-actions" aria-label="PDF pages">
            <Button
              disabled={page <= 1 || drawing}
              onClick={() => setPage(value => value - 1)}
            >
              Previous page
            </Button>
            <span aria-live="polite">
              Page {page} of {pdf.numPages}
            </span>
            <Button
              disabled={page >= pdf.numPages || drawing}
              onClick={() => setPage(value => value + 1)}
            >
              Next page
            </Button>
          </div>
          <canvas
            ref={canvas}
            role="img"
            aria-label={`PDF page ${page}. Download the PDF to read the original document.`}
            className="dw-pdf-page"
            hidden={drawing}
          />
        </div>
      )}
    </dialog>
  );
}
