import { cn } from "@/lib/utils";
import { LIFECYCLE_LABEL } from "@/lib/projects/form";

const LIFE_CLS: Record<string, string> = {
  planning: "border-dashed border-slate-400 text-slate-600",
  in_progress: "border-navy-700/40 bg-navy-900/5 text-navy-900",
  completed: "border-line bg-slate-100 text-slate-700",
  cancelled: "border-line bg-slate-100 text-slate-500 line-through",
};

export function LifecycleBadge({ status, retensi }: { status: string; retensi?: string | null }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className={cn("inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold", LIFE_CLS[status] ?? LIFE_CLS.completed)}>
        {LIFECYCLE_LABEL[status as keyof typeof LIFECYCLE_LABEL] ?? status}
      </span>
      {retensi ? (
        <span className="inline-flex rounded-md border border-line bg-white px-2 py-0.5 text-xs font-medium text-muted">
          Retensi {retensi === "selesai" ? "selesai" : "berjalan"}
        </span>
      ) : null}
    </span>
  );
}

export function SmallTag({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "warn" }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-md border px-1.5 py-0.5 text-[11px] font-semibold",
        tone === "warn" ? "border-amber-600/40 bg-amber-50 text-warn" : "border-line bg-white text-muted",
      )}
    >
      {children}
    </span>
  );
}
