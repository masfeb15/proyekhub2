"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { MEP, MEP_LABEL, parseRab, pickRabSheet, type MepCategory, type RabParseResult } from "@/lib/import/rab";
import type { Cell } from "@/lib/import/cells";
import { rupiah } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";

interface Candidate { sheet: string; result: RabParseResult }
interface Done { version_id: number; version_no: number; jenis: string; bagian: number; item: number; total: number; dipertahankan: number; baru: number; hilang: number }

const nf = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

export function RabImportWizard({ projectId, kategoriDefault, draftItems }: { projectId: number; kategoriDefault: MepCategory; draftItems: number | null }) {
  const [busy, setBusy] = useState<"" | "membaca" | "menyimpan">("");
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [cands, setCands] = useState<Candidate[]>([]);
  const [sheet, setSheet] = useState("");
  const [cats, setCats] = useState<Record<number, MepCategory>>({});
  const [ack, setAck] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  const current = cands.find((c) => c.sheet === sheet)?.result ?? null;
  const needsAck = !!current && current.ringkasan.selisihDokumen !== null && Math.abs(current.ringkasan.selisihDokumen) > 1;

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(""); setCands([]); setSheet(""); setDone(null); setAck(false); setFileName(file.name); setBusy("membaca");
    try {
      if (!/\.xlsx$/i.test(file.name)) throw new Error("Gunakan berkas Excel berformat .xlsx. (PDF belum dapat diimpor; simpan RAB dari Excel sumbernya.)");
      const { default: readExcelFile } = await import("read-excel-file/universal");
      const sheets = (await readExcelFile(file)) as { sheet: string; data: Cell[][] }[];
      const order = pickRabSheet(sheets.map((s) => s.sheet));
      const ok: Candidate[] = [];
      const errs: string[] = [];
      for (const name of order) {
        const data = sheets.find((s) => s.sheet === name)!.data;
        const r = parseRab(data, { kategoriDefault });
        if ("error" in r) errs.push(`${name}: ${r.error}`); else ok.push({ sheet: name, result: r });
      }
      if (ok.length === 0) throw new Error(`Tidak ada sheet RAB yang bisa dibaca. ${errs.join(" · ")}`);
      setCands(ok); setSheet(ok[0].sheet);
      setCats(Object.fromEntries(ok[0].result.sections.map((s, i) => [i, s.kategori])));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Berkas tidak dapat dibaca.");
    } finally {
      setBusy("");
    }
  }

  function chooseSheet(name: string) {
    setSheet(name); setAck(false);
    const r = cands.find((c) => c.sheet === name)!.result;
    setCats(Object.fromEntries(r.sections.map((s, i) => [i, s.kategori])));
  }

  const perSection = useMemo(() => {
    if (!current) return [];
    return current.sections.map((s, i) => {
      const its = current.items.filter((x) => x.section_nomor === s.nomor);
      return { ...s, idx: i, count: its.length, sum: its.reduce((a, x) => a + x.nilai, 0) };
    });
  }, [current]);

  async function save() {
    if (!current) return;
    setBusy("menyimpan"); setError("");
    const secCat = new Map(current.sections.map((s, i) => [s.nomor, cats[i] ?? s.kategori]));
    const payload = {
      sections: current.sections.map((s, i) => ({ nomor: s.nomor, nama: s.nama, urutan: s.urutan, kategori: cats[i] ?? s.kategori })),
      items: current.items.map((x) => ({ ...x, kategori: secCat.get(x.section_nomor) ?? x.kategori })),
    };
    const { data, error: err } = await createClient().rpc("fn_import_boq", {
      p_project_id: projectId, p_payload: payload, p_nama_berkas: fileName, p_total_dokumen: current.ringkasan.totalDokumen,
    });
    setBusy("");
    if (err) { setError(err.message); return; }
    setDone(data as Done);
  }

  return (
    <div className="space-y-4">
      {draftItems !== null ? (
        <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-600/40 bg-amber-50 px-3 py-2 text-sm font-medium text-warn">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Proyek ini sudah punya draf ({draftItems} item). Menyimpan impor akan <b>mengganti seluruh isi draf</b>. Item dengan uraian yang sama mempertahankan identitasnya sehingga riwayat progres tetap tersambung.
        </p>
      ) : null}

      <Card>
        <CardHeader><CardTitle>1. Pilih berkas RAB (.xlsx)</CardTitle></CardHeader>
        <CardContent className="space-y-3 pt-2">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-400 px-3 py-2 text-sm font-medium hover:bg-canvas">
            <FileSpreadsheet className="h-5 w-5 text-muted" aria-hidden />
            <span className="flex-1 truncate">{fileName || "Pilih berkas .xlsx"}</span>
            <input type="file" accept=".xlsx" className="sr-only" disabled={busy !== ""} onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          <p className="text-xs text-muted">Aturan baca: baris yang punya total harga (atau volume × harga) menjadi item; baris rincian material tanpa harga, spesifikasi, subtotal, dan PPN dilewati; judul bagian dikenali dari nomor Romawi (I, II, III).</p>
          {busy === "membaca" ? <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Membaca berkas…</p> : null}
        </CardContent>
      </Card>

      {error ? <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-600/40 bg-red-50 px-3 py-2 text-sm font-medium text-crit"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{error}</p> : null}

      {current && !done ? (
        <>
          <Card>
            <CardHeader><CardTitle>2. Periksa hasil bacaan</CardTitle></CardHeader>
            <CardContent className="space-y-3 pt-2">
              {cands.length > 1 ? (
                <label className="block space-y-1"><span className="text-xs font-medium text-muted">Sheet</span>
                  <Select value={sheet} onChange={(e) => chooseSheet(e.target.value)}>{cands.map((c) => <option key={c.sheet} value={c.sheet}>{c.sheet} ({c.result.ringkasan.jumlahItem} item)</option>)}</Select>
                </label>
              ) : null}
              <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                {[
                  ["Bagian", current.ringkasan.jumlahBagian], ["Item", current.ringkasan.jumlahItem], ["Total item", rupiah(current.ringkasan.totalNilai)],
                  ["Total di berkas", current.ringkasan.totalDokumen === null ? "tidak ditemukan" : rupiah(current.ringkasan.totalDokumen)],
                ].map(([l, v]) => <div key={String(l)} className="rounded-lg border border-line p-2"><dt className="text-xs text-muted">{l}</dt><dd className="font-bold tabular">{v}</dd></div>)}
              </dl>
              <p className="text-xs text-muted">Dilewati: {current.ringkasan.diabaikan.rincian} baris rincian/spesifikasi, {current.ringkasan.diabaikan.total} baris total/PPN, {current.ringkasan.diabaikan.gratis} baris gratis, {current.ringkasan.diabaikan.negatif} nilai negatif.</p>
              {current.ringkasan.selisihDokumen !== null ? (
                Math.abs(current.ringkasan.selisihDokumen) <= 1
                  ? <p className="flex items-center gap-2 text-sm font-medium text-ok"><CheckCircle2 className="h-4 w-4" aria-hidden />Jumlah item sama dengan total di berkas.</p>
                  : null
              ) : null}
              {current.peringatan.length > 0 ? (
                <details className="rounded-lg border border-amber-600/40 bg-amber-50 px-3 py-2 text-sm text-warn" open={needsAck}>
                  <summary className="cursor-pointer font-semibold">{current.peringatan.length} peringatan</summary>
                  <ul className="mt-2 max-h-48 list-disc space-y-1 overflow-y-auto pl-5">{current.peringatan.map((w, i) => <li key={i}>{w}</li>)}</ul>
                </details>
              ) : null}
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader><CardTitle>3. Kategori MEP per bagian</CardTitle></CardHeader>
            <CardContent className="pt-2">
              <p className="mb-2 text-xs text-muted">Kategori disarankan dari nama bagian (atau kategori bawaan proyek bila tidak dikenali). Ubah bila perlu.</p>
              <div className="divide-y divide-line rounded-lg border border-line">
                {perSection.map((s) => (
                  <div key={s.idx} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1 text-sm"><b>{s.nomor}.</b> {s.nama}<div className="text-xs text-muted tabular">{s.count} item · {rupiah(s.sum)}</div></div>
                    <Select className="w-full sm:w-56" value={cats[s.idx] ?? s.kategori} onChange={(e) => setCats({ ...cats, [s.idx]: e.target.value as MepCategory })} aria-label={`Kategori bagian ${s.nomor}`}>
                      {MEP.map((k) => <option key={k} value={k}>{MEP_LABEL[k as MepCategory]}</option>)}
                    </Select>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader><CardTitle>Pratinjau item ({Math.min(40, current.items.length)} dari {current.items.length})</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto p-0 pt-2">
              <table className="w-full min-w-[40rem] text-left text-xs">
                <thead className="border-y border-line bg-canvas text-muted"><tr><th className="px-3 py-1.5">Kode</th><th className="px-3 py-1.5">Uraian</th><th className="px-3 py-1.5">Sat.</th><th className="px-3 py-1.5 text-right">Volume</th><th className="px-3 py-1.5 text-right">Harga satuan</th><th className="px-3 py-1.5 text-right">Nilai</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {current.items.slice(0, 40).map((x) => (
                    <tr key={x.kode}><td className="px-3 py-1.5 tabular">{x.kode}</td><td className="px-3 py-1.5">{x.uraian}</td><td className="px-3 py-1.5">{x.satuan ?? "—"}</td><td className="px-3 py-1.5 text-right tabular">{nf.format(x.volume)}</td><td className="px-3 py-1.5 text-right tabular">{nf.format(x.harga_satuan)}</td><td className="px-3 py-1.5 text-right tabular">{nf.format(x.nilai)}</td></tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-4">
              {needsAck ? (
                <label className="flex items-start gap-2 text-sm font-medium text-warn">
                  <input type="checkbox" className="mt-0.5 h-4 w-4" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                  Saya sudah memeriksa selisih terhadap total di berkas dan tetap ingin menyimpan.
                </label>
              ) : null}
              <Button onClick={save} disabled={busy !== "" || (needsAck && !ack)}>{busy === "menyimpan" ? "Menyimpan…" : "Simpan sebagai draf RAB"}</Button>
              <p className="text-xs text-muted">Hasilnya berstatus <b>draf</b>: masih bisa diperiksa dan diubah, dan baru berlaku setelah diaktifkan di tab RAB.</p>
            </CardContent>
          </Card>
        </>
      ) : null}

      {done ? (
        <Card className="border-green-600/40">
          <CardContent className="space-y-2 p-4">
            <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-5 w-5 text-ok" aria-hidden />Draf RAB v{done.version_no} tersimpan</p>
            <ul className="text-sm">
              <li>{done.bagian} bagian, {done.item} item, total {rupiah(done.total)}</li>
              {done.dipertahankan + done.hilang > 0 ? <li>Dibandingkan dengan isi draf sebelumnya: {done.dipertahankan} item dipertahankan, {done.baru} baru, {done.hilang} hilang.</li> : null}
            </ul>
            <Button asChild><Link href={`/proyek/${projectId}?tab=rab&versi=${done.version_id}`}>Lihat RAB dan aktifkan</Link></Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
