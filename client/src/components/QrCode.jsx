import { useMemo } from "react";
import { qrMatrix } from "../lib/qrcode.js";

// Tampilkan QR dari string (QRIS) sebagai SVG.
export default function QrCode({ text, size = 220, className = "" }) {
  const qr = useMemo(() => (text ? qrMatrix(text) : null), [text]);
  if (!qr) {
    return (
      <div className={`grid place-items-center rounded-2xl bg-neutral-100 text-center text-xs text-neutral-500 ${className}`} style={{ width: size, height: size }}>
        QRIS tidak bisa dibuat
      </div>
    );
  }
  const quiet = 4;
  const n = qr.size + quiet * 2;
  let d = "";
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.matrix[r][c]) d += `M${c + quiet} ${r + quiet}h1v1h-1z`;
    }
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${n} ${n}`}
      className={className}
      role="img"
      aria-label="Kode QR pembayaran"
      shapeRendering="crispEdges"
    >
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#0f172a" />
    </svg>
  );
}
