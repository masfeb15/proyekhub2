"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Image as ImageIcon, X } from "lucide-react";
import { compressImage } from "@/lib/photos/compress";
import { idbPhotoStore } from "@/lib/photos/idb-store";
import { ALLOWED_PHOTO_MIME, buildPhotoPath, extForMime, MAX_PHOTO_BYTES } from "@/lib/photos/path";
import type { PhotoRecord, PhotoTarget } from "@/lib/photos/queue";
import { todayIso } from "@/lib/catat/week";
import { Button } from "@/components/ui/button";
import { usePhotoQueue } from "./photo-queue-provider";

interface Props {
  projectId: number;
  /** Foto melekat pada draf (laporan/catatan) dan baru diunggah setelah draf berhasil dikirim. */
  draftKey?: string;
  itemKey?: string;
  /** Tanpa draf: foto langsung masuk antrean unggah dengan target ini. */
  directTarget?: PhotoTarget;
  label?: string;
  compact?: boolean;
}

/** Mengambil/memilih foto, mengompresnya di perangkat, dan menyimpannya di IndexedDB (tahan putus sinyal). */
export function PhotoPicker({ projectId, draftKey, itemKey, directTarget, label = "Foto", compact = false }: Props) {
  const [photos, setPhotos] = useState<{ id: string; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const { flush, refresh } = usePhotoQueue();
  const urls = useRef<string[]>([]);

  const load = useCallback(async () => {
    if (!draftKey) return;
    const all = await idbPhotoStore.all();
    const mine = all.filter((r) => r.target.type === "pending" && r.target.draftKey === draftKey && (r.target.itemKey ?? null) === (itemKey ?? null) && r.blob);
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = mine.map((r) => URL.createObjectURL(r.blob as Blob));
    setPhotos(mine.map((r, i) => ({ id: r.id, url: urls.current[i] })));
  }, [draftKey, itemKey]);

  useEffect(() => { void load(); return () => urls.current.forEach((u) => URL.revokeObjectURL(u)); }, [load]);

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true); setError("");
    try {
      for (const f of Array.from(files)) {
        if (!f.type.startsWith("image/")) { setError("Hanya berkas gambar yang dapat dilampirkan."); continue; }
        // Kompres dulu; bila peramban tidak mendukung, simpan berkas asli (jika formatnya diizinkan dan tidak terlalu besar)
        let blob: Blob = f;
        let mime = f.type;
        try {
          blob = (await compressImage(f)).blob;
          mime = "image/jpeg";
        } catch (err) {
          const okFormat = (ALLOWED_PHOTO_MIME as readonly string[]).includes(f.type);
          if (!okFormat) {
            setError(/heic|heif/i.test(f.type) ? "Format foto HEIC belum didukung. Di iPhone: Pengaturan › Kamera › Format › pilih \"Paling Kompatibel\"." : `Format foto ${f.type || "tidak dikenal"} tidak didukung.`);
            continue;
          }
          if (f.size > MAX_PHOTO_BYTES) { setError("Foto terlalu besar dan tidak dapat dikompres di peramban ini."); continue; }
          setError(`Foto disimpan tanpa kompresi (${err instanceof Error ? `${err.name}: ${err.message}` : "peramban tidak mendukung kompresi"}).`);
        }
        if (blob.size > MAX_PHOTO_BYTES) { setError("Foto terlalu besar."); continue; }
        const id = crypto.randomUUID();
        const taken = f.lastModified ? new Date(f.lastModified).toISOString() : new Date().toISOString();
        const rec: PhotoRecord = {
          id, projectId, blob, mime, size: blob.size, takenAt: taken,
          path: buildPhotoPath(projectId, todayIso(), id, extForMime(mime)),
          target: directTarget ?? { type: "pending", draftKey: draftKey ?? "", itemKey },
          status: directTarget ? "menunggu" : "draf", stored: false, attempts: 0, createdAt: new Date().toISOString(),
        };
        await idbPhotoStore.put(rec);
      }
      await load();
      await refresh();
      if (directTarget) void flush();
    } catch (e) {
      setError(e instanceof Error ? `Foto tidak dapat diproses: ${e.name}: ${e.message}` : "Foto tidak dapat diproses.");
    } finally {
      setBusy(false);
      if (cam.current) cam.current.value = "";
      if (gal.current) gal.current.value = "";
    }
  }

  async function remove(id: string) {
    await idbPhotoStore.delete(id);
    await load();
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size={compact ? "sm" : "default"} disabled={busy} onClick={() => cam.current?.click()}>
          <Camera className="h-4 w-4" aria-hidden />{busy ? "Memproses…" : label}
        </Button>
        <Button type="button" variant="ghost" size={compact ? "sm" : "default"} disabled={busy} onClick={() => gal.current?.click()} aria-label="Pilih dari galeri">
          <ImageIcon className="h-4 w-4" aria-hidden />{compact ? "" : "Galeri"}
        </Button>
        <input ref={cam} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => onFiles(e.target.files)} />
        <input ref={gal} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => onFiles(e.target.files)} />
      </div>
      {error ? <p role="alert" className="text-xs font-semibold text-crit">{error}</p> : null}
      {photos.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <li key={p.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="Foto terlampir" className="h-16 w-16 rounded-lg border border-line object-cover" />
              <button type="button" onClick={() => remove(p.id)} aria-label="Hapus foto" className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-navy-900 text-white"><X className="h-3.5 w-3.5" aria-hidden /></button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
