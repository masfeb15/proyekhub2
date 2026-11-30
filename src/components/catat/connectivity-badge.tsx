"use client";

import { CloudOff, CloudUpload } from "lucide-react";
import { usePhotoQueue } from "./photo-queue-provider";

/** Menampilkan status offline dan jumlah foto yang menunggu unggah. Tersembunyi bila semuanya normal. */
export function ConnectivityBadge({ className = "" }: { className?: string }) {
  const { online, menunggu, gagal } = usePhotoQueue();
  if (online && menunggu === 0 && gagal === 0) return null;
  return (
    <span role="status" className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${online ? "border-amber-600/40 bg-amber-50 text-warn" : "border-slate-400 bg-slate-100 text-slate-700"} ${className}`}>
      {online ? <CloudUpload className="h-3.5 w-3.5" aria-hidden /> : <CloudOff className="h-3.5 w-3.5" aria-hidden />}
      {!online ? "Offline" : null}
      {menunggu > 0 ? `${!online ? " · " : ""}${menunggu} foto menunggu` : null}
      {gagal > 0 ? ` · ${gagal} gagal` : null}
    </span>
  );
}
