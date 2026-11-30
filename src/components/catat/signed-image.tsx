"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Menampilkan foto dari bucket privat lewat tautan bertanda tangan sementara (1 jam). */
export function SignedImage({ path, alt, className }: { path: string; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    createClient().storage.from("project-photos").createSignedUrl(path, 3600).then(({ data, error }) => {
      if (!alive) return;
      if (error || !data) setFailed(true); else setUrl(data.signedUrl);
    });
    return () => { alive = false; };
  }, [path]);
  if (failed) return <div className={`flex items-center justify-center bg-canvas text-[10px] text-muted ${className ?? ""}`}>Foto tidak tersedia</div>;
  if (!url) return <div className={`animate-pulse bg-line ${className ?? ""}`} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} loading="lazy" className={className} />;
}
