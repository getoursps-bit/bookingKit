import { ImageResponse } from "next/og";
import { theme } from "@/brand";
import { getIdentity } from "@/core/website/identity";
import { ICON_PATHS } from "@/views/parts/ui/Icon";

// App icons drawn from the brand mark and colour (the owner's, else
// client.json's), so there are no image files to keep in sync. "maskable-512" keeps the mark inside the safe zone
// that Android crops to a circle or squircle.
const VARIANTS: Record<string, { size: number; mark: number; rounded: boolean }> = {
  "96": { size: 96, mark: 0.62, rounded: true },
  "180": { size: 180, mark: 0.6, rounded: false },
  "192": { size: 192, mark: 0.62, rounded: true },
  "512": { size: 512, mark: 0.62, rounded: true },
  "maskable-512": { size: 512, mark: 0.5, rounded: false },
};

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ variant: string }> }) {
  const { variant } = await params;
  const spec = VARIANTS[variant];
  if (!spec) return new Response(null, { status: 404 });
  const mark = Math.round(spec.size * spec.mark);
  const identity = await getIdentity();
  const gradient = identity.picked
    ? { from: identity.colours.brand, to: identity.colours.deep, mark: "#ffffff" }
    : theme.appIcon;
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: `linear-gradient(135deg, ${gradient.from} 0%, ${gradient.to} 100%)`,
        borderRadius: spec.rounded ? spec.size * 0.22 : 0,
      }}
    >
      <svg width={mark} height={mark} viewBox="0 0 24 24" fill={gradient.mark}>
        <path d={ICON_PATHS[identity.mark]} />
      </svg>
    </div>,
    { width: spec.size, height: spec.size },
  );
}
