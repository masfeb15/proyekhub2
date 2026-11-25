import { findHeader, normHeader, num, str, type Cell } from "./cells";

export const MEP = ["mechanical", "electrical", "plumbing", "fire_protection", "hvac", "medical_gas", "other"] as const;
export type MepCategory = (typeof MEP)[number];
export const MEP_LABEL: Record<MepCategory, string> = {
  mechanical: "Mechanical", electrical: "Electrical", plumbing: "Plumbing", fire_protection: "Fire Protection",
  hvac: "HVAC", medical_gas: "Medical Gas", other: "Pekerjaan lainnya",
};

export interface RabSection { nomor: string; nama: string; urutan: number; kategori: MepCategory }
export interface RabItem {
  section_nomor: string; kode: string; uraian: string; kategori: MepCategory; satuan: string | null;
  volume: number; harga_satuan: number; nilai: number; urutan: number;
}
export interface RabParseResult {
  sections: RabSection[];
  items: RabItem[];
  ringkasan: {
    barisHeader: number;
    jumlahBagian: number;
    jumlahItem: number;
    totalNilai: number;
    totalDokumen: number | null;
    selisihDokumen: number | null;
    diabaikan: { rincian: number; total: number; gratis: number; negatif: number };
  };
  peringatan: string[];
}

// Sinonim judul kolom (sudah dinormalisasi: huruf kecil, tanpa spasi/tanda baca)
const SYN = {
  uraian: ["uraianpekerjaan", "jenispekerjaan", "namapekerjaan", "itempekerjaan", "uraian", "jenisbarang", "pekerjaan", "item", "description", "deskripsi"],
  volume: ["volumeboq", "volume", "vol", "qty", "kuantitas", "jumlahmin", "quantity", "minquantity"],
  satuan: ["satuan", "sat", "unit", "stn"],
  harga: ["hargasatuanrp", "hargasatuanjualrp", "hargasatuanjual", "hargasatuan", "hargasat", "hsatuan", "harga", "unitprice"],
  total: ["jumlahhargarp", "totalhargarp", "jumlahharga", "totalharga", "hargatotal", "jumlahrp", "totalprice", "jumlah", "total"],
  no: ["no", "nomor", "kode", "item"],
} as const;

const pick = (cols: Record<string, number>, names: readonly string[]): number | null => {
  for (const n of names) if (n in cols) return cols[n];
  return null;
};

const ROMAN = /^[IVXLC]{1,6}$/;
const TOTAL_ROW = /^(sub\s*total|grand\s*total|total|jumlah|ppn|pph|dpp|pembulatan|terbilang|nilai\s*kontrak|harga\s*kontrak)\b/i;
const GRATIS = /gratis|free|\bfoc\b/i;

const KEYWORDS: [RegExp, MepCategory][] = [
  [/gas\s*(medis|sentral)|medical\s*gas|oksigen|oxygen|vakum|vacuum|nurse\s*call|manifold|medis/i, "medical_gas"],
  [/hvac|tata\s*udara|\bahu\b|ducting|chiller|\bac\b|exhaust|ventilasi/i, "hvac"],
  [/fire|hydrant|sprinkler|apar|alarm\s*kebakaran|pemadam/i, "fire_protection"],
  [/listrik|electrical|elektrikal|kabel|panel|penerangan|grounding|lampu/i, "electrical"],
  [/plumbing|sanitair|sanitary|air\s*bersih|air\s*kotor|saniter|drainase|pemipaan\s*air/i, "plumbing"],
  [/mechanical|mekanikal|pneumatic|lift|conveyor/i, "mechanical"],
];

/** Saran kategori MEP dari nama bagian; bila tidak cocok memakai kategori bawaan proyek. */
export function suggestCategory(nama: string, fallback: MepCategory): MepCategory {
  for (const [re, cat] of KEYWORDS) if (re.test(nama)) return cat;
  return fallback;
}

function toNumber(v: Cell): { n: number | null; gratis: boolean } {
  if (typeof v === "string" && GRATIS.test(v)) return { n: null, gratis: true };
  return { n: num(v), gratis: false };
}

