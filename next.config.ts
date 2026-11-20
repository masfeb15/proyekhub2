import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Logo dan ikon disajikan apa adanya (tanpa layanan optimasi gambar Next.js di Cloudflare Workers).
  images: { unoptimized: true },
  poweredByHeader: false,
};

export default nextConfig;
