import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { SECURITY_HEADERS } from "./src/lib/security";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // Dev logs print Server Function arguments (amounts, notes). Never log them.
  logging: { serverFunctions: false },
  // pdfkit reads its own files at runtime; keep it out of the bundle
  serverExternalPackages: ["pdfkit"],
  // Receipt photos (made smaller in the browser) and voice notes. Vercel allows 4.5 MB per request.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // The PDF export embeds these fonts, read from disk at runtime
  outputFileTracingIncludes: { "/api/export/pdf": ["./src/server/export/fonts/*.ttf"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
export default withNextIntl(nextConfig);
