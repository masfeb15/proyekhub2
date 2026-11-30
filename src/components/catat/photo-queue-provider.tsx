"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { idbPhotoStore } from "@/lib/photos/idb-store";
import { supabaseUploader } from "@/lib/photos/supabase-uploader";
import { processQueue, type PhotoRecord } from "@/lib/photos/queue";

interface Ctx {
  online: boolean;
  menunggu: number;
  gagal: number;
  /** Jalankan antrean sekarang (mis. setelah laporan terkirim). */
  flush: () => Promise<void>;
  /** Hitung ulang jumlah foto di antrean. */
  refresh: () => Promise<void>;
}

const QueueCtx = createContext<Ctx>({ online: true, menunggu: 0, gagal: 0, flush: async () => {}, refresh: async () => {} });
export const usePhotoQueue = () => useContext(QueueCtx);

/** Menjaga unggahan foto berjalan di latar: saat aplikasi dibuka, saat jaringan kembali, dan berkala. */
export function PhotoQueueProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState(true);
  const [menunggu, setMenunggu] = useState(0);
  const [gagal, setGagal] = useState(0);
  const running = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const all = await idbPhotoStore.all();
      setMenunggu(all.filter((r: PhotoRecord) => r.status === "menunggu" && r.target.type !== "pending").length);
      setGagal(all.filter((r: PhotoRecord) => r.status === "gagal").length);
    } catch {
      /* IndexedDB tidak tersedia: abaikan */
    }
  }, []);

  const flush = useCallback(async () => {
    if (running.current || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    running.current = true;
    try {
      await processQueue(idbPhotoStore, supabaseUploader(createClient()), { isOnline: () => navigator.onLine });
    } catch {
      /* dicoba lagi pada putaran berikutnya */
    } finally {
      running.current = false;
      await refresh();
    }
  }, [refresh]);

  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => { setOnline(true); void flush(); };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    void refresh().then(flush);
    const t = window.setInterval(() => { if (document.visibilityState === "visible") void flush(); }, 60_000);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); window.clearInterval(t); };
  }, [flush, refresh]);

  const value = useMemo(() => ({ online, menunggu, gagal, flush, refresh }), [online, menunggu, gagal, flush, refresh]);
  return <QueueCtx.Provider value={value}>{children}</QueueCtx.Provider>;
}
