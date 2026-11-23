/** Mengirim baris impor ke database per kelompok kecil, dengan laporan kemajuan dan percobaan ulang. */

export type RpcResult = { data: unknown; error: { message: string } | null };
export type RpcFn = (name: string, args: Record<string, unknown>) => PromiseLike<RpcResult>;

export interface BatchOptions {
  rpcName: string;
  extraArgs?: Record<string, unknown>;
  batchSize?: number;
  retries?: number;
  onProgress?: (done: number, total: number) => void;
  shouldStop?: () => boolean;
}

export interface BatchTotals {
  totals: Record<string, number>;
  galat: unknown[];
  selesai: boolean; // false jika dihentikan atau gagal di tengah
  pesanGagal?: string;
}

export async function importInBatches(rpc: RpcFn, rows: unknown[], opts: BatchOptions): Promise<BatchTotals> {
  const size = opts.batchSize ?? 250;
  const retries = opts.retries ?? 2;
  const totals: Record<string, number> = {};
  const galat: unknown[] = [];
  let done = 0;
  opts.onProgress?.(0, rows.length);

  for (let i = 0; i < rows.length; i += size) {
    if (opts.shouldStop?.()) return { totals, galat, selesai: false, pesanGagal: "Dihentikan oleh pengguna." };
    const chunk = rows.slice(i, i + size);
    let lastError = "";
    let ok = false;
    for (let attempt = 0; attempt <= retries && !ok; attempt++) {
      try {
        const res = await rpc(opts.rpcName, { p_rows: chunk, ...(opts.extraArgs ?? {}) });
        if (res.error) {
          lastError = res.error.message;
          // galat izin/validasi tidak akan membaik dengan mengulang
          if (/Hanya admin|permission|42501|JWT/i.test(lastError)) break;
        } else {
          const d = (res.data ?? {}) as Record<string, unknown>;
          for (const [k, v] of Object.entries(d)) {
            if (k === "galat" && Array.isArray(v)) galat.push(...v);
            else if (typeof v === "number") totals[k] = (totals[k] ?? 0) + v;
          }
          ok = true;
        }
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
      }
    }
    if (!ok) {
      return { totals, galat, selesai: false, pesanGagal: `Kelompok baris ${i + 1}-${i + chunk.length} gagal: ${lastError}` };
    }
    done += chunk.length;
    opts.onProgress?.(done, rows.length);
  }
  return { totals, galat, selesai: true };
}
