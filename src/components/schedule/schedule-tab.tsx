import Link from "next/link";
import { AlertTriangle, CheckCircle2, Pencil, Play, Plus, Sparkles, Trash2 } from "lucide-react";
import { tanggal } from "@/lib/format";
import { MEP, MEP_LABEL, type MepCategory } from "@/lib/import/rab";
import { todayIso } from "@/lib/catat/week";
import type { ActivityRow, MilestoneRow, ScheduleData } from "@/lib/schedule/queries";
import type { ActStatus } from "@/lib/schedule/gantt";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ConfirmSubmit } from "@/components/confirm-button";
import { SmallTag } from "@/components/projects/badges";
import { GanttChart, STATUS_COLOR, STATUS_LABEL } from "./gantt-chart";
import { activityFinish, activityProgress, activityStart, deleteActivity, deleteMilestone, generateFromRab, saveActivity, saveMilestone, toggleMilestone } from "@/app/(app)/proyek/[id]/jadwal/actions";

const BADGE: Record<ActStatus, string> = {
  selesai: "border-green-600/40 bg-green-50 text-ok", terlambat: "border-red-600/40 bg-red-50 text-crit", berpotensi_terlambat: "border-amber-600/40 bg-amber-50 text-warn",
  berjalan: "border-teal-600/40 bg-teal-50 text-brand-700", belum_mulai: "border-line bg-slate-100 text-slate-600",
};
const MS_BADGE = { tercapai: "border-green-600/40 bg-green-50 text-ok", terlambat: "border-red-600/40 bg-red-50 text-crit", akan_datang: "border-line bg-slate-100 text-slate-600" } as const;
const MS_LABEL = { tercapai: "Tercapai", terlambat: "Terlambat", akan_datang: "Akan datang" } as const;

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={cn("block space-y-1", className)}><span className="text-xs font-medium text-muted">{label}</span>{children}</label>;
}

function ActivityForm({ projectId, a, submit }: { projectId: number; a?: ActivityRow; submit: string }) {
  const action = saveActivity.bind(null, projectId, a?.id ?? null);
  return (
    <form action={action} className="grid grid-cols-2 gap-2 rounded-lg bg-canvas p-3 sm:grid-cols-6">
      <Field label="Nama aktivitas" className="col-span-2 sm:col-span-3"><Input name="nama" required maxLength={200} defaultValue={a?.nama} className="h-10" /></Field>
      <Field label="Kategori" className="col-span-2 sm:col-span-3">
        <Select name="kategori" defaultValue={a?.kategori ?? ""} aria-label="Kategori MEP"><option value="">(tanpa kategori)</option>{MEP.map((k) => <option key={k} value={k}>{MEP_LABEL[k as MepCategory]}</option>)}</Select>
      </Field>
      <Field label="Rencana mulai" className="sm:col-span-2"><Input type="date" name="rencana_mulai" required defaultValue={a?.rencana_mulai} className="h-10" /></Field>
      <Field label="Rencana selesai" className="sm:col-span-2"><Input type="date" name="rencana_selesai" required defaultValue={a?.rencana_selesai} className="h-10" /></Field>
      <Field label="Persen selesai" className="sm:col-span-2"><Input name="persen_selesai" inputMode="decimal" defaultValue={a ? String(a.persen_selesai) : ""} placeholder="0" className="h-10" /></Field>
      <Field label="Aktual mulai" className="sm:col-span-2"><Input type="date" name="aktual_mulai" defaultValue={a?.aktual_mulai ?? ""} className="h-10" /></Field>
      <Field label="Aktual selesai" className="sm:col-span-2"><Input type="date" name="aktual_selesai" defaultValue={a?.aktual_selesai ?? ""} className="h-10" /></Field>
      <div className="col-span-2 flex items-end sm:col-span-2"><Button type="submit" size="sm">{submit}</Button></div>
    </form>
  );
}

function MilestoneForm({ projectId, m, submit }: { projectId: number; m?: MilestoneRow; submit: string }) {
  return (
    <form action={saveMilestone.bind(null, projectId, m?.id ?? null)} className="flex flex-wrap items-end gap-2 rounded-lg bg-canvas p-3">
      <Field label="Nama milestone" className="min-w-48 flex-1"><Input name="nama" required maxLength={200} defaultValue={m?.nama} className="h-10" placeholder="mis. Uji tekan pipa" /></Field>
      <Field label="Tanggal rencana"><Input type="date" name="tanggal" required defaultValue={m?.tanggal} className="h-10" /></Field>
      <Button type="submit" size="sm">{submit}</Button>
    </form>
  );
}

