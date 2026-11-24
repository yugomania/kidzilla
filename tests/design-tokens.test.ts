import { describe, it, expect } from "vitest";

// Relative luminance formula per WCAG 2.1
function sRGBtoLin(c: number): number {
  c = c / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function getLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * sRGBtoLin(r) + 0.7152 * sRGBtoLin(g) + 0.0722 * sRGBtoLin(b);
}

function getContrastRatio(hex1: string, hex2: string): number {
  const l1 = getLuminance(hex1);
  const l2 = getLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("Design System - WCAG AA Contrast Verification", () => {
  const INK = "#2B2A4C";
  const INK_SOFT = "#5B5A7A";

  const colorTokens: Record<string, string> = {
    cream: "#FFF8EC",
    paper: "#FFFFFF",
    sun: "#FFC233",
    sun_tint: "#FFF0C2",
    coral: "#FF6B4A",
    coral_tint: "#FFE3DC",
    teal: "#1FB5A3",
    teal_tint: "#D5F3EF",
    sky: "#4DA3FF",
    sky_tint: "#DCEBFF",
    leaf: "#5CC46B",
    tangerine: "#FF9F43",
  };

  it("verifies ink (#2B2A4C) meets WCAG AA (>= 4.5:1) against every color fill", () => {
    for (const [name, hex] of Object.entries(colorTokens)) {
      const ratio = getContrastRatio(INK, hex);
      // All pairs must pass WCAG AA for normal text (>= 4.5:1)
      expect(
        ratio,
        `Expected ink against ${name} (${hex}) to be >= 4.5:1 but got ${ratio.toFixed(2)}:1`
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("verifies secondary ink-soft (#5B5A7A) meets WCAG AA on cream and paper", () => {
    const creamRatio = getContrastRatio(INK_SOFT, colorTokens.cream);
    const paperRatio = getContrastRatio(INK_SOFT, colorTokens.paper);

    expect(creamRatio).toBeGreaterThanOrEqual(4.5);
    expect(paperRatio).toBeGreaterThanOrEqual(4.5);
  });

  it("proves why white (#FFFFFF) is strictly forbidden on coral and teal fills", () => {
    const whiteOnCoral = getContrastRatio("#FFFFFF", colorTokens.coral);
    const whiteOnTeal = getContrastRatio("#FFFFFF", colorTokens.teal);

    // White text fails WCAG AA normal text on coral (2.81:1 < 4.5:1) and teal (2.56:1 < 4.5:1)
    expect(whiteOnCoral).toBeLessThan(4.5);
    expect(whiteOnTeal).toBeLessThan(4.5);
  });
});
