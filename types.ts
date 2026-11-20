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
