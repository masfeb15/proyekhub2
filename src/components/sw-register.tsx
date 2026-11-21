"use client";

import { useEffect } from "react";

/** Mendaftarkan service worker (hanya pada build produksi). */
export function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      /* PWA bersifat tambahan: kegagalan pendaftaran tidak boleh mengganggu aplikasi. */
    });
  }, []);
  return null;
}
