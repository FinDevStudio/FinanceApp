import type { Config } from "tailwindcss";

// Palette taken from Indian banknotes: ₹100 lavender, ₹50 cyan, ₹200 marigold,
// ₹2000 magenta and ₹20 lime, on a deep indigo ink.
const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1a1446",
        night: "#140f38",
        muted: "#625d86",
        line: "#e2def5",
        canvas: "#f4f2ff",
        brand: "#4b32d6",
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
      boxShadow: { card: "0 18px 40px -28px rgba(26, 20, 70, .35)" },
    },
  },
  plugins: [],
};
export default config;
