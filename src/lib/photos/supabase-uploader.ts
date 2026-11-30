import type { SupabaseClient } from "@supabase/supabase-js";
import type { PhotoRecord, Uploader } from "./queue";

const BUCKET = "project-photos";

export function supabaseUploader(supabase: SupabaseClient): Uploader {
  return {
    async upload(path, blob, mime) {
      const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: mime, upsert: false });
      if (!error) return "ok";
      const msg = `${(error as { statusCode?: string }).statusCode ?? ""} ${error.message}`;
      if (/409|already exists|Duplicate/i.test(msg)) return "exists";
      throw new Error(error.message);
    },
    async insertMeta(r: PhotoRecord) {
      const t = r.target;
      const row = {
        project_id: r.projectId,
        report_id: t.type === "report" ? t.reportId : null,
        item_key: t.type === "report" ? t.itemKey ?? null : null,
        note_id: t.type === "note" ? t.noteId : null,
        storage_path: r.path,
        jenis: "foto",
        mime_type: r.mime,
        ukuran_bytes: r.size,
        diambil_pada: r.takenAt,
      };
      const { error } = await supabase.from("attachments").insert(row);
      if (!error) return "ok";
      if (error.code === "23505") return "duplicate"; // jalur sudah tercatat (percobaan sebelumnya)
      throw new Error(error.message);
    },
  };
}
