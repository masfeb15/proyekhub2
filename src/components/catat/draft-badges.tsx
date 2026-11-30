"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FileClock } from "lucide-react";
import { listDrafts, type Draft } from "@/lib/catat/drafts";
import { weekLabel } from "@/lib/catat/week";

/** Daftar draf yang tersimpan di perangkat dan belum terkirim (untuk satu proyek, atau semua proyek). */
export function DraftBadges({ projectId }: { projectId?: number }) {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  useEffect(() => {
    listDrafts().then((all) => setDrafts(all.filter((d) => projectId === undefined || d.projectId === projectId).sort((a, b) => b.savedAt.localeCompare(a.savedAt)))).catch(() => {});
  }, [projectId]);
  if (drafts.length === 0) return null;
  return (
    <div className="rounded-xl border border-amber-600/40 bg-amber-50 p-3">
      <div className="mb-1 flex items-center gap-2 text-sm font-semibold text-warn"><FileClock className="h-4 w-4" aria-hidden />Draf belum terkirim ({drafts.length})</div>
      <ul className="space-y-1 text-sm">
        {drafts.map((d) => (
          <li key={d.key}>
            <Link className="font-medium underline" href={d.kind === "progres" ? `/catat/${d.projectId}/progres?minggu=${d.week}` : `/catat/${d.projectId}/${d.jenis}`}>
              {d.kind === "progres" ? `Progres ${weekLabel(d.week)}` : d.jenis === "kendala" ? `Kendala: ${d.judul || "(tanpa judul)"}` : `Catatan: ${d.judul || "(tanpa judul)"}`}
            </Link>
            {projectId === undefined ? <span className="text-xs text-muted"> · proyek #{d.projectId}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
