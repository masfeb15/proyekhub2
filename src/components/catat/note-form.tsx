"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, TriangleAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { deleteDraft, isMeaningful, loadDraft, noteKey, saveDraft, type NoteDraft } from "@/lib/catat/drafts";
import { idbPhotoStore } from "@/lib/photos/idb-store";
import { promotePending } from "@/lib/photos/queue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { PhotoPicker } from "./photo-picker";
import { usePhotoQueue } from "./photo-queue-provider";

export function NoteForm({ projectId, jenis }: { projectId: number; jenis: "catatan" | "kendala" }) {
  const key = noteKey(projectId, jenis);
  const [judul, setJudul] = useState("");
  const [isi, setIsi] = useState("");
  const [prioritas, setPrioritas] = useState<"rendah" | "sedang" | "tinggi">("sedang");
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(false);
  const { online, flush, refresh } = usePhotoQueue();
  const first = useRef(true);
  const kendala = jenis === "kendala";

  useEffect(() => {
    let alive = true;
    loadDraft<NoteDraft>(key).then((d) => {
      if (!alive) return;
      if (d && isMeaningful(d)) { setJudul(d.judul); setIsi(d.isi); setPrioritas(d.prioritas); setNotice("Draf dipulihkan dari perangkat."); }
      setLoaded(true);
    }).catch(() => setLoaded(true));
    return () => { alive = false; };
  }, [key]);

  useEffect(() => {
    if (!loaded || done) return;
    if (first.current) { first.current = false; if (!judul && !isi) return; }
    const t = window.setTimeout(() => {
      const d: NoteDraft = { key, kind: "note", projectId, jenis, judul, isi, prioritas, savedAt: "" };
      (isMeaningful(d) ? saveDraft(d) : deleteDraft(key)).catch(() => {});
    }, 400);
    return () => window.clearTimeout(t);
  }, [judul, isi, prioritas, loaded, done, key, projectId, jenis]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!judul.trim()) { setError("Judul wajib diisi."); return; }
    setSending(true); setError("");
    const { data, error: err } = await createClient()
      .from("field_notes")
      .insert({ project_id: projectId, jenis, judul: judul.trim(), isi: isi.trim() || null, prioritas: kendala ? prioritas : null })
      .select("id")
      .single();
    if (err || !data) {
      setSending(false);
      setError(/fetch|network|Failed|Load failed/i.test(err?.message ?? "") ? "Tidak ada koneksi. Draf tersimpan di perangkat; kirim lagi saat sinyal kembali." : err?.code === "42501" ? "Anda tidak memiliki izin untuk menyimpan catatan." : err?.message ?? "Tidak dapat menyimpan.");
      return;
    }
    try {
      await promotePending(idbPhotoStore, key, () => ({ type: "note", noteId: data.id as number }));
      await deleteDraft(key);
      await refresh();
      void flush();
    } catch { /* catatan sudah tersimpan */ }
    setSending(false);
    setDone(true);
  }

  if (done) {
    return (
      <div className="rounded-xl border border-green-600/40 bg-green-50 p-5 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-ok" aria-hidden />
        <h2 className="mt-2 text-lg font-bold">{kendala ? "Kendala dicatat" : "Catatan tersimpan"}</h2>
        <p className="mt-1 text-xs text-muted">Foto yang dilampirkan diunggah di latar belakang.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button asChild><Link href={`/catat/${projectId}`}>Kembali</Link></Button>
          <Button variant="outline" onClick={() => { setJudul(""); setIsi(""); setPrioritas("sedang"); setDone(false); first.current = true; }}>Catat lagi</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3 pb-28">
      {notice ? <p role="status" className="rounded-lg border border-line bg-white px-3 py-2 text-sm">{notice}</p> : null}
      <label className="block space-y-1"><span className="text-sm font-semibold">{kendala ? "Kendala" : "Judul"} *</span>
        <Input value={judul} onChange={(e) => setJudul(e.target.value)} maxLength={200} placeholder={kendala ? "mis. Pasokan pipa tertunda" : "mis. Progres instalasi lantai 3"} required />
      </label>
      {kendala ? (
        <label className="block space-y-1"><span className="text-sm font-semibold">Prioritas</span>
          <Select value={prioritas} onChange={(e) => setPrioritas(e.target.value as typeof prioritas)}>
            <option value="rendah">Rendah</option><option value="sedang">Sedang</option><option value="tinggi">Tinggi (memicu alert)</option>
          </Select>
        </label>
      ) : null}
      <label className="block space-y-1"><span className="text-sm font-semibold">Keterangan</span>
        <textarea value={isi} onChange={(e) => setIsi(e.target.value)} rows={5} className="w-full rounded-lg border border-line px-3 py-2 text-base outline-none focus-visible:outline-2 focus-visible:outline-brand-600" />
      </label>
      <div><div className="mb-1 text-sm font-semibold">Foto</div><PhotoPicker projectId={projectId} draftKey={key} label="Ambil foto" /></div>
      {error ? <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-600/40 bg-red-50 px-3 py-2 text-sm font-medium text-crit"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{error}</p> : null}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-white px-4 py-2 md:bottom-0 md:left-64">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <span className="text-xs text-muted">{!online ? "Offline: draf tersimpan di perangkat" : judul || isi ? "Draf tersimpan di perangkat" : ""}</span>
          <Button type="submit" disabled={sending || !online}>{sending ? "Menyimpan…" : kendala ? "Simpan kendala" : "Simpan catatan"}</Button>
        </div>
      </div>
    </form>
  );
}
