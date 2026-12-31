import { ImageResponse } from "next/og";

const SIZES = [180, 192, 512] as const;

export function generateStaticParams() {
  return SIZES.map((size) => ({ size: String(size) }));
}

/** PNG app icons for the manifest and iOS: the bag logo on white. */
export async function GET(_request: Request, { params }: { params: Promise<{ size: string }> }) {
  const size = Number((await params).size);
  if (!SIZES.includes(size as (typeof SIZES)[number])) return new Response("Not found", { status: 404 });
  const inner = Math.round(size * 0.62);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff" }}>
        <svg width={inner} height={inner} viewBox="0 0 32 32">
          <path d="M10 11V9a6 6 0 0 1 12 0v2" fill="none" stroke="#1d4ed8" strokeWidth="2.5" />
          <path d="M5 11h22l2 14a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" fill="#1d4ed8" />
          <path d="M4.5 15q11.5 9 23 0" fill="none" stroke="#ffffff" strokeWidth="2" />
          <circle cx="16" cy="20" r="2.5" fill="#ffffff" />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
