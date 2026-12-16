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
