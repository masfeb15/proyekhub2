"use client";

import { PhotoPicker } from "./photo-picker";
import { usePhotoQueue } from "./photo-queue-provider";

/** Foto yang langsung masuk antrean unggah (tanpa draf), terkait proyek. */
export function FotoLangsung({ projectId }: { projectId: number }) {
  const { menunggu, online } = usePhotoQueue();
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Foto dikompres di perangkat lalu diunggah otomatis. Bila sinyal buruk, foto menunggu di perangkat dan diunggah saat jaringan kembali (aplikasi perlu dalam keadaan terbuka).</p>
      <PhotoPicker projectId={projectId} directTarget={{ type: "project" }} label="Ambil foto" />
      <p role="status" className="text-sm font-medium">{menunggu > 0 ? `${menunggu} foto menunggu unggah${online ? "" : " (offline)"}` : "Tidak ada foto yang menunggu."}</p>
    </div>
  );
}
