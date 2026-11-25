'use client';

import qrcode from 'qrcode-generator';
import { useMemo } from 'react';

/** A QR code for a short text (an invitation link), drawn as an image. It is made here: the link is never sent to another site. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const cells = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(value);
    code.make();
    const size = code.getModuleCount();
    const dark: string[] = [];
    for (let row = 0; row < size; row += 1) for (let column = 0; column < size; column += 1) if (code.isDark(row, column)) dark.push(`M${column} ${row}h1v1h-1z`);
    return { size, path: dark.join('') };
  }, [value]);
  const quiet = 3;
  const total = cells.size + quiet * 2;
  return (
    <svg role="img" aria-label={label} viewBox={`${-quiet} ${-quiet} ${total} ${total}`} className="h-56 w-56 max-w-full rounded-md bg-white" shapeRendering="crispEdges">
      <rect x={-quiet} y={-quiet} width={total} height={total} fill="#ffffff" />
      <path d={cells.path} fill="#000000" />
    </svg>
  );
}
