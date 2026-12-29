import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/modules/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    // Unified Kidzilla design tokens (single source of truth)
    colors: {
      transparent: "transparent",
      current: "currentColor",
      // Core approved palette
      purple: "#68429A",
      "deep-purple": "#43246C",
      lavender: "#F1E7FF",
      "lavender-border": "#DFCFEE",
      cream: "#FFF8E7",
      paper: "#FFFFFF",
      forest: "#438B53",
      "forest-tint": "#E5F2E8",
      gold: "#FFC857",
      "gold-tint": "#FFF1CC",
      coral: "#F08080",
      "coral-tint": "#FCE5E5",
      teal: "#369C9C",
      "teal-tint": "#E0F2F2",
      ink: "#30234D",
      "ink-soft": "#5B4F78",
      // Semantic aliases (preserve backwards compatibility with existing components)
      sun: "#FFC857",
      "sun-tint": "#FFF1CC",
      sky: "#369C9C",
      "sky-tint": "#E0F2F2",
      leaf: "#E5F2E8",
      tangerine: "#FFF1CC",
    },
    borderRadius: {
      none: "0px",
      sm: "12px",
      md: "20px",
      lg: "28px",
      full: "9999px",
    },
    borderWidth: {
      DEFAULT: "1px",
      0: "0px",
      1: "1px",
      2: "2px",
      3: "3px",
      4: "4px",
      parent: "2px",
      child: "2px",
    },
    boxShadow: {
      none: "0 0 0 transparent",
      soft: "0 6px 18px rgba(67, 36, 108, 0.08)",
      "soft-lg": "0 12px 28px rgba(67, 36, 108, 0.12)",
      sm: "0 3px 0 #30234D",
      md: "0 5px 0 #30234D",
      lg: "0 8px 0 #30234D",
    },
    fontFamily: {
      heading: ["var(--font-fredoka)", "sans-serif"],
      body: ["var(--font-andika)", "sans-serif"],
    },
    fontSize: {
      display: ["40px", { lineHeight: "46px", fontWeight: "600" }],
      h1: ["32px", { lineHeight: "38px", fontWeight: "600" }],
      h2: ["26px", { lineHeight: "32px", fontWeight: "600" }],
      button: ["20px", { lineHeight: "24px", fontWeight: "600" }],
      lesson: ["24px", { lineHeight: "36px", fontWeight: "400" }],
      body: ["18px", { lineHeight: "28px", fontWeight: "400" }],
      caption: ["16px", { lineHeight: "24px", fontWeight: "400" }],
      math: ["32px", { lineHeight: "40px", fontWeight: "400" }],
    },
    screens: {
      sm: "640px",
      md: "768px",
      lg: "1024px",
      xl: "1280px",
      "2xl": "1440px",
    },
    extend: {
      spacing: {
        touch: "48px",
        btn: "56px",
        main: "64px",
        option: "72px",
        tile: "140px",
      },
      minHeight: {
        touch: "48px",
        btn: "56px",
        main: "64px",
        option: "72px",
        tile: "140px",
      },
      minWidth: {
        touch: "48px",
        btn: "56px",
      },
      transitionDuration: {
        press: "150ms",
        transition: "250ms",
      },
      transitionTimingFunction: {
        press: "ease-out",
        transition: "ease-out",
      },
    },
  },
  plugins: [],
};

export default config;
