export type Role = "admin" | "controller" | "viewer";

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  controller: "Controller",
  viewer: "Viewer",
};

export interface Profile {
  id: string;
  nama: string;
  role: Role;
  is_active: boolean;
}

/** Admin dan Controller boleh menulis data; Viewer hanya membaca (ditegakkan juga oleh RLS di database). */
export const canWrite = (role: Role) => role === "admin" || role === "controller";
