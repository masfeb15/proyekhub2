"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, CloudOff, Minus, Plus, RotateCcw, Search, TriangleAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { num } from "@/lib/import/cells";
import { deleteDraft, isMeaningful, loadDraft, progressKey, saveDraft, type ProgressDraft } from "@/lib/catat/drafts";
import { clampPercent, effectivePercent, realChanges, setSection, toSubmitItems, totalProgress, validateChanges, type Changes } from "@/lib/catat/progress";
import { weekLabel } from "@/lib/catat/week";
import { idbPhotoStore } from "@/lib/photos/idb-store";
import { promotePending } from "@/lib/photos/queue";
import type { ProgressFormData } from "@/lib/catat/queries";
import { persen, poin } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhotoPicker } from "./photo-picker";
import { usePhotoQueue } from "./photo-queue-provider";

type Phase = "edit" | "sending" | "sent" | "conflict";

export function ProgressForm({ data }: { data: ProgressFormData }) {
  const { project, week, sections, existing, target } = data;
  const draftKey = progressKey(project.id, week);
  const [items, setItems] = useState(data.items);
  const [changes, setChanges] = useState<Changes>({});
  const [catatan, setCatatan] = useState("");
  const [base, setBase] = useState<string | null>(existing?.updatedAt ?? null);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState("");
  const [phase, setPhase] = useState<Phase>("edit");
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [sent, setSent] = useState<{ total: number } | null>(null);
  const { online, flush, refresh } = usePhotoQueue();
  const first = useRef(true);

  // Pulihkan draf dari perangkat
  useEffect(() => {
    let alive = true;
    loadDraft<ProgressDraft>(draftKey).then((d) => {
      if (!alive) return;
      if (d && isMeaningful(d)) {
        setChanges(d.changes);
        setCatatan(d.catatan);
        setBase(d.baseUpdatedAt);
        const t = new Date(d.savedAt);
        setNotice(`Draf dipulihkan (disimpan ${t.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}).${d.baseUpdatedAt !== (existing?.updatedAt ?? null) ? " Laporan minggu ini berubah sejak draf dimulai; saat dikirim, Anda akan diminta memeriksa." : ""}`);
      }
      setLoaded(true);
    }).catch(() => setLoaded(true));
    return () => { alive = false; };
  }, [draftKey, existing?.updatedAt]);

  // Simpan otomatis ke perangkat (tertunda 400 ms)
  useEffect(() => {
    if (!loaded || phase === "sent") return;
    if (first.current) { first.current = false; if (Object.keys(changes).length === 0 && catatan === "") return; }
    const t = window.setTimeout(() => {
      const draft: ProgressDraft = { key: draftKey, kind: "progres", projectId: project.id, week, changes, catatan, baseUpdatedAt: base, savedAt: "" };
      (isMeaningful(draft) ? saveDraft(draft) : deleteDraft(draftKey)).catch(() => {});
    }, 400);
    return () => window.clearTimeout(t);
  }, [changes, catatan, base, loaded, phase, draftKey, project.id, week]);

  const total = useMemo(() => totalProgress(items, changes), [items, changes]);
  const real = useMemo(() => realChanges(items, changes), [items, changes]);
  const issues = useMemo(() => validateChanges(items, changes), [items, changes]);
  const issueOf = useMemo(() => new Map(issues.map((i) => [i.item_key, i.pesan])), [issues]);
  const nChanged = Object.keys(real).length;
  const deviasi = target !== null ? total - target : null;

  const setPct = useCallback((key: string, dasar: number, p: number) => {
    setChanges((cur) => {
      const next = { ...cur };
      const note = cur[key]?.catatan;
      if (p === dasar && !(note ?? "").trim()) delete next[key];
      else next[key] = { percent: clampPercent(p), catatan: note };
      return next;
    });
  }, []);
  const setNote = (key: string, dasar: number, text: string) =>
    setChanges((cur) => ({ ...cur, [key]: { percent: cur[key]?.percent ?? dasar, catatan: text } }));

  const needle = q.trim().toLowerCase();
  const visible = (it: (typeof items)[number]) =>
    (!needle || it.uraian.toLowerCase().includes(needle) || it.kode.toLowerCase().includes(needle)) && (!onlyChanged || !!real[it.item_key]);

  async function rebase() {
    const supabase = createClient();
    const { data: rep } = await supabase.from("progress_reports").select("id, updated_at").eq("project_id", project.id).eq("tanggal_minggu", week).maybeSingle();
    const map = new Map<string, number>();
    if (rep) {
      const { data: pi } = await supabase.from("progress_items").select("item_key, percent_complete").eq("report_id", rep.id).limit(2000);
      (pi ?? []).forEach((x: { item_key: string; percent_complete: number }) => map.set(x.item_key, Number(x.percent_complete)));
    }
    setItems((cur) => cur.map((it) => ({ ...it, dasar: map.has(it.item_key) ? (map.get(it.item_key) as number) : it.dasar })));
    setBase(rep?.updated_at ?? null);
    setError("");
    setPhase("edit");
    setNotice("Data terbaru dimuat. Perubahan Anda dipertahankan; periksa lagi sebelum mengirim.");
  }

  async function submit() {
    if (issues.length > 0) { setError(`${issues[0].kode}: ${issues[0].pesan}`); return; }
    setPhase("sending"); setError("");
    const supabase = createClient();
    const { data: reportId, error: err } = await supabase.rpc("fn_submit_progress_report", {
      p_project_id: project.id,
      p_tanggal_minggu: week,
      p_items: toSubmitItems(items, changes),
      p_catatan: catatan.trim() || null,
      p_expected_updated_at: base,
    });
    if (err) {
      if (err.code === "PC409" || /KONFLIK/.test(err.message)) { setPhase("conflict"); return; }
      setPhase("edit");
      setError(/fetch|network|Failed|Load failed/i.test(err.message) ? "Tidak ada koneksi. Draf tersimpan di perangkat; kirim lagi saat sinyal kembali." : err.message);
      return;
    }
    try {
      await promotePending(idbPhotoStore, draftKey, (itemKey) => ({ type: "report", reportId: reportId as number, itemKey }));
      await deleteDraft(draftKey);
      await refresh();
      void flush();
    } catch { /* laporan sudah terkirim; kegagalan lokal tidak boleh membatalkannya */ }
    setSent({ total });
    setPhase("sent");
  }

  if (phase === "sent" && sent) {
    return (
      <div className="rounded-xl border border-green-600/40 bg-green-50 p-5 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-ok" aria-hidden />
        <h2 className="mt-2 text-lg font-bold">Laporan terkirim</h2>
        <p className="mt-1 text-sm">Progres proyek <b className="tabular">{persen(sent.total, 2)}</b>{target !== null ? <> · target {persen(target)} ({poin(sent.total - target)})</> : null}</p>
        <p className="mt-1 text-xs text-muted">Foto yang dilampirkan diunggah di latar belakang.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button asChild><Link href={`/catat/${project.id}`}>Kembali</Link></Button>
          <Button asChild variant="outline"><Link href={`/proyek/${project.id}`}>Lihat proyek</Link></Button>
        </div>
      </div>
    );
  }

  const sectionsShown = sections.filter((s) => items.some((i) => i.section_id === s.id && visible(i)));

  return (
    <div className="pb-40 md:pb-24">
      {/* Ringkasan menempel di atas */}
      <div className="sticky top-[calc(2.75rem+env(safe-area-inset-top))] z-10 -mx-4 mb-3 border-b border-line bg-white/95 px-4 py-2 backdrop-blur md:top-0 md:mx-0 md:rounded-xl md:border">
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-2xl font-bold tabular">{persen(total, 2)}</div>
          <div className="text-right text-xs text-muted tabular">
            {target !== null ? <>Target {persen(target)} · <span className={cn("font-semibold", deviasi! < 0 ? "text-crit" : "text-ok")}>{poin(deviasi)}</span></> : "Target belum tersedia"}
          </div>
        </div>
        <div className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="h-full bg-brand-600 transition-all" style={{ width: `${Math.min(100, total)}%` }} />
          {target !== null ? <div className="absolute top-0 h-full w-0.5 bg-navy-900" style={{ left: `${Math.min(100, target)}%` }} /> : null}
        </div>
        <div className="mt-1 flex items-center justify-between text-xs text-muted">
          <span>{weekLabel(week)}{data.prevTotal !== null ? ` · minggu lalu ${persen(data.prevTotal)}` : ""}</span>
          <span className="tabular">{nChanged} item diubah</span>
        </div>
      </div>

      {existing ? <p className="mb-3 rounded-lg border border-amber-600/40 bg-amber-50 px-3 py-2 text-sm text-warn">Laporan minggu ini sudah ada. Perubahan Anda akan memperbaruinya.</p> : null}
      {notice ? <p role="status" className="mb-3 flex items-start gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm"><RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />{notice}</p> : null}
      {!online ? <p role="status" className="mb-3 flex items-start gap-2 rounded-lg border border-slate-400 bg-slate-100 px-3 py-2 text-sm"><CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Anda sedang offline. Isi saja; draf tersimpan di perangkat dan dapat dikirim saat sinyal kembali.</p> : null}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari item…" className="pl-9" aria-label="Cari item" />
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />Hanya yang diubah</label>
      </div>

      <div className="space-y-3">
        {sectionsShown.map((s) => {
          const its = items.filter((i) => i.section_id === s.id && visible(i));
          const contribution = items.filter((i) => i.section_id === s.id).reduce((a, i) => a + (i.bobot * effectivePercent(i, changes)) / 100, 0);
          const bobotSec = items.filter((i) => i.section_id === s.id).reduce((a, i) => a + i.bobot, 0);
          return (
            <details key={s.id} open={needle !== "" || onlyChanged || sections.length <= 2} className="group rounded-xl border border-line bg-canvas">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2">
                <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-bold">{s.nomor}. {s.nama}</div><div className="text-xs text-muted tabular">{its.length} item · bobot {persen(bobotSec, 1)} · capaian {persen(bobotSec > 0 ? (contribution / bobotSec) * 100 : 0, 0)}</div></div>
              </summary>
              <div className="space-y-2 p-2 pt-0">
                <SectionBulk onApply={(p) => setChanges((c) => setSection(items, c, s.id, p))} />
                <ul className="space-y-2">
                  {its.map((it) => {
                    const cur = effectivePercent(it, changes);
                    const changed = !!real[it.item_key];
                    const msg = issueOf.get(it.item_key);
                    return (
                      <li key={it.item_key} className={cn("rounded-xl border bg-white p-3", changed ? "border-brand-600" : "border-line", msg && "border-crit")}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0"><div className="text-xs text-muted tabular">{it.kode} · bobot {persen(it.bobot, 2)}</div><div className="text-sm font-medium leading-snug">{it.uraian}</div></div>
                          {changed ? <span className="shrink-0 rounded-md bg-brand-600/10 px-1.5 py-0.5 text-[11px] font-bold text-brand-700">diubah</span> : null}
                        </div>
                        <div className="mt-1 text-xs text-muted tabular">Minggu lalu {persen(it.prev, 0)}{it.dasar !== it.prev ? ` · tersimpan ${persen(it.dasar, 0)}` : ""}</div>
                        <div className="mt-2 flex items-center gap-2">
                          <button type="button" aria-label="Kurangi 5 persen" className="flex h-11 w-12 items-center justify-center rounded-lg border border-line bg-white text-base font-semibold active:bg-canvas" onClick={() => setPct(it.item_key, it.dasar, cur - 5)}><Minus className="h-4 w-4" aria-hidden />5</button>
                          <label className="flex h-11 flex-1 items-center justify-center gap-1 rounded-lg border-2 border-brand-600 bg-white px-2">
                            <input
                              key={`${it.item_key}:${cur}`} defaultValue={String(cur).replace(".", ",")} inputMode="decimal" aria-label={`Persen ${it.kode}`}
                              className="w-16 bg-transparent text-center text-lg font-bold tabular outline-none"
                              onFocus={(e) => e.currentTarget.select()}
                              onBlur={(e) => { const n = num(e.currentTarget.value); if (n === null) { e.currentTarget.value = String(cur).replace(".", ","); return; } setPct(it.item_key, it.dasar, clampPercent(n)); }}
                              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                            />
                            <span className="text-lg font-bold">%</span>
                          </label>
                          <button type="button" aria-label="Tambah 5 persen" className="flex h-11 w-12 items-center justify-center rounded-lg border border-line bg-white text-base font-semibold active:bg-canvas" onClick={() => setPct(it.item_key, it.dasar, cur + 5)}><Plus className="h-4 w-4" aria-hidden />5</button>
                          <button type="button" className="h-11 rounded-lg border border-line bg-white px-3 text-sm font-semibold active:bg-canvas" onClick={() => setPct(it.item_key, it.dasar, 100)}>100%</button>
                        </div>
                        {msg ? <p role="alert" className="mt-1 text-xs font-semibold text-crit">{msg}</p> : null}
                        <details className="mt-2" open={!!msg || !!changes[it.item_key]?.catatan}>
                          <summary className="flex min-h-9 cursor-pointer list-none items-center text-xs font-semibold text-brand-700">Catatan dan foto</summary>
                          <div className="mt-1 space-y-2">
                            <Input value={changes[it.item_key]?.catatan ?? ""} onChange={(e) => setNote(it.item_key, it.dasar, e.target.value)} placeholder={cur < it.dasar ? "Alasan persen turun (wajib)" : "Catatan item (opsional)"} className="h-10" />
                            <PhotoPicker projectId={project.id} draftKey={draftKey} itemKey={it.item_key} label="Foto item" compact />
                          </div>
                        </details>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </details>
          );
        })}
        {sectionsShown.length === 0 ? <p className="rounded-xl border border-line bg-white p-4 text-sm text-muted">Tidak ada item yang cocok.</p> : null}
      </div>

      <div className="mt-4 space-y-3 rounded-xl border border-line bg-white p-3">
        <label className="block space-y-1"><span className="text-sm font-semibold">Catatan laporan minggu ini</span>
          <textarea value={catatan} onChange={(e) => setCatatan(e.target.value)} rows={2} className="w-full rounded-lg border border-line px-3 py-2 text-base outline-none focus-visible:outline-2 focus-visible:outline-brand-600" placeholder="mis. cuaca, kondisi lapangan (opsional)" />
        </label>
        <div><div className="mb-1 text-sm font-semibold">Foto umum minggu ini</div><PhotoPicker projectId={project.id} draftKey={draftKey} label="Ambil foto" /></div>
      </div>

      {/* Bilah aksi tetap di atas tab bawah */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-white px-4 py-2 md:bottom-0 md:left-64">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <div className="min-w-0 flex-1 text-xs">
            {error ? <span role="alert" className="flex items-start gap-1 font-semibold text-crit"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{error}</span>
              : nChanged > 0 || catatan.trim() ? <span className="text-muted">Draf tersimpan di perangkat</span>
              : <span className="text-muted">Belum ada perubahan</span>}
          </div>
          <Button onClick={submit} disabled={phase === "sending" || !online}>{phase === "sending" ? "Mengirim…" : nChanged === 0 ? "Kirim tanpa perubahan" : `Kirim (${nChanged})`}</Button>
        </div>
      </div>

      {phase === "conflict" ? (
        <div role="dialog" aria-modal="true" aria-label="Konflik laporan" className="fixed inset-0 z-40 flex items-end justify-center bg-navy-950/50 p-4 sm:items-center">
          <div className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl">
            <h2 className="flex items-center gap-2 text-base font-bold"><TriangleAlert className="h-5 w-5 text-warn" aria-hidden />Laporan minggu ini sudah diubah</h2>
            <p className="mt-2 text-sm text-muted">Orang lain mengirim atau mengubah laporan minggu ini sejak Anda mulai mengisi. Tidak ada data yang ditimpa. Muat data terbaru, lalu periksa perubahan Anda sebelum mengirim ulang.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={rebase}>Muat data terbaru dan pertahankan perubahan saya</Button>
              <Button variant="outline" onClick={() => setPhase("edit")}>Batal</Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SectionBulk({ onApply }: { onApply: (p: number) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted">Setel semua item bagian ini ke (tidak menurunkan yang sudah lebih tinggi):</span>
      {[25, 50, 75, 100].map((p) => (
        <button key={p} type="button" className="h-9 rounded-lg border border-line bg-white px-3 font-semibold active:bg-canvas" onClick={() => onApply(p)}>{p}%</button>
      ))}
    </div>
  );
}
