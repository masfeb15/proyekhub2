import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Lewati berkas statis, manifest, service worker, dan ikon.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/|logo.png|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
