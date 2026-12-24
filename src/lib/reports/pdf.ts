import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { fmtCell } from "./format";
import { LOGO_PNG_BASE64 } from "./logo";
import { alignOf, widthOf, type ChartPoint, type Column, type ReportData, type Section } from "./types";

const NAVY = rgb(0.059, 0.165, 0.29), TEAL = rgb(0.059, 0.545, 0.553), SLATE = rgb(0.392, 0.455, 0.545), GRID = rgb(0.89, 0.91, 0.93);
const ZEBRA = rgb(0.965, 0.973, 0.98), TOTAL = rgb(0.91, 0.933, 0.957), INK = rgb(0.1, 0.13, 0.18), MUTED = rgb(0.35, 0.4, 0.47);
const TONE = { ok: rgb(0.082, 0.502, 0.239), warn: rgb(0.706, 0.325, 0.035), crit: rgb(0.725, 0.11, 0.11) };

const W = 841.89, H = 595.28, MX = 32, TOP_FIRST = 70, TOP_NEXT = 44, BOTTOM = 40;
const USABLE = W - 2 * MX;
export const MAX_PDF_ROWS = 400;

const SUBST: Record<string, string> = { "−": "-", "≥": ">=", "≤": "<=", "→": "->", "←": "<-", "•": "·", "\u00A0": " ", "\u202F": " ", "“": '"', "”": '"', "‘": "'", "’": "'" };

/** Menyesuaikan teks agar dapat dikodekan font standar PDF (WinAnsi). Karakter tak didukung diganti "?". */
export function winAnsi(text: string, font: PDFFont): string {
  const set = new Set(font.getCharacterSet());
  let out = "";
  for (const ch of text.replace(/[\r\n\t]+/g, " ")) {
    const c = SUBST[ch] ?? ch;
    for (const d of c) out += set.has(d.codePointAt(0)!) ? d : "?";
  }
  return out;
}

function wrap(text: string, font: PDFFont, size: number, maxW: number, maxLines: number): string[] {
  const t = winAnsi(text, font);
  if (font.widthOfTextAtSize(t, size) <= maxW) return [t];
  const words = t.split(" ");
  const lines: string[] = [];
  let cur = "";
  const push = (s: string) => lines.push(s);
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= maxW) { cur = next; continue; }
    if (cur) push(cur);
    if (font.widthOfTextAtSize(w, size) <= maxW) { cur = w; continue; }
    // kata lebih panjang dari kolom: potong per karakter
    let chunk = "";
    for (const ch of w) { if (font.widthOfTextAtSize(chunk + ch, size) > maxW) { push(chunk); chunk = ch; } else chunk += ch; }
    cur = chunk;
  }
  if (cur) push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && font.widthOfTextAtSize(last + "…", size) > maxW) last = last.slice(0, -1);
    kept[maxLines - 1] = last.trimEnd() + "…";
    return kept;
  }
  return lines;
}

interface Ctx { doc: PDFDocument; page: PDFPage; y: number; regular: PDFFont; bold: PDFFont; logo: PDFImage; report: ReportData; pageNo: number }

function band(ctx: Ctx, first: boolean) {
  const { page, bold, regular, logo, report } = ctx;
  const h = first ? 54 : 30;
  page.drawRectangle({ x: 0, y: H - h, width: W, height: h, color: NAVY });
  if (first) {
    page.drawImage(logo, { x: MX, y: H - h + 9, width: 36, height: 36 });
    page.drawText("PT Sandana", { x: MX + 46, y: H - 26, size: 15, font: bold, color: rgb(1, 1, 1) });
    page.drawText("Project Controller", { x: MX + 46, y: H - 41, size: 9, font: regular, color: rgb(0.8, 0.86, 0.92) });
    const right = winAnsi(report.kode.toUpperCase(), bold);
    page.drawText(right, { x: W - MX - bold.widthOfTextAtSize(right, 9), y: H - 26, size: 9, font: bold, color: rgb(1, 1, 1) });
  } else {
    page.drawText(winAnsi(report.judul, bold), { x: MX, y: H - 20, size: 10, font: bold, color: rgb(1, 1, 1) });
  }
}

