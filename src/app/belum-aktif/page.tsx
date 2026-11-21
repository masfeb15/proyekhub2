import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UserX } from "lucide-react";
import { getSessionProfile } from "@/lib/auth";
import { SignOutButton } from "@/components/sign-out-button";

export const metadata: Metadata = { title: "Akun belum aktif" };
export const dynamic = "force-dynamic";

export default async function BelumAktifPage() {
  const session = await getSessionProfile();
  if (!session) redirect("/login");
  if (session.profile?.is_active) redirect("/");
  return (
    <main className="flex min-h-dvh items-center justify-center px-6 text-center">
      <div className="max-w-sm">
        <UserX className="mx-auto h-10 w-10 text-muted" aria-hidden />
        <h1 className="mt-3 text-xl font-bold">Akun Anda belum diaktifkan</h1>
        <p className="mt-2 text-sm text-muted">
          Login berhasil sebagai <b>{session.user.email}</b>, tetapi admin belum mengaktifkan akun ini. Hubungi admin, lalu masuk kembali.
        </p>
        <div className="mt-4 flex justify-center">
          <SignOutButton variant="outline" />
        </div>
      </div>
    </main>
  );
}
