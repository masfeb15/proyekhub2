"use client";

import { useRef, useState } from "react";
import { CheckCircle2, FileSpreadsheet, Loader2, TriangleAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { importInBatches, type RpcFn } from "@/lib/import/runner";
import { parseProjectDatabase } from "@/lib/import/projects";
import { parseProgressLog } from "@/lib/import/progress-log";
import type { Cell } from "@/lib/import/cells";
import { Button } from "@/components/ui/button";
import { needsUpdateHint } from "@/lib/import/hints";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Phase = "idle" | "membaca" | "siap" | "mengimpor" | "selesai" | "gagal";

interface Config {
  title: string;
  description: string;
  parse: (t: Cell[][]) => { rows: unknown[]; ringkasan: Record<string, unknown>; peringatan: string[] } | { error: string };
  rpcName: string;
  batchSize: number;
  labels: Record<string, string>;
  allowUpdate?: boolean;
  finalizeRpc?: string;
  hint: string;
}

const CONFIGS: Record<"proyek" | "log", Config> = {
  proyek: {
    title: "1. Database proyek",
    description: "Berkas Excel database proyek (kolom Proyek, Kode, Status, Wilayah, Area, Jenis, Nilai Kontrak, PIC Teknik, dan seterusnya).",
    parse: parseProjectDatabase as Config["parse"],
    rpcName: "fn_import_projects",
    batchSize: 250,
    allowUpdate: true,
    finalizeRpc: "fn_finalize_import",
    hint: "Aman diulang: proyek yang sudah ada dilewati (atau diperbarui bila opsi di bawah dicentang).",
    labels: {
      totalBaris: "Baris data di berkas", diimpor: "Baris yang akan diimpor", dilewati: "Baris kosong/total (dilewati)", perStatus: "Per status",
      tanpaKode: "Tanpa kode (diberi kode sementara TBD-xxxx)", kodeGanda: "Kode ganda (diberi akhiran -2, -3, ...)",
      tanggalTidakValid: "Tanggal tidak valid (dikosongkan)", tanpaTanggalAktif: "Proyek PROGRESS tanpa tanggal mulai/target",
      mulaiTerbaca: "Tgl Mulai terbaca (baris)", targetTerbaca: "Tgl Target Selesai terbaca (baris)",
      tanggalBertentangan: "Tanggal bertentangan (BAST/target < mulai, dikosongkan)",
      punyaTanggalMulaiTarget: "Berkas memuat kolom Tgl Mulai dan Tgl Target Selesai",
    },
  },
  log: {
    title: "2. Riwayat progres lama",
    description: "Berkas Excel log progres (kolom Tanggal, Kode, % Sebelum, % Baru, Tagihan, No. Invoice, Keterangan).",
    parse: parseProgressLog as Config["parse"],
    rpcName: "fn_import_progress_logs",
    batchSize: 500,
    hint: "Impor database proyek lebih dulu, karena riwayat dicocokkan dengan kode proyek. Aman diulang.",
    labels: { totalBaris: "Baris data di berkas", diimpor: "Baris yang akan diimpor", dilewati: "Baris tanpa kode (dilewati)", tanpaTanggal: "Baris tanpa tanggal", proyekUnik: "Jumlah proyek unik", tahunTerawal: "Tahun terawal", tahunTerbaru: "Tahun terbaru" },
  },
};

function show(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "boolean") return v ? "Ya" : "Tidak";
  if (typeof v === "object") return Object.entries(v as Record<string, number>).map(([k, n]) => `${k}: ${n}`).join(", ");
  return typeof v === "number" ? new Intl.NumberFormat("id-ID").format(v) : String(v);
}

