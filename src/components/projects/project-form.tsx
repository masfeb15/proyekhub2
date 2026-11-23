"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { KATEGORI_USAHA, LIFECYCLE, LIFECYCLE_LABEL } from "@/lib/projects/form";
import type { ProjectFormState } from "@/app/(app)/proyek/actions";
import type { FilterOptions } from "@/lib/projects/queries";

type Action = (prev: ProjectFormState, formData: FormData) => Promise<ProjectFormState>;

function Field({ label, error, hint, children, wide }: { label: string; error?: string; hint?: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`block space-y-1 ${wide ? "sm:col-span-2" : ""}`}>
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && !error ? <span className="block text-xs text-muted">{hint}</span> : null}
      {error ? <span role="alert" className="block text-xs font-semibold text-crit">{error}</span> : null}
    </label>
  );
}

export function ProjectForm({
  action,
  initial,
  options,
  cancelHref,
  submitLabel,
}: {
  action: Action;
  initial: Record<string, string>;
  options: FilterOptions;
  cancelHref: string;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState<ProjectFormState, FormData>(action, {});
  const v = (k: string) => state.values?.[k] ?? initial[k] ?? "";
  const e = state.errors ?? {};
  const [region, setRegion] = useState(v("region_id"));
  const areas = useMemo(() => options.areas.filter((a) => !region || String(a.region_id) === region), [options.areas, region]);

  return (
    <form action={formAction} className="space-y-4">
      {state.message ? (
        <p role="alert" className="rounded-lg border border-red-600/40 bg-red-50 px-3 py-2 text-sm font-medium text-crit">{state.message}</p>
      ) : null}

      <fieldset className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-bold">Identitas</legend>
        <Field label="Kode proyek *" error={e.kode} hint="Kode dari database proyek; harus unik.">
          <Input name="kode" defaultValue={v("kode")} required maxLength={60} />
        </Field>
        <Field label="No. SPI" hint="SPK internal dari sales ke divisi teknik.">
          <Input name="kode_spi" defaultValue={v("kode_spi")} />
        </Field>
        <Field label="Nama proyek *" error={e.nama} wide>
          <Input name="nama" defaultValue={v("nama")} required maxLength={300} />
        </Field>
        <Field label="Pekerjaan / paket" wide>
          <Input name="nama_pekerjaan" defaultValue={v("nama_pekerjaan")} />
        </Field>
        <Field label="Lokasi" wide>
          <Input name="lokasi" defaultValue={v("lokasi")} />
        </Field>
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-bold">Klasifikasi dan penanggung jawab</legend>
        <Field label="Wilayah">
          <Select name="region_id" value={region} onChange={(ev) => setRegion(ev.target.value)}>
            <option value="">—</option>
            {options.regions.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}
          </Select>
        </Field>
        <Field label="Area">
          <Select name="area_id" defaultValue={v("area_id")} key={region}>
            <option value="">—</option>
            {areas.map((o) => <option key={o.id} value={o.id}>{o.wilayah ? `${o.wilayah} · ` : ""}{o.nama}</option>)}
          </Select>
        </Field>
        <Field label="Jenis proyek">
          <Select name="type_id" defaultValue={v("type_id")}>
            <option value="">—</option>
            {options.types.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}
          </Select>
        </Field>
        <Field label="Kategori usaha" error={e.kategori_usaha}>
          <Select name="kategori_usaha" defaultValue={v("kategori_usaha")}>
            <option value="">—</option>
            {KATEGORI_USAHA.map((k) => <option key={k} value={k}>{k}</option>)}
          </Select>
        </Field>
        <Field label="Project Manager (PIC Teknik)">
          <Select name="pm_id" defaultValue={v("pm_id")}>
            <option value="">—</option>
            {options.pms.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}
          </Select>
        </Field>
        <Field label="PIC Sales">
          <Input name="pic_sales" defaultValue={v("pic_sales")} />
        </Field>
        <Field label="Korwil Teknik" hint="Keterangan saja.">
          <Input name="korwil_teknik" defaultValue={v("korwil_teknik")} />
        </Field>
        <Field label="Tahun kontrak" error={e.tahun_kontrak}>
          <Input name="tahun_kontrak" defaultValue={v("tahun_kontrak")} inputMode="numeric" />
        </Field>
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-bold">Status dan jadwal</legend>
        <Field label="Status proyek *" error={e.lifecycle_status}>
          <Select name="lifecycle_status" defaultValue={v("lifecycle_status") || "planning"}>
            {LIFECYCLE.map((s) => <option key={s} value={s}>{LIFECYCLE_LABEL[s]}</option>)}
          </Select>
        </Field>
        <Field label="Masa retensi" error={e.retensi_status}>
          <Select name="retensi_status" defaultValue={v("retensi_status")}>
            <option value="">Tidak ada</option>
            <option value="berjalan">Berjalan</option>
            <option value="selesai">Selesai</option>
          </Select>
        </Field>
        <Field label="Tanggal mulai" error={e.tgl_mulai} hint="Target progres otomatis dibuat setelah tanggal mulai dan target selesai terisi.">
          <Input type="date" name="tgl_mulai" defaultValue={v("tgl_mulai")} />
        </Field>
        <Field label="Target selesai" error={e.target_selesai}>
          <Input type="date" name="target_selesai" defaultValue={v("target_selesai")} />
        </Field>
        <Field label="Tanggal BA / BAST" error={e.tgl_bast} hint="Bila diisi, target progres berakhir 100% pada tanggal ini.">
          <Input type="date" name="tgl_bast" defaultValue={v("tgl_bast")} />
        </Field>
      </fieldset>

      <fieldset className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-bold">Nilai</legend>
        <Field label="Nilai kontrak (sebelum PPN)" error={e.nilai_kontrak} hint="Contoh: 1.892.684.246">
          <Input name="nilai_kontrak" defaultValue={v("nilai_kontrak")} inputMode="numeric" />
        </Field>
        <Field label="PPN (%)" error={e.ppn_rate}>
          <Input name="ppn_rate" defaultValue={v("ppn_rate") || "11"} inputMode="decimal" />
        </Field>
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Menyimpan…" : submitLabel}</Button>
        <Button asChild variant="outline"><Link href={cancelHref}>Batal</Link></Button>
      </div>
    </form>
  );
}
