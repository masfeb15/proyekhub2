"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { persen } from "@/lib/format";
import { shortWeek, type CurvePoint, type MonthPoint } from "@/lib/dashboard/charts";

export const COLOR = { target: "#64748B", aktual: "#0F8B8D", ok: "#15803D", warn: "#B45309", crit: "#B91C1C", grid: "#E3E8EE", navy: "#0F2A4A" };
const pct = (v: unknown) => (typeof v === "number" ? persen(v, 1) : "—");
const tick = { fontSize: 11, fill: "#475569" };

/** Label "Hari ini" di sisi kiri garis agar tidak terpotong di tepi kanan grafik. */
function TodayLabel({ viewBox }: { viewBox?: { x?: number; y?: number } }) {
  const x = (viewBox?.x ?? 0) - 4, y = (viewBox?.y ?? 0) + 12;
  return <text x={x} y={y} textAnchor="end" fontSize={10} fontWeight={600} fill={COLOR.navy}>Hari ini</text>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-line px-4 text-center text-sm text-muted">{children}</div>;
}

/** Kurva S (target vs aktual per minggu). Dipakai untuk portofolio dan per proyek. */
export function CurveChart({ points, todayWeek, height = 280, label }: { points: Pick<CurvePoint, "minggu" | "target" | "aktual">[]; todayWeek?: string; height?: number; label: string }) {
  const data = points.map((p) => ({ ...p, label: shortWeek(p.minggu) }));
  const hasData = data.some((d) => d.target !== null || d.aktual !== null);
  if (!hasData) return <Empty>Belum ada data target atau laporan untuk ditampilkan.</Empty>;
  const todayLabel = todayWeek && data.some((d) => d.minggu === todayWeek) ? shortWeek(todayWeek) : undefined;
  return (
    <div role="img" aria-label={label} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={COLOR.grid} vertical={false} />
          <XAxis dataKey="label" tick={tick} interval="preserveStartEnd" minTickGap={24} />
          <YAxis domain={[0, 100]} tick={tick} tickFormatter={(v) => `${v}%`} width={48} />
          <Tooltip formatter={(v) => pct(v)} labelFormatter={(l) => `Minggu ${l}`} />
          <Legend verticalAlign="top" height={28} iconType="plainline" />
          {todayLabel ? <ReferenceLine x={todayLabel} stroke={COLOR.navy} strokeDasharray="2 3" label={TodayLabel} /> : null}
          <Line type="monotone" dataKey="target" name="Target" stroke={COLOR.target} strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls isAnimationActive={false} />
          <Line type="monotone" dataKey="aktual" name="Aktual" stroke={COLOR.aktual} strokeWidth={3} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthlyBars({ data }: { data: MonthPoint[] }) {
  if (data.length === 0) return <Empty>Belum ada data bulanan.</Empty>;
  return (
    <div role="img" aria-label="Progres bulanan: target dan aktual" style={{ height: 240 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={COLOR.grid} vertical={false} />
          <XAxis dataKey="label" tick={tick} />
          <YAxis domain={[0, 100]} tick={tick} tickFormatter={(v) => `${v}%`} width={48} />
          <Tooltip formatter={(v) => pct(v)} />
          <Legend verticalAlign="top" height={28} />
          <Bar dataKey="target" name="Target" fill={COLOR.target} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="aktual" name="Aktual" fill={COLOR.aktual} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StatusDonut({ onTrack, warning, critical, belumLapor = 0 }: { onTrack: number; warning: number; critical: number; belumLapor?: number }) {
  const total = onTrack + warning + critical + belumLapor;
  if (total === 0) return <Empty>Belum ada proyek aktif pada filter ini.</Empty>;
  const data = [
    { name: "On Track", value: onTrack, color: COLOR.ok },
    { name: "Warning", value: warning, color: COLOR.warn },
    { name: "Critical", value: critical, color: COLOR.crit },
    { name: "Belum dilaporkan", value: belumLapor, color: "#94A3B8" },
  ].filter((d) => d.value > 0);
  return (
    <div role="img" aria-label={`Komposisi kesehatan: ${onTrack} On Track, ${warning} Warning, ${critical} Critical, ${belumLapor} belum dilaporkan`} style={{ height: 220 }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2} isAnimationActive={false}>
            {data.map((d) => <Cell key={d.name} fill={d.color} />)}
          </Pie>
          <Tooltip formatter={(v, n) => [`${v} proyek`, n]} />
          <Legend verticalAlign="bottom" height={28} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GroupBars({ rows }: { rows: { grup: string; aktual: number | null; target: number | null }[] }) {
  const data = rows.filter((r) => r.aktual !== null || r.target !== null).slice(0, 12);
  if (data.length === 0) return <Empty>Belum ada laporan atau target pada kelompok ini.</Empty>;
  return (
    <div role="img" aria-label="Progres aktual dan target per kelompok" style={{ height: Math.max(160, data.length * 44 + 40) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 4 }}>
          <CartesianGrid stroke={COLOR.grid} horizontal={false} />
          <XAxis type="number" domain={[0, 100]} tick={tick} tickFormatter={(v) => `${v}%`} />
          <YAxis type="category" dataKey="grup" tick={tick} width={110} />
          <Tooltip formatter={(v) => pct(v)} />
          <Legend verticalAlign="top" height={28} />
          <Bar dataKey="target" name="Target" fill={COLOR.target} radius={[0, 3, 3, 0]} isAnimationActive={false} />
          <Bar dataKey="aktual" name="Aktual" fill={COLOR.aktual} radius={[0, 3, 3, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
