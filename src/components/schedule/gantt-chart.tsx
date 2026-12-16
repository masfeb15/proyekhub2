import { clip, layoutGantt, type ActStatus, type GAct, type GMs, type MsStatus } from "@/lib/schedule/gantt";

export const STATUS_COLOR: Record<ActStatus, string> = { selesai: "#15803D", terlambat: "#B91C1C", berpotensi_terlambat: "#B45309", berjalan: "#0F8B8D", belum_mulai: "#94A3B8" };
export const STATUS_LABEL: Record<ActStatus, string> = { selesai: "Selesai", terlambat: "Terlambat", berpotensi_terlambat: "Berpotensi terlambat", berjalan: "Berjalan", belum_mulai: "Belum mulai" };
const MS_COLOR: Record<MsStatus, string> = { tercapai: "#15803D", terlambat: "#B91C1C", akan_datang: "#0F2A4A" };

/** Gantt statis (SVG di server): batang rencana (abu), bagian selesai (warna status), garis aktual (navy), milestone (belah ketupat), garis hari ini. */
export function GanttChart({ activities, milestones, today }: { activities: GAct[]; milestones: GMs[]; today: string }) {
  const g = layoutGantt(activities, milestones, today);
  if (!g) return null;
  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-line bg-white" tabIndex={0} aria-label="Gantt, dapat digulir ke samping">
        <svg width={g.width} height={g.height} viewBox={`0 0 ${g.width} ${g.height}`} role="img" aria-label={`Diagram Gantt: ${activities.length} aktivitas dan ${milestones.length} milestone`} style={{ minWidth: g.width }} fontFamily="inherit">
          {g.months.map((m) => (<g key={m.x}><line x1={m.x} x2={m.x} y1={0} y2={g.height} stroke="#E3E8EE" /><text x={m.x + 4} y={17} fontSize={11} fill="#475569">{m.label}</text></g>))}
          <line x1={g.labelW} x2={g.labelW} y1={0} y2={g.height} stroke="#CBD5E1" />
          {g.rows.map((r, i) => {
            const barY = r.y + 7, c = STATUS_COLOR[r.status];
            return (
              <g key={r.id}>
                {i % 2 === 1 ? <rect x={0} y={r.y} width={g.width} height={g.rowH} fill="#F6F8FA" /> : null}
                <text x={8} y={r.y + g.rowH / 2 + 4} fontSize={11} fill="#0F2A4A"><title>{r.label}</title>{clip(r.label, 22)}</text>
                <rect x={r.plan.x} y={barY} width={Math.max(2, r.plan.w)} height={14} rx={3} fill="#E2E8F0" stroke={r.status === "terlambat" ? "#B91C1C" : "#CBD5E1"} strokeWidth={r.status === "terlambat" ? 1.5 : 1}><title>{`${r.label}: rencana`}</title></rect>
                {r.done.w > 0 ? <rect x={r.done.x} y={barY} width={Math.max(2, r.done.w)} height={14} rx={3} fill={c}><title>{`${r.persen}% selesai`}</title></rect> : null}
                {r.actual ? <rect x={r.actual.x} y={barY + 17} width={Math.max(2, r.actual.w)} height={4} rx={2} fill="#0F2A4A"><title>Aktual</title></rect> : null}
              </g>
            );
          })}
          {g.milestones.map((m) => (
            <g key={m.id}>
              <polygon points={`${m.x},${m.y - 8} ${m.x + 8},${m.y} ${m.x},${m.y + 8} ${m.x - 8},${m.y}`} fill={MS_COLOR[m.status]}><title>{m.label}</title></polygon>
              <text x={m.x + 12} y={m.y + 4} fontSize={10} fill="#0F2A4A">{clip(m.label, 18)}</text>
            </g>
          ))}
          {g.today !== null ? (<g><line x1={g.today} x2={g.today} y1={0} y2={g.height} stroke="#0F2A4A" strokeDasharray="3 3" /><text x={g.today - 4} y={g.height - 4} fontSize={10} fontWeight={600} textAnchor="end" fill="#0F2A4A">Hari ini</text></g>) : null}
        </svg>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Keterangan">
        {(Object.keys(STATUS_COLOR) as ActStatus[]).map((s) => (<li key={s} className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_COLOR[s] }} />{STATUS_LABEL[s]}</li>))}
        <li className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-1 w-4 rounded bg-navy-900" />Aktual</li>
        <li className="flex items-center gap-1.5"><span aria-hidden className="inline-block h-2.5 w-2.5 rotate-45 bg-navy-900" />Milestone</li>
      </ul>
    </div>
  );
}
