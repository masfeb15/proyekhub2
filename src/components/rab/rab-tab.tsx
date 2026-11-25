import Link from "next/link";
import { AlertTriangle, CheckCircle2, FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { persen, rupiah, tanggal } from "@/lib/format";
import { MEP, MEP_LABEL, type MepCategory } from "@/lib/import/rab";
import type { ItemRow, RabOverview, SectionRow, VersionRow } from "@/lib/rab/queries";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ConfirmSubmit } from "@/components/confirm-button";
import { SmallTag } from "@/components/projects/badges";
import {
  activateVersion, createAddendum, createBaseline, createEmptyDraft, deleteDraft, deleteItem, deleteSection, saveItem, saveSection,
} from "@/app/(app)/proyek/[id]/rab/actions";

const JENIS_LABEL = { awal: "RAB awal", tambah: "Addendum tambah", kurang: "Addendum kurang" } as const;
const STATUS_CLS = { aktif: "border-green-600/40 bg-green-50 text-ok", draft: "border-dashed border-slate-400 text-slate-600", arsip: "border-line bg-slate-100 text-slate-500" } as const;

function VersionBadge({ v }: { v: Pick<VersionRow, "status"> }) {
  return <span className={cn("rounded-md border px-2 py-0.5 text-xs font-bold uppercase", STATUS_CLS[v.status])}>{v.status}</span>;
}

function CategorySelect({ name, value }: { name: string; value: string }) {
  return (
    <Select name={name} defaultValue={value} aria-label="Kategori MEP">
      {MEP.map((k) => <option key={k} value={k}>{MEP_LABEL[k as MepCategory]}</option>)}
    </Select>
  );
}

function ItemForm({ projectId, versionId, sectionId, item, submitLabel, sectionKategori }: { projectId: number; versionId: number; sectionId: number; item?: ItemRow; submitLabel: string; sectionKategori?: string }) {
  const action = saveItem.bind(null, projectId, versionId, item?.id ?? null, sectionId);
  return (
    <form action={action} className="grid grid-cols-2 gap-2 rounded-lg bg-canvas p-3 sm:grid-cols-6">
      <label className="col-span-1 space-y-1"><span className="text-xs text-muted">Kode</span><Input name="kode" defaultValue={item?.kode} required className="h-10" /></label>
      <label className="col-span-2 space-y-1 sm:col-span-3"><span className="text-xs text-muted">Uraian</span><Input name="uraian" defaultValue={item?.uraian} required className="h-10" /></label>
      <label className="col-span-1 space-y-1"><span className="text-xs text-muted">Satuan</span><Input name="satuan" defaultValue={item?.satuan ?? ""} className="h-10" /></label>
      <label className="col-span-1 space-y-1"><span className="text-xs text-muted">Volume</span><Input name="volume" defaultValue={item ? String(item.volume) : ""} inputMode="decimal" className="h-10" /></label>
      <label className="col-span-1 space-y-1"><span className="text-xs text-muted">Harga satuan</span><Input name="harga_satuan" defaultValue={item ? String(item.harga_satuan) : ""} inputMode="decimal" className="h-10" /></label>
      <label className="col-span-1 space-y-1"><span className="text-xs text-muted">Nilai (kosong = volume × harga)</span><Input name="nilai" defaultValue={item ? String(item.nilai) : ""} inputMode="decimal" className="h-10" /></label>
      <label className="col-span-1 space-y-1 sm:col-span-2"><span className="text-xs text-muted">Kategori</span><CategorySelect name="kategori" value={item?.kategori ?? sectionKategori ?? "other"} /></label>
      <div className="col-span-2 flex items-end sm:col-span-1"><Button type="submit" size="sm">{submitLabel}</Button></div>
    </form>
  );
}

