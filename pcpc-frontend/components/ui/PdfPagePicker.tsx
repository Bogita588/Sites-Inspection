'use client';

import { useEffect, useRef, useState } from 'react';

import type { PdfDocument } from '@/lib/pdf-pages';

const PREVIEW_SIDE = 520;

/** Choosing which page of a PDF goes on the board: a preview of the page, with next and back, or a page number. */
export function PdfPagePicker({ document: pdf, name, onPick, onCancel }: { document: PdfDocument; name: string; onPick: (page: number) => void; onCancel: () => void }) {
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let current = true;
    pdf
      .render(page, PREVIEW_SIDE)
      .then((picture) => {
        const target = canvas.current;
        const ctx = target?.getContext('2d');
        if (current && target && ctx) {
          target.width = picture.width;
          target.height = picture.height;
          ctx.drawImage(picture, 0, 0);
          setFailed(false);
        }
        picture.close?.();
      })
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [pdf, page]);

  const go = (value: number) => setPage(Math.min(pdf.pages, Math.max(1, Math.round(value) || 1)));
  const button = 'pcpc-btn pcpc-btn-secondary min-h-11 text-xs disabled:opacity-50';
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/50 p-3" role="dialog" aria-modal="true" aria-label="Choose a page">
      <div className="pcpc-card flex max-h-full w-full max-w-md flex-col gap-3 overflow-y-auto border border-border bg-card p-4 shadow-lg">
        <h3 className="text-sm font-bold">Choose a page of {name}</h3>
        <div className="flex min-h-40 items-center justify-center rounded-md border border-border bg-sunken p-2">
          {failed ? <p role="alert" className="text-xs text-danger">This page could not be shown.</p> : <canvas ref={canvas} aria-label={`Preview of page ${page}`} role="img" className="max-h-72 max-w-full bg-white" />}
        </div>
        <div className="flex items-center justify-between gap-2">
          <button type="button" className={button} disabled={page <= 1} onClick={() => go(page - 1)}>Previous page</button>
          <label className="flex items-center gap-2 text-xs">
            Page
            <input type="number" min={1} max={pdf.pages} value={page} aria-label="Page number" className="pcpc-input h-11 w-16 text-center" onChange={(event) => go(Number(event.target.value))} />
            of {pdf.pages}
          </label>
          <button type="button" className={button} disabled={page >= pdf.pages} onClick={() => go(page + 1)}>Next page</button>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={button} onClick={onCancel}>Cancel</button>
          <button type="button" className="pcpc-btn pcpc-btn-primary min-h-11 text-xs" onClick={() => onPick(page)}>Use page {page}</button>
        </div>
      </div>
    </div>
  );
}
