import { findHeader, isoDate, num, str, type Cell } from "./cells";

export interface ProgressLogRow {
  import_key: string;
  kode: string;
  tanggal: string | null;
  pct_sebelum: number | null;
  pct_baru: number | null;
  tagihan: number | null;
  retensi: number | null;
  no_invoice: string | null;
  keterangan: string | null;
}

export interface ProgressLogParseResult {
  rows: ProgressLogRow[];
  ringkasan: { totalBaris: number; diimpor: number; dilewati: number; tanpaTanggal: number; proyekUnik: number; tahunTerawal: number | null; tahunTerbaru: number | null };
  peringatan: string[];
}

export function parseProgressLog(table: Cell[][]): ProgressLogParseResult | { error: string } {
  const header = findHeader(table, ["tanggal", "kode", "sebelum", "baru"]);
  if (!header) return { error: 'Baris judul tidak ditemukan. Pastikan ada kolom "Tanggal", "Kode", "% Sebelum", dan "% Baru".' };
  const c = header.cols;
  const get = (row: Cell[], key: string): Cell => (key in c ? row[c[key]] : null);

  const rows: ProgressLogRow[] = [];
  const seen = new Map<string, number>();
  const kodeSet = new Set<string>();
  let dilewati = 0, tanpaTanggal = 0, invalid = 0;
  let minY: number | null = null, maxY: number | null = null;

  for (let i = header.index + 1; i < table.length; i++) {
    const r = table[i];
    let kode = str(get(r, "kode"));
    if (kode && /^\d+\.0+$/.test(kode)) kode = kode.replace(/\.0+$/, "");
    if (!kode) { dilewati++; continue; }
    const tgl = isoDate(get(r, "tanggal"));
    if (tgl.invalid) invalid++;
    if (!tgl.value) tanpaTanggal++;
    else {
      const y = Number(tgl.value.slice(0, 4));
      minY = minY === null ? y : Math.min(minY, y);
      maxY = maxY === null ? y : Math.max(maxY, y);
    }
    const noInv = str(get(r, "noinvoice"));
    const ket = str(get(r, "keterangan"));
    const sebelum = num(get(r, "sebelum"));
    const baru = num(get(r, "baru"));
    const tagihan = num(get(r, "tagihan"));
    const base = ["L", kode, tgl.value ?? "", noInv ?? "", sebelum ?? "", baru ?? "", tagihan ?? "", (ket ?? "").slice(0, 60)].join("|");
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    kodeSet.add(kode);
    rows.push({
      import_key: n === 1 ? base : `${base}#${n}`,
      kode,
      tanggal: tgl.value,
      pct_sebelum: sebelum,
      pct_baru: baru,
      tagihan,
      retensi: num(get(r, "retensi")),
      no_invoice: noInv,
      keterangan: ket,
    });
  }
  const peringatan: string[] = [];
  if (invalid > 0) peringatan.push(`${invalid} baris punya tanggal tidak valid; tanggalnya dikosongkan.`);
  if (tanpaTanggal > invalid) peringatan.push(`${tanpaTanggal} baris tanpa tanggal tetap diimpor (urutan riwayat tidak dapat ditentukan).`);
  return {
    rows,
    ringkasan: { totalBaris: table.length - header.index - 1, diimpor: rows.length, dilewati, tanpaTanggal, proyekUnik: kodeSet.size, tahunTerawal: minY, tahunTerbaru: maxY },
    peringatan,
  };
}
