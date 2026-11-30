"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { SmallTag } from "@/components/projects/badges";
import { tanggal } from "@/lib/format";

interface Issue { note_id: number; judul: string; prioritas: string; status: string; tanggal: string; umur_hari: number }

export function IssueList({ issues, canEdit }: { issues: Issue[]; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");
  async function setStatus(id: number, status: "ditangani" | "selesai") {
    setBusy(id); setError("");
    const { error: err } = await createClient().from("field_notes").update({ status }).eq("id", id);
    setBusy(null);
    if (err) { setError(err.code === "42501" ? "Anda tidak memiliki izin." : "Tidak dapat memperbarui status. Coba lagi."); return; }
    router.refresh();
  }
  if (issues.length === 0) return <p className="text-sm text-muted">Tidak ada kendala terbuka.</p>;
  return (
    <>
      {error ? <p role="alert" className="mb-2 text-sm font-semibold text-crit">{error}</p> : null}
      <ul className="divide-y divide-line">
        {issues.map((i) => (
          <li key={i.note_id} className="py-2">
            <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium">{i.judul}</span><SmallTag tone={i.prioritas === "tinggi" ? "warn" : "muted"}>{i.prioritas}</SmallTag><SmallTag>{i.status}</SmallTag></div>
            <div className="text-xs text-muted">{tanggal(i.tanggal)} · {i.umur_hari} hari</div>
            {canEdit ? (
              <div className="mt-1 flex gap-2">
                {i.status === "terbuka" ? <Button size="sm" variant="outline" disabled={busy === i.note_id} onClick={() => setStatus(i.note_id, "ditangani")}>Tandai ditangani</Button> : null}
                <Button size="sm" variant="outline" disabled={busy === i.note_id} onClick={() => setStatus(i.note_id, "selesai")}>Selesai</Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
