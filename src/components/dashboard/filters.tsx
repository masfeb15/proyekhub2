import Link from "next/link";
import { Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { DashParams } from "@/lib/dashboard/params";
import type { FilterOptions } from "@/lib/projects/queries";

const TAHUN = Array.from({ length: 9 }, (_, i) => 2027 - i);
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block space-y-1"><span className="text-xs font-medium text-muted">{label}</span>{children}</label>;
}

export function DashFilters({ p, opts }: { p: DashParams; opts: FilterOptions }) {
  const active = [p.wilayah, p.area, p.pm, p.jenis, p.tahun, p.status !== "aktif" ? 1 : null, p.minggu !== 26 ? 1 : null].filter(Boolean).length;
  return (
    <form method="get" className="mb-4 rounded-xl border border-line bg-white p-3">
      {p.grup !== "wilayah" ? <input type="hidden" name="grup" value={p.grup} /> : null}
      <details open={active > 0}>
        <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-navy-900"><Filter className="h-4 w-4" aria-hidden />Filter{active > 0 ? ` (${active} aktif)` : ""}</summary>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Status proyek">
            <Select name="status" defaultValue={p.status}>
              <option value="aktif">Aktif (Planning + In Progress)</option><option value="semua">Semua</option><option value="in_progress">In Progress</option>
              <option value="planning">Planning</option><option value="completed">Completed</option><option value="retensi">Dalam masa retensi</option><option value="cancelled">Cancelled</option>
            </Select>
          </Field>
          <Field label="Wilayah"><Select name="wilayah" defaultValue={p.wilayah ?? ""}><option value="">Semua</option>{opts.regions.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}</Select></Field>
          <Field label="Area"><Select name="area" defaultValue={p.area ?? ""}><option value="">Semua</option>{opts.areas.map((o) => <option key={o.id} value={o.id}>{o.wilayah ? `${o.wilayah} · ` : ""}{o.nama}</option>)}</Select></Field>
          <Field label="Jenis proyek"><Select name="jenis" defaultValue={p.jenis ?? ""}><option value="">Semua</option>{opts.types.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}</Select></Field>
          <Field label="Project Manager (PIC Teknik)"><Select name="pm" defaultValue={p.pm ?? ""}><option value="">Semua</option>{opts.pms.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}</Select></Field>
          <Field label="Tahun kontrak"><Select name="tahun" defaultValue={p.tahun ?? ""}><option value="">Semua</option>{TAHUN.map((y) => <option key={y} value={y}>{y}</option>)}</Select></Field>
          <Field label="Periode grafik">
            <Select name="minggu" defaultValue={String(p.minggu)}><option value="12">12 minggu terakhir</option><option value="26">26 minggu terakhir</option><option value="52">52 minggu terakhir</option></Select>
          </Field>
        </div>
        <div className="mt-3 flex gap-2"><Button type="submit" variant="navy">Terapkan</Button><Button asChild variant="outline"><Link href="/">Atur ulang</Link></Button></div>
      </details>
    </form>
  );
}
