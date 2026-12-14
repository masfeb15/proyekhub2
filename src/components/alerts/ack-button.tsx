"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Undo2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

/** Menandai alert "sudah dilihat" (diakui). Alert tetap aktif sampai kondisinya pulih. */
export function AckButton({ alertId, acked }: { alertId: number; acked: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle() {
    setBusy(true); setError("");
    const { error: err } = await createClient().from("alerts").update({ diakui_pada: acked ? null : new Date().toISOString() }).eq("id", alertId);
    setBusy(false);
    if (err) { setError(err.code === "42501" ? "Tidak berwenang." : "Gagal menyimpan."); return; }
    router.refresh();
  }
  return (
    <div className="flex flex-col items-end gap-1">
      <Button size="sm" variant="outline" disabled={busy} onClick={toggle} aria-label={acked ? "Batalkan tanda sudah dilihat" : "Tandai sudah dilihat"}>
        {acked ? <><Undo2 className="h-3.5 w-3.5" aria-hidden />Batalkan</> : <><Check className="h-3.5 w-3.5" aria-hidden />Sudah dilihat</>}
      </Button>
      {error ? <span role="alert" className="text-xs font-semibold text-crit">{error}</span> : null}
    </div>
  );
}
