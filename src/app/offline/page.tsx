import type { Metadata } from "next";
import { WifiOff } from "lucide-react";

export const metadata: Metadata = { title: "Sedang offline" };

export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 text-center">
      <div className="max-w-sm">
        <WifiOff className="mx-auto h-10 w-10 text-muted" aria-hidden />
        <h1 className="mt-3 text-xl font-bold">Anda sedang offline</h1>
        <p className="mt-2 text-sm text-muted">
          Sambungkan kembali ke internet lalu muat ulang halaman. Draf laporan yang tersimpan di perangkat ini tidak akan hilang.
        </p>
      </div>
    </main>
  );
}
