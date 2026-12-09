import type { Config } from "tailwindcss";

// Palette from the mountain landing page: deep blue, sun yellow and cream paper.
const themed = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        // These follow the light or dark theme. Their values are in globals.css.
        ink: themed("ink"),
        muted: themed("muted"),
        line: themed("line"),
        canvas: themed("canvas"),
        surface: themed("surface"),
        brand: themed("brand"),
        band: themed("band"),
        onband: themed("onband"),
        gold: themed("gold"),
        up: themed("up"),
        down: themed("down"),
        // These stay the same in both themes.
        night: "#1b2128",
        blue: "#2b3640",
        sun: "#f0a63a",
        sky: "#8fa3b5",
        ember: "#e8892b",
        mint: "#2fc99a",
      },
      fontFamily: {
        display: ["var(--font-archivo)", "sans-serif"],
        sans: ["var(--font-archivo)", "sans-serif"],
      },
      boxShadow: { card: "0 22px 44px -30px rgba(27, 33, 40, .4)" },
    },
  },
  plugins: [],
};
export default config;
