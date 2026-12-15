import Link from "next/link";
import { Filter, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { ListParams } from "@/lib/projects/params";
import type { FilterOptions } from "@/lib/projects/queries";

const TAHUN = Array.from({ length: 9 }, (_, i) => 2027 - i);

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
    </label>
  );
}

/** Formulir filter (GET) agar hasilnya bisa dibagikan lewat tautan dan tetap bekerja tanpa JavaScript. */
export function ProjectFilters({ f, opts, resetHref }: { f: ListParams; opts: FilterOptions; resetHref: string }) {
  const activeCount = [f.wilayah, f.area, f.jenis, f.pm, f.tahun, f.health, f.lapor, f.lengkapi || null, f.status !== "aktif" ? 1 : null].filter(Boolean).length;
  return (
    <form method="get" className="mb-4 rounded-xl border border-line bg-white p-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input name="q" defaultValue={f.q} placeholder="Cari kode, nama proyek, atau SPI" className="pl-9" aria-label="Cari proyek" />
        </div>
        <Button type="submit">Cari</Button>
      </div>

      <details className="mt-3 group" open={activeCount > 0}>
        <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-navy-900">
          <Filter className="h-4 w-4" aria-hidden />
          Filter{activeCount > 0 ? ` (${activeCount} aktif)` : ""}
        </summary>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Status">
            <Select name="status" defaultValue={f.status}>
              <option value="aktif">Aktif (Planning + In Progress)</option>
              <option value="semua">Semua</option>
              <option value="in_progress">In Progress</option>
              <option value="planning">Planning</option>
              <option value="completed">Completed</option>
              <option value="retensi">Dalam masa retensi</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </Field>
          <Field label="Wilayah">
            <Select name="wilayah" defaultValue={f.wilayah ?? ""}>
              <option value="">Semua</option>
              {opts.regions.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}
            </Select>
          </Field>
          <Field label="Area">
            <Select name="area" defaultValue={f.area ?? ""}>
              <option value="">Semua</option>
              {opts.areas.map((o) => <option key={o.id} value={o.id}>{o.wilayah ? `${o.wilayah} · ` : ""}{o.nama}</option>)}
            </Select>
          </Field>
          <Field label="Jenis proyek">
            <Select name="jenis" defaultValue={f.jenis ?? ""}>
              <option value="">Semua</option>
              {opts.types.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}
            </Select>
          </Field>
          <Field label="Project Manager (PIC Teknik)">
            <Select name="pm" defaultValue={f.pm ?? ""}>
              <option value="">Semua</option>
              {opts.pms.map((o) => <option key={o.id} value={o.id}>{o.nama}</option>)}
            </Select>
          </Field>
          <Field label="Tahun kontrak">
            <Select name="tahun" defaultValue={f.tahun ?? ""}>
              <option value="">Semua</option>
              {TAHUN.map((y) => <option key={y} value={y}>{y}</option>)}
            </Select>
          </Field>
          <Field label="Kesehatan">
            <Select name="health" defaultValue={f.health ?? ""}>
              <option value="">Semua</option>
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="on_track">On Track</option>
            </Select>
          </Field>
          <Field label="Laporan progres">
            <Select name="lapor" defaultValue={f.lapor ?? ""}>
              <option value="">Semua</option>
              <option value="ada">Sudah dilaporkan</option>
              <option value="belum">Belum dilaporkan</option>
            </Select>
          </Field>
          <Field label="Urutkan">
            <Select name="sort" defaultValue={f.sort}>
              <option value="tahun_desc">Tahun kontrak terbaru</option>
              <option value="deviasi_asc">Deviasi terburuk</option>
              <option value="kontrak_desc">Nilai kontrak terbesar</option>
              <option value="kode_asc">Kode</option>
              <option value="nama_asc">Nama proyek</option>
            </Select>
          </Field>
        </div>
        <label className="mt-3 flex min-h-9 items-center gap-2 text-sm">
          <input type="checkbox" name="lengkapi" value="1" defaultChecked={f.lengkapi} className="h-4 w-4" />
          Hanya proyek aktif yang tanggalnya perlu dilengkapi
        </label>
        <div className="mt-3 flex gap-2">
          <Button type="submit" variant="navy">Terapkan</Button>
          <Button asChild variant="outline"><Link href={resetHref}>Atur ulang</Link></Button>
        </div>
      </details>
    </form>
  );
}