function newPage(ctx: Ctx, first = false) {
  ctx.page = ctx.doc.addPage([W, H]);
  ctx.pageNo += 1;
  band(ctx, first);
  ctx.y = H - (first ? TOP_FIRST : TOP_NEXT);
}

function ensure(ctx: Ctx, need: number) {
  if (ctx.y - need < BOTTOM) newPage(ctx);
}

function drawChart(ctx: Ctx, title: string, pts: ChartPoint[]) {
  const h = 150, left = 36, pad = 8;
  ensure(ctx, h + 40);
  const { page, regular, bold } = ctx;
  page.drawText(winAnsi(title, bold), { x: MX, y: ctx.y - 10, size: 11, font: bold, color: NAVY });
  page.drawLine({ start: { x: MX, y: ctx.y - 16 }, end: { x: MX + 60, y: ctx.y - 16 }, thickness: 1.5, color: TEAL });
  const top = ctx.y - 30, bottom = top - h;
  const x0 = MX + left, x1 = MX + USABLE - pad;
  const y = (v: number) => bottom + (Math.min(100, Math.max(0, v)) / 100) * h;
  for (const g of [0, 25, 50, 75, 100]) {
    page.drawLine({ start: { x: x0, y: y(g) }, end: { x: x1, y: y(g) }, thickness: 0.5, color: GRID });
    page.drawText(`${g}%`, { x: MX + 4, y: y(g) - 3, size: 7, font: regular, color: MUTED });
  }
  const n = pts.length;
  const x = (i: number) => (n <= 1 ? x0 : x0 + (i / (n - 1)) * (x1 - x0));
  const step = Math.max(1, Math.ceil(n / 12));
  pts.forEach((p, i) => { const nearEnd = i !== n - 1 && x(n - 1) - x(i) < 34; if ((i % step === 0 && !nearEnd) || i === n - 1) { const t = winAnsi(p.label, regular); page.drawText(t, { x: Math.min(x1 - regular.widthOfTextAtSize(t, 7), Math.max(x0 - 4, x(i) - regular.widthOfTextAtSize(t, 7) / 2)), y: bottom - 11, size: 7, font: regular, color: MUTED }); } });
  const line = (key: "target" | "aktual", color: ReturnType<typeof rgb>, thickness: number, dash?: number[]) => {
    let prev: { x: number; y: number } | null = null;
    pts.forEach((p, i) => {
      const v = p[key];
      if (v === null) { prev = null; return; }
      const cur = { x: x(i), y: y(v) };
      if (prev) page.drawLine({ start: prev, end: cur, thickness, color, dashArray: dash });
      else if (n === 1 || pts[i + 1]?.[key] === null || i === n - 1) page.drawCircle({ x: cur.x, y: cur.y, size: 1.8, color });
      prev = cur;
    });
  };
  line("target", SLATE, 1.2, [4, 3]);
  line("aktual", TEAL, 2);
  const ly = bottom - 24;
  page.drawLine({ start: { x: x0, y: ly + 3 }, end: { x: x0 + 18, y: ly + 3 }, thickness: 1.2, color: SLATE, dashArray: [4, 3] });
  page.drawText("Target", { x: x0 + 22, y: ly, size: 8, font: regular, color: MUTED });
  page.drawLine({ start: { x: x0 + 70, y: ly + 3 }, end: { x: x0 + 88, y: ly + 3 }, thickness: 2, color: TEAL });
  page.drawText("Aktual", { x: x0 + 92, y: ly, size: 8, font: regular, color: MUTED });
  ctx.y = ly - 14;
}

function colWidths(cols: Column[]): number[] {
  const weights = cols.map((c) => widthOf(c));
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => (w / sum) * USABLE);
}