export function ScheduleTab({ data, projectId, canEdit, pesan, galat }: { data: ScheduleData; projectId: number; canEdit: boolean; pesan?: string; galat?: string }) {
  const today = todayIso();
  const { activities, milestones, counts } = data;
  const hasDates = !!data.project.tgl_mulai && !!(data.project.target_selesai || data.project.tgl_bast);
  const canGenerate = canEdit && activities.length === 0 && hasDates && data.hasActiveRab;

  return (
    <div className="space-y-4">
      {pesan ? <p role="status" className="flex items-start gap-2 rounded-lg border border-green-600/40 bg-green-50 px-3 py-2 text-sm font-medium text-ok"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{pesan}</p> : null}
      {galat ? <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-600/40 bg-red-50 px-3 py-2 text-sm font-medium text-crit"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{galat}</p> : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {([["Aktivitas", String(activities.length), ""], ["Terlambat", String(counts.terlambat), counts.terlambat > 0 ? "text-crit" : ""], ["Berpotensi terlambat", String(counts.berpotensi_terlambat), counts.berpotensi_terlambat > 0 ? "text-warn" : ""],
          ["Berjalan", String(counts.berjalan), ""], ["Selesai", String(counts.selesai), counts.selesai > 0 ? "text-ok" : ""], ["Milestone tercapai", `${milestones.filter((m) => m.tercapai).length}/${milestones.length}`, ""]] as const).map(([l, v, c]) => (
          <Card key={l}><CardContent className="p-3"><div className="text-xs text-muted">{l}</div><div className={cn("text-xl font-bold tabular", c)}>{v}</div></CardContent></Card>
        ))}
      </div>

      {activities.length === 0 ? (
        <Card><CardContent className="space-y-3">
          <p className="font-semibold">Belum ada jadwal aktivitas</p>
          <p className="text-sm text-muted">Jadwal dipakai untuk Gantt dan alert &quot;aktivitas terlambat&quot;. {canEdit ? "Tambahkan aktivitas satu per satu, atau buat draf awal dari bagian RAB lalu sesuaikan." : ""}</p>
          {canGenerate ? (
            <form action={generateFromRab.bind(null, projectId)}><Button type="submit"><Sparkles className="h-4 w-4" aria-hidden />Buat draf jadwal dari bagian RAB</Button></form>
          ) : canEdit ? (
            <p className="text-xs text-muted">Draf dari RAB tersedia bila proyek punya <Link className="underline" href={`/proyek/${projectId}/ubah`}>tanggal mulai dan target selesai</Link> serta <Link className="underline" href={`/proyek/${projectId}?tab=rab`}>RAB aktif</Link>.</p>
          ) : null}
        </CardContent></Card>
      ) : (
        <Card>
          <CardHeader><CardTitle>Gantt</CardTitle></CardHeader>
          <CardContent className="pt-2">
            <GanttChart activities={activities} milestones={milestones} today={today} />
            <p className="mt-2 text-xs text-muted">Batang abu = rencana; warna = bagian yang selesai; garis navy = aktual. Status terlambat bila lewat rencana selesai (atau belum mulai padahal sudah lewat rencana mulai); berpotensi terlambat bila persen selesai tertinggal dari kemajuan waktu melebihi toleransi.</p>
          </CardContent>
        </Card>
      )}

      {activities.length > 0 ? (
        <Card>
          <CardHeader><CardTitle>Daftar aktivitas</CardTitle></CardHeader>
          <CardContent className="pt-2">
            <ul className="divide-y divide-line">
              {activities.map((a) => (
                <li key={a.id} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold">{a.nama}</div>
                      <div className="text-xs text-muted tabular">Rencana {tanggal(a.rencana_mulai)} – {tanggal(a.rencana_selesai)}{a.aktual_mulai ? ` · mulai ${tanggal(a.aktual_mulai)}` : ""}{a.aktual_selesai ? ` · selesai ${tanggal(a.aktual_selesai)}` : ""}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {a.kategori ? <SmallTag>{MEP_LABEL[a.kategori as MepCategory] ?? a.kategori}</SmallTag> : null}
                      <span className={cn("rounded-md border px-2 py-0.5 text-xs font-bold", BADGE[a.status])}>{STATUS_LABEL[a.status]}</span>
                    </div>
                  </div>
                  <div>
                    <div className="relative h-2.5 overflow-hidden rounded-full bg-line" aria-hidden>
                      <div className="h-full rounded-full" style={{ width: `${a.persen_selesai}%`, background: STATUS_COLOR[a.status] }} />
                      <div className="absolute top-0 h-full w-0.5 bg-navy-900" style={{ left: `${Math.min(100, a.persen_rencana)}%` }} />
                    </div>
                    <div className="mt-0.5 text-xs text-muted tabular">Selesai {a.persen_selesai}% · seharusnya {Math.round(a.persen_rencana)}% menurut waktu</div>
                  </div>
                  {canEdit ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {!a.aktual_mulai ? <form action={activityStart.bind(null, projectId, a.id)}><Button type="submit" size="sm" variant="outline"><Play className="h-3.5 w-3.5" aria-hidden />Mulai hari ini</Button></form> : null}
                      {a.status !== "selesai" ? (
                        <>
                          <form action={activityProgress.bind(null, projectId, a.id)} className="flex items-center gap-1.5">
                            <Input name="persen_selesai" inputMode="decimal" defaultValue={String(a.persen_selesai)} aria-label={`Persen selesai ${a.nama}`} className="h-9 w-20 text-center" />
                            <Button type="submit" size="sm" variant="outline">Simpan %</Button>
                          </form>
                          <form action={activityFinish.bind(null, projectId, a.id)}><Button type="submit" size="sm" variant="outline">Tandai selesai</Button></form>
                        </>
                      ) : null}
                      <details className="ml-auto">
                        <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-brand-700"><Pencil className="h-3.5 w-3.5" aria-hidden />Ubah</summary>
                        <div className="mt-2 space-y-2">
                          <ActivityForm projectId={projectId} a={a} submit="Simpan" />
                          <form action={deleteActivity.bind(null, projectId, a.id)}><ConfirmSubmit size="sm" variant="destructive" message={`Hapus aktivitas "${a.nama}"?`}><Trash2 className="h-4 w-4" aria-hidden />Hapus aktivitas</ConfirmSubmit></form>
                        </div>
                      </details>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {canEdit ? (
        <Card><CardContent className="p-3">
          <details>
            <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-brand-700"><Plus className="h-4 w-4" aria-hidden />Tambah aktivitas</summary>
            <div className="mt-2"><ActivityForm projectId={projectId} submit="Tambah aktivitas" /></div>
          </details>
        </CardContent></Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Milestone</CardTitle></CardHeader>
        <CardContent className="pt-2">
          {milestones.length === 0 ? <p className="text-sm text-muted">Belum ada milestone.</p> : (
            <ul className="divide-y divide-line">
              {milestones.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{m.nama}</div>
                    <div className="text-xs text-muted tabular">Rencana {tanggal(m.tanggal)}{m.tgl_tercapai ? ` · tercapai ${tanggal(m.tgl_tercapai)}` : ""}</div>
                  </div>
                  <span className={cn("rounded-md border px-2 py-0.5 text-xs font-bold", MS_BADGE[m.status])}>{MS_LABEL[m.status]}</span>
                  {canEdit ? (
                    <>
                      <form action={toggleMilestone.bind(null, projectId, m.id, !m.tercapai)}><Button type="submit" size="sm" variant="outline">{m.tercapai ? "Batalkan" : "Tandai tercapai"}</Button></form>
                      <details>
                        <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-brand-700"><Pencil className="h-3.5 w-3.5" aria-hidden />Ubah</summary>
                        <div className="mt-2 space-y-2">
                          <MilestoneForm projectId={projectId} m={m} submit="Simpan" />
                          <form action={deleteMilestone.bind(null, projectId, m.id)}><ConfirmSubmit size="sm" variant="destructive" message={`Hapus milestone "${m.nama}"?`}><Trash2 className="h-4 w-4" aria-hidden />Hapus milestone</ConfirmSubmit></form>
                        </div>
                      </details>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {canEdit ? (
            <details className="mt-3">
              <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-brand-700"><Plus className="h-4 w-4" aria-hidden />Tambah milestone</summary>
              <div className="mt-2"><MilestoneForm projectId={projectId} submit="Tambah milestone" /></div>
            </details>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
