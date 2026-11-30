import { idbAll, idbDelete, idbPut } from "@/lib/catat/idb";
import type { PhotoRecord, PhotoStore } from "./queue";

export const idbPhotoStore: PhotoStore = {
  all: () => idbAll<PhotoRecord>("photos"),
  put: (r) => idbPut("photos", r),
  delete: (id) => idbDelete("photos", id),
};
