import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/modules/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    // Override Tailwind default palette completely to ensure brand consistency
    colors: {
      transparent: "transparent",
      current: "currentColor",
      cream: "#FFF8EC",
      paper: "#FFFFFF",
      ink: "#2B2A4C",
      "ink-soft": "#5B5A7A",
      sun: "#FFC233",
      "sun-tint": "#FFF0C2",
      coral: "#FF6B4A",
      "coral-tint": "#FFE3DC",
      teal: "#1FB5A3",
      "teal-tint": "#D5F3EF",
      sky: "#4DA3FF",
      "sky-tint": "#DCEBFF",
      leaf: "#5CC46B",
      tangerine: "#FF9F43",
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
      child: "3px",
    },
    boxShadow: {
      none: "0 0 0 transparent",
      sm: "0 3px 0 #2B2A4C",
      md: "0 5px 0 #2B2A4C",
      lg: "0 8px 0 #2B2A4C",
    },
    fontFamily: {
      heading: ["var(--font-fredoka)", "sans-serif"],
      body: ["var(--font-andika)", "sans-serif"],
    },
    fontSize: {
      display: ["40px", { lineHeight: "44px", fontWeight: "600" }],
      h1: ["32px", { lineHeight: "38px", fontWeight: "600" }],
      h2: ["26px", { lineHeight: "32px", fontWeight: "600" }],
      button: ["20px", { lineHeight: "24px", fontWeight: "600" }],
      lesson: ["24px", { lineHeight: "36px", fontWeight: "400" }],
      body: ["18px", { lineHeight: "28px", fontWeight: "400" }],
      caption: ["16px", { lineHeight: "24px", fontWeight: "400" }],
      math: ["32px", { lineHeight: "40px", fontWeight: "400" }],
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