function drawHeaderRow(ctx: Ctx, cols: Column[], widths: number[]): number {
  const size = 7.5, lineH = 9;
  const lines = cols.map((c, i) => wrap(c.label, ctx.bold, size, widths[i] - 8, 3));
  const h = Math.max(...lines.map((l) => l.length)) * lineH + 8;
  ctx.page.drawRectangle({ x: MX, y: ctx.y - h, width: USABLE, height: h, color: NAVY });
  let x = MX;
  cols.forEach((c, i) => {
    const al = alignOf(c);
    lines[i].forEach((t, li) => {
      const tw = ctx.bold.widthOfTextAtSize(t, size);
      const tx = al === "left" ? x + 4 : al === "right" ? x + widths[i] - 4 - tw : x + (widths[i] - tw) / 2;
      ctx.page.drawText(t, { x: tx, y: ctx.y - 11 - li * lineH, size, font: ctx.bold, color: rgb(1, 1, 1) });
    });
    x += widths[i];
  });
  ctx.y -= h;
  return h;
}

function drawSection(ctx: Ctx, s: Section) {
  const cols = s.columns.filter((c) => !c.excelOnly), widths = colWidths(cols);
  const size = 8, lineH = 9.5;
  ensure(ctx, 90);
  ctx.page.drawText(winAnsi(s.heading, ctx.bold), { x: MX, y: ctx.y - 12, size: 12, font: ctx.bold, color: NAVY });
  ctx.page.drawLine({ start: { x: MX, y: ctx.y - 18 }, end: { x: MX + 60, y: ctx.y - 18 }, thickness: 1.5, color: TEAL });
  ctx.y -= 26;
  if (s.note) {
    for (const t of wrap(s.note, ctx.regular, 8, USABLE, 3)) { ctx.page.drawText(t, { x: MX, y: ctx.y - 8, size: 8, font: ctx.regular, color: MUTED }); ctx.y -= 10; }
    ctx.y -= 2;
  }
  if (s.rows.length === 0) {
    ctx.page.drawText(winAnsi(s.emptyText ?? "Tidak ada data.", ctx.regular), { x: MX, y: ctx.y - 10, size: 9, font: ctx.regular, color: MUTED });
    ctx.y -= 26;
    return;
  }
  drawHeaderRow(ctx, cols, widths);
  const rows = s.rows.slice(0, MAX_PDF_ROWS);
  const all = s.totals ? [...rows.map((r) => ({ r, total: false })), { r: s.totals, total: true }] : rows.map((r) => ({ r, total: false }));
  all.forEach(({ r, total }, idx) => {
    const font = total ? ctx.bold : ctx.regular;
    const cells = cols.map((c, i) => {
      const raw = r[c.key] ?? (total && i === 0 ? "Total" : null);
      const text = fmtCell(raw, c.fmt);
      const multi = !c.fmt || c.fmt === "text";
      return wrap(text, font, size, widths[i] - 8, multi ? 3 : 1);
    });
    const h = Math.max(...cells.map((l) => l.length)) * lineH + 5;
    if (ctx.y - h < BOTTOM) { newPage(ctx); drawHeaderRow(ctx, cols, widths); }
    if (total) ctx.page.drawRectangle({ x: MX, y: ctx.y - h, width: USABLE, height: h, color: TOTAL });
    else if (idx % 2 === 1) ctx.page.drawRectangle({ x: MX, y: ctx.y - h, width: USABLE, height: h, color: ZEBRA });
    let x = MX;
    cols.forEach((c, i) => {
      const al = alignOf(c);
      cells[i].forEach((t, li) => {
        const tw = font.widthOfTextAtSize(t, size);
        const tx = al === "left" ? x + 4 : al === "right" ? x + widths[i] - 4 - tw : x + (widths[i] - tw) / 2;
        const neg = typeof r[c.key] === "number" && (r[c.key] as number) < 0 && (c.fmt === "poin" || c.key.includes("deviasi"));
        ctx.page.drawText(t, { x: tx, y: ctx.y - 9 - li * lineH, size, font, color: neg ? TONE.crit : INK });
      });
      x += widths[i];
    });
    ctx.y -= h;
  });
  if (s.rows.length > MAX_PDF_ROWS) {
    ctx.page.drawText(winAnsi(`Menampilkan ${MAX_PDF_ROWS} dari ${s.rows.length} baris. Unduh Excel atau CSV untuk data lengkap.`, ctx.regular), { x: MX, y: ctx.y - 12, size: 8, font: ctx.regular, color: MUTED });
    ctx.y -= 16;
  }
  ctx.y -= 14;
}

