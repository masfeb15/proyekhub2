import { AlertOctagon, AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type HealthLevel = "on_track" | "warning" | "critical";

const CONFIG = {
  on_track: { label: "On Track", icon: CheckCircle2, cls: "text-ok border-green-600/40 bg-green-50" },
  warning: { label: "Warning", icon: AlertTriangle, cls: "text-warn border-amber-600/40 bg-amber-50" },
  critical: { label: "Critical", icon: AlertOctagon, cls: "text-crit border-red-600/40 bg-red-50" },
} as const;

/** Status selalu memakai ikon + teks (bukan warna saja) agar terbaca oleh semua orang dan saat dicetak hitam-putih. */
export function HealthBadge({ level, className }: { level: HealthLevel; className?: string }) {
  const { label, icon: Icon, cls } = CONFIG[level];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-bold", cls, className)}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </span>
  );
}
