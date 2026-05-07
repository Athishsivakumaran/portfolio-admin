import type { NextConfig } from "next";
import path from "path";

function toOrigin(value: string | undefined, fallback: string) {
  try {
    return new URL(value ?? fallback).origin;
  } catch {
    return fallback;
  }
}

const isProduction = process.env.NODE_ENV === "production";
const supabaseOrigin = toOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL, "https://example.supabase.co");
const apiOrigin = toOrigin(
  process.env.API_SERVER_URL ?? process.env.NEXT_PUBLIC_API_URL,
  "http://localhost:4000",
);

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "object-src 'none'",
  "img-src 'self' data: blob: https://*.supabase.co https://*.supabase.in " + supabaseOrigin,
  "font-src 'self' data:",
  "media-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  `connect-src 'self' ${apiOrigin} ${supabaseOrigin} https://*.supabase.co wss://*.supabase.co https://*.supabase.in wss://*.supabase.in`,
  "worker-src 'self' blob:",
].join("; ");

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  turbopack: {
    root: path.resolve(__dirname, "../.."),
    resolveAlias: {
      tailwindcss: path.resolve(__dirname, "../../node_modules/tailwindcss"),
    },
  },
  async headers() {
    const headers = [
      {
        key: "Referrer-Policy",
        value: "strict-origin-when-cross-origin",
      },
      {
        key: "X-Content-Type-Options",
        value: "nosniff",
      },
      {
        key: "X-Frame-Options",
        value: "DENY",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      {
        key: "Cross-Origin-Opener-Policy",
        value: "same-origin",
      },
    ];

    if (isProduction) {
      headers.push(
        {
          key: "Content-Security-Policy",
          value: contentSecurityPolicy,
        },
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains; preload",
        },
      );
    }

    return [
      {
        source: "/(.*)",
        headers,
      },
    ];
  },
};

export default nextConfig;
