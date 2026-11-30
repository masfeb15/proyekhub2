import { IDBFactory } from "fake-indexeddb";
import { vi } from "vitest";
import { resetDbForTests } from "@/lib/catat/idb";

/** Penyiapan lingkungan peramban tiruan untuk uji komponen. */
export function setupBrowser() {
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  resetDbForTests();
  if (!globalThis.crypto?.randomUUID) {
    Object.defineProperty(globalThis, "crypto", { value: { ...(globalThis.crypto ?? {}), randomUUID: () => "00000000-0000-4000-8000-000000000000" }, configurable: true });
  }
  URL.createObjectURL = vi.fn(() => "blob:tes");
  URL.revokeObjectURL = vi.fn();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
}

/** Rantai query Supabase tiruan: setiap metode mengembalikan rantai yang sama, dan await menghasilkan `result`. */
export function chain(result: unknown) {
  const c: Record<string, unknown> = {};
  for (const m of ["select", "eq", "lt", "order", "limit", "is", "in", "or", "insert", "update", "delete"]) c[m] = () => c;
  c.maybeSingle = () => Promise.resolve(result);
  c.single = () => Promise.resolve(result);
  c.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej);
  return c;
}
