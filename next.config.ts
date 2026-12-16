import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseOrigin = supabaseUrl ? new URL(supabaseUrl) : undefined;

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: "50mb",
    },
  },
  images: {
    deviceSizes: [640, 1080, 1920],
    imageSizes: [160, 320],
    formats: ["image/webp"],
    minimumCacheTTL: 2592000,
    qualities: [75, 85],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      ...(supabaseOrigin
        ? [{
            protocol: supabaseOrigin.protocol === "http:" ? "http" as const : "https" as const,
            hostname: supabaseOrigin.hostname,
            port: supabaseOrigin.port,
          }]
        : []),
    ],
  },
};

export default nextConfig;