/** PDF siap presentasi: kop berlogo, parameter, KPI, grafik opsional, dan tabel per bagian (judul kolom diulang tiap halaman, nomor halaman). */
export async function toPdf(report: ReportData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(report.judul); doc.setAuthor("PT Sandana — Project Controller"); doc.setCreator("Project Controller"); doc.setProducer("pdf-lib");
  const regular = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await doc.embedPng(Buffer.from(LOGO_PNG_BASE64, "base64"));
  const ctx = { doc, regular, bold, logo, report, pageNo: 0, y: 0, page: undefined as unknown as PDFPage } as Ctx;
  newPage(ctx, true);

  ctx.page.drawText(winAnsi(report.judul, bold), { x: MX, y: ctx.y - 18, size: 19, font: bold, color: NAVY });
  ctx.y -= 26;
  if (report.subjudul) { ctx.page.drawText(winAnsi(report.subjudul, regular), { x: MX, y: ctx.y - 10, size: 10.5, font: regular, color: MUTED }); ctx.y -= 16; }
  if (report.parameter.length > 0) {
    const line = report.parameter.map(([k, v]) => `${k}: ${v}`).join("   |   ");
    for (const t of wrap(line, regular, 8.5, USABLE, 2)) { ctx.page.drawText(t, { x: MX, y: ctx.y - 10, size: 8.5, font: regular, color: SLATE }); ctx.y -= 11; }
  }
  ctx.y -= 8;

  if (report.kpi && report.kpi.length > 0) {
    const per = Math.min(5, report.kpi.length), gap = 8, bw = (USABLE - gap * (per - 1)) / per, bh = 42;
    for (let i = 0; i < report.kpi.length; i += per) {
      ensure(ctx, bh + 10);
      report.kpi.slice(i, i + per).forEach((k, j) => {
        const x = MX + j * (bw + gap);
        ctx.page.drawRectangle({ x, y: ctx.y - bh, width: bw, height: bh, color: ZEBRA, borderColor: GRID, borderWidth: 0.7 });
        const lab = wrap(k.label, regular, 7.5, bw - 12, 1)[0];
        ctx.page.drawText(lab, { x: x + 6, y: ctx.y - 14, size: 7.5, font: regular, color: MUTED });
        const val = winAnsi(k.value, bold);
        let fs = 14; while (fs > 8 && bold.widthOfTextAtSize(val, fs) > bw - 12) fs -= 1;
        ctx.page.drawText(val, { x: x + 6, y: ctx.y - 31, size: fs, font: bold, color: k.tone ? TONE[k.tone] : NAVY });
      });
      ctx.y -= bh + 8;
    }
    ctx.y -= 6;
  }
  if (report.chart && report.chart.points.length > 0) drawChart(ctx, report.chart.judul, report.chart.points);
  for (const s of report.sections) drawSection(ctx, s);

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: MX, y: 28 }, end: { x: W - MX, y: 28 }, thickness: 0.5, color: GRID });
    p.drawText(winAnsi(`Dibuat ${report.dibuat} oleh ${report.oleh}  ·  Dokumen internal PT Sandana`, regular), { x: MX, y: 16, size: 7.5, font: regular, color: MUTED });
    const t = `Halaman ${i + 1} dari ${pages.length}`;
    p.drawText(t, { x: W - MX - regular.widthOfTextAtSize(t, 7.5), y: 16, size: 7.5, font: regular, color: MUTED });
  });
  return doc.save();
}
