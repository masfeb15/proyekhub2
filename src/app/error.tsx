"use client";

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 text-center">
      <div className="max-w-sm">
        <TriangleAlert className="mx-auto h-10 w-10 text-warn" aria-hidden />
        <h1 className="mt-3 text-xl font-bold">Terjadi kesalahan</h1>
        <p className="mt-2 text-sm text-muted">
          Halaman tidak dapat dimuat. Coba lagi; jika berulang, laporkan kode berikut kepada admin.
        </p>
        {error.digest ? <p className="mt-2 font-mono text-xs text-muted">Kode: {error.digest}</p> : null}
        <Button className="mt-4" onClick={() => reset()}>
          Coba lagi
        </Button>
      </div>
    </main>
  );
}
