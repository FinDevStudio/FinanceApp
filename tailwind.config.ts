import type { Config } from "tailwindcss";

// Palette taken from Indian banknotes: ₹100 lavender, ₹50 cyan, ₹200 marigold,
// ₹2000 magenta and ₹20 lime, on a deep indigo ink.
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
        story: themed("story"),
        onstory: themed("onstory"),
        gold: themed("gold"),
        // These stay the same in both themes.
        night: "#140f38",
        lavender: "#b7a6ff",
        cyan: "#3dccf0",
        marigold: "#ffb627",
        magenta: "#f0529c",
        lime: "#c3e45b",
      },
      fontFamily: {
        display: ["var(--font-display)", "sans-serif"],
        sans: ["var(--font-body)", "sans-serif"],
      },
      boxShadow: { card: "0 18px 40px -28px rgba(10, 6, 40, .35)" },
    },
  },
  plugins: [],
};
export default config;