function ImportCard({ kind }: { kind: "proyek" | "log" }) {
  const cfg = CONFIGS[kind];
  const [phase, setPhase] = useState<Phase>("idle");
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [parsed, setParsed] = useState<{ rows: unknown[]; ringkasan: Record<string, unknown>; peringatan: string[] } | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [update, setUpdate] = useState(false);
  const [result, setResult] = useState<{ totals: Record<string, number>; galat: unknown[]; final?: Record<string, unknown> } | null>(null);
  const stop = useRef(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(""); setParsed(null); setResult(null); setFileName(file.name); setPhase("membaca");
    try {
      if (!/\.xlsx$/i.test(file.name)) throw new Error("Gunakan berkas Excel berformat .xlsx.");
      const { readSheet } = await import("read-excel-file/universal");
      const table = (await readSheet(file)) as Cell[][];
      const p = cfg.parse(table);
      if ("error" in p) throw new Error(p.error);
      if (p.rows.length === 0) throw new Error("Tidak ada baris data yang bisa dibaca.");
      setParsed(p); setPhase("siap");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Berkas tidak dapat dibaca."); setPhase("gagal");
    }
  }

  async function start() {
    if (!parsed) return;
    stop.current = false; setPhase("mengimpor"); setError("");
    const supabase = createClient();
    const rpc: RpcFn = (name, args) => supabase.rpc(name, args) as unknown as PromiseLike<{ data: unknown; error: { message: string } | null }>;
    const r = await importInBatches(rpc, parsed.rows, {
      rpcName: cfg.rpcName,
      batchSize: cfg.batchSize,
      extraArgs: cfg.allowUpdate ? { p_update: update } : undefined,
      onProgress: (done, total) => setProgress({ done, total }),
      shouldStop: () => stop.current,
    });
    let final: Record<string, unknown> | undefined;
    if (r.selesai && cfg.finalizeRpc) {
      const f = await supabase.rpc(cfg.finalizeRpc);
      if (f.error) { setError(`Impor selesai, tetapi penyelesaian akhir gagal: ${f.error.message}`); } else final = f.data as Record<string, unknown>;
    }
    setResult({ totals: r.totals, galat: r.galat, final });
    if (!r.selesai) { setError(r.pesanGagal ?? "Impor tidak selesai."); setPhase("gagal"); } else setPhase("selesai");
  }

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <Card>
      <CardHeader><CardTitle>{cfg.title}</CardTitle></CardHeader>
      <CardContent className="space-y-3 pt-2">
        <p className="text-sm text-muted">{cfg.description}</p>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-400 px-3 py-2 text-sm font-medium hover:bg-canvas">
          <FileSpreadsheet className="h-5 w-5 text-muted" aria-hidden />
          <span className="flex-1 truncate">{fileName || "Pilih berkas .xlsx"}</span>
          <input type="file" accept=".xlsx" className="sr-only" disabled={phase === "membaca" || phase === "mengimpor"} onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        {phase === "membaca" ? <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Membaca berkas…</p> : null}

        {parsed && phase !== "membaca" ? (
          <div className="rounded-lg border border-line">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {Object.entries(parsed.ringkasan).map(([k, v]) => (
                  <tr key={k}>
                    <th className="px-3 py-1.5 text-left font-normal text-muted">{cfg.labels[k] ?? k}</th>
                    <td className="px-3 py-1.5 text-right font-medium tabular">{show(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {parsed && parsed.peringatan.length > 0 && phase !== "membaca" ? (
          <details className="rounded-lg border border-amber-600/40 bg-amber-50 px-3 py-2 text-sm text-warn">
            <summary className="cursor-pointer font-semibold">{parsed.peringatan.length} peringatan</summary>
            <ul className="mt-2 max-h-40 list-disc space-y-1 overflow-y-auto pl-5">{parsed.peringatan.slice(0, 50).map((w, i) => <li key={i}>{w}</li>)}</ul>
          </details>
        ) : null}

        {phase === "siap" && parsed ? (
          <div className="space-y-2">
            {cfg.allowUpdate && needsUpdateHint(parsed.ringkasan, update) ? (
              <p role="status" className="rounded-lg border border-amber-600/40 bg-amber-50 px-3 py-2 text-sm font-medium text-warn">{needsUpdateHint(parsed.ringkasan, update)}</p>
            ) : null}
            {cfg.allowUpdate ? (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 h-4 w-4" checked={update} onChange={(e) => setUpdate(e.target.checked)} />
                <span>Perbarui proyek yang sudah ada dengan data dari berkas (menimpa isian yang berbeda; tanggal kosong di berkas tidak menghapus tanggal yang sudah ada)</span>
              </label>
            ) : null}
            <p className="text-xs text-muted">{cfg.hint}</p>
            <Button onClick={start}>Mulai impor {new Intl.NumberFormat("id-ID").format(parsed.rows.length)} baris</Button>
          </div>
        ) : null}

        {phase === "mengimpor" ? (
          <div className="space-y-2" aria-live="polite">
            <div className="h-3 overflow-hidden rounded-full bg-line"><div className="h-3 bg-brand-600 transition-all" style={{ width: `${pct}%` }} /></div>
            <div className="flex items-center justify-between text-sm">
              <span className="tabular">{new Intl.NumberFormat("id-ID").format(progress.done)} / {new Intl.NumberFormat("id-ID").format(progress.total)} ({pct}%)</span>
              <Button size="sm" variant="outline" onClick={() => (stop.current = true)}>Hentikan</Button>
            </div>
          </div>
        ) : null}

        {error ? <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-600/40 bg-red-50 px-3 py-2 text-sm font-medium text-crit"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{error}</p> : null}

        {result ? (
          <div className={`rounded-lg border px-3 py-2 text-sm ${phase === "selesai" ? "border-green-600/40 bg-green-50" : "border-line bg-canvas"}`}>
            <p className="flex items-center gap-2 font-semibold">{phase === "selesai" ? <CheckCircle2 className="h-4 w-4 text-ok" aria-hidden /> : null}{phase === "selesai" ? "Impor selesai" : "Hasil sebagian"}</p>
            <ul className="mt-1 space-y-0.5">
              {Object.entries(result.totals).map(([k, v]) => <li key={k}>{k.replace(/_/g, " ")}: <b className="tabular">{show(v)}</b></li>)}
              {result.final ? Object.entries(result.final).map(([k, v]) => <li key={k}>{k.replace(/_/g, " ")}: <b className="tabular">{show(v)}</b></li>) : null}
              <li>baris bermasalah: <b className="tabular">{result.galat.length}</b></li>
            </ul>
            {result.galat.length > 0 ? (
              <details className="mt-2"><summary className="cursor-pointer font-semibold text-crit">Lihat baris bermasalah</summary>
                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-white p-2 text-xs">{JSON.stringify(result.galat.slice(0, 50), null, 1)}</pre>
              </details>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function ImportWizard() {
  return (
    <div className="space-y-4">
      <ImportCard kind="proyek" />
      <ImportCard kind="log" />
    </div>
  );
}
