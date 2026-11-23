import { describe, expect, it, vi } from "vitest";
import { importInBatches, type RpcFn } from "./runner";

const rows = Array.from({ length: 10 }, (_, i) => ({ i }));

describe("importInBatches", () => {
  it("mengirim per kelompok dan menjumlahkan hasil", async () => {
    const rpc: RpcFn = vi.fn(async (_n, a) => ({ data: { dimasukkan: (a.p_rows as unknown[]).length, galat: [] }, error: null }));
    const progress: number[] = [];
    const r = await importInBatches(rpc, rows, { rpcName: "x", batchSize: 4, onProgress: (d) => progress.push(d) });
    expect(r).toMatchObject({ selesai: true, totals: { dimasukkan: 10 } });
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(progress).toEqual([0, 4, 8, 10]);
  });
  it("mengumpulkan galat baris", async () => {
    const rpc: RpcFn = async () => ({ data: { dimasukkan: 1, galat: [{ kode: "A", pesan: "x" }] }, error: null });
    const r = await importInBatches(rpc, rows, { rpcName: "x", batchSize: 5 });
    expect(r.galat).toHaveLength(2);
  });
  it("mengulang saat galat jaringan lalu berhasil", async () => {
    let n = 0;
    const rpc: RpcFn = async () => {
      if (n++ === 0) throw new Error("jaringan putus");
      return { data: { dimasukkan: 10 }, error: null };
    };
    const r = await importInBatches(rpc, rows, { rpcName: "x", batchSize: 10, retries: 2 });
    expect(r).toMatchObject({ selesai: true, totals: { dimasukkan: 10 } });
  });
  it("berhenti dan melapor bila terus gagal", async () => {
    const rpc: RpcFn = async () => ({ data: null, error: { message: "database sibuk" } });
    const r = await importInBatches(rpc, rows, { rpcName: "x", batchSize: 5, retries: 1 });
    expect(r.selesai).toBe(false);
    expect(r.pesanGagal).toContain("database sibuk");
  });
  it("tidak mengulang galat izin", async () => {
    const rpc = vi.fn<RpcFn>(async () => ({ data: null, error: { message: "Hanya admin yang dapat mengimpor" } }));
    const r = await importInBatches(rpc, rows, { rpcName: "x", batchSize: 5, retries: 3 });
    expect(r.selesai).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("dapat dihentikan", async () => {
    const rpc: RpcFn = async () => ({ data: { dimasukkan: 5 }, error: null });
    let calls = 0;
    const r = await importInBatches(rpc, rows, { rpcName: "x", batchSize: 5, shouldStop: () => calls++ >= 1 });
    expect(r.selesai).toBe(false);
    expect(r.totals.dimasukkan).toBe(5);
  });
});
