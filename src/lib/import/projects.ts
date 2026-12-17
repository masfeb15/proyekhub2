import { findHeader, isoDate, num, str, type Cell } from "./cells";

/** Satu baris proyek siap kirim ke fungsi database fn_import_projects. */
export interface ProjectImportRow {
  import_key: string;
  kode: string | null;
  nama: string;
  nama_pekerjaan: string | null;
  kode_spi: string | null;
  tahun_kontrak: number | null;
  wilayah: string | null;
  area: string | null;
  jenis: string | null;
  kategori_usaha: string | null;
  status_legacy: string | null;
  progres_legacy: number | null;
  tgl_mulai: string | null;
  target_selesai: string | null;
  tgl_bast: string | null;
  nilai_kontrak: number;
  nilai_hpp: number | null;
  tertagih: number | null;
  nilai_retensi: number | null;
  term_payment: string | null;
  pic_teknik: string | null;
  pic_sales: string | null;
  korwil_teknik: string | null;
}

export interface ProjectParseResult {
  rows: ProjectImportRow[];
  ringkasan: {
    totalBaris: number;
    diimpor: number;
    dilewati: number; // baris kosong / baris total
    perStatus: Record<string, number>;
    tanpaKode: number;
    kodeGanda: number;
    tanggalTidakValid: number;
    tanpaTanggalAktif: number; // proyek PROGRESS tanpa tanggal mulai/target
    mulaiTerbaca: number;   // baris dengan Tgl Mulai terbaca
    targetTerbaca: number;  // baris dengan Tgl Target Selesai terbaca
    tanggalBertentangan: number; // baris yang BAST/target-nya lebih awal dari tanggal mulai (dikosongkan)
    punyaTanggalMulaiTarget: boolean;
  };
  peringatan: string[];
}

const REQUIRED = ["proyek", "kode", "status"];