export function RabTab({
  projectId, rab, canEdit, pesan, galat, kontrak,
}: { projectId: number; rab: RabOverview; canEdit: boolean; pesan?: string; galat?: string; kontrak: number }) {
  const v = rab.selected;
  const editable = canEdit && v?.status === "draft";
  const bySection = new Map<number, ItemRow[]>();
  for (const it of rab.items) bySection.set(it.section_id, [...(bySection.get(it.section_id) ?? []), it]);
  const sumBobot = rab.items.reduce((a, x) => a + x.bobot, 0);

  return (
    <div className="space-y-4">
      {pesan ? <p role="status" className="flex items-start gap-2 rounded-lg border border-green-600/40 bg-green-50 px-3 py-2 text-sm font-medium text-ok"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{pesan}</p> : null}
      {galat ? <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-600/40 bg-red-50 px-3 py-2 text-sm font-medium text-crit"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{galat}</p> : null}

      {rab.versions.length === 0 ? (
        <Card>
          <CardContent className="space-y-3">
            <p className="font-semibold">Proyek ini belum memiliki RAB</p>
            <p className="text-sm text-muted">
              {canEdit ? "Impor RAB dari Excel (pembaca otomatis mengenali bagian, item, dan total), atau mulai dari draf kosong." : "RAB akan muncul di sini setelah admin atau controller memasukkannya."}
            </p>
            {canEdit ? (
              <div className="flex flex-wrap gap-2">
                <Button asChild><Link href={`/proyek/${projectId}/rab/impor`}><FileUp className="h-4 w-4" aria-hidden />Impor RAB dari Excel</Link></Button>
                <form action={createEmptyDraft.bind(null, projectId)}><Button type="submit" variant="outline">Buat draf kosong</Button></form>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {rab.versions.length > 0 && v ? (
        <>
          {/* Pemilih versi */}
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Versi RAB">
            {rab.versions.map((x) => (
              <Link key={x.version_id} href={`/proyek/${projectId}?tab=rab&versi=${x.version_id}`} role="tab" aria-selected={x.version_id === v.version_id}
                className={cn("flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm", x.version_id === v.version_id ? "border-navy-900 bg-white font-semibold" : "border-line bg-white text-muted hover:text-navy-900")}>
                v{x.version_no} · {JENIS_LABEL[x.jenis]} <VersionBadge v={x} />
              </Link>
            ))}
          </div>

          {/* Peringatan selisih */}
          {kontrak > 0 && Math.abs(v.selisih_vs_kontrak) > 1 ? (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-600/40 bg-amber-50 px-3 py-2 text-sm font-medium text-warn">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              Total RAB {rupiah(v.total_nilai)} berbeda {rupiah(Math.abs(v.selisih_vs_kontrak))} ({v.selisih_vs_kontrak > 0 ? "lebih besar" : "lebih kecil"}) dari nilai kontrak {rupiah(kontrak)}. Pemeriksaan ini hanya peringatan.
            </p>
          ) : null}
          {v.total_dokumen !== null && v.selisih_vs_dokumen !== null && Math.abs(v.selisih_vs_dokumen) > 1 ? (
            <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-600/40 bg-amber-50 px-3 py-2 text-sm font-medium text-warn">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              Total item {rupiah(v.total_nilai)} berbeda {rupiah(Math.abs(v.selisih_vs_dokumen))} dari total di berkas {v.sumber_berkas ?? ""} ({rupiah(v.total_dokumen)}). Periksa item yang diubah setelah impor.
            </p>
          ) : null}

          {/* Ringkasan */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Total sebelum PPN", rupiah(v.total_nilai)],
              [`PPN ${persen(v.ppn_rate, 0)}`, rupiah(v.nilai_ppn)],
              ["Total dengan PPN", rupiah(v.total_dengan_ppn)],
              ["Jumlah item", String(v.jumlah_item)],
            ].map(([l, x]) => (
              <Card key={l}><CardContent className="p-3"><div className="text-xs text-muted">{l}</div><div className="text-lg font-bold tabular">{x}</div></CardContent></Card>
            ))}
          </div>
          <p className="text-xs text-muted">
            {JENIS_LABEL[v.jenis]} v{v.version_no} · berlaku {tanggal(v.tgl_berlaku)}
            {v.sumber_berkas ? ` · berkas ${v.sumber_berkas}` : ""}{v.alasan ? ` · ${v.alasan}` : ""} · jumlah bobot {persen(sumBobot, 2)}
          </p>

          {/* Aksi versi */}
          {canEdit ? (
            <Card>
              <CardContent className="flex flex-wrap items-center gap-2 p-3">
                {v.status === "draft" ? (
                  <>
                    <Button asChild variant="outline" size="sm"><Link href={`/proyek/${projectId}/rab/impor`}><FileUp className="h-4 w-4" aria-hidden />Impor Excel (ganti isi draf)</Link></Button>
                    <form action={activateVersion.bind(null, projectId, v.version_id)}>
                      <ConfirmSubmit size="sm" message={`Aktifkan v${v.version_no}? Versi aktif sebelumnya diarsipkan dan seluruh bobot progres dihitung dengan versi ini. RAB aktif tidak dapat diubah lagi (gunakan addendum).`}>Aktifkan versi ini</ConfirmSubmit>
                    </form>
                    <form action={deleteDraft.bind(null, projectId, v.version_id)}>
                      <ConfirmSubmit size="sm" variant="destructive" message="Hapus draf ini beserta seluruh bagian dan itemnya?"><Trash2 className="h-4 w-4" aria-hidden />Hapus draf</ConfirmSubmit>
                    </form>
                  </>
                ) : (
                  <p className="text-sm text-muted">{v.status === "aktif" ? "RAB aktif dikunci. Untuk mengubahnya, buat addendum." : "Versi arsip hanya untuk dibaca."}</p>
                )}
                {rab.hasActive && !rab.hasDraft ? (
                  <details className="w-full sm:ml-auto sm:w-auto">
                    <summary className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-line px-3 text-sm font-semibold hover:bg-canvas"><Plus className="h-4 w-4" aria-hidden />Buat addendum</summary>
                    <form action={createAddendum.bind(null, projectId)} className="mt-2 grid grid-cols-1 gap-2 rounded-lg bg-canvas p-3 sm:grid-cols-4">
                      <label className="space-y-1"><span className="text-xs text-muted">Jenis</span><Select name="jenis" defaultValue="tambah"><option value="tambah">Pekerjaan tambah</option><option value="kurang">Pekerjaan kurang</option></Select></label>
                      <label className="space-y-1"><span className="text-xs text-muted">Berlaku mulai</span><Input type="date" name="tgl_berlaku" className="h-11" /></label>
                      <label className="space-y-1 sm:col-span-2"><span className="text-xs text-muted">Alasan</span><Input name="alasan" placeholder="mis. Penambahan titik gas" className="h-11" /></label>
                      <div className="sm:col-span-4"><Button type="submit" size="sm">Salin RAB aktif menjadi draf addendum</Button></div>
                    </form>
                  </details>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {rab.baseline.eligible && canEdit ? (
            <Card className="border-brand-600/40">
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3">
                <p className="text-sm">Proyek ini punya progres sistem lama <b className="tabular">{persen(rab.baseline.progresLegacy, 0)}</b> dan belum ada laporan progres. Buat laporan awal dengan semua item di persen tersebut sebagai titik awal.</p>
                <form action={createBaseline.bind(null, projectId)}>
                  <ConfirmSubmit variant="navy" size="sm" message={`Buat laporan awal minggu ini dengan semua item ${persen(rab.baseline.progresLegacy, 0)}?`}>Buat laporan awal</ConfirmSubmit>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {/* Tabel per bagian */}
          {rab.sections.length === 0 ? <Card><CardContent className="text-sm text-muted">Versi ini belum berisi bagian. {editable ? "Tambahkan bagian di bawah, atau impor dari Excel." : ""}</CardContent></Card> : null}
          {rab.sections.map((s: SectionRow) => {
            const its = bySection.get(s.id) ?? [];
            const sub = its.reduce((a, x) => a + x.nilai, 0);
            const subBobot = its.reduce((a, x) => a + x.bobot, 0);
            return (
              <Card key={s.id} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas px-3 py-2">
                  <div className="text-sm font-bold">{s.nomor}. {s.nama} <SmallTag>{MEP_LABEL[s.kategori as MepCategory] ?? s.kategori}</SmallTag></div>
                  <div className="text-xs text-muted tabular">{rupiah(sub)} · {persen(subBobot, 2)}</div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[44rem] text-left text-sm">
                    <thead className="border-b border-line text-xs text-muted">
                      <tr><th className="px-3 py-1.5 font-semibold">Kode</th><th className="px-3 py-1.5 font-semibold">Uraian</th><th className="px-3 py-1.5 font-semibold">Sat.</th><th className="px-3 py-1.5 text-right font-semibold">Volume</th><th className="px-3 py-1.5 text-right font-semibold">Harga satuan</th><th className="px-3 py-1.5 text-right font-semibold">Nilai</th><th className="px-3 py-1.5 text-right font-semibold">Bobot</th></tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {its.map((it) => (
                        <tr key={it.id} className="align-top">
                          <td className="px-3 py-1.5 tabular text-muted">{it.kode}</td>
                          <td className="px-3 py-1.5">
                            {it.uraian}
                            {editable ? (
                              <details className="mt-1">
                                <summary className="inline-flex min-h-8 cursor-pointer items-center gap-1 text-xs font-semibold text-brand-700"><Pencil className="h-3 w-3" aria-hidden />Ubah</summary>
                                <div className="mt-2 space-y-2">
                                  <ItemForm projectId={projectId} versionId={v.version_id} sectionId={s.id} item={it} submitLabel="Simpan" />
                                  <form action={deleteItem.bind(null, projectId, v.version_id, it.id)}><ConfirmSubmit size="sm" variant="destructive" message={`Hapus item ${it.kode}?`}><Trash2 className="h-4 w-4" aria-hidden />Hapus item</ConfirmSubmit></form>
                                </div>
                              </details>
                            ) : null}
                          </td>
                          <td className="px-3 py-1.5 text-muted">{it.satuan ?? "—"}</td>
                          <td className="px-3 py-1.5 text-right tabular">{new Intl.NumberFormat("id-ID", { maximumFractionDigits: 4 }).format(it.volume)}</td>
                          <td className="px-3 py-1.5 text-right tabular">{new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(it.harga_satuan)}</td>
                          <td className="px-3 py-1.5 text-right font-medium tabular">{new Intl.NumberFormat("id-ID").format(it.nilai)}</td>
                          <td className="px-3 py-1.5 text-right tabular text-muted">{persen(it.bobot, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {editable ? (
                  <div className="space-y-2 border-t border-line p-3">
                    <details>
                      <summary className="inline-flex min-h-9 cursor-pointer items-center gap-1 text-sm font-semibold text-brand-700"><Plus className="h-4 w-4" aria-hidden />Tambah item pada bagian ini</summary>
                      <div className="mt-2"><ItemForm projectId={projectId} versionId={v.version_id} sectionId={s.id} sectionKategori={s.kategori} submitLabel="Tambah item" /></div>
                    </details>
                    <details>
                      <summary className="inline-flex min-h-9 cursor-pointer items-center gap-1 text-sm font-semibold text-muted"><Pencil className="h-4 w-4" aria-hidden />Ubah / hapus bagian</summary>
                      <div className="mt-2 flex flex-wrap items-end gap-2">
                        <form action={saveSection.bind(null, projectId, v.version_id, s.id)} className="flex flex-wrap items-end gap-2">
                          <label className="space-y-1"><span className="text-xs text-muted">Nomor</span><Input name="nomor" defaultValue={s.nomor} required className="h-10 w-20" /></label>
                          <label className="space-y-1"><span className="text-xs text-muted">Nama</span><Input name="nama" defaultValue={s.nama} required className="h-10 w-64" /></label>
                          <label className="space-y-1"><span className="text-xs text-muted">Kategori</span><CategorySelect name="kategori" value={s.kategori} /></label>
                          <Button type="submit" size="sm" variant="outline">Simpan bagian</Button>
                        </form>
                        <form action={deleteSection.bind(null, projectId, v.version_id, s.id)}><ConfirmSubmit size="sm" variant="destructive" message={`Hapus bagian ${s.nomor} beserta ${its.length} item di dalamnya?`}>Hapus bagian</ConfirmSubmit></form>
                      </div>
                    </details>
                  </div>
                ) : null}
              </Card>
            );
          })}

          {editable ? (
            <Card>
              <CardContent className="p-3">
                <details>
                  <summary className="inline-flex min-h-9 cursor-pointer items-center gap-1 text-sm font-semibold text-brand-700"><Plus className="h-4 w-4" aria-hidden />Tambah bagian</summary>
                  <form action={saveSection.bind(null, projectId, v.version_id, null)} className="mt-2 flex flex-wrap items-end gap-2">
                    <label className="space-y-1"><span className="text-xs text-muted">Nomor</span><Input name="nomor" required placeholder="mis. IV" className="h-10 w-24" /></label>
                    <label className="space-y-1"><span className="text-xs text-muted">Nama bagian</span><Input name="nama" required className="h-10 w-64" /></label>
                    <label className="space-y-1"><span className="text-xs text-muted">Kategori</span><CategorySelect name="kategori" value="other" /></label>
                    <Button type="submit" size="sm">Tambah bagian</Button>
                  </form>
                </details>
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