export function parseRab(table: Cell[][], opts: { kategoriDefault?: MepCategory } = {}): RabParseResult | { error: string } {
  const fallback = opts.kategoriDefault ?? "other";

  // Cari baris judul: harus punya kolom uraian dan (total, atau volume + harga).
  let header: { index: number; cols: Record<string, number> } | null = null;
  for (let i = 0; i < Math.min(table.length, 40) && !header; i++) {
    const cols: Record<string, number> = {};
    table[i].forEach((c, j) => {
      const h = normHeader(c);
      if (h && !(h in cols)) cols[h] = j;
    });
    const u = pick(cols, SYN.uraian), t = pick(cols, SYN.total), v = pick(cols, SYN.volume), h = pick(cols, SYN.harga);
    if (u !== null && (t !== null || (v !== null && h !== null))) header = { index: i, cols };
  }
  if (!header) {
    // cadangan: pemindai umum dari findHeader untuk kolom Uraian + Satuan
    const alt = findHeader(table, ["uraianpekerjaan"]);
    if (!alt) return { error: 'Baris judul tidak ditemukan. Pastikan ada kolom Uraian, Volume, Harga Satuan, dan Jumlah/Total Harga.' };
    header = alt;
  }
  const c = header.cols;
  const colU = pick(c, SYN.uraian)!;
  const colV = pick(c, SYN.volume), colS = pick(c, SYN.satuan), colH = pick(c, SYN.harga), colT = pick(c, SYN.total);
  let colN = pick(c, SYN.no);
  if (colN === colU) colN = null;
  const colNo = colN ?? (colU > 0 ? 0 : null);

  const sections: RabSection[] = [];
  const items: RabItem[] = [];
  const peringatan: string[] = [];
  const dia = { rincian: 0, total: 0, gratis: 0, negatif: 0 };
  const totalKandidat: number[] = [];
  let group: string | null = null;
  const counter = new Map<string, number>();

  const ensureSection = (nomor: string, nama: string) => {
    sections.push({ nomor, nama, urutan: sections.length + 1, kategori: suggestCategory(nama, fallback) });
    counter.set(nomor, 0);
  };
  const currentSection = () => {
    if (sections.length === 0) ensureSection("I", "Pekerjaan");
    return sections[sections.length - 1];
  };

  for (let i = header.index + 1; i < table.length; i++) {
    const r = table[i];
    const noRaw = colNo !== null ? str(r[colNo]) : null;
    let ur = str(r[colU]);
    const sat = colS !== null ? str(r[colS]) : null;
    const v = colV !== null ? toNumber(r[colV]) : { n: null, gratis: false };
    const h = colH !== null ? toNumber(r[colH]) : { n: null, gratis: false };
    const t = colT !== null ? toNumber(r[colT]) : { n: null, gratis: false };
    if (!noRaw && !ur && v.n === null && h.n === null && t.n === null) continue;

    const label = noRaw ?? "";
    const text = ur ?? label;
    const vol = v.n ?? 0, harga = h.n ?? 0;
    const total = t.n ?? (vol > 0 && harga > 0 ? Math.round(vol * harga * 100) / 100 : 0);

    // Baris total/subtotal/PPN: dicatat lalu dilewati
    const labelTotal = TOTAL_ROW.test(label) && !ur;
    if ((TOTAL_ROW.test(text) || labelTotal) && vol === 0 && !sat) {
      dia.total++;
      if (t.n !== null && t.n > 0 && !/ppn|pph/i.test(text) && !/sub\s*total/i.test(text) && !/ppn|pph/i.test(label)) totalKandidat.push(t.n);
      continue;
    }
    if (v.gratis || h.gratis || t.gratis) { dia.gratis++; continue; }
    if ((t.n ?? 0) < 0 || harga < 0 || vol < 0) {
      dia.negatif++;
      if (peringatan.length < 30) peringatan.push(`Baris ${i + 1}: nilai negatif diabaikan (${text}).`);
      continue;
    }
    const priced = total > 0;

    // Baris judul bagian: "I.", "II" + uraian, atau "I.  PEKERJAAN ..." dalam satu sel
    if (!priced) {
      let m: RegExpMatchArray | null;
      if (ROMAN.test(label.replace(/[.)]+$/, "")) && ur && vol === 0) {
        ensureSection(label.replace(/[.)]+$/, ""), ur);
        group = null;
        continue;
      }
      if ((m = label.match(/^([IVXLC]{1,6})[.)]\s+(.+)$/)) && !ur) {
        ensureSection(m[1], m[2].trim());
        group = null;
        continue;
      }
      if (!label && ur && (m = ur.match(/^([IVXLC]{1,6})[.)]\s+(.+)$/)) && vol === 0) {
        ensureSection(m[1], m[2].trim());
        group = null;
        continue;
      }
    }

    if (!priced) {
      // Judul kelompok (bernomor, tanpa harga) -> awalan bagi item berharga di bawahnya.
      if (label && ur && vol === 0 && /^[0-9]+[.)]?$|^[a-zA-Z][.)]$/.test(label)) group = ur;
      else dia.rincian++; // rincian material/spesifikasi tanpa harga
      continue;
    }

    // Item berharga
    const sec = currentSection();
    const subLabel = !label || /^[a-zA-Z][.)]?$|^[-•*●]$/.test(label);
    let uraian = ur ?? label;
    if (group && subLabel && ur) uraian = `${group} › ${ur}`;
    else if (!subLabel) group = null;
    uraian = uraian.replace(/\s+/g, " ").trim();

    const volume = vol > 0 ? vol : 1;
    const satuan = sat ?? (vol > 0 ? null : "Ls");
    const hargaSatuan = harga > 0 ? harga : Math.round((total / volume) * 100) / 100;
    if (harga > 0 && vol > 0 && t.n !== null && Math.abs(total - vol * harga) / total > 0.01 && peringatan.length < 30) {
      peringatan.push(`Baris ${i + 1}: total ${new Intl.NumberFormat("id-ID").format(total)} berbeda dari volume × harga (${new Intl.NumberFormat("id-ID").format(Math.round(vol * harga))}). Total di dokumen dipakai. (${uraian.slice(0, 50)})`);
    }
    const n = (counter.get(sec.nomor) ?? 0) + 1;
    counter.set(sec.nomor, n);
    items.push({
      section_nomor: sec.nomor,
      kode: `${sec.nomor}.${n}`,
      uraian: uraian.slice(0, 500),
      kategori: sec.kategori,
      satuan,
      volume,
      harga_satuan: hargaSatuan,
      nilai: Math.round(total * 100) / 100,
      urutan: items.length + 1,
    });
  }

  // Bagian tanpa item dibuang agar tidak mengotori RAB
  const used = new Set(items.map((x) => x.section_nomor));
  const finalSections = sections.filter((s) => used.has(s.nomor)).map((s, i) => ({ ...s, urutan: i + 1 }));
  // nomor bagian ganda (mis. dua "II") dibedakan
  const seen = new Map<string, number>();
  for (const s of finalSections) {
    const k = (seen.get(s.nomor) ?? 0) + 1;
    seen.set(s.nomor, k);
    if (k > 1) peringatan.push(`Nomor bagian "${s.nomor}" muncul lebih dari sekali; hanya bagian pertama yang dipakai untuk kode item.`);
  }

  if (items.length === 0) return { error: "Tidak ada baris pekerjaan berharga yang bisa dibaca dari sheet ini." };

  const totalNilai = Math.round(items.reduce((a, x) => a + x.nilai, 0) * 100) / 100;
  const totalDokumen = totalKandidat.length ? Math.max(...totalKandidat) : null;
  const selisih = totalDokumen === null ? null : Math.round((totalNilai - totalDokumen) * 100) / 100;
  if (selisih !== null && Math.abs(selisih) > 1) {
    peringatan.unshift(`Jumlah item (${new Intl.NumberFormat("id-ID").format(totalNilai)}) berbeda ${new Intl.NumberFormat("id-ID").format(selisih)} dari total di berkas (${new Intl.NumberFormat("id-ID").format(totalDokumen!)}). Periksa baris yang mungkin terlewat atau terhitung ganda.`);
  }
  return {
    sections: finalSections,
    items,
    ringkasan: { barisHeader: header.index + 1, jumlahBagian: finalSections.length, jumlahItem: items.length, totalNilai, totalDokumen, selisihDokumen: selisih, diabaikan: dia },
    peringatan,
  };
}

/** Pilih sheet yang berisi RAB: lewati sheet panduan, ambil yang pertama memiliki item. */
export function pickRabSheet(names: string[]): string[] {
  const skip = /panduan|petunjuk|readme|guide|catatan|cover/i;
  return [...names.filter((n) => !skip.test(n)), ...names.filter((n) => skip.test(n))];
}
