import { getSessionProfile } from "@/lib/auth";
import { reportBySlug, type Format } from "@/lib/reports/catalog";
import { buildReport } from "@/lib/reports/builders";
import { makeReportCtx } from "@/lib/reports/context";
import { toCsv } from "@/lib/reports/csv";
import { safeFileName } from "@/lib/reports/format";
import { toPdf } from "@/lib/reports/pdf";
import { toXlsx } from "@/lib/reports/xlsx";
import { todayIso } from "@/lib/catat/week";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TYPES: Record<Format, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
  csv: "text/csv; charset=utf-8",
};

const json = (status: number, pesan: string) => Response.json({ pesan }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const def = reportBySlug(slug);
  if (!def) return json(404, "Jenis laporan tidak ditemukan.");
  const session = await getSessionProfile();
  if (!session) return json(401, "Silakan masuk terlebih dahulu.");
  if (!session.profile || !session.profile.is_active) return json(403, "Akun belum aktif.");

  const url = new URL(req.url);
  const format = (url.searchParams.get("format") ?? "") as Format;
  if (!def.formats.includes(format)) return json(400, "Format tidak didukung. Gunakan xlsx, pdf, atau csv.");

  let report;
  try {
    const { ctx } = await makeReportCtx(session.profile.nama, Object.fromEntries(url.searchParams));
    report = await buildReport(slug, ctx);
  } catch (e) {
    return json(500, `Laporan tidak dapat dibuat: ${e instanceof Error ? e.message : "kesalahan tidak dikenal"}`);
  }
  if (!report) return json(404, "Jenis laporan tidak ditemukan.");

  const stamp = todayIso().replaceAll("-", "");
  let body: BodyInit, name: string;
  if (format === "csv") {
    const { body: text, section } = toCsv(report, url.searchParams.get("bagian") ?? undefined);
    body = text;
    name = `${safeFileName(report.judul)}-${section.id}-${stamp}.csv`;
  } else if (format === "xlsx") {
    body = new Uint8Array(await toXlsx(report));
    name = `${safeFileName(report.judul)}-${stamp}.xlsx`;
  } else {
    body = new Uint8Array(await toPdf(report));
    name = `${safeFileName(report.judul)}-${stamp}.pdf`;
  }
  return new Response(body, {
    headers: {
      "Content-Type": TYPES[format],
      "Content-Disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
