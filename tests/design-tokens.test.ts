import { describe, it, expect } from "vitest";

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
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe("Kidzilla Unified Design System - WCAG AA Contrast Verification", () => {
  const TOKENS = {
    purple: "#68429A",
    deepPurple: "#43246C",
    lavender: "#F1E7FF",
    cream: "#FFF8E7",
    paper: "#FFFFFF",
    forest: "#438B53",
    forestTint: "#E5F2E8",
    gold: "#FFC857",
    goldTint: "#FFF1CC",
    coral: "#F08080",
    coralTint: "#FCE5E5",
    teal: "#369C9C",
    tealTint: "#E0F2F2",
    ink: "#30234D",
    inkSoft: "#5B4F78",
  };

  it("verifies ink (#30234D) meets WCAG AA (>= 4.5:1) on all light, tint, gold, and coral text surfaces", () => {
    const surfaces: Array<keyof typeof TOKENS> = [
      "cream",
      "paper",
      "lavender",
      "forestTint",
      "gold",
      "goldTint",
      "coral",
      "coralTint",
      "tealTint",
    ];
    for (const key of surfaces) {
      const ratio = getContrastRatio(TOKENS.ink, TOKENS[key]);
      expect(ratio, `ink on ${key} (${TOKENS[key]}) = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("verifies white (#FFFFFF) meets WCAG AA (>= 4.5:1) on primary purple and deep purple", () => {
    expect(getContrastRatio(TOKENS.paper, TOKENS.purple)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(TOKENS.paper, TOKENS.deepPurple)).toBeGreaterThanOrEqual(4.5);
  });

  it("verifies secondary ink-soft (#5B4F78) meets WCAG AA (>= 4.5:1) on cream, paper, and lavender", () => {
    expect(getContrastRatio(TOKENS.inkSoft, TOKENS.cream)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(TOKENS.inkSoft, TOKENS.paper)).toBeGreaterThanOrEqual(4.5);
    expect(getContrastRatio(TOKENS.inkSoft, TOKENS.lavender)).toBeGreaterThanOrEqual(4.5);
  });

  it("documents accent-only status for forest (#438B53) and teal (#369C9C) >= 3:1 UI contrast", () => {
    expect(getContrastRatio(TOKENS.paper, TOKENS.forest)).toBeGreaterThanOrEqual(3.0);
    expect(getContrastRatio(TOKENS.ink, TOKENS.teal)).toBeGreaterThanOrEqual(3.0);
    expect(getContrastRatio(TOKENS.paper, TOKENS.coral)).toBeLessThan(4.5);
  });
});
