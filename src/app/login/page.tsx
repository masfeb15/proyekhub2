import type { Metadata } from "next";
import { LoginForm } from "./login-form";
import { safeNextPath } from "@/lib/url";

export const metadata: Metadata = { title: "Masuk" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Logo PT Sandana" width={72} height={68} />
          <h1 className="mt-3 text-xl font-bold">Project Controller</h1>
          <p className="text-sm text-muted">PT Sandana</p>
        </div>
        <div className="rounded-xl border border-line bg-white p-5">
          <LoginForm next={safeNextPath(next)} />
        </div>
        <p className="mt-4 text-center text-xs text-muted">Akun dibuat oleh admin. Lupa kata sandi? Hubungi admin.</p>
      </div>
    </main>
  );
}