export function parseProjectDatabase(table: Cell[][]): ProjectParseResult | { error: string } {
  const header = findHeader(table, REQUIRED);
  if (!header) return { error: 'Baris judul tidak ditemukan. Pastikan ada kolom "Proyek", "Kode", dan "Status".' };
  const c = header.cols;
  const get = (row: Cell[], key: string): Cell => (key in c ? row[c[key]] : null);

  const rows: ProjectImportRow[] = [];
  const perStatus: Record<string, number> = {};
  const kodeCount = new Map<string, number>();
  const fpCount = new Map<string, number>();
  const peringatan: string[] = [];
  let dilewati = 0, tanpaKode = 0, kodeGanda = 0, tanggalTidakValid = 0, tanpaTanggalAktif = 0, bastSebelumMulai = 0, targetSebelumMulai = 0;
  const contohTidakKonsisten: string[] = [];
  let mulaiTerbaca = 0, targetTerbaca = 0;
  // Judul kolom bisa bervariasi ("Tgl Mulai", "Tgl Target Selesai", "Target Selesai", ...); kunci sudah dinormalisasi (huruf kecil, tanpa spasi/tanda baca).
  const MULAI_KEYS = ["tglmulai", "tanggalmulai", "mulai", "tglmulaiproyek", "startdate"];
  const TARGET_KEYS = ["tgltargetselesai", "tanggaltargetselesai", "targetselesai", "tgltarget", "tglselesai", "tanggalselesai", "targetselesaiproyek", "target", "enddate"];
  const punyaMulai = MULAI_KEYS.some((k) => k in c);
  const punyaTarget = TARGET_KEYS.some((k) => k in c);
  const pick = (row: Cell[], keys: string[]): Cell => { for (const k of keys) { const v = get(row, k); if (v !== null && v !== undefined && v !== "") return v; } return null; };

  for (let i = header.index + 1; i < table.length; i++) {
    const r = table[i];
    const nama = str(get(r, "proyek"));
    const status = str(get(r, "status"))?.toUpperCase() ?? null;
    if (!nama || !status) { dilewati++; continue; } // baris kosong atau baris total

    let kode = str(get(r, "kode"));
    if (kode && /^\d+\.0+$/.test(kode)) kode = kode.replace(/\.0+$/, "");
    const spi = str(get(r, "spi")) ?? str(get(r, "nospi"));
    const pekerjaan = str(get(r, "pekerjaan"));
    const tahun = num(get(r, "tahun"));
    const nilai = num(get(r, "nilaikontrak")) ?? 0;

    let importKey: string;
    let kodeFinal: string | null = kode;
    if (kode) {
      const n = (kodeCount.get(kode) ?? 0) + 1;
      kodeCount.set(kode, n);
      importKey = n === 1 ? `K:${kode}` : `K:${kode}#${n}`;
      if (n > 1) { kodeFinal = `${kode}-${n}`; kodeGanda++; peringatan.push(`Kode ganda "${kode}" (${nama}): baris ke-${n} diberi kode "${kodeFinal}".`); }
    } else {
      tanpaKode++;
      const fp = ["F", spi ?? "", nama, pekerjaan ?? "", tahun ?? "", nilai].join("|").slice(0, 300);
      const n = (fpCount.get(fp) ?? 0) + 1;
      fpCount.set(fp, n);
      importKey = n === 1 ? fp : `${fp}#${n}`;
    }

    const bast = isoDate(get(r, "tglbabast") ?? get(r, "tglbast") ?? get(r, "bast"));
    const mulai = isoDate(pick(r, MULAI_KEYS));
    const target = isoDate(pick(r, TARGET_KEYS));
    if (bast.invalid || mulai.invalid || target.invalid) tanggalTidakValid++;
    // Tanggal yang saling bertentangan tidak boleh menggagalkan seluruh baris (database menolaknya): bagian yang janggal dikosongkan.
    if (mulai.value && bast.value && bast.value < mulai.value) { bastSebelumMulai++; if (contohTidakKonsisten.length < 5) contohTidakKonsisten.push(`${kodeFinal ?? nama} (BAST ${bast.value} < mulai ${mulai.value})`); bast.value = null; }
    if (mulai.value && target.value && target.value < mulai.value) { targetSebelumMulai++; if (contohTidakKonsisten.length < 5) contohTidakKonsisten.push(`${kodeFinal ?? nama} (target ${target.value} < mulai ${mulai.value})`); target.value = null; }

    let progres = num(get(r, "progress"));
    if (progres !== null) progres = Math.min(100, Math.max(0, progres));

    if (mulai.value) mulaiTerbaca++;
    if (target.value) targetTerbaca++;
    perStatus[status] = (perStatus[status] ?? 0) + 1;
    if (status === "PROGRESS" && (!mulai.value || !target.value)) tanpaTanggalAktif++;

    rows.push({
      import_key: importKey,
      kode: kodeFinal,
      nama,
      nama_pekerjaan: pekerjaan,
      kode_spi: spi,
      tahun_kontrak: tahun !== null && tahun >= 2000 && tahun <= 2100 ? Math.trunc(tahun) : null,
      wilayah: str(get(r, "wilayah"))?.toUpperCase() ?? null,
      area: str(get(r, "area"))?.toUpperCase() ?? null,
      jenis: str(get(r, "jenis"))?.toUpperCase() ?? null,
      kategori_usaha: str(get(r, "kategori"))?.toUpperCase() ?? null,
      status_legacy: status,
      progres_legacy: progres,
      tgl_mulai: mulai.value,
      target_selesai: target.value,
      tgl_bast: bast.value,
      nilai_kontrak: nilai,
      nilai_hpp: num(get(r, "hpp")),
      tertagih: num(get(r, "tertagih")),
      nilai_retensi: num(get(r, "nilairetensi")),
      term_payment: str(get(r, "dokspktermpayment")) ?? str(get(r, "termpayment")),
      pic_teknik: str(get(r, "picteknik")),
      pic_sales: str(get(r, "picsales")),
      korwil_teknik: str(get(r, "korwilteknik")),
    });
  }

  // Judul kolom yang tampak berisi tanggal proyek tetapi tidak dikenali: beri tahu pengguna alih-alih diam-diam mengabaikannya.
  const dikenali = new Set<string>([...MULAI_KEYS, ...TARGET_KEYS, "tglbabast", "tglbast", "bast"]);
  const headerRow = table[header.index] ?? [];
  const tidakDikenali = Object.entries(c)
    .filter(([key]) => !dikenali.has(key) && /(mulai|selesai|target|deadline|rencana)/.test(key) && !/(delay|progress|nilai|status|pekerjaan|proyek)/.test(key))
    .map(([, idx]) => String(headerRow[idx] ?? "").trim())
    .filter(Boolean);
  if (tidakDikenali.length > 0) peringatan.push(`Kolom berikut tampak berisi tanggal tetapi tidak dikenali dan diabaikan: ${tidakDikenali.map((h) => `"${h}"`).join(", ")}. Ganti judulnya menjadi "Tgl Mulai" atau "Tgl Target Selesai" bila itu tanggal proyek.`);
  if (bastSebelumMulai + targetSebelumMulai > 0) {
    peringatan.push(`${bastSebelumMulai + targetSebelumMulai} baris punya tanggal yang saling bertentangan (BAST atau target selesai lebih awal dari tanggal mulai); tanggal yang janggal itu dikosongkan agar baris tetap terimpor. Contoh: ${contohTidakKonsisten.join("; ")}.`);
  }
  if (tanggalTidakValid > 0) peringatan.push(`${tanggalTidakValid} baris punya tanggal tidak valid (di luar tahun 2000-2100); tanggal itu dikosongkan.`);
  return {
    rows,
    ringkasan: { totalBaris: table.length - header.index - 1, diimpor: rows.length, dilewati, perStatus, tanpaKode, kodeGanda, tanggalTidakValid, tanpaTanggalAktif, mulaiTerbaca, targetTerbaca, tanggalBertentangan: bastSebelumMulai + targetSebelumMulai, punyaTanggalMulaiTarget: punyaMulai && punyaTarget },
    peringatan,
  };
}
