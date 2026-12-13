// The brand colours the owner can pick (on the setup page, later in her
// settings). Each set is dark enough for white text on it and for brand text
// on the page, so it passes the same contrast checks as client.json's theme.

export type ColourSet = { brand: string; strong: string; deep: string; soft: string };

export const COLOUR_PRESETS = {
  teal: { brand: "#0f766e", strong: "#115e59", deep: "#134e4a", soft: "#e6f4f2" },
  blue: { brand: "#1d4ed8", strong: "#1e40af", deep: "#1e3a8a", soft: "#e8eefc" },
  violet: { brand: "#6d28d9", strong: "#5b21b6", deep: "#4c1d95", soft: "#efe9fb" },
  rose: { brand: "#be123c", strong: "#9f1239", deep: "#881337", soft: "#fbe8ed" },
  green: { brand: "#166534", strong: "#14532d", deep: "#052e16", soft: "#e6f4ea" },
  slate: { brand: "#334155", strong: "#1e293b", deep: "#0f172a", soft: "#eef1f5" },
} as const satisfies Record<string, ColourSet>;

export type ColourPreset = keyof typeof COLOUR_PRESETS;
export const COLOUR_KEYS = Object.keys(COLOUR_PRESETS) as [ColourPreset, ...ColourPreset[]];
