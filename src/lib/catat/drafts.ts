import { idbAll, idbDelete, idbGet, idbPut } from "./idb";
import type { Changes } from "./progress";

export interface ProgressDraft {
  key: string;
  kind: "progres";
  projectId: number;
  week: string;                    // Senin awal minggu
  changes: Changes;
  catatan: string;
  baseUpdatedAt: string | null;    // updated_at laporan minggu itu saat draf dimulai (null = belum ada laporan)
  savedAt: string;
}
export interface NoteDraft {
  key: string;
  kind: "note";
  projectId: number;
  jenis: "catatan" | "kendala";
  judul: string;
  isi: string;
  prioritas: "rendah" | "sedang" | "tinggi";
  savedAt: string;
}
export type Draft = ProgressDraft | NoteDraft;

export const progressKey = (projectId: number, week: string) => `progres:${projectId}:${week}`;
export const noteKey = (projectId: number, jenis: "catatan" | "kendala") => `note:${projectId}:${jenis}`;

export const loadDraft = <T extends Draft>(key: string) => idbGet<T>("drafts", key);
export const saveDraft = (draft: Draft) => idbPut("drafts", { ...draft, savedAt: new Date().toISOString() });
export const deleteDraft = (key: string) => idbDelete("drafts", key);
export const listDrafts = () => idbAll<Draft>("drafts");

/** Draf bermakna bila ada isi yang diketik pengguna. */
export function isMeaningful(d: Draft): boolean {
  if (d.kind === "progres") return Object.keys(d.changes).length > 0 || d.catatan.trim() !== "";
  return d.judul.trim() !== "" || d.isi.trim() !== "";
}
